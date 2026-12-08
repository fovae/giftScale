import type { ConfidenceLabel, Stat } from './types';

/** C = n / (n + k): maturity of evidence, not a probability. */
export function confidence(n: number, k: number): number {
  return n <= 0 ? 0 : n / (n + k);
}

export function confidenceLabel(c: number): ConfidenceLabel {
  if (c < 0.2) return 'very-low';
  if (c < 0.4) return 'low';
  if (c < 0.6) return 'moderate';
  if (c < 0.75) return 'high';
  return 'very-high';
}

export const CONFIDENCE_RU: Record<ConfidenceLabel, string> = {
  'very-low': 'Очень низкая', low: 'Низкая', moderate: 'Средняя', high: 'Высокая', 'very-high': 'Очень высокая',
};

/**
 * Map a mean raw score (−2..+3) onto −100..+100 with neutral at 0.
 * The scale is asymmetric (max +3, min −2), so each side is scaled separately.
 */
export function toIndex(mean: number): number {
  const v = mean >= 0 ? (mean / 3) * 100 : (mean / 2) * 100;
  return Math.round(v * 10) / 10;
}

export function aggregate(scores: number[], k: number): Stat {
  const n = scores.length;
  let sum = 0, pos = 0, neu = 0, neg = 0, love = 0;
  for (const s of scores) {
    sum += s;
    if (s > 0) pos++;
    else if (s < 0) neg++;
    else neu++;
    if (s >= 3) love++;
  }
  const mean = n ? sum / n : 0;
  const c = confidence(n, k);
  return {
    n, sum, mean: round(mean, 3), index: toIndex(mean), pos, neu, neg, love,
    posRatio: n ? round(pos / n, 3) : 0,
    negRatio: n ? round(neg / n, 3) : 0,
    confidence: round(c, 3),
    confidenceLabel: confidenceLabel(c),
  };
}

export function round(v: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

export function jaccard(a: number[], b: number[]): number {
  if (!a.length && !b.length) return 0;
  const sb = new Set(b);
  let inter = 0;
  for (const x of a) if (sb.has(x)) inter++;
  return inter / (a.length + b.length - inter);
}

/** Deterministic PRNG (mulberry32) so card selection is reproducible. */
export function rng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
