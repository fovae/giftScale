import { budgetCompatibility, cardSignals, TYPE_RU as TYPE_LABEL, type Analysis } from './analyze';
import { CONCEPTS } from './concepts';
import { fitModel, NON_PREFERENCE_REASONS, type PreferenceModel } from './model';
import type { EngineSettings } from './settings';
import { confidenceLabel, round, toIndex } from './stats';
import type { ECard, EngineInput, Reaction, Stat } from './types';

export interface Driver { label: string; effect: number }

export interface Recommendation {
  key: string;
  cardId: number | null; // null for concepts that never appeared as cards
  title: string;
  description?: string;
  type: ECard['type'];
  categoryName: string;
  status: 'rated' | 'predicted' | 'concept';
  reaction: Reaction | null;
  score: number; // 0..100
  /** Expected reaction on the −100..+100 index scale. */
  expectedIndex: number;
  /** Predicted raw score (−2..+3) and its uncertainty. */
  predicted: number;
  uncertainty: number;
  reliability: number;
  reliabilityLabel: Stat['confidenceLabel'];
  components: { preference: number; gift: number; occasion: number; budget: number };
  /** Features of this card that push the prediction up / down, in raw score points. */
  drivers: Driver[];
  detractors: Driver[];
  budgetFit: number;
  occasionFit: number | null;
  priceMin: number;
  priceMax: number;
  penalties: string[];
  explanation: string[];
}

export interface GiftFormula { parts: { label: string; value: string; effect: number; n: number }[] }

export interface RecommendationResult {
  occasionId: number | null;
  items: Recommendation[];
  concepts: Recommendation[];
  formula: GiftFormula;
}

const TYPE_RU = { product: 'вещь', experience: 'впечатление', concept: 'хобби / идея' } as const;
const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;

