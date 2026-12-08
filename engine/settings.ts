// All tunable parameters of the analytical engine. Owner-editable; nothing here is a universal constant.

export interface EngineSettings {
  /** Stabilisation parameter k in C = n / (n + k). */
  k: number;
  /** Minimum observations before a tag gets any classification. */
  minTagObs: number;
  /** Minimum observations for a tag combination to be analysed. */
  minComboObs: number;
  /** Combination must beat the better of its parts by this many raw points to count as synergy. */
  comboLift: number;
  /** Minimum distinct categories for a cross-category pattern. */
  minPatternCategories: number;
  /** Index thresholds (−100..100) for tag classification. */
  strongIndex: number;
  weakIndex: number;
  /** Cards shown in the balanced Stage 1 before adaptive selection starts. */
  stage1Size: number;
  /** After this many answers the profile is considered complete (recipient may continue). */
  targetAnswers: number;
  /** Offer a comparison every N cards after Stage 1 (0 = never). */
  comparisonEvery: number;
  /** Jaccard similarity above which a candidate is treated as a near-duplicate of a recent card. */
  maxSimilarity: number;
  distribution: { promising: number; underexplored: number; validation: number };
  /**
   * Ridge penalties (prior strength, in "observations") per feature group of the preference model.
   * Higher = effects are pulled harder toward zero until enough evidence accumulates.
   */
  ridge: { tag: number; category: number; type: number; family: number };
  /** Ask the optional "why?" question at most once per this many answers. */
  reasonEvery: number;
  weights: {
    category: number;
    tag: number;
    combination: number;
    gift: number;
    occasion: number;
    budget: number;
  };
}

export const DEFAULT_SETTINGS: EngineSettings = {
  k: 8,
  minTagObs: 4,
  minComboObs: 4,
  comboLift: 0.5,
  minPatternCategories: 3,
  strongIndex: 50,
  weakIndex: 15,
  stage1Size: 30,
  targetAnswers: 110,
  comparisonEvery: 8,
  maxSimilarity: 0.6,
  distribution: { promising: 0.5, underexplored: 0.3, validation: 0.2 },
  ridge: { tag: 3, category: 3, type: 4, family: 4 },
  reasonEvery: 3,
  weights: { category: 0.3, tag: 0.25, combination: 0.15, gift: 0.1, occasion: 0.1, budget: 0.1 },
};
