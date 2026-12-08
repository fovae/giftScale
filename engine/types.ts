// Engine input/output types. The engine is pure: same input → same output.

export type Reaction = 'dislike' | 'neutral' | 'like' | 'love';
export const REACTION_SCORE: Record<Reaction, number> = { dislike: -2, neutral: 0, like: 2, love: 3 };
export const REACTION_LABEL: Record<Reaction, string> = {
  dislike: 'Не нравится', neutral: 'Нейтрально', like: 'Нравится', love: 'Очень хочу',
};
export type CardType = 'product' | 'experience' | 'concept';
export type Dimension = 'aesthetic' | 'material' | 'color' | 'functional' | 'emotional' | 'lifestyle' | 'interest';

export interface ECategory { id: number; slug: string; name: string; icon: string }
export interface ESubcategory { id: number; categoryId: number; name: string }
export interface ETag { id: number; slug: string; name: string; dimension: Dimension }
export interface EOccasion { id: number; slug: string; name: string }
export interface EBudget { id: number; slug: string; label: string; min: number; max: number | null }

export interface ECard {
  id: number;
  title: string;
  type: CardType;
  categoryId: number;
  /** Primary + additional analytical categories. */
  categoryIds: number[];
  subcategoryId: number | null;
  /** Same kind of object with deliberately different attributes (null = standalone). */
  family: string | null;
  tagIds: number[];
  inferredTagIds: number[];
  priceMin: number;
  priceMax: number;
  gift: number; // 1..5
  practicality: number; // 1..5
  /** occasionId → suitability 0..1 */
  occasions: Record<number, number>;
  active: boolean;
}

export interface EResponse {
  cardId: number;
  reaction: Reaction;
  score: number;
  reasonCode: string | null;
  at: string;
}

export interface EComparison { leftId: number; rightId: number; chosenId: number | null; dimension: string | null }
export interface EBudgetAnswer { budgetId: number; comfort: number }

export interface EngineInput {
  categories: ECategory[];
  subcategories: ESubcategory[];
  tags: ETag[];
  occasions: EOccasion[];
  budgets: EBudget[];
  cards: ECard[];
  responses: EResponse[];
  comparisons: EComparison[];
  budgetAnswers: EBudgetAnswer[];
  /** Owner-configured budget for recommendations (null = not set). */
  budget: { min: number | null; max: number | null };
}

export type ConfidenceLabel = 'very-low' | 'low' | 'moderate' | 'high' | 'very-high';

export interface Stat {
  n: number;
  sum: number;
  /** Mean raw score on the −2..+3 scale. */
  mean: number;
  /** Mean normalised to −100..+100 (neutral = 0). */
  index: number;
  pos: number;
  neu: number;
  neg: number;
  love: number;
  posRatio: number;
  negRatio: number;
  confidence: number;
  confidenceLabel: ConfidenceLabel;
}

export type TagClass = 'strong-positive' | 'weak-positive' | 'neutral' | 'weak-negative' | 'strong-negative' | 'insufficient';
