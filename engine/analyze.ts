import { fitModel, featureKey, NON_PREFERENCE_REASONS, type Effect, type PreferenceModel } from './model';
import { aggregate, round } from './stats';
import type { EngineSettings } from './settings';
import {
  type ECard, type EngineInput, type EResponse, type Stat, type TagClass, type CardType, type Dimension, type Reaction,
} from './types';

// ───────────────────────────── shared shapes ─────────────────────────────

export interface CardRef { id: number; title: string; reaction: Reaction; score: number; reasonCode: string | null }

/**
 * How a feature moves reactions once everything else on the card is accounted for.
 *  driver± : clear effect (|β| ≥ 0.5, |z| ≥ 2)     lean± : probable effect (|β| ≥ 0.3, |z| ≥ 1.6)
 *  indifferent : measured and close to zero        unclear : not enough separation yet
 */
export type EffectClass = 'driver+' | 'lean+' | 'indifferent' | 'unclear' | 'lean-' | 'driver-';

export interface EffectSummary { beta: number; se: number; z: number; cls: EffectClass; low: number; high: number }

export interface CategoryResult {
  id: number; name: string; icon: string; stat: Stat; effect: EffectSummary;
  subcategories: { id: number; name: string; stat: Stat }[];
  strongest: { id: number; name: string; stat: Stat }[];
  weakest: { id: number; name: string; stat: Stat }[];
  evidence: CardRef[];
}

export interface TagResult {
  id: number; slug: string; name: string; dimension: Dimension; stat: Stat; cls: TagClass; effect: EffectSummary;
  explicitN: number; inferredN: number;
  /** True when most evidence comes from inferred (not hand-assigned) attributes. */
  hypothesis: boolean;
  categoryCount: number;
  /** Set when the raw average is mostly explained by other features (e.g. "gold" ≈ "jewellery"). */
  confound: string | null;
  evidence: CardRef[];
}

export interface ComboResult {
  tagIds: [number, number]; names: [string, string]; stat: Stat;
  /** Mean residual: how much better (in raw points) the pair scores than the additive model predicts. */
  residual: number; residualSe: number;
  /** Kept for backwards compatibility: raw combo mean minus the better single-tag mean. */
  lift: number;
  synergy: boolean; evidence: CardRef[];
}

export interface FamilyResult {
  family: string; members: { card: CardRef; distinct: string[] }[];
  /** Max − min score inside the family: high spread = the attributes, not the object, drive the reaction. */
  spread: number; interpretation: string;
}

export type PatternKind = 'driver' | 'cross-category' | 'interest' | 'combination' | 'negative' | 'format' | 'clarification';

export interface Pattern {
  id: string; kind: PatternKind; title: string; interpretation: string;
  status: 'measured' | 'hypothesis';
  tagIds: number[]; categoryIds: number[]; categoryNames: string[];
  n: number; mean: number; index: number; confidence: number; confidenceLabel: Stat['confidenceLabel'];
  effect: EffectSummary | null;
  evidence: CardRef[];
}

export type RejectionKind = 'category' | 'attribute' | 'specific' | 'already-have';
export interface Rejection { card: CardRef; kind: RejectionKind; explanation: string; tagIds: number[] }

export interface OpenQuestion { label: string; group: string; n: number; se: number; why: string }

export interface Analysis {
  overview: {
    viewed: number; responses: number; positive: number; negative: number; neutral: number; love: number;
    categoriesAnalyzed: number; patterns: number;
    coverage: { cards: number; categories: number; tags: number; overall: number };
  };
  model: { n: number; excluded: number; scoped: number; baseline: number; baselineIndex: number; sigma: number; r2: number };
  categories: CategoryResult[];
  types: { type: CardType; stat: Stat; effect: EffectSummary }[];
  tags: TagResult[];
  combos: ComboResult[];
  families: FamilyResult[];
  patterns: Pattern[];
  openQuestions: OpenQuestion[];
  negatives: {
    categories: CategoryResult[];
    tagsByDimension: Record<Dimension, TagResult[]>;
    reasons: { code: string; count: number }[];
    rejections: Rejection[];
    kindCounts: Record<RejectionKind, number>;
  };
  budget: BudgetAnalysis;
  comparisons: ComparisonAnalysis;
  cardSignals: Record<number, CardSignals>;
  wishlist: Wishlist;
  /** Not serialised: the fitted model, reused by selection and recommendations. */
  fitted?: PreferenceModel;
}

export interface CardSignals { generalInterest: number; personalDesire: number; giftSuitability: number }

export interface BudgetAnalysis {
  bands: { id: number; label: string; stat: Stat; comfort: number | null }[];
  correlation: number | null; tooExpensive: number; expensiveLiked: number; interpretation: string;
}

