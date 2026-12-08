import { describe, expect, it } from 'vitest';
import {
  aggregate, analyze, confidence, confidenceLabel, DEFAULT_SETTINGS, fitModel, nextStep, recommend, shouldAskReason, toIndex,
  REACTION_SCORE, type ECard, type EngineInput, type Reaction,
} from './index';

const S = DEFAULT_SETTINGS;

// Fixture: 4 categories, tags 1..7.
const TAGS = [
  [1, 'minimalist', 'aesthetic'], [2, 'gold', 'material'], [3, 'bright', 'color'],
  [4, 'customizable', 'functional'], [5, 'cozy', 'lifestyle'], [6, 'silver', 'material'], [7, 'i-art', 'interest'],
] as const;

function card(id: number, categoryId: number, tagIds: number[], extra: Partial<ECard> = {}): ECard {
  return {
    id, title: `Card ${id}`, type: 'product', categoryId, categoryIds: [categoryId], subcategoryId: categoryId * 10 + (id % 3),
    family: null, tagIds, inferredTagIds: [], priceMin: 20, priceMax: 60, gift: 4, practicality: 3, occasions: { 1: 1 }, active: true, ...extra,
  };
}

function input(cards: ECard[], answers: [number, Reaction, string?][] = []): EngineInput {
  return {
    categories: [1, 2, 3, 4].map((id) => ({ id, slug: `c${id}`, name: `Cat ${id}`, icon: '*' })),
    subcategories: [1, 2, 3, 4].flatMap((c) => [0, 1, 2].map((k) => ({ id: c * 10 + k, categoryId: c, name: `Sub ${c}.${k}` }))),
    tags: TAGS.map(([id, slug, dimension]) => ({ id, slug, name: slug, dimension })),
    occasions: [{ id: 1, slug: 'birthday', name: 'ДР' }],
    budgets: [{ id: 1, slug: 'lo', label: 'lo', min: 0, max: 50 }, { id: 2, slug: 'hi', label: 'hi', min: 50, max: null }],
    cards,
    responses: answers.map(([cardId, reaction, reasonCode], i) => ({
      cardId, reaction, score: REACTION_SCORE[reaction], reasonCode: reasonCode ?? null, at: `2026-01-01T00:00:${String(i).padStart(2, '0')}`,
    })),
    comparisons: [], budgetAnswers: [], budget: { min: null, max: null },
  };
}
const A = (ids: number[], r: Reaction): [number, Reaction][] => ids.map((i) => [i, r]);

describe('statistics', () => {
  it('computes category affinity as the mean score', () => {
    const st = aggregate([2, 3, -2, 0], 8);
    expect(st.mean).toBe(0.75);
    expect([st.pos, st.neu, st.neg, st.love]).toEqual([2, 1, 1, 1]);
  });

  it('confidence is n/(n+k) and independent of preference strength', () => {
    expect(confidence(8, 8)).toBe(0.5);
    expect(aggregate([3, 3], 8).confidence).toBe(aggregate([-2, -2], 8).confidence);
    expect(confidenceLabel(0.1)).toBe('very-low');
    expect(confidenceLabel(0.8)).toBe('very-high');
  });

  it('normalises the asymmetric scale with neutral at 0', () => {
    expect([toIndex(3), toIndex(-2), toIndex(0)]).toEqual([100, -100, 0]);
  });
});

