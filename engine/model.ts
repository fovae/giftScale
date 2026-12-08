// Preference model: Bayesian ridge regression of reaction score on card features.
//
// Why: a simple per-tag average confuses attributes that travel together. If every gold item is jewellery,
// "gold" looks loved even when only jewellery is. Fitting all features jointly estimates each one's effect
// *holding the others constant*, and the posterior covariance gives an honest uncertainty per effect.
//
// Deterministic (no sampling), so every number is reproducible from the stored responses.

import type { EngineSettings } from './settings';
import type { CardType, ECard, EngineInput, EResponse, ETag } from './types';

export type FeatureGroup = 'category' | 'type' | 'tag' | 'family';
export interface Feature { key: string; group: FeatureGroup; id: string | number; label: string }

/**
 * Negative reasons say which PART of a card was rejected. The observation then only touches
 * that group of features, so disliking a gold ring "for the material" does not count against rings.
 */
const REASON_SCOPE: Record<string, (f: Feature, tagDim: (id: number) => string) => boolean> = {
  'dislike-look': (f, d) => f.group === 'tag' && ['aesthetic', 'color'].includes(d(Number(f.id))),
  'dislike-material': (f, d) => f.group === 'tag' && d(Number(f.id)) === 'material',
  'not-my-topic': (f, d) => f.group === 'category' || f.group === 'family' || (f.group === 'tag' && d(Number(f.id)) === 'interest'),
  'impractical': (f, d) => f.group === 'tag' && ['functional', 'lifestyle'].includes(d(Number(f.id))),
};
/** Responses that are not evidence of preference at all. */
export const NON_PREFERENCE_REASONS = new Set(['already-have']);

const INFERRED_WEIGHT = 0.5;

export interface Effect {
  feature: Feature;
  /** Effect on the raw −2..+3 score, holding other features constant. */
  beta: number;
  se: number;
  /** β / se — how clearly the effect is separated from zero. */
  z: number;
  /** Observations in which the feature was present. */
  n: number;
}

export interface ObservationRow { cardId: number; y: number; x: Map<number, number>; scoped: string | null }

export interface PreferenceModel {
  features: Feature[];
  index: Map<string, number>;
  intercept: number;
  beta: Float64Array;
  /** Posterior covariance σ²(XᵀX+Λ)⁻¹. */
  cov: Float64Array[];
  sigma2: number;
  n: number;
  excluded: number;
  r2: number;
  rows: ObservationRow[];
  residuals: number[];
  effects: Map<string, Effect>;
  cardVector: (card: ECard) => Map<number, number>;
  predict: (card: ECard) => { mean: number; sd: number };
}

export const featureKey = {
  category: (id: number) => `cat:${id}`,
  type: (t: CardType) => `type:${t}`,
  tag: (id: number) => `tag:${id}`,
  family: (f: string) => `fam:${f}`,
};

const TYPE_LABEL: Record<CardType, string> = { product: 'Вещи', experience: 'Впечатления', concept: 'Хобби и долгие идеи' };