export interface ComparisonAnalysis {
  total: number; decided: number;
  tags: { id: number; name: string; wins: number; losses: number; net: number }[];
  types: { type: CardType; wins: number; losses: number }[];
  items: { left: string; right: string; chosen: string | null; dimension: string | null }[];
}

export interface WishItem { card: CardRef; categoryName: string; why: string }
export interface Wishlist { favorites: WishItem[]; strong: WishItem[]; ideas: WishItem[]; surprises: WishItem[] }

const DESIRE_REASONS = new Set(['would-use', 'wanted-similar', 'want-as-gift']);
export const TYPE_RU: Record<CardType, string> = { product: 'Вещи', experience: 'Впечатления', concept: 'Хобби и долгие идеи' };
const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

// ───────────────────────────── helpers ─────────────────────────────

export function cardIndex(input: EngineInput) {
  return new Map(input.cards.map((c) => [c.id, c]));
}

function ref(r: EResponse, card: ECard): CardRef {
  return { id: card.id, title: card.title, reaction: r.reaction, score: r.score, reasonCode: r.reasonCode };
}

function byIndexDesc<T extends { stat: Stat }>(a: T, b: T) {
  return b.stat.index - a.stat.index || b.stat.n - a.stat.n;
}

export function classifyTag(stat: Stat, s: EngineSettings): TagClass {
  if (stat.n < s.minTagObs) return 'insufficient';
  const strongOk = stat.confidence >= 0.4;
  if (stat.index >= s.strongIndex && strongOk) return 'strong-positive';
  if (stat.index >= s.weakIndex) return 'weak-positive';
  if (stat.index <= -s.strongIndex && strongOk) return 'strong-negative';
  if (stat.index <= -s.weakIndex) return 'weak-negative';
  return 'neutral';
}

export function classifyEffect(e: Pick<Effect, 'beta' | 'se' | 'z' | 'n'>): EffectClass {
  if (e.n < 2) return 'unclear';
  if (e.beta >= 0.5 && e.z >= 2) return 'driver+';
  if (e.beta <= -0.5 && e.z <= -2) return 'driver-';
  if (e.beta >= 0.3 && e.z >= 1.6) return 'lean+';
  if (e.beta <= -0.3 && e.z <= -1.6) return 'lean-';
  if (Math.abs(e.beta) < 0.25 && e.se < 0.35) return 'indifferent';
  return 'unclear';
}

function summary(e: Effect | undefined): EffectSummary {
  if (!e) return { beta: 0, se: 0, z: 0, cls: 'unclear', low: 0, high: 0 };
  return {
    beta: round(e.beta, 2), se: round(e.se, 2), z: round(e.z, 2), cls: classifyEffect(e),
    low: round(e.beta - 1.96 * e.se, 2), high: round(e.beta + 1.96 * e.se, 2),
  };
}

export const isPositive = (c: EffectClass) => c === 'driver+' || c === 'lean+';
export const isNegative = (c: EffectClass) => c === 'driver-' || c === 'lean-';

/** Price band membership uses the midpoint of a card's price range. */
export function cardMidpoint(c: ECard) {
  return (c.priceMin + c.priceMax) / 2;
}

export function budgetCompatibility(c: ECard, budget: EngineInput['budget']): number {
  const { min, max } = budget;
  if (min == null && max == null) return 1;
  if (max != null && c.priceMin > max) return Math.max(0, 1 - (c.priceMin - max) / Math.max(max, 1));
  if (min != null && c.priceMax < min) return 0.6;
  return 1;
}

export function cardSignals(card: ECard, r: EResponse | undefined): CardSignals {
  const base = (card.gift - 1) / 4;
  if (!r) return { generalInterest: 0, personalDesire: 0, giftSuitability: round(base, 3) };
  const desireReason = r.reasonCode != null && DESIRE_REASONS.has(r.reasonCode);
  const personalDesire =
    r.reaction === 'love' ? 1 : r.reaction === 'like' ? (desireReason ? 0.8 : 0.5) : r.reaction === 'neutral' ? 0.2 : 0;
  let gift = base;
  if (r.reasonCode === 'want-as-gift') gift += 0.2;
  if (r.reasonCode === 'already-have') gift -= 0.5;
  if (r.reasonCode === 'love-look') gift += 0.05;
  return {
    generalInterest: r.score >= 0 ? (r.score / 3) * 100 : (r.score / 2) * 100,
    personalDesire,
    giftSuitability: round(Math.min(1, Math.max(0, gift)), 3),
  };
}

// ───────────────────────────── main ─────────────────────────────