export function recommend(
  input: EngineInput, analysis: Analysis, s: EngineSettings, opts: { occasionId?: number | null; limit?: number } = {},
): RecommendationResult {
  const occasionId = opts.occasionId ?? null;
  const limit = opts.limit ?? 40;
  const model: PreferenceModel = analysis.fitted ?? fitModel(input, s);
  const catById = new Map(analysis.categories.map((c) => [c.id, c]));
  const respByCard = new Map(input.responses.map((r) => [r.cardId, r]));
  const occName = new Map(input.occasions.map((o) => [o.id, o.name]));
  const synergies = analysis.combos.filter((c) => c.synergy);
  const w = s.weights;
  const wPref = w.category + w.tag + w.combination;
  const wTotal = wPref + w.gift + w.occasion + w.budget || 1;
  const famLabel = new Map<string, string>();
  for (const c of input.cards) if (c.family && !famLabel.has(c.family)) famLabel.set(c.family, c.title);

  const contributions = (card: ECard) => {
    const x = model.cardVector(card);
    const list: Driver[] = [];
    for (const [i, xi] of x) {
      const f = model.features[i];
      const effect = model.beta[i] * xi;
      if (Math.abs(effect) < 0.15) continue;
      const label = f.group === 'family' ? `похожие предметы (${famLabel.get(String(f.id)) ?? f.id})`
        : f.group === 'category' ? `категория «${f.label}»` : f.group === 'type' ? `формат «${f.label.toLowerCase()}»` : `«${f.label}»`;
      list.push({ label, effect: round(effect, 2) });
    }
    return {
      drivers: list.filter((d) => d.effect > 0).sort((a, b) => b.effect - a.effect),
      detractors: list.filter((d) => d.effect < 0).sort((a, b) => a.effect - b.effect),
    };
  };

  const score = (card: ECard, status: Recommendation['status'], key: string, description?: string): Recommendation | null => {
    const r = status === 'concept' ? undefined : respByCard.get(card.id);
    if (r?.reaction === 'dislike') return null;
    const alreadyHave = r?.reasonCode != null && NON_PREFERENCE_REASONS.has(r.reasonCode);
    if (alreadyHave) return null;

    const pred = model.predict(card);
    // A direct answer is the best evidence for that exact card; the model still smooths one-off noise.
    const mean = r ? 0.75 * r.score + 0.25 * pred.mean : pred.mean;
    const sd = r ? Math.min(pred.sd, 0.5) : pred.sd;
    // Rank on a cautious estimate: an uncertain "maybe great" should not outrank a well-measured "very good".
    const cautious = mean - 0.5 * sd;
    const pref = (Math.max(-2, Math.min(3, cautious)) + 2) / 5;
    const gift = cardSignals(card, r).giftSuitability;
    const occasionFit = occasionId == null ? null : card.occasions[occasionId] ?? 0;
    const occ = occasionFit ?? 0.5;
    const budgetFit = budgetCompatibility(card, input.budget);
    let value = ((wPref * pref + w.gift * gift + w.occasion * occ + w.budget * budgetFit) / wTotal) * 100;

    const penalties: string[] = [];
    if (r?.reaction === 'neutral') { value *= 0.85; penalties.push('Карточка была оценена нейтрально.'); }
    if (occasionId != null && !occasionFit) { value *= 0.8; penalties.push(`Слабо подходит к поводу «${occName.get(occasionId)}».`); }

    const { drivers, detractors } = contributions(card);
    for (const d of detractors.filter((x) => x.effect <= -0.5)) penalties.push(`${d.label}: ${pts(d.effect)} к реакции.`);
    const matchedSyn = synergies.filter((cb) => cb.tagIds.every((t) => card.tagIds.includes(t)));

    // Reliability: how much smaller the uncertainty is than the prior spread of reactions.
    const reliability = r ? 0.9 : Math.max(0, Math.min(1, 1 - pred.sd / Math.sqrt(model.sigma2 + 1)));

    const explanation: string[] = [];
    if (status === 'rated') explanation.push(`Уже оценено: «${r!.reaction === 'love' ? 'Очень хочу' : r!.reaction === 'like' ? 'Нравится' : 'Нейтрально'}».`);
    else if (status === 'predicted') explanation.push(`Не показывали. Прогноз реакции: ${pts(pred.mean)} балла (±${pred.sd.toFixed(1)}).`);
    else explanation.push(`Новая идея (${TYPE_RU[card.type]}), которой не было среди карточек. Прогноз: ${pts(pred.mean)} (±${pred.sd.toFixed(1)}).`);
    if (drivers.length) explanation.push(`Работает на подарок: ${drivers.slice(0, 4).map((d) => `${d.label} ${pts(d.effect)}`).join(', ')}.`);
    if (matchedSyn.length) explanation.push(`Есть удачное сочетание: ${matchedSyn.map((c) => `«${c.names[0]} + ${c.names[1]}»`).join(', ')}.`);
    if (card.family && status !== 'concept') {
      const sib = input.cards.filter((c) => c.family === card.family && c.id !== card.id && respByCard.has(c.id))
        .map((c) => ({ c, r: respByCard.get(c.id)! })).sort((a, b) => b.r.score - a.r.score)[0];
      if (sib) explanation.push(`Похожий вариант «${sib.c.title}» оценён как «${sib.r.reaction === 'love' ? 'Очень хочу' : sib.r.reaction === 'like' ? 'Нравится' : sib.r.reaction === 'neutral' ? 'Нейтрально' : 'Не нравится'}».`);
    }
    if (occasionId != null && occasionFit) explanation.push(`Подходит к поводу «${occName.get(occasionId)}».`);
    if (budgetFit < 1) explanation.push(budgetFit === 0.6 ? 'Дешевле заданного бюджета.' : 'Выходит за рамки заданного бюджета.');
    if (status !== 'rated' && reliability < 0.3) explanation.push('Прогноз неуверенный: похожих карточек оценено мало.');

    return {
      key, cardId: status === 'concept' ? null : card.id, title: card.title, description, type: card.type,
      categoryName: catById.get(card.categoryId)?.name ?? '?', status, reaction: r?.reaction ?? null,
      score: round(Math.max(0, Math.min(100, value)), 1), expectedIndex: round(toIndex(mean), 1),
      predicted: round(pred.mean, 2), uncertainty: round(pred.sd, 2),
      reliability: round(reliability, 3), reliabilityLabel: confidenceLabel(reliability),
      components: { preference: round(pref, 3), gift: round(gift, 3), occasion: round(occ, 3), budget: round(budgetFit, 3) },
      drivers, detractors, budgetFit, occasionFit, priceMin: card.priceMin, priceMax: card.priceMax,
      penalties, explanation,
    };
  };

  const items: Recommendation[] = [];
  for (const c of input.cards) {
    if (!c.active) continue;
    const rec = score(c, respByCard.has(c.id) ? 'rated' : 'predicted', `card-${c.id}`);
    if (rec) items.push(rec);
  }
  items.sort((a, b) => b.score - a.score);

  // Concepts: resolve slugs → ids and score as virtual cards.
  const catBySlug = new Map(input.categories.map((c) => [c.slug, c.id]));
  const tagBySlug = new Map(input.tags.map((t) => [t.slug, t.id]));
  const occByCode: Record<string, string> = { a: 'anniversary', n: 'new-year', b: 'birthday', v: 'valentines', x: 'christmas', c: 'celebration', u: 'just-because' };
  const occBySlug = new Map(input.occasions.map((o) => [o.slug, o.id]));
  const concepts: Recommendation[] = [];
  CONCEPTS.forEach((def, i) => {
    const catId = catBySlug.get(def.category);
    if (!catId) return;
    const occasions: Record<number, number> = {};
    for (const code of def.occasions) {
      const id = occBySlug.get(occByCode[code]);
      if (id) occasions[id] = 1;
    }
    const virtual: ECard = {
      id: -(i + 1), title: def.title, type: def.type, categoryId: catId, categoryIds: [catId], subcategoryId: null, family: null,
      tagIds: def.tags.map((t) => tagBySlug.get(t)).filter((x): x is number => x != null), inferredTagIds: [],
      priceMin: def.priceMin, priceMax: def.priceMax, gift: def.gift, practicality: 3, occasions, active: true,
    };
    const rec = score(virtual, 'concept', `concept-${i}`, def.description);
    if (rec) concepts.push(rec);
  });
  concepts.sort((a, b) => b.score - a.score);

  return { occasionId, items: items.slice(0, limit), concepts, formula: giftFormula(analysis) };
}

