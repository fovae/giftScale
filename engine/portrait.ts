// Portrait: turns the model into a short, readable profile of the person's taste.
// Every statement carries its effect size and status, so the owner can see what is solid and what is a guess.

import { isNegative, isPositive, TYPE_RU, type Analysis, type EffectSummary, type FamilyResult, type OpenQuestion } from './analyze';
import type { EngineInput, Dimension } from './types';

export interface Trait { label: string; group: string; effect: EffectSummary; n: number; solid: boolean }

export interface DimensionProfile {
  dimension: Dimension; label: string;
  likes: Trait[]; dislikes: Trait[];
  /** True when every measured trait in the dimension is close to zero: the person does not care. */
  indifferent: boolean;
  summary: string;
}

export interface Portrait {
  readiness: { level: 'early' | 'forming' | 'solid'; label: string; note: string };
  headline: string[];
  drivers: Trait[];
  turnOffs: Trait[];
  interests: { likes: Trait[]; dislikes: Trait[] };
  format: { ranking: { type: string; label: string; effect: EffectSummary; n: number }[]; summary: string };
  dimensions: DimensionProfile[];
  clarifications: string[];
  families: FamilyResult[];
  openQuestions: OpenQuestion[];
  consistency: {
    r2: number; sigma: number; reasonsGiven: number; reasonsShare: number;
    comparisonsAgree: number | null; comparisonsDecided: number; summary: string;
  };
}