describe('preference model', () => {
  it('separates an attribute from the category it usually appears in (confound)', () => {
    // Gold appears mostly in category 1. Category 1 is loved regardless of material; gold elsewhere is neutral.
    const cards = [
      ...[1, 2, 3, 4, 5, 6].map((i) => card(i, 1, [2])), // cat1 + gold
      ...[7, 8, 9, 10].map((i) => card(i, 1, [6])), // cat1 + silver
      ...[11, 12].map((i) => card(i, 2 + (i % 3), [2])), // gold elsewhere
      ...[13, 14, 15, 16, 17, 18, 19, 20].map((i) => card(i, 2 + (i % 3), [5])), // filler elsewhere
    ];
    const inp = input(cards, [...A([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'love'), ...A([11, 12, 13, 14, 15, 16, 17, 18, 19, 20], 'neutral')]);
    const a = analyze(inp, S);
    const gold = a.tags.find((t) => t.slug === 'gold')!;
    const cat1 = a.categories.find((c) => c.id === 1)!;
    expect(gold.stat.mean).toBeGreaterThan(1.5); // naive average says "gold is loved"
    expect(Math.abs(gold.effect.beta)).toBeLessThan(0.6); // model says gold itself barely matters
    expect(cat1.effect.beta).toBeGreaterThan(0.9);
    expect(gold.confound).toMatch(/Cat 1/);
    expect(a.patterns.some((p) => p.kind === 'clarification' && p.tagIds.includes(gold.id))).toBe(true);
    expect(a.patterns.some((p) => p.id === 'driver-gold' || p.id === 'cross-gold')).toBe(false);
  });

  it('never claims an effect from one or two observations', () => {
    const a = analyze(input([card(1, 1, [1]), card(2, 2, [1])], A([1, 2], 'love')), S);
    const t = a.tags.find((x) => x.slug === 'minimalist')!;
    expect(t.cls).toBe('insufficient');
    expect(t.effect.cls === 'driver+').toBe(false);
  });

  it('detects a cross-category driver against a mixed baseline', () => {
    const cards = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => card(i, (i % 4) + 1, [1])),
      ...[9, 10, 11, 12, 13, 14, 15, 16].map((i) => card(i, (i % 4) + 1, [5])),
    ];
    const a = analyze(input(cards, [...A([1, 2, 3, 4, 5, 6, 7, 8], 'love'), ...A([9, 10, 11, 12, 13, 14, 15, 16], 'neutral')]), S);
    const p = a.patterns.find((x) => x.id === 'driver-minimalist')!;
    expect(p.kind).toBe('cross-category');
    expect(p.categoryIds).toHaveLength(4);
    expect(p.effect!.beta).toBeGreaterThan(1);
  });

  it('does not report a pattern that merely matches a generally positive baseline', () => {
    const cards = [card(1, 1, [1, 5]), card(2, 2, [1, 5]), card(3, 3, [1, 5]), card(4, 4, [1, 5])];
    const a = analyze(input(cards, A([1, 2, 3, 4], 'like')), S);
    expect(a.patterns.filter((p) => p.kind === 'cross-category' || p.kind === 'driver')).toHaveLength(0);
  });

  it('a "material" reason blames only the material, not the category', () => {
    const cards = [card(1, 1, [2]), card(2, 1, [6]), card(3, 1, [6]), card(4, 2, [5])];
    const scoped = fitModel(input(cards, [[1, 'dislike', 'dislike-material'], ...A([2, 3], 'like'), [4, 'neutral']]), S);
    const plain = fitModel(input(cards, [[1, 'dislike'], ...A([2, 3], 'like'), [4, 'neutral']]), S);
    expect(scoped.effects.get('cat:1')!.beta).toBeGreaterThan(plain.effects.get('cat:1')!.beta);
    expect(scoped.effects.get('tag:2')!.beta).toBeLessThan(0);
  });

  it('"already have it" is excluded from preference statistics', () => {
    const cards = [card(1, 1, [1]), card(2, 2, [1])];
    const a = analyze(input(cards, [[1, 'dislike', 'already-have'], [2, 'like']]), S);
    expect(a.model.excluded).toBe(1);
    expect(a.categories.find((c) => c.id === 1)!.stat.n).toBe(0);
    expect(a.negatives.rejections[0].kind).toBe('already-have');
  });

  it('detects combination synergy as a residual over the additive model', () => {
    const cards = [
      ...[1, 2, 3, 4, 5].map((i) => card(i, (i % 4) + 1, [1, 4])),
      ...[6, 7, 8, 9, 10].map((i) => card(i, (i % 4) + 1, [1])),
      ...[11, 12, 13, 14, 15].map((i) => card(i, (i % 4) + 1, [4])),
    ];
    const ans = [...A([1, 2, 3, 4, 5], 'love'), ...A([6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 'neutral')];
    const a = analyze(input(cards, ans), S);
    const combo = a.combos.find((c) => c.tagIds.join() === '1,4')!;
    expect(combo.synergy).toBe(true);
    expect(a.patterns.some((p) => p.kind === 'combination')).toBe(true);
    expect(analyze(input(cards, ans.slice(0, 3)), S).combos.find((c) => c.tagIds.join() === '1,4')).toBeUndefined();
  });

  it('interest tags produce interest patterns across formats', () => {
    const cards = [
      ...[1, 2, 3].map((i) => card(i, (i % 4) + 1, [7])),
      ...[4, 5, 6].map((i) => card(i, (i % 4) + 1, [7], { type: 'experience' })),
      ...[7, 8, 9, 10, 11, 12].map((i) => card(i, (i % 4) + 1, [5])),
    ];
    const a = analyze(input(cards, [...A([1, 2, 3, 4, 5, 6], 'love'), ...A([7, 8, 9, 10, 11, 12], 'neutral')]), S);
    const p = a.patterns.find((x) => x.id === 'interest-i-art')!;
    expect(p.kind).toBe('interest');
    expect(p.interpretation).toMatch(/впечатления/);
  });

  it('family contrasts show which execution wins', () => {
    const cards = [
      card(1, 1, [2, 1], { family: 'necklace', title: 'Gold' }),
      card(2, 1, [6, 1], { family: 'necklace', title: 'Silver' }),
      card(3, 1, [3], { family: 'necklace', title: 'Bright' }),
    ];
    const a = analyze(input(cards, [[1, 'love'], [2, 'neutral'], [3, 'dislike']]), S);
    expect(a.families[0].spread).toBe(5);
    expect(a.families[0].members[0].card.title).toBe('Gold');
    expect(a.families[0].members[0].distinct).toContain('gold');
  });
});

