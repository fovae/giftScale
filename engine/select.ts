import type { Analysis } from './analyze';
import { fitModel, varianceReduction, type PreferenceModel } from './model';
import type { EngineSettings } from './settings';
import { rng } from './stats';
import type { ECard, EngineInput, Reaction } from './types';

export type Stage = 1 | 3 | 4 | 5;
export type Bucket = 'balanced' | 'promising' | 'underexplored' | 'validation';

export type NextStep =
  | { kind: 'card'; cardId: number; stage: Stage; bucket: Bucket; why: string }
  | { kind: 'compare'; leftId: number; rightId: number; dimension: string; stage: Stage }
  | { kind: 'done'; stage: 5 };

interface Side { tag?: string; type?: ECard['type'] }
export const COMPARISON_DIMENSIONS: { id: string; a: Side; b: Side }[] = [
  { id: 'experience-vs-product', a: { type: 'experience' }, b: { type: 'product' } },
  { id: 'practical-vs-sentimental', a: { tag: 'practical' }, b: { tag: 'sentimental' } },
  { id: 'gold-vs-silver', a: { tag: 'gold' }, b: { tag: 'silver' } },
  { id: 'cozy-vs-adventurous', a: { tag: 'cozy' }, b: { tag: 'adventurous' } },
  { id: 'minimalist-vs-playful', a: { tag: 'minimalist' }, b: { tag: 'playful' } },
  { id: 'luxury-vs-personal', a: { tag: 'luxury' }, b: { tag: 'personal' } },
  { id: 'classic-vs-modern', a: { tag: 'classic' }, b: { tag: 'modern' } },
  { id: 'relaxing-vs-active', a: { tag: 'relaxing' }, b: { tag: 'active' } },
];

export function stageFor(answered: number, s: EngineSettings): Stage {
  if (answered < s.stage1Size) return 1;
  if (answered >= s.targetAnswers) return 5;
  return 3;
}

const model = (input: EngineInput, analysis: Analysis, s: EngineSettings): PreferenceModel => analysis.fitted ?? fitModel(input, s);

/**
 * Pick the next thing to show. Deterministic for a given input and seed.
 * `keepGoing` lets the recipient continue past the target answer count.
 */
export function nextStep(
  input: EngineInput, analysis: Analysis, s: EngineSettings,
  opts: { seed: number; keepGoing?: boolean },
): NextStep {
  const answered = new Set(input.responses.map((r) => r.cardId));
  const n = answered.size;
  const rand = rng(opts.seed * 7919 + n * 31 + input.comparisons.length);
  const pool = input.cards.filter((c) => c.active && !answered.has(c.id));
  let stage = stageFor(n, s);
  if (stage === 5 && !opts.keepGoing) return { kind: 'done', stage: 5 };
  if (!pool.length) return { kind: 'done', stage: 5 };

  // Periodic pairwise comparison after Stage 1.
  if (stage !== 1 && s.comparisonEvery > 0) {
    const due = Math.floor((n - s.stage1Size) / s.comparisonEvery);
    if (due > input.comparisons.length) {
      const cmp = pickComparison(input, rand);
      if (cmp) return { ...cmp, kind: 'compare', stage };
    }
  }

  // Variety: never the same family or subcategory as one of the last three cards.
  const byId = new Map(input.cards.map((c) => [c.id, c]));
  const recent = [...input.responses].sort((a, b) => a.at.localeCompare(b.at)).slice(-3)
    .map((r) => byId.get(r.cardId)).filter((c): c is ECard => !!c);
  const varied = pool.filter((c) => !recent.some((r) =>
    (r.family && r.family === c.family) || (r.subcategoryId != null && r.subcategoryId === c.subcategoryId)));
  const candidates = varied.length ? varied : pool;

  if (stage === 1) return { kind: 'card', ...pickBalanced(input, candidates, rand), stage: 1, bucket: 'balanced' };

  const m = model(input, analysis, s);
  const d = s.distribution;
  const total = d.promising + d.underexplored + d.validation || 1;
  const roll = rand() * total;
  let bucket: Bucket = roll < d.promising ? 'promising' : roll < d.promising + d.underexplored ? 'underexplored' : 'validation';

  let pick: { cardId: number; why: string } | null = null;
  if (bucket === 'validation') pick = pickValidation(m, analysis, candidates, rand);
  if (!pick && bucket === 'promising') pick = pickPromising(m, candidates, rand);
  if (!pick) {
    bucket = 'underexplored';
    pick = pickUnderexplored(m, candidates, rand);
  }
  if (bucket === 'validation') stage = 4;
  return { kind: 'card', ...pick, stage, bucket };
}