export function fitModel(input: EngineInput, s: EngineSettings): PreferenceModel {
  const cards = new Map(input.cards.map((c) => [c.id, c]));
  const tagById = new Map<number, ETag>(input.tags.map((t) => [t.id, t]));
  const catName = new Map(input.categories.map((c) => [c.id, c.name]));
  const familySize = new Map<string, number>();
  for (const c of input.cards) if (c.family) familySize.set(c.family, (familySize.get(c.family) ?? 0) + 1);

  // Feature space: every category, type, tag and multi-member family.
  const features: Feature[] = [];
  const index = new Map<string, number>();
  const add = (f: Feature) => { if (!index.has(f.key)) { index.set(f.key, features.length); features.push(f); } };
  for (const c of input.categories) add({ key: featureKey.category(c.id), group: 'category', id: c.id, label: c.name });
  for (const t of ['product', 'experience', 'concept'] as CardType[]) add({ key: featureKey.type(t), group: 'type', id: t, label: TYPE_LABEL[t] });
  for (const t of input.tags) add({ key: featureKey.tag(t.id), group: 'tag', id: t.id, label: t.name });
  for (const [f, size] of familySize) if (size >= 2) add({ key: featureKey.family(f), group: 'family', id: f, label: f });

  const cardVector = (card: ECard) => {
    const x = new Map<number, number>();
    const set = (key: string, v: number) => { const i = index.get(key); if (i != null) x.set(i, Math.max(x.get(i) ?? 0, v)); };
    set(featureKey.category(card.categoryId), 1);
    set(featureKey.type(card.type), 1);
    for (const t of card.tagIds) set(featureKey.tag(t), 1);
    for (const t of card.inferredTagIds) set(featureKey.tag(t), INFERRED_WEIGHT);
    if (card.family) set(featureKey.family(card.family), 1);
    return x;
  };

  const tagDim = (id: number) => tagById.get(id)?.dimension ?? '';
  const rows: ObservationRow[] = [];
  let excluded = 0;
  for (const r of input.responses) {
    const card = cards.get(r.cardId);
    if (!card) continue;
    if (r.reasonCode && NON_PREFERENCE_REASONS.has(r.reasonCode)) { excluded++; continue; }
    let x = cardVector(card);
    let scoped: string | null = null;
    const scope = r.score < 0 && r.reasonCode ? REASON_SCOPE[r.reasonCode] : undefined;
    if (scope) {
      const kept = new Map([...x].filter(([i]) => scope(features[i], tagDim)));
      if (kept.size) { x = kept; scoped = r.reasonCode; }
    }
    rows.push({ cardId: r.cardId, y: r.score, x, scoped });
  }

  const p = features.length;
  const n = rows.length;
  const intercept = n ? rows.reduce((a, r) => a + r.y, 0) / n : 0;
  const lambda = features.map((f) => s.ridge[f.group]);

  // A = XᵀX + Λ, b = Xᵀ(y − ȳ)
  const A = Array.from({ length: p }, () => new Float64Array(p));
  const b = new Float64Array(p);
  for (const r of rows) {
    const entries = [...r.x];
    const yc = r.y - intercept;
    for (const [i, xi] of entries) {
      b[i] += xi * yc;
      for (const [j, xj] of entries) A[i][j] += xi * xj;
    }
  }
  for (let i = 0; i < p; i++) A[i][i] += lambda[i];
  const Ainv = invert(A);
  const beta = new Float64Array(p);
  for (let i = 0; i < p; i++) { let v = 0; for (let j = 0; j < p; j++) v += Ainv[i][j] * b[j]; beta[i] = v; }

  // Residual variance with effective degrees of freedom, softened by a weak prior (σ² ≈ 2 on this scale).
  let rss = 0, tss = 0, df = 0;
  const residuals: number[] = [];
  for (const r of rows) {
    let pred = intercept;
    let h = 0;
    for (const [i, xi] of r.x) {
      pred += beta[i] * xi;
      for (const [j, xj] of r.x) h += xi * Ainv[i][j] * xj;
    }
    residuals.push(r.y - pred);
    rss += (r.y - pred) ** 2;
    tss += (r.y - intercept) ** 2;
    df += h;
  }
  const PRIOR_S2 = 2, PRIOR_DF = 4;
  const sigma2 = Math.max(0.4, (rss + PRIOR_S2 * PRIOR_DF) / Math.max(1, n - df + PRIOR_DF));
  const cov = Ainv.map((row) => row.map((v) => v * sigma2));

  const presence = new Float64Array(p);
  for (const r of rows) for (const [i] of r.x) presence[i]++;
  const effects = new Map<string, Effect>();
  features.forEach((f, i) => {
    const se = Math.sqrt(Math.max(cov[i][i], 1e-12));
    effects.set(f.key, { feature: f, beta: beta[i], se, z: beta[i] / se, n: presence[i] });
  });

  const predict = (card: ECard) => {
    const x = cardVector(card);
    let mean = intercept, v = 0;
    for (const [i, xi] of x) {
      mean += beta[i] * xi;
      for (const [j, xj] of x) v += xi * cov[i][j] * xj;
    }
    return { mean, sd: Math.sqrt(Math.max(v, 0)) };
  };

  void catName;
  return {
    features, index, intercept, beta, cov, sigma2, n, excluded, r2: tss > 0 ? Math.max(0, 1 - rss / tss) : 0,
    rows, residuals, effects, cardVector, predict,
  };
}

/** Gauss–Jordan inverse of a symmetric positive-definite matrix (ridge guarantees invertibility). */
function invert(M: Float64Array[]): Float64Array[] {
  const n = M.length;
  const a = M.map((r) => Float64Array.from(r));
  const inv = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
    [a[col], a[piv]] = [a[piv], a[col]];
    [inv[col], inv[piv]] = [inv[piv], inv[col]];
    const d = a[col][col];
    for (let k = 0; k < n; k++) { a[col][k] /= d; inv[col][k] /= d; }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let k = 0; k < n; k++) { a[r][k] -= f * a[col][k]; inv[r][k] -= f * inv[col][k]; }
    }
  }
  return inv;
}

/** Variance of β_f after adding one observation with vector x (rank-1 update), used to pick informative cards. */
export function varianceReduction(model: PreferenceModel, x: Map<number, number>, f: number): number {
  // Σx
  let cfx = 0, xSx = 0;
  for (const [i, xi] of x) {
    cfx += model.cov[f][i] * xi;
    for (const [j, xj] of x) xSx += xi * model.cov[i][j] * xj;
  }
  return (cfx * cfx) / (model.sigma2 + xSx);
}

export type { EResponse };