describe('negative analysis', () => {
  it('distinguishes category, attribute and isolated rejections', () => {
    const cards = [
      card(1, 1, [3]), card(2, 2, [3]), card(3, 3, [3]), card(4, 4, [3]), card(5, 2, [3]),
      card(6, 4, [5]), card(7, 2, [5]), card(8, 3, [5]), card(9, 1, [5]), card(10, 3, [5]),
      ...[11, 12, 13, 14, 15, 16].map((i) => card(i, (i % 4) + 1, [1])),
    ];
    const a = analyze(input(cards, [
      ...A([1, 2, 3, 4, 5], 'dislike'), [6, 'dislike', 'not-my-topic'], ...A([7, 8, 9], 'love'), [10, 'dislike'],
      ...A([11, 12, 13, 14, 15, 16], 'like'),
    ]), S);
    const kind = (id: number) => a.negatives.rejections.find((r) => r.card.id === id)!.kind;
    expect(kind(3)).toBe('attribute'); // bright disliked everywhere
    expect(kind(6)).toBe('category');
    expect(kind(10)).toBe('specific'); // one cozy dislike, cozy otherwise loved
    expect(a.negatives.tagsByDimension.color?.[0].slug).toBe('bright');
  });
});

describe('adaptive selection', () => {
  const many = Array.from({ length: 48 }, (_, i) => card(i + 1, (i % 4) + 1, [(i % 6) + 1, ((i + 2) % 6) + 1]));

  it('stage 1 covers all categories evenly', () => {
    const inp = input(many);
    const seen = new Map<number, number>();
    for (let i = 0; i < 12; i++) {
      const step = nextStep(inp, analyze(inp, S), S, { seed: 1 });
      if (step.kind !== 'card') throw new Error('expected card');
      expect(step.stage).toBe(1);
      const c = many.find((x) => x.id === step.cardId)!;
      seen.set(c.categoryId, (seen.get(c.categoryId) ?? 0) + 1);
      inp.responses.push({ cardId: c.id, reaction: 'neutral', score: 0, reasonCode: null, at: `t${String(i).padStart(3, '0')}` });
    }
    expect([...seen.values()]).toEqual([3, 3, 3, 3]);
  });

  it('never shows the same family twice in a row', () => {
    const fam = Array.from({ length: 24 }, (_, i) => card(i + 1, (i % 4) + 1, [(i % 6) + 1], { family: `f${i % 4}`, subcategoryId: null }));
    const s = { ...S, stage1Size: 2 };
    const inp = input(fam);
    let prev: string | null = null;
    for (let i = 0; i < 12; i++) {
      const step = nextStep(inp, analyze(inp, s), s, { seed: 5 });
      if (step.kind !== 'card') continue;
      const c = fam.find((x) => x.id === step.cardId)!;
      expect(c.family).not.toBe(prev);
      prev = c.family;
      inp.responses.push({ cardId: c.id, reaction: i % 2 ? 'like' : 'neutral', score: i % 2 ? 2 : 0, reasonCode: null, at: `t${String(i).padStart(3, '0')}` });
    }
  });

  it('is deterministic for the same input and seed', () => {
    const inp = input(many, [[1, 'love'], [2, 'like']]);
    const a = analyze(inp, S);
    expect(nextStep(inp, a, S, { seed: 42 })).toEqual(nextStep(inp, a, S, { seed: 42 }));
  });

  it('offers a comparison after stage 1 and stops at the target', () => {
    const s = { ...S, stage1Size: 4, comparisonEvery: 2, targetAnswers: 10 };
    const ans = many.slice(0, 6).map((c) => [c.id, 'like'] as [number, Reaction]);
    const inp = input(many.map((c, i) => ({ ...c, type: i % 2 ? 'experience' as const : 'product' as const })), ans);
    expect(nextStep(inp, analyze(inp, s), s, { seed: 3 }).kind).toBe('compare');
    const done = input(many, many.slice(0, 10).map((c) => [c.id, 'like'] as [number, Reaction]));
    expect(nextStep(done, analyze(done, s), s, { seed: 3 }).kind).toBe('done');
    expect(nextStep(done, analyze(done, s), s, { seed: 3, keepGoing: true }).kind).not.toBe('done');
  });

  it('prefers a within-family comparison between two equally liked variants', () => {
    const s = { ...S, stage1Size: 4, comparisonEvery: 2, targetAnswers: 50 };
    const cards = [...many, card(100, 1, [2], { family: 'ring' }), card(101, 1, [6], { family: 'ring' })];
    const inp = input(cards, [...A([1, 2, 3, 4], 'neutral'), ...A([100, 101], 'love')]);
    const step = nextStep(inp, analyze(inp, s), s, { seed: 1 });
    expect(step.kind).toBe('compare');
    if (step.kind === 'compare') expect(step.dimension).toBe('family:ring');
  });

  it('asks "why?" sparsely and not at the start', () => {
    const inp = input(many, A([1, 2], 'like'));
    expect(shouldAskReason(inp, analyze(inp, S), S, 2, 'like')).toBe(false); // too early
    const later = input(many, [...A([1, 2, 3, 4, 5, 6, 7, 8], 'like'), [9, 'neutral']]);
    expect(shouldAskReason(later, analyze(later, S), S, 9, 'neutral')).toBe(false);
    const dis = input(many, [...A([1, 2, 3, 4, 5, 6, 7, 8], 'like'), [9, 'dislike']]);
    expect(shouldAskReason(dis, analyze(dis, S), S, 9, 'dislike')).toBe(true);
  });
});