function topRandom<T>(scored: { item: T; score: number }[], rand: () => number, k = 4): T {
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, Math.min(k, scored.length));
  return top[Math.floor(rand() * top.length)].item;
}

/** Stage 1: spread over categories, formats and every tag dimension so the model starts well-conditioned. */
function pickBalanced(input: EngineInput, pool: ECard[], rand: () => number) {
  const byId = new Map(input.cards.map((c) => [c.id, c]));
  const catSeen = new Map<number, number>();
  const typeSeen = new Map<string, number>();
  const tagSeen = new Map<number, number>();
  for (const r of input.responses) {
    const c = byId.get(r.cardId);
    if (!c) continue;
    catSeen.set(c.categoryId, (catSeen.get(c.categoryId) ?? 0) + 1);
    typeSeen.set(c.type, (typeSeen.get(c.type) ?? 0) + 1);
    for (const t of c.tagIds) tagSeen.set(t, (tagSeen.get(t) ?? 0) + 1);
  }
  const card = topRandom(pool.map((c) => ({
    item: c,
    score: -3 * (catSeen.get(c.categoryId) ?? 0) - 0.3 * (typeSeen.get(c.type) ?? 0)
      // New tags are worth more than repeats: 1/(1+seen) per tag.
      + c.tagIds.reduce((a, t) => a + 1 / (1 + (tagSeen.get(t) ?? 0)), 0) * 0.6 + rand() * 0.5,
  })), rand, 3);
  return { cardId: card.id, why: 'Этап 1: широкий обзор категорий, форматов и стилей.' };
}

/** Upper confidence bound: likely-good cards, with a bonus for being uncertain about them. */
function pickPromising(m: PreferenceModel, pool: ECard[], rand: () => number) {
  const scored = pool.map((c) => { const p = m.predict(c); return { item: c, score: p.mean + 0.8 * p.sd, mean: p.mean }; });
  if (!scored.some((x) => x.mean > m.intercept)) return null;
  const card = topRandom(scored, rand);
  return { cardId: card.id, why: 'Вероятно понравится — уточняем, насколько сильно.' };
}

/** Largest predictive uncertainty: the cards we know least about. */
function pickUnderexplored(m: PreferenceModel, pool: ECard[], rand: () => number) {
  const card = topRandom(pool.map((c) => ({ item: c, score: m.predict(c).sd })), rand);
  return { cardId: card.id, why: 'Мало данных о таких карточках — исследуем.' };
}

/**
 * Test hypotheses: features with a probable but unconfirmed effect. Picks the card whose answer would shrink
 * their uncertainty most — which automatically favours cards that separate the feature from what it usually
 * travels with (e.g. gold outside jewellery).
 */
function pickValidation(m: PreferenceModel, analysis: Analysis, pool: ECard[], rand: () => number) {
  const hyp = [
    ...analysis.tags.filter((t) => t.effect.cls === 'lean+' || t.effect.cls === 'lean-' || (t.effect.cls === 'unclear' && Math.abs(t.effect.beta) >= 0.3))
      .map((t) => ({ key: `tag:${t.id}`, name: t.name })),
    ...analysis.categories.filter((c) => c.effect.cls === 'lean+' || c.effect.cls === 'lean-').map((c) => ({ key: `cat:${c.id}`, name: c.name })),
  ].map((h) => ({ ...h, i: m.index.get(h.key) })).filter((h): h is { key: string; name: string; i: number } => h.i != null);
  if (!hyp.length) return null;
  const scored = pool.map((c) => {
    const x = m.cardVector(c);
    let score = 0;
    let best = '';
    let bestGain = 0;
    for (const h of hyp) {
      const gain = varianceReduction(m, x, h.i) / Math.max(m.cov[h.i][h.i], 1e-9);
      score += gain;
      if (gain > bestGain) { bestGain = gain; best = h.name; }
    }
    return { item: { c, best }, score };
  }).filter((x) => x.score > 0.02);
  if (!scored.length) return null;
  const { c, best } = topRandom(scored, rand, 3);
  return { cardId: c.id, why: `Проверка гипотезы: действительно ли дело в «${best}».` };
}

/**
 * Comparisons. First choice: two variants of the same object that were rated equally well — the cleanest
 * way to learn which execution wins. Otherwise a fixed set of trade-off dimensions.
 */