export function analyze(input: EngineInput, s: EngineSettings, viewed?: number): Analysis {
  const cards = cardIndex(input);
  const responses = input.responses.filter((r) => cards.has(r.cardId));
  // "Already have it" is not a preference signal: kept for display, excluded from statistics.
  const prefResponses = responses.filter((r) => !(r.reasonCode && NON_PREFERENCE_REASONS.has(r.reasonCode)));
  const catName = new Map(input.categories.map((c) => [c.id, c.name]));
  const tagById = new Map(input.tags.map((t) => [t.id, t]));
  const model = fitModel(input, s);
  const eff = (key: string) => model.effects.get(key);

  // ── Raw category / subcategory / type averages (transparent layer) ──
  const catScores = new Map<number, { scores: number[]; ev: CardRef[] }>();
  const subScores = new Map<number, number[]>();
  const typeScores = new Map<CardType, number[]>();
  for (const r of prefResponses) {
    const c = cards.get(r.cardId)!;
    for (const cid of c.categoryIds) {
      const e = catScores.get(cid) ?? { scores: [], ev: [] };
      e.scores.push(r.score);
      e.ev.push(ref(r, c));
      catScores.set(cid, e);
    }
    if (c.subcategoryId != null) subScores.set(c.subcategoryId, [...(subScores.get(c.subcategoryId) ?? []), r.score]);
    typeScores.set(c.type, [...(typeScores.get(c.type) ?? []), r.score]);
  }

  const categories: CategoryResult[] = input.categories.map((cat) => {
    const e = catScores.get(cat.id) ?? { scores: [], ev: [] };
    const subs = input.subcategories
      .filter((sc) => sc.categoryId === cat.id)
      .map((sc) => ({ id: sc.id, name: sc.name, stat: aggregate(subScores.get(sc.id) ?? [], s.k) }));
    const rated = subs.filter((x) => x.stat.n >= 2).sort(byIndexDesc);
    return {
      id: cat.id, name: cat.name, icon: cat.icon, stat: aggregate(e.scores, s.k), effect: summary(eff(featureKey.category(cat.id))),
      subcategories: subs,
      strongest: rated.filter((x) => x.stat.index > 0).slice(0, 3),
      weakest: rated.filter((x) => x.stat.index < 0).reverse().slice(0, 3),
      evidence: e.ev.sort((a, b) => b.score - a.score),
    };
  });
  categories.sort(byIndexDesc);

  const types = (['product', 'experience', 'concept'] as CardType[]).map((type) => ({
    type, stat: aggregate(typeScores.get(type) ?? [], s.k), effect: summary(eff(featureKey.type(type))),
  }));

  // ── Tags: raw average + model effect + confound explanation ──
  const tagAcc = new Map<number, { scores: number[]; ev: CardRef[]; explicitN: number; inferredN: number; cats: Set<number> }>();
  for (const r of prefResponses) {
    const c = cards.get(r.cardId)!;
    const add = (tid: number, inferred: boolean) => {
      const e = tagAcc.get(tid) ?? { scores: [], ev: [], explicitN: 0, inferredN: 0, cats: new Set<number>() };
      e.scores.push(r.score);
      e.ev.push(ref(r, c));
      if (inferred) e.inferredN++;
      else e.explicitN++;
      e.cats.add(c.categoryId);
      tagAcc.set(tid, e);
    };
    for (const t of c.tagIds) add(t, false);
    for (const t of c.inferredTagIds) if (!c.tagIds.includes(t)) add(t, true);
  }

  const featureLabel = (i: number) => {
    const f = model.features[i];
    if (f.group === 'family') {
      const member = input.cards.find((c) => c.family === f.id);
      return `предмет «${member?.title ?? f.id}» и похожие`;
    }
    return `«${f.label}»`;
  };

  /** Explain a raw average that the model attributes elsewhere. */
  const explainConfound = (tagId: number, stat: Stat): string | null => {
    if (stat.n < Math.max(6, s.minTagObs)) return null;
    const e = eff(featureKey.tag(tagId));
    if (!e) return null;
    const rawDiff = stat.mean - model.intercept;
    if (Math.abs(rawDiff) < 0.5 || Math.abs(e.beta) > 0.4 * Math.abs(rawDiff)) return null;
    // Only when the feature itself has no clear effect: a real driver is never "explained away".
    const cls = classifyEffect(e);
    if (isPositive(cls) || isNegative(cls)) return null;
    const ti = model.index.get(featureKey.tag(tagId))!;
    const contrib = new Map<number, number>();
    let rowsWith = 0;
    for (const row of model.rows) {
      if (!row.x.has(ti)) continue;
      rowsWith++;
      for (const [i, xi] of row.x) if (i !== ti) contrib.set(i, (contrib.get(i) ?? 0) + model.beta[i] * xi);
    }
    if (!rowsWith) return null;
    const sign = Math.sign(rawDiff);
    const top = [...contrib].map(([i, v]) => [i, v / rowsWith] as const)
      .filter(([, v]) => Math.sign(v) === sign && Math.abs(v) >= 0.15)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2);
    // The named features must account for most of the gap, otherwise the explanation is not honest.
    if (!top.length || Math.abs(top.reduce((x, [, v]) => x + v, 0)) < 0.5 * Math.abs(rawDiff)) return null;
    const name = tagById.get(tagId)!.name;
    return `«${name}» ${sign > 0 ? 'выглядит любимым' : 'выглядит нелюбимым'} (${pts(rawDiff)} к среднему), но это в основном ${top.map(([i, v]) => `${featureLabel(i)} (${pts(v)})`).join(' и ')}. Сам признак почти не влияет: ${pts(e.beta)}.`;
  };

  const tags: TagResult[] = input.tags.map((t) => {
    const e = tagAcc.get(t.id);
    const stat = aggregate(e?.scores ?? [], s.k);
    return {
      id: t.id, slug: t.slug, name: t.name, dimension: t.dimension, stat, cls: classifyTag(stat, s),
      effect: summary(eff(featureKey.tag(t.id))),
      explicitN: e?.explicitN ?? 0, inferredN: e?.inferredN ?? 0,
      hypothesis: (e?.inferredN ?? 0) > (e?.explicitN ?? 0),
      categoryCount: e?.cats.size ?? 0,
      confound: explainConfound(t.id, stat),
      evidence: (e?.ev ?? []).sort((a, b) => b.score - a.score),
    };
  });
  tags.sort((a, b) => b.effect.beta - a.effect.beta || byIndexDesc(a, b));
  const tagRes = new Map(tags.map((t) => [t.id, t]));

  // ── Combinations: synergy = residual left after the additive model ──
  const comboAcc = new Map<string, { a: number; b: number; scores: number[]; res: number[]; ev: CardRef[] }>();
  model.rows.forEach((row, k) => {
    if (row.scoped) return;
    const c = cards.get(row.cardId)!;
    const r = responses.find((x) => x.cardId === row.cardId)!;
    const ids = [...c.tagIds].sort((x, y) => x - y);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}:${ids[j]}`;
        const e = comboAcc.get(key) ?? { a: ids[i], b: ids[j], scores: [], res: [], ev: [] };
        e.scores.push(row.y);
        e.res.push(model.residuals[k]);
        e.ev.push(ref(r, c));
        comboAcc.set(key, e);
      }
  });
  const sigma = Math.sqrt(model.sigma2);
  const combos: ComboResult[] = [];
  for (const e of comboAcc.values()) {
    if (e.scores.length < s.minComboObs) continue;
    const stat = aggregate(e.scores, s.k);
    const residual = e.res.reduce((x, y) => x + y, 0) / e.res.length;
    const residualSe = sigma / Math.sqrt(e.res.length);
    const best = Math.max(tagRes.get(e.a)?.stat.mean ?? 0, tagRes.get(e.b)?.stat.mean ?? 0);
    combos.push({
      tagIds: [e.a, e.b], names: [tagById.get(e.a)!.name, tagById.get(e.b)!.name], stat,
      residual: round(residual, 2), residualSe: round(residualSe, 2), lift: round(stat.mean - best, 2),
      synergy: residual >= s.comboLift && residual >= 1.5 * residualSe && stat.mean > 0, evidence: e.ev,
    });
  }
  combos.sort((a, b) => b.residual - a.residual);

  // ── Families: same object, different attributes ──
  const respByCard = new Map(responses.map((r) => [r.cardId, r]));
  const famMembers = new Map<string, ECard[]>();
  for (const c of input.cards) if (c.family && respByCard.has(c.id)) famMembers.set(c.family, [...(famMembers.get(c.family) ?? []), c]);
  const families: FamilyResult[] = [];
  for (const [family, members] of famMembers) {
    if (members.length < 2) continue;
    const scored = members.map((c) => {
      const others = members.filter((o) => o.id !== c.id);
      const distinct = c.tagIds.filter((t) => others.every((o) => !o.tagIds.includes(t))).map((t) => tagById.get(t)!.name);
      return { card: ref(respByCard.get(c.id)!, c), distinct };
    }).sort((a, b) => b.card.score - a.card.score);
    const spread = scored[0].card.score - scored[scored.length - 1].card.score;
    const top = scored[0], bottom = scored[scored.length - 1];
    const interpretation = spread >= 3
      ? `Один и тот же тип предмета получает очень разные реакции: решают признаки. Лучше всего — ${top.distinct.length ? top.distinct.join(', ') : top.card.title}; хуже всего — ${bottom.distinct.length ? bottom.distinct.join(', ') : bottom.card.title}.`
      : spread === 0
        ? 'Все варианты оценены одинаково: важен сам предмет, а не его исполнение.'
        : 'Варианты оценены близко: исполнение влияет слабо.';
    families.push({ family, members: scored, spread, interpretation });
  }
  families.sort((a, b) => b.spread - a.spread);

  // ── Patterns ──
  const patterns: Pattern[] = [];
  const baselineIndex = aggregate(prefResponses.map((r) => r.score), s.k).index;
  const mk = (p: Omit<Pattern, 'categoryNames' | 'confidence' | 'confidenceLabel' | 'n' | 'mean' | 'index'> & { stat: Stat }): Pattern => {
    const { stat, ...rest } = p;
    return {
      ...rest, categoryNames: rest.categoryIds.map((id) => catName.get(id) ?? '?'),
      n: stat.n, mean: stat.mean, index: stat.index, confidence: stat.confidence, confidenceLabel: stat.confidenceLabel,
    };
  };
  const statusOf = (e: EffectSummary, n: number) => (Math.abs(e.z) >= 2.5 && n >= 8 ? 'measured' : 'hypothesis') as Pattern['status'];

  for (const t of tags) {
    if (t.stat.n < s.minTagObs) continue;
    const pos = isPositive(t.effect.cls), neg = isNegative(t.effect.cls);
    if (!pos && !neg) continue;
    const support = t.evidence.filter((e) => (pos ? e.score > 0 : e.score < 0));
    const cats = [...new Set(support.map((e) => cards.get(e.id)!.categoryId))];
    const interval = `${pts(t.effect.beta)} балла (от ${pts(t.effect.low)} до ${pts(t.effect.high)})`;
    if (t.dimension === 'interest') {
      const byType = (['product', 'experience', 'concept'] as CardType[])
        .map((ty) => ({ ty, st: aggregate(t.evidence.filter((e) => cards.get(e.id)!.type === ty).map((e) => e.score), s.k) }))
        .filter((x) => x.st.n > 0);
      const formats = byType.filter((x) => (pos ? x.st.mean > model.intercept : x.st.mean < model.intercept)).map((x) => TYPE_RU[x.ty].toLowerCase());
      patterns.push(mk({
        id: `interest-${t.slug}`, kind: pos ? 'interest' : 'negative',
        title: pos ? `Интерес к теме «${t.name}»` : `Тема «${t.name}» не откликается`,
        interpretation: pos
          ? `Карточки на эту тему оцениваются выше прочих на ${interval} при прочих равных${formats.length > 1 ? `, причём в разных форматах: ${formats.join(', ')}` : ''}. Это интерес, а не любовь к конкретному предмету: подарком может стать что угодно на эту тему.`
          : `Карточки на эту тему оцениваются ниже прочих на ${interval}, независимо от формата.`,
        status: statusOf(t.effect, t.stat.n), tagIds: [t.id], categoryIds: cats, evidence: support, stat: t.stat, effect: t.effect,
      }));
      continue;
    }
    const crossCat = pos && cats.length >= s.minPatternCategories;
    patterns.push(mk({
      id: `${pos ? 'driver' : 'neg'}-${t.slug}`,
      kind: pos ? (crossCat ? 'cross-category' : 'driver') : 'negative',
      title: pos
        ? crossCat ? `«${t.name}» нравится в ${cats.length} разных категориях` : `«${t.name}» повышает симпатию`
        : `«${t.name}» отталкивает`,
      interpretation: pos
        ? `Сам по себе признак добавляет ${interval} к реакции, если сравнивать с похожими карточками без него.${crossCat ? ' Эффект виден в несвязанных категориях, то есть это черта вкуса, а не любовь к одному типу вещей.' : ''}`
        : `Признак снижает реакцию на ${interval} при прочих равных${cats.length >= 2 ? ` в ${cats.length} категориях` : ''}. Подарки с ним лучше обходить.`,
      status: statusOf(t.effect, t.stat.n), tagIds: [t.id], categoryIds: cats, evidence: support, stat: t.stat, effect: t.effect,
    }));
  }

  const confounded = tags.filter((t) => t.confound)
    .sort((x, y) => Math.abs(y.stat.mean - model.intercept) - Math.abs(x.stat.mean - model.intercept)).slice(0, 4);
  for (const t of confounded) {
    patterns.push(mk({
      id: `clar-${t.slug}`, kind: 'clarification', title: `Уточнение: дело не в «${t.name}»`,
      interpretation: t.confound ?? "", status: 'measured', tagIds: [t.id], categoryIds: [], evidence: t.evidence, stat: t.stat, effect: t.effect,
    }));
  }

  for (const cb of combos.filter((x) => x.synergy).slice(0, 6)) {
    const cats = [...new Set(cb.evidence.map((e) => cards.get(e.id)!.categoryId))];
    patterns.push(mk({
      id: `combo-${cb.tagIds.join('-')}`, kind: 'combination',
      title: `Сочетание «${cb.names[0]}» + «${cb.names[1]}»`,
      interpretation: `Вместе эти признаки работают сильнее, чем по отдельности: реакция на ${pts(cb.residual)} балла выше, чем предсказывает сумма их эффектов.`,
      status: cb.residual >= 2.5 * cb.residualSe && cb.stat.n >= 6 ? 'measured' : 'hypothesis',
      tagIds: cb.tagIds, categoryIds: cats, evidence: cb.evidence, stat: cb.stat, effect: null,
    }));
  }

  const rankedTypes = types.filter((t) => t.stat.n >= 6).sort((a, b) => b.effect.beta - a.effect.beta);
  if (rankedTypes.length >= 2) {
    const top = rankedTypes[0], low = rankedTypes[rankedTypes.length - 1];
    const diff = top.effect.beta - low.effect.beta;
    const se = Math.sqrt(top.effect.se ** 2 + low.effect.se ** 2);
    if (diff >= 0.5 && diff / (se || 1) >= 1.5) {
      patterns.push(mk({
        id: `format-${top.type}`, kind: 'format',
        title: `${TYPE_RU[top.type]} откликаются сильнее, чем ${TYPE_RU[low.type].toLowerCase()}`,
        interpretation: `При одинаковых темах и стиле формат «${TYPE_RU[top.type].toLowerCase()}» получает реакцию на ${pts(diff)} балла выше. Это про форму подарка, а не про содержание.`,
        status: diff / (se || 1) >= 2.5 ? 'measured' : 'hypothesis', tagIds: [], categoryIds: [], evidence: [], stat: top.stat, effect: top.effect,
      }));
    }
  }
  const order: PatternKind[] = ['interest', 'cross-category', 'driver', 'combination', 'format', 'clarification', 'negative'];
  patterns.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)
    || Number(a.status === 'hypothesis') - Number(b.status === 'hypothesis') || Math.abs(b.effect?.beta ?? 0) - Math.abs(a.effect?.beta ?? 0));

  // ── Open questions: where the next answers would teach us most ──
  const openQuestions: OpenQuestion[] = [];
  for (const t of tags) {
    if (t.effect.cls !== 'unclear') continue;
    const why = t.stat.n < s.minTagObs ? 'мало ответов' : Math.abs(t.effect.beta) >= 0.25 ? 'есть сигнал, но разброс велик' : 'противоречивые ответы';
    openQuestions.push({ label: t.name, group: t.dimension, n: t.stat.n, se: t.effect.se, why });
  }
  // Real signals that just need confirmation first, then contradictory ones, then untouched ones.
  const rank = (q: OpenQuestion) => (q.why === 'есть сигнал, но разброс велик' ? 0 : q.why === 'противоречивые ответы' ? 1 : 2);
  openQuestions.sort((a, b) => rank(a) - rank(b) || b.n - a.n);

  // ── Negative preferences ──
  const catRes = new Map(categories.map((c) => [c.id, c]));
  const reasonCounts = new Map<string, number>();
  const rejections: Rejection[] = [];
  for (const r of responses) {
    if (r.score >= 0 && r.reasonCode !== 'already-have') continue;
    const c = cards.get(r.cardId)!;
    if (r.reasonCode) reasonCounts.set(r.reasonCode, (reasonCounts.get(r.reasonCode) ?? 0) + 1);
    const cat = catRes.get(c.categoryId)!;
    const negTags = [...c.tagIds, ...c.inferredTagIds].filter((id) => isNegative(tagRes.get(id)?.effect.cls ?? 'unclear'));
    let kind: RejectionKind;
    let explanation: string;
    if (r.reasonCode === 'already-have') {
      kind = 'already-have';
      explanation = 'Не антипатия: такое уже есть. В статистику вкуса не входит, но как подарок не подойдёт.';
    } else if (r.reasonCode === 'not-my-topic' || isNegative(cat.effect.cls)) {
      kind = 'category';
      explanation = `Не близка сама тема: «${cat.name}» в целом ${pts(cat.effect.beta)} балла.`;
    } else if (['dislike-look', 'dislike-material', 'impractical'].includes(r.reasonCode ?? '') || negTags.length) {
      kind = 'attribute';
      const why = r.reasonCode === 'dislike-look' ? 'внешний вид' : r.reasonCode === 'dislike-material' ? 'материал' : r.reasonCode === 'impractical' ? 'польза' : '';
      explanation = `Отказ из-за исполнения${why ? ` (${why})` : ''}${negTags.length ? `: ${negTags.map((id) => `«${tagById.get(id)!.name}»`).join(', ')}` : ''}. Сам тип вещи при этом может нравиться.`;
    } else {
      kind = 'specific';
      explanation = 'Единичный отказ без устойчивой причины — выводов о категории или стиле делать не стоит.';
    }
    rejections.push({ card: ref(r, c), kind, explanation, tagIds: negTags });
  }
  const kindCounts = { category: 0, attribute: 0, specific: 0, 'already-have': 0 } as Record<RejectionKind, number>;
  for (const x of rejections) kindCounts[x.kind]++;
  const tagsByDimension = {} as Record<Dimension, TagResult[]>;
  for (const t of tags) if (isNegative(t.effect.cls)) (tagsByDimension[t.dimension] ??= []).push(t);
  for (const k of Object.keys(tagsByDimension) as Dimension[]) tagsByDimension[k].sort((a, b) => a.effect.beta - b.effect.beta);

  const budget = analyzeBudget(input, prefResponses, cards, s);
  const comparisons = analyzeComparisons(input, cards, tagById);

  const cardSignalsMap: Record<number, CardSignals> = {};
  for (const c of input.cards) cardSignalsMap[c.id] = cardSignals(c, respByCard.get(c.id));
  const wishlist = buildWishlist(responses, cards, catRes, cardSignalsMap);

  const activeCards = input.cards.filter((c) => c.active).length || 1;
  const catsExplored = categories.filter((c) => c.stat.n >= 3).length;
  const tagsExplored = tags.filter((t) => t.effect.cls !== 'unclear').length;
  const coverage = {
    cards: round(responses.length / activeCards, 3),
    categories: round(catsExplored / (input.categories.length || 1), 3),
    tags: round(tagsExplored / (input.tags.length || 1), 3),
    overall: 0,
  };
  coverage.overall = round((coverage.categories + coverage.tags + Math.min(1, responses.length / s.targetAnswers)) / 3, 3);

  const all = aggregate(responses.map((r) => r.score), s.k);
  const analysis: Analysis = {
    overview: {
      viewed: viewed ?? responses.length, responses: all.n, positive: all.pos, negative: all.neg, neutral: all.neu, love: all.love,
      categoriesAnalyzed: catsExplored, patterns: patterns.length, coverage,
    },
    model: {
      n: model.n, excluded: model.excluded, scoped: model.rows.filter((r) => r.scoped).length,
      baseline: round(model.intercept, 2), baselineIndex, sigma: round(sigma, 2), r2: round(model.r2, 2),
    },
    categories, types, tags, combos, families, patterns, openQuestions,
    negatives: {
      categories: categories.filter((c) => c.stat.n > 0 && (c.stat.index < 0 || isNegative(c.effect.cls))).sort((a, b) => a.effect.beta - b.effect.beta),
      tagsByDimension,
      reasons: [...reasonCounts].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count),
      rejections, kindCounts,
    },
    budget, comparisons, cardSignals: cardSignalsMap, wishlist,
  };
  Object.defineProperty(analysis, 'fitted', { value: model, enumerable: false });
  return analysis;
}

function analyzeBudget(input: EngineInput, responses: EResponse[], cards: Map<number, ECard>, s: EngineSettings): BudgetAnalysis {
  const comfort = new Map(input.budgetAnswers.map((b) => [b.budgetId, b.comfort]));
  const inBand = (mid: number, b: EngineInput['budgets'][number]) => mid >= b.min && (b.max == null || mid < b.max);
  const bands = input.budgets.map((b) => ({
    id: b.id, label: b.label,
    stat: aggregate(responses.filter((r) => inBand(cardMidpoint(cards.get(r.cardId)!), b)).map((r) => r.score), s.k),
    comfort: comfort.get(b.id) ?? null,
  }));

  let correlation: number | null = null;
  if (responses.length >= 8) {
    const xs = responses.map((r) => Math.log(1 + cardMidpoint(cards.get(r.cardId)!)));
    const ys = responses.map((r) => r.score);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < xs.length; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      dx += (xs[i] - mx) ** 2;
      dy += (ys[i] - my) ** 2;
    }
    correlation = dx && dy ? round(num / Math.sqrt(dx * dy), 3) : 0;
  }
  const tooExpensive = responses.filter((r) => r.reasonCode === 'too-expensive').length;
  const expensiveLiked = responses.filter((r) => r.score > 0 && cardMidpoint(cards.get(r.cardId)!) >= 200).length;

  let interpretation: string;
  if (correlation == null) interpretation = 'Недостаточно ответов, чтобы судить о связи цены и симпатии.';
  else if (Math.abs(correlation) < 0.15)
    interpretation = 'Симпатия почти не зависит от цены: дорогие и недорогие вещи нравятся примерно одинаково. Положительная реакция на дорогой предмет не означает ожидания дорогого подарка.';
  else if (correlation > 0)
    interpretation = 'Более дорогие карточки получают немного лучшие реакции. Скорее всего, это связано с качеством и дизайном, а не с ожиданием дорогого подарка.';
  else interpretation = 'Более дорогие карточки получают реакции хуже — есть признаки чувствительности к цене.';
  if (tooExpensive >= 2) interpretation += ` Причину «слишком дорого» указали ${tooExpensive} раз(а).`;
  return { bands, correlation, tooExpensive, expensiveLiked, interpretation };
}

function analyzeComparisons(input: EngineInput, cards: Map<number, ECard>, tagById: Map<number, { name: string }>): ComparisonAnalysis {
  const tagW = new Map<number, { wins: number; losses: number }>();
  const typeW = new Map<CardType, { wins: number; losses: number }>();
  const bump = <K,>(m: Map<K, { wins: number; losses: number }>, k: K, win: boolean) => {
    const e = m.get(k) ?? { wins: 0, losses: 0 };
    if (win) e.wins++;
    else e.losses++;
    m.set(k, e);
  };
  let decided = 0;
  const items: ComparisonAnalysis['items'] = [];
  for (const cmp of input.comparisons) {
    const l = cards.get(cmp.leftId), r = cards.get(cmp.rightId);
    if (!l || !r) continue;
    const chosen = cmp.chosenId == null ? null : cards.get(cmp.chosenId) ?? null;
    items.push({ left: l.title, right: r.title, chosen: chosen?.title ?? null, dimension: cmp.dimension });
    if (!chosen) continue;
    decided++;
    const loser = chosen.id === l.id ? r : l;
    for (const t of chosen.tagIds) if (!loser.tagIds.includes(t)) bump(tagW, t, true);
    for (const t of loser.tagIds) if (!chosen.tagIds.includes(t)) bump(tagW, t, false);
    if (chosen.type !== loser.type) {
      bump(typeW, chosen.type, true);
      bump(typeW, loser.type, false);
    }
  }
  return {
    total: input.comparisons.length, decided,
    tags: [...tagW].map(([id, e]) => ({ id, name: tagById.get(id)?.name ?? '?', ...e, net: e.wins - e.losses }))
      .sort((a, b) => b.net - a.net || b.wins - a.wins),
    types: [...typeW].map(([type, e]) => ({ type, ...e })),
    items,
  };
}

function buildWishlist(
  responses: EResponse[], cards: Map<number, ECard>, catRes: Map<number, CategoryResult>, signals: Record<number, CardSignals>,
): Wishlist {
  const w: Wishlist = { favorites: [], strong: [], ideas: [], surprises: [] };
  for (const r of responses) {
    if (r.score <= 0 || r.reasonCode === 'already-have') continue;
    const c = cards.get(r.cardId)!;
    const cat = catRes.get(c.categoryId)!;
    const item = (why: string): WishItem => ({ card: ref(r, c), categoryName: cat.name, why });
    const sig = signals[c.id];
    const desire = r.reasonCode != null && DESIRE_REASONS.has(r.reasonCode);
    if (cat.stat.n >= 4 && (isNegative(cat.effect.cls) || cat.stat.index < 20)) {
      w.surprises.push(item(`Понравилось, хотя категория «${cat.name}» в целом оценивается сдержанно.`));
    } else if (r.reaction === 'love' && (desire || sig.giftSuitability >= 0.75)) {
      w.favorites.push(item(desire ? 'Максимальная реакция и явное желание иметь.' : 'Максимальная реакция; хорошо подходит как подарок.'));
    } else if (r.reaction === 'love' || desire) {
      w.strong.push(item(r.reaction === 'love' ? 'Максимальная реакция.' : 'Нравится, и указано желание иметь.'));
    } else {
      w.ideas.push(item(r.reasonCode === 'love-look' ? 'Нравится внешне.' : 'Положительная реакция.'));
    }
  }
  for (const k of Object.keys(w) as (keyof Wishlist)[]) w[k].sort((a, b) => b.card.score - a.card.score);
  return w;
}