describe('recommendations', () => {
  const cards = [
    ...[1, 2, 3, 4, 5, 6].map((i) => card(i, (i % 4) + 1, [1, 2])),
    ...[7, 8, 9, 10, 11].map((i) => card(i, (i % 4) + 1, [3])),
    card(20, 1, [1, 2]), card(21, 2, [3]),
  ];
  const ans = [...A([1, 2, 3, 4, 5, 6], 'love'), ...A([7, 8, 9, 10, 11], 'dislike')];
  const inp = input(cards, ans);
  const rec = recommend(inp, analyze(inp, S), S);

  it('never recommends disliked cards and penalises disliked attributes', () => {
    expect(rec.items.some((r) => r.cardId === 7)).toBe(false);
    const good = rec.items.find((r) => r.cardId === 20)!;
    const bad = rec.items.find((r) => r.cardId === 21)!;
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.predicted).toBeGreaterThan(1);
    expect(bad.penalties.length).toBeGreaterThan(0);
  });

  it('explains every recommendation by the features that drive it', () => {
    for (const r of rec.items) expect(r.explanation.length).toBeGreaterThan(0);
    expect(rec.items.find((r) => r.cardId === 20)!.drivers.map((d) => d.label).join()).toMatch(/minimalist|gold/);
  });

  it('respects budget as a separate dimension', () => {
    const pricey = input([...cards, card(30, 1, [1, 2], { priceMin: 400, priceMax: 600 })], ans);
    pricey.budget = { min: 0, max: 100 };
    const p = recommend(pricey, analyze(pricey, S), S).items.find((x) => x.cardId === 30)!;
    expect(p.budgetFit).toBe(0);
    expect(p.expectedIndex).toBeGreaterThan(0); // preference itself is not distorted by budget
  });
});
