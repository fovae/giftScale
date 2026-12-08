// Simulates recipients with known hidden tastes answering the real card set through the real selection loop,
// then checks how well the engine recovers the taste. Run: npx tsx server/cli/simulate.ts
import { analyze, DEFAULT_SETTINGS, nextStep, recommend, REACTION_SCORE, rng, type ECard, type EngineInput, type Reaction } from '../../engine';
import { SEED_CARDS } from '../seed/cards';
import { CATEGORIES, TAGS } from '../seed/taxonomy';

function baseInput(): EngineInput {
  const categories = CATEGORIES.map((c, i) => ({ id: i + 1, slug: c.slug, name: c.name, icon: c.icon }));
  const catId = new Map(categories.map((c) => [c.slug, c.id]));
  const subcategories: EngineInput['subcategories'] = [];
  const subId = new Map<string, number>();
  CATEGORIES.forEach((c) => c.subs.forEach(([slug, name]) => { const id = subcategories.length + 1; subcategories.push({ id, categoryId: catId.get(c.slug)!, name }); subId.set(`${c.slug}/${slug}`, id); }));
  const tags = TAGS.map(([slug, name, dimension], i) => ({ id: i + 1, slug, name, dimension }));
  const tagId = new Map(tags.map((t) => [t.slug, t.id]));
  const cards: ECard[] = SEED_CARDS.map((c, i) => ({
    id: i + 1, title: c.title, type: c.type, categoryId: catId.get(c.category)!, categoryIds: [catId.get(c.category)!],
    subcategoryId: subId.get(`${c.category}/${c.sub}`) ?? null, family: c.family, tagIds: c.tags.map((t) => tagId.get(t)!),
    inferredTagIds: [], priceMin: c.priceMin, priceMax: c.priceMax, gift: c.gift, practicality: c.practicality, occasions: {}, active: true,
  }));
  return { categories, subcategories, tags, occasions: [], budgets: [], cards, responses: [], comparisons: [], budgetAnswers: [], budget: { min: null, max: null } };
}

interface Persona { name: string; cat?: Record<string, number>; tag?: Record<string, number>; type?: Record<string, number>; noise: number; reasons: number }
const PERSONAS: Persona[] = [
  { name: 'Минималист: любит украшения, но не золото; не любит яркое', cat: { jewelry: 1.5 }, tag: { minimalist: 1.5, gold: -1.2, silver: 0.8, bright: -2, playful: -1 }, noise: 0.7, reasons: 0.5 },
  { name: 'Гурман-путешественник, впечатления > вещи', tag: { 'i-gastronomy': 2, 'i-travel': 1.5, adventurous: 0.8, decorative: -1 }, type: { experience: 1.2 }, noise: 0.8, reasons: 0.3 },
  { name: 'Уютный домосед: cozy, тёплые цвета, не любит активное', tag: { cozy: 2, warm: 1, relaxing: 0.8, active: -2, adventurous: -1.2, tech: -0.8 }, noise: 0.8, reasons: 0.4 },
  { name: 'Сентиментальный романтик', tag: { sentimental: 1.8, personal: 1.2, customizable: 1, romantic: 1, luxury: -0.8 }, noise: 0.9, reasons: 0.2 },
  { name: 'Шумный, почти без вкуса (контроль)', tag: { 'i-art': 0.5 }, noise: 1.4, reasons: 0 },
];

function utility(p: Persona, c: ECard, inp: EngineInput) {
  const slug = new Map(inp.tags.map((t) => [t.id, t.slug]));
  const cat = inp.categories.find((x) => x.id === c.categoryId)!.slug;
  let u = (p.cat?.[cat] ?? 0) + (p.type?.[c.type] ?? 0);
  for (const t of c.tagIds) u += p.tag?.[slug.get(t)!] ?? 0;
  return u;
}
const toReaction = (v: number): Reaction => (v > 2.2 ? 'love' : v > 0.9 ? 'like' : v > -0.6 ? 'neutral' : 'dislike');

function reasonFor(p: Persona, c: ECard, inp: EngineInput, reaction: Reaction): string | null {
  if (reaction !== 'dislike') return null;
  const slug = new Map(inp.tags.map((t) => [t.id, t]));
  let worst: { dim: string; v: number } | null = null;
  for (const t of c.tagIds) { const v = p.tag?.[slug.get(t)!.slug] ?? 0; if (v < (worst?.v ?? 0)) worst = { dim: slug.get(t)!.dimension, v }; }
  const catV = p.cat?.[inp.categories.find((x) => x.id === c.categoryId)!.slug] ?? 0;
  if (!worst || catV < worst.v) return 'not-my-topic';
  return worst.dim === 'material' ? 'dislike-material' : ['aesthetic', 'color'].includes(worst.dim) ? 'dislike-look'
    : worst.dim === 'interest' ? 'not-my-topic' : ['functional', 'lifestyle'].includes(worst.dim) ? 'impractical' : null;
}