/** "What to look for": the clearest positive effect per dimension, by net model effect. */
function giftFormula(a: Analysis): GiftFormula {
  const parts: GiftFormula['parts'] = [];
  const good = (cls: string) => cls === 'driver+' || cls === 'lean+';
  const topCat = [...a.categories].filter((c) => good(c.effect.cls)).sort((x, y) => y.effect.beta - x.effect.beta)[0];
  if (topCat) parts.push({ label: 'Категория', value: topCat.name, effect: topCat.effect.beta, n: topCat.stat.n });
  const labels: Record<string, string> = {
    interest: 'Тема', aesthetic: 'Стиль', material: 'Материал', color: 'Цвет', emotional: 'Настроение', lifestyle: 'Образ жизни', functional: 'Функция',
  };
  for (const dim of Object.keys(labels)) {
    const t = a.tags.filter((x) => x.dimension === dim && good(x.effect.cls)).sort((x, y) => y.effect.beta - x.effect.beta)[0];
    if (t) parts.push({ label: labels[dim], value: t.name, effect: t.effect.beta, n: t.stat.n });
  }
  const topType = [...a.types].filter((t) => good(t.effect.cls)).sort((x, y) => y.effect.beta - x.effect.beta)[0];
  if (topType) parts.push({ label: 'Формат', value: TYPE_LABEL[topType.type], effect: topType.effect.beta, n: topType.stat.n });
  return { parts };
}
