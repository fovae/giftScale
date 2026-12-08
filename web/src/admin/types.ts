// Shapes returned by the owner API (mirrors engine types; kept separate from server code).
export type ConfidenceLabel = 'very-low' | 'low' | 'moderate' | 'high' | 'very-high';
export type TagClass = 'strong-positive' | 'weak-positive' | 'neutral' | 'weak-negative' | 'strong-negative' | 'insufficient';
export interface Stat {
  n: number; sum: number; mean: number; index: number; pos: number; neu: number; neg: number; love: number;
  posRatio: number; negRatio: number; confidence: number; confidenceLabel: ConfidenceLabel;
}
export interface CardRef { id: number; title: string; reaction: 'dislike' | 'neutral' | 'like' | 'love'; score: number; reasonCode: string | null }
export type EffectClass = 'driver+' | 'lean+' | 'indifferent' | 'unclear' | 'lean-' | 'driver-';
/** Net effect on the −2..+3 score with everything else on the card held constant; low/high = 95% interval. */
export interface EffectSummary { beta: number; se: number; z: number; cls: EffectClass; low: number; high: number }
export interface SubStat { id: number; name: string; stat: Stat }
export interface CategoryResult { id: number; name: string; icon: string; stat: Stat; effect: EffectSummary; subcategories: SubStat[]; strongest: SubStat[]; weakest: SubStat[]; evidence: CardRef[] }
export interface TagResult {
  id: number; slug: string; name: string; dimension: string; stat: Stat; cls: TagClass; effect: EffectSummary; explicitN: number; inferredN: number;
  hypothesis: boolean; categoryCount: number; confound: string | null; evidence: CardRef[];
}
export interface ComboResult { tagIds: [number, number]; names: [string, string]; stat: Stat; residual: number; residualSe: number; lift: number; synergy: boolean; evidence: CardRef[] }
export interface FamilyResult { family: string; members: { card: CardRef; distinct: string[] }[]; spread: number; interpretation: string }
export interface OpenQuestion { label: string; group: string; n: number; se: number; why: string }
export interface Trait { label: string; group: string; effect: EffectSummary; n: number; solid: boolean }
export interface Portrait {
  readiness: { level: 'early' | 'forming' | 'solid'; label: string; note: string };
  headline: string[]; drivers: Trait[]; turnOffs: Trait[]; interests: { likes: Trait[]; dislikes: Trait[] };
  format: { ranking: { type: string; label: string; effect: EffectSummary; n: number }[]; summary: string };
  dimensions: { dimension: string; label: string; likes: Trait[]; dislikes: Trait[]; indifferent: boolean; summary: string }[];
  clarifications: string[]; families: FamilyResult[]; openQuestions: OpenQuestion[];
  consistency: { r2: number; sigma: number; reasonsGiven: number; reasonsShare: number; comparisonsAgree: number | null; comparisonsDecided: number; summary: string };
}
export interface Pattern {
  id: string; kind: 'driver' | 'cross-category' | 'interest' | 'combination' | 'negative' | 'format' | 'clarification'; title: string; interpretation: string;
  status: 'measured' | 'hypothesis'; tagIds: number[]; categoryIds: number[]; categoryNames: string[];
  n: number; mean: number; index: number; confidence: number; confidenceLabel: ConfidenceLabel; effect: EffectSummary | null; evidence: CardRef[];
}
export interface WishItem { card: CardRef; categoryName: string; why: string }
export interface Analysis {
  recipient: { id: number; name: string; budget_min: number | null; budget_max: number | null };
  settings: Record<string, any>;
  nextPreview: { kind: string; stage: number; bucket?: string; why?: string; title?: string; dimension?: string; titles?: string[] };
  overview: {
    viewed: number; responses: number; positive: number; negative: number; neutral: number; love: number;
    categoriesAnalyzed: number; patterns: number; coverage: { cards: number; categories: number; tags: number; overall: number };
  };
  model: { n: number; excluded: number; scoped: number; baseline: number; baselineIndex: number; sigma: number; r2: number };
  portrait: Portrait;
  categories: CategoryResult[];
  types: { type: string; stat: Stat; effect: EffectSummary }[];
  tags: TagResult[];
  combos: ComboResult[];
  families: FamilyResult[];
  openQuestions: OpenQuestion[];
  patterns: Pattern[];
  negatives: {
    categories: CategoryResult[]; tagsByDimension: Record<string, TagResult[]>; reasons: { code: string; count: number }[];
    rejections: { card: CardRef; kind: 'category' | 'attribute' | 'specific' | 'already-have'; explanation: string; tagIds: number[] }[];
    kindCounts: Record<string, number>;
  };
  budget: { bands: { id: number; label: string; stat: Stat; comfort: number | null }[]; correlation: number | null; tooExpensive: number; expensiveLiked: number; interpretation: string };
  comparisons: {
    total: number; decided: number; tags: { id: number; name: string; wins: number; losses: number; net: number }[];
    types: { type: string; wins: number; losses: number }[]; items: { left: string; right: string; chosen: string | null; dimension: string | null }[];
  };
  wishlist: { favorites: WishItem[]; strong: WishItem[]; ideas: WishItem[]; surprises: WishItem[] };
}
export interface Recommendation {
  key: string; cardId: number | null; title: string; description?: string; type: string; categoryName: string;
  status: 'rated' | 'predicted' | 'concept'; reaction: string | null; score: number; expectedIndex: number;
  predicted: number; uncertainty: number; reliability: number; reliabilityLabel: ConfidenceLabel;
  components: Record<string, number>; drivers: { label: string; effect: number }[]; detractors: { label: string; effect: number }[];
  budgetFit: number; occasionFit: number | null; priceMin: number; priceMax: number; penalties: string[]; explanation: string[];
}
export interface Taxonomy {
  categories: { id: number; slug: string; name: string; icon: string; active: number }[];
  subcategories: { id: number; category_id: number; slug: string; name: string; active: number }[];
  tags: { id: number; slug: string; name: string; dimension: string; active: number; cards: number }[];
  occasions: { id: number; slug: string; name: string }[];
  budgets: { id: number; slug: string; label: string; min: number; max: number | null }[];
  reasons: { code: string; polarity: string; label: string }[];
}