function spearman(a: number[], b: number[]) {
  const rank = (x: number[]) => { const o = x.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = new Array(x.length); o.forEach(([, i], k) => (r[i] = k)); return r; };
  const ra = rank(a), rb = rank(b), n = a.length;
  let d = 0; for (let i = 0; i < n; i++) d += (ra[i] - rb[i]) ** 2;
  return 1 - (6 * d) / (n * (n * n - 1));
}

const S = DEFAULT_SETTINGS;
for (const p of PERSONAS) {
  const runs: { rho: number; p10: number; rnd: number }[] = [];
  let lastA: ReturnType<typeof analyze> | null = null;
  for (let seed = 1; seed <= 3; seed++) {
    const inp = baseInput();
    const rand = rng(seed * 101);
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
    for (let i = 0; i < S.targetAnswers; i++) {
      const a = analyze(inp, S);
      const step = nextStep(inp, a, S, { seed });
      if (step.kind === 'done') break;
      if (step.kind === 'compare') { inp.comparisons.push({ leftId: step.leftId, rightId: step.rightId, chosenId: null, dimension: step.dimension }); continue; }
      const c = inp.cards.find((x) => x.id === step.cardId)!;
      const reaction = toReaction(utility(p, c, inp) + gauss() * p.noise);
      const reason = rand() < p.reasons ? reasonFor(p, c, inp, reaction) : null;
      inp.responses.push({ cardId: c.id, reaction, score: REACTION_SCORE[reaction], reasonCode: reason, at: String(i).padStart(4, '0') });
    }
    const a = analyze(inp, S);
    lastA = a;
    const seen = new Set(inp.responses.map((r) => r.cardId));
    const unseen = inp.cards.filter((c) => !seen.has(c.id));
    const m = a.fitted!;
    const rho = spearman(unseen.map((c) => m.predict(c).mean), unseen.map((c) => utility(p, c, inp)));
    const rec = recommend(inp, a, S, { limit: 200 }).items.filter((r) => r.status === 'predicted').slice(0, 10);
    const truthTop = [...unseen].sort((x, y) => utility(p, y, inp) - utility(p, x, inp));
    const threshold = utility(p, truthTop[Math.floor(unseen.length * 0.25)], inp);
    const p10 = rec.filter((r) => utility(p, inp.cards.find((c) => c.id === r.cardId)!, inp) >= threshold).length / 10;
    runs.push({ rho, p10, rnd: 0.25 });
  }
  const avg = (k: 'rho' | 'p10') => (runs.reduce((s, r) => s + r[k], 0) / runs.length).toFixed(2);
  console.log(`\n■ ${p.name}\n  ранговая корреляция прогноза с истиной на непоказанных: ${avg('rho')}   топ-10 рекомендаций в верхней четверти: ${avg('p10')} (случайно 0.25)`);
  const a = lastA!;
  console.log('  выявленные паттерны:', a.patterns.slice(0, 9).map((x) => `${x.kind}:${x.title.replace(/[«»]/g, '')} [${x.status === 'measured' ? 'изм' : 'гип'}]`).join(' | '));
  const show = (slugs: string[]) => slugs.map((sl) => { const t = a.tags.find((x) => x.slug === sl)!; return `${sl} raw=${t.stat.mean.toFixed(2)} β=${t.effect.beta}±${t.effect.se} ${t.effect.cls}`; }).join('; ');
  console.log('  ключевые признаки:', show(Object.keys(p.tag ?? {})));
  if (p.cat) console.log('  категории:', Object.keys(p.cat).map((k) => { const c = a.categories.find((x) => x.name === CATEGORIES.find((y) => y.slug === k)!.name)!; return `${k} raw=${c.stat.mean.toFixed(2)} β=${c.effect.beta} ${c.effect.cls}`; }).join('; '));
  console.log('  уточнения:', a.tags.filter((t) => t.confound).map((t) => t.confound).slice(0, 3).join(' / ') || '—');
  console.log('  модель: n=', a.model.n, 'R²=', a.model.r2, 'σ=', a.model.sigma, 'scoped=', a.model.scoped, ' семейства с разбросом≥3:', a.families.filter((f) => f.spread >= 3).length);
}
