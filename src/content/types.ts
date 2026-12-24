/**
 * Hadith content format (one JSON file per hadith in `src/content/hadiths/`) and the
 * resolved shapes the learning engines and players consume.
 */

export type ReviewStatus = 'draft' | 'reviewed';

// ---------------------------------------------------------------------------
// Warm-up exercises as the flashcard trail renders them
// ---------------------------------------------------------------------------

export interface StepDownCloze {
  beforeBlank: string;
  afterBlank: string;
  correctAnswer: string;
  options: [string, string];
}

export interface FlashcardComprehensionWarmup {
  instruction: string;
  correctAnswer: string;
  options: [string, string, string, string];
  hint: string;
  explanation: string;
}

export interface FlashcardFillBlankWarmup {
  instruction: string;
  beforeBlank: string;
  afterBlank: string;
  correctAnswer: string;
  options: [string, string, string, string];
  hint: string;
  explanation: string;
}

export interface FlashcardWordOrderWarmup {
  instruction: string;
  contextPrompt: string;
  correctTokens: string[];
  stepDownCloze: StepDownCloze;
  hint: string;
  explanation: string;
}

export interface FlashcardSpotBridgeWarmup {
  instruction: string;
  anchorClause: string;
  correctAnswer: string;
  options: [string, string, string, string];
  hint: string;
  explanation: string;
}

// ---------------------------------------------------------------------------
// JSON content format
// ---------------------------------------------------------------------------

export interface ComprehensionContent {
  question: string;
  correct: string;
  distractors: [string, string, string];
}

/** Hand-written warm-ups. Each one present here replaces the generated one. */
export interface CardOverrides {
  comprehension?: FlashcardComprehensionWarmup;
  fillBlank?: FlashcardFillBlankWarmup;
  wordOrder?: FlashcardWordOrderWarmup;
  spotBridge?: FlashcardSpotBridgeWarmup;
}

export interface CardContent {
  id: string;
  /** Exact consecutive slice of the hadith `text`. */
  text: string;
  topicCue: string;
  /** One short line in Arabic. */
  meaning: string;
  /** Leading words shown as the tier-2 anchor (default 2). */
  anchorWordCount?: number;
  comprehension: ComprehensionContent;
  overrides?: CardOverrides;
  /** Draft helper: the owner approved this card in the review screen. Removed on review. */
  approved?: boolean;
  /**
   * Mixed into the generator's seed: a different fill-blank word, word-order grouping or
   * distractor set without writing an override. Absent = the original generation.
   */
  generatorSalt?: number;
  /**
   * The card describes a person (e.g. Jibril card 2: a man in white clothes). Only an
   * explicit `false` lets the teacher character appear on it; set by the owner, never by AI.
   */
  describesPerson?: boolean;
}

export interface ChainBossLinkContent {
  order: number;
  title: string;
  /** Opening words shown as the cue, usually ending with «...». */
  anchorOpening: string;
  /** Consecutive card ids; their texts joined form the link text. */
  cardIds: string[];
}

export interface HadithContent {
  id: string;
  /** Position in al-Arbaʿīn al-Nawawiyya, 1..42. */
  order: number;
  /** Thematic volume 1..4 (volume 4 holds #31–#42). */
  volume: 1 | 2 | 3 | 4;
  title: string;
  narrator: string;
  /** Takhrij line, e.g. «رواه البخاري ومسلم». */
  source: string;
  /** Edition the text was copied from (name, volume/page). Expected once reviewed. */
  edition?: string;
  /** Full vocalized text: the single source of truth. */
  text: string;
  reviewStatus: ReviewStatus;
  reviewedAt: string | null;
  cards: CardContent[];
  chainBossOverride: ChainBossLinkContent[] | null;
}

// ---------------------------------------------------------------------------
// Resolved shapes (content + generated warm-ups)
// ---------------------------------------------------------------------------

/**
 * A flashcard as the session player uses it. Warm-up steps a card does not have
 * (very short cards, last card…) are absent and skipped by the trail.
 */
export interface HadithFlashcard {
  id: string;
  hadithId: string;
  /** 1-based position of the card inside its hadith. */
  order: number;
  topicCue: string;
  text: string;
  anchorWordCount: number;
  comprehension: FlashcardComprehensionWarmup;
  fillBlank?: FlashcardFillBlankWarmup;
  wordOrder?: FlashcardWordOrderWarmup;
  spotBridge?: FlashcardSpotBridgeWarmup;
  /** Copied from the content card; missing means "may describe a person" (no teacher). */
  describesPerson?: boolean;
}

export interface ChainBossLink {
  /** 1-based link order inside its hadith. */
  passageOrder: number;
  title: string;
  anchorOpening: string;
  cardIds: string[];
  text: string;
}