const DIM_LABEL: Record<Dimension, string> = {
  aesthetic: 'Стиль', material: 'Материалы', color: 'Цвета', functional: 'Функция', emotional: 'Эмоциональная ценность',
  lifestyle: 'Образ жизни', interest: 'Интересы',
};
const pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
const solidOf = (e: EffectSummary) => e.cls === 'driver+' || e.cls === 'driver-';
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} и ${xs[xs.length - 1]}`);
const q = (s: string) => `«${s}»`;

export function portrait(input: EngineInput, a: Analysis): Portrait {
  const n = a.model.n;
  const trait = (label: string, group: string, effect: EffectSummary, count: number): Trait => ({ label, group, effect, n: count, solid: solidOf(effect) });

  const tagTraits = a.tags.map((t) => ({ t, tr: trait(t.name, t.dimension, t.effect, t.stat.n) }));
  const catTraits = a.categories.map((c) => trait(c.name, 'category', c.effect, c.stat.n));
  const all = [...tagTraits.map((x) => x.tr), ...catTraits];

  const byEffect = (xs: Trait[], dir: 1 | -1) => [...xs].sort((x, y) => dir * (y.effect.beta - x.effect.beta) || y.n - x.n);
  const drivers = byEffect(all.filter((t) => isPositive(t.effect.cls) && t.group !== 'interest'), 1).slice(0, 8);
  const turnOffs = byEffect(all.filter((t) => isNegative(t.effect.cls) && t.group !== 'interest'), -1).slice(0, 8);
  const interestTraits = tagTraits.filter((x) => x.t.dimension === 'interest').map((x) => x.tr);
  const interests = {
    likes: byEffect(interestTraits.filter((t) => isPositive(t.effect.cls)), 1),
    dislikes: byEffect(interestTraits.filter((t) => isNegative(t.effect.cls)), -1),
  };

  // Format
  const ranking = [...a.types].filter((t) => t.stat.n > 0).sort((x, y) => y.effect.beta - x.effect.beta)
    .map((t) => ({ type: t.type, label: TYPE_RU[t.type], effect: t.effect, n: t.stat.n }));
  let formatSummary = 'Пока непонятно, что ближе — вещи, впечатления или долгие хобби.';
  if (ranking.length >= 2) {
    const top = ranking[0], low = ranking[ranking.length - 1];
    const diff = top.effect.beta - low.effect.beta;
    formatSummary = diff < 0.3
      ? 'Формат подарка почти не важен: вещи и впечатления оцениваются одинаково, решает содержание.'
      : `${top.label} оцениваются выше, чем ${low.label.toLowerCase()} (${pts(diff)} балла при одинаковых темах и стиле).`;
  }

  // Per-dimension aesthetic profile
  const dims: Dimension[] = ['aesthetic', 'material', 'color', 'functional', 'emotional', 'lifestyle'];
  const dimensions: DimensionProfile[] = dims.map((dimension) => {
    const ts = tagTraits.filter((x) => x.t.dimension === dimension).map((x) => x.tr);
    const likes = byEffect(ts.filter((t) => isPositive(t.effect.cls)), 1);
    const dislikes = byEffect(ts.filter((t) => isNegative(t.effect.cls)), -1);
    const measured = ts.filter((t) => t.effect.cls !== 'unclear');
    const indifferent = !likes.length && !dislikes.length && measured.length >= Math.max(2, ts.length / 2);
    let summary: string;
    if (likes.length || dislikes.length) {
      summary = [likes.length ? `ближе ${list(likes.slice(0, 3).map((t) => q(t.label)))}` : '', dislikes.length ? `не нравится ${list(dislikes.slice(0, 3).map((t) => q(t.label)))}` : '']
        .filter(Boolean).join('; ');
      summary = summary[0].toUpperCase() + summary.slice(1) + '.';
    } else if (indifferent) summary = 'Не влияет на выбор: разные варианты оцениваются одинаково.';
    else summary = 'Пока недостаточно данных.';
    return { dimension, label: DIM_LABEL[dimension], likes, dislikes, indifferent, summary };
  });

  // Headline: three to five sentences an owner can act on.
  const headline: string[] = [];
  const topInterest = interests.likes.slice(0, 3);
  if (topInterest.length) headline.push(`Сильнее всего откликаются темы ${list(topInterest.map((t) => q(t.label)))}.`);
  const styleDrivers = drivers.filter((t) => t.group !== 'category').slice(0, 3);
  if (styleDrivers.length) headline.push(`Независимо от категории симпатию повышают ${list(styleDrivers.map((t) => q(t.label)))}.`);
  const topCats = drivers.filter((t) => t.group === 'category').slice(0, 2);
  if (topCats.length) headline.push(`Любимые категории: ${list(topCats.map((t) => q(t.label)))}.`);
  if (turnOffs.length) headline.push(`Стоит избегать: ${list(turnOffs.slice(0, 3).map((t) => q(t.label)))}.`);
  if (ranking.length >= 2 && ranking[0].effect.beta - ranking[ranking.length - 1].effect.beta >= 0.5) headline.push(formatSummary);
  const indifferentDims = dimensions.filter((d) => d.indifferent).map((d) => d.label.toLowerCase());
  if (indifferentDims.length) headline.push(`Почти не важны: ${list(indifferentDims)}.`);
  if (!headline.length) headline.push('Пока ни один признак не выделяется: нужно больше ответов.');

  // Consistency
  const pref = input.responses;
  const reasonsGiven = pref.filter((r) => r.reasonCode).length;
  let agree = 0, decided = 0;
  const m = a.fitted;
  if (m) {
    const byId = new Map(input.cards.map((c) => [c.id, c]));
    for (const cmp of input.comparisons) {
      if (cmp.chosenId == null) continue;
      const l = byId.get(cmp.leftId), r = byId.get(cmp.rightId);
      if (!l || !r) continue;
      decided++;
      const chosen = cmp.chosenId === l.id ? l : r, other = chosen === l ? r : l;
      if (m.predict(chosen).mean >= m.predict(other).mean) agree++;
    }
  }
  const comparisonsAgree = decided >= 3 ? agree / decided : null;
  const consistencyBits: string[] = [];
  consistencyBits.push(a.model.r2 >= 0.6 ? 'Ответы хорошо объясняются найденными признаками — вкус устойчивый.'
    : a.model.r2 >= 0.35 ? 'Ответы объясняются признаками частично: часть реакций зависит от конкретных предметов.'
      : 'Ответы слабо объясняются признаками: реакции скорее на конкретные вещи, чем на стиль.');
  if (comparisonsAgree != null) consistencyBits.push(`В ${Math.round(comparisonsAgree * 100)}% сравнений выбор совпал с прогнозом модели.`);

  // Readiness
  const solidCount = all.filter((t) => t.solid).length;
  const readiness = n < 25
    ? { level: 'early' as const, label: 'Ранний этап', note: `Ответов: ${n}. Выводы предварительные — портрет формируется.` }
    : n < 70 || solidCount < 4
      ? { level: 'forming' as const, label: 'Портрет складывается', note: `Ответов: ${n}, устойчивых выводов: ${solidCount}. Главные линии видны, детали уточняются.` }
      : { level: 'solid' as const, label: 'Портрет устойчивый', note: `Ответов: ${n}, устойчивых выводов: ${solidCount}. На эти выводы можно опираться при выборе подарка.` };

  return {
    readiness, headline, drivers, turnOffs, interests,
    format: { ranking, summary: formatSummary },
    dimensions,
    clarifications: a.patterns.filter((p) => p.kind === 'clarification').map((p) => p.interpretation),
    families: a.families.filter((f) => f.spread >= 3).slice(0, 6),
    openQuestions: a.openQuestions.slice(0, 8),
    consistency: {
      r2: a.model.r2, sigma: a.model.sigma, reasonsGiven, reasonsShare: pref.length ? reasonsGiven / pref.length : 0,
      comparisonsAgree, comparisonsDecided: decided, summary: consistencyBits.join(' '),
    },
  };
}