function pickComparison(input: EngineInput, rand: () => number): { leftId: number; rightId: number; dimension: string } | null {
  const score = new Map(input.responses.map((r) => [r.cardId, r.score]));
  const usedPairs = new Set(input.comparisons.map((c) => [c.leftId, c.rightId].sort().join(':')));
  const usedDims = new Map<string, number>();
  for (const c of input.comparisons) if (c.dimension) usedDims.set(c.dimension, (usedDims.get(c.dimension) ?? 0) + 1);
  const active = input.cards.filter((c) => c.active);
  const flip = (a: number, b: number, dimension: string) => (rand() < 0.5 ? { leftId: a, rightId: b, dimension } : { leftId: b, rightId: a, dimension });

  const families = new Map<string, ECard[]>();
  for (const c of active) if (c.family && (score.get(c.id) ?? -1) > 0) families.set(c.family, [...(families.get(c.family) ?? []), c]);
  const famPairs: { a: ECard; b: ECard; w: number }[] = [];
  for (const [f, cs] of families) {
    if (usedDims.has(`family:${f}`)) continue;
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++)
        if (score.get(cs[i].id) === score.get(cs[j].id) && !usedPairs.has([cs[i].id, cs[j].id].sort().join(':')))
          famPairs.push({ a: cs[i], b: cs[j], w: score.get(cs[i].id)! + rand() });
  }
  if (famPairs.length) {
    const p = famPairs.sort((x, y) => y.w - x.w)[0];
    return flip(p.a.id, p.b.id, `family:${p.a.family}`);
  }

  const tagId = new Map(input.tags.map((t) => [t.slug, t.id]));
  const matches = (c: ECard, side: Side) => (side.type ? c.type === side.type : c.tagIds.includes(tagId.get(side.tag!) ?? -1));
  const order = [...COMPARISON_DIMENSIONS].map((d) => ({ d, u: (usedDims.get(d.id) ?? 0) + rand() * 0.5 })).sort((a, b) => a.u - b.u);
  for (const { d } of order) {
    if ((d.a.tag && !tagId.has(d.a.tag)) || (d.b.tag && !tagId.has(d.b.tag))) continue;
    // Prefer cards the recipient already liked: choosing between two likes is the most informative.
    const side = (s: Side, other: Side) => active
      .filter((c) => matches(c, s) && !matches(c, other) && (score.get(c.id) ?? 0) >= 0)
      .map((c) => ({ item: c, score: (score.get(c.id) ?? 0.5) + rand() }));
    const A = side(d.a, d.b), B = side(d.b, d.a);
    if (!A.length || !B.length) continue;
    for (let attempt = 0; attempt < 5; attempt++) {
      const l = topRandom([...A], rand, 5), r = topRandom([...B], rand, 5);
      if (!usedPairs.has([l.id, r.id].sort().join(':'))) return flip(l.id, r.id, d.id);
    }
  }
  return null;
}

/**
 * Should the optional "why?" chips appear after this answer? Asked sparsely, and only when the answer is
 * informative: a rejection (a reason tells which part was rejected), a strong "love", or a reaction the model
 * did not expect. Never in the first few answers.
 */
export function shouldAskReason(
  input: EngineInput, analysis: Analysis, s: EngineSettings, cardId: number, reaction: Reaction,
): boolean {
  const card = input.cards.find((c) => c.id === cardId);
  if (!card) return false;
  const ordered = [...input.responses].sort((a, b) => a.at.localeCompare(b.at));
  const others = ordered.filter((r) => r.cardId !== cardId);
  if (others.length < 4) return false;
  if (reaction === 'neutral') return false;
  let since = 0;
  for (let i = others.length - 1; i >= 0 && !others[i].reasonCode; i--) since++;
  const scoreOf: Record<Reaction, number> = { dislike: -2, neutral: 0, like: 2, love: 3 };
  // Predict from the answers given BEFORE this one, so the card's own answer does not explain itself.
  void analysis;
  const m = fitModel({ ...input, responses: others }, s);
  const surprise = Math.abs(scoreOf[reaction] - m.predict(card).mean);
  const informative = reaction === 'dislike' || reaction === 'love' || surprise >= 1.5;
  if (!informative) return false;
  // Hard cap: never two answers in a row with a reason, and otherwise about once per `reasonEvery` answers.
  // A very unexpected answer may jump the queue, but only after a pause.
  if (since < s.reasonEvery - 1) return false;
  return others.length % s.reasonEvery === 0 || (surprise >= 2.5 && since >= s.reasonEvery);
}
