import { getHadithCards, JIBRIL_HADITH_ID } from '../content/registry';
import type { HadithFlashcard } from '../content/types';
import { getFlowingMnemonicStub } from './mnemonicEngine';
import type { RecitationGrade } from './recitationScoring';

export type FlashcardTier = 1 | 2 | 3;
export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';
export type ConfidenceLevel = 'confident' | 'steady' | 'hesitant';
export type FlashcardCardStep =
  | 'listen'
  | 'ex1_meaning'
  | 'ex2_fill_blank'
  | 'ex3_word_order'
  | 'ex4_spot_bridge'
  | 'ex5_mnemonic'
  | 'tier2_anchor'
  | 'tier3_blind';

export interface SilentConfidenceTelemetry {
  responseTimeMs: number;
  hintsUsed: number;
  mistakesCount: number;
}

export interface FlashcardProgress {
  cardId: string;
  tier: FlashcardTier;
  stabilityDays: number;
  intervalDays: number;
  dueDay: number;
  reps: number;
  lapses: number;
  lastRatedDay: number;
  lastRating?: FlashcardRating;
  lastConfidence?: ConfidenceLevel;
  easeFactor: number;
  /** Optional voice-recitation results of the last assessed recall (additive, v4-compatible). */
  lastRecitationScore?: number;
  lastRecitationGrade?: RecitationGrade;
  weakWordIndices?: number[];
  /**
   * True once the card was recalled in anchor or blind mode (tier 2+) with a final rating
   * of good or easy. Unlocks hadiths that have no Chain Boss.
   */
  tier2PlusPassed?: boolean;
}

/** Recitation outcome attached to a flashcard rating. */
export interface FlashcardRecitationSummary {
  score: number;
  grade: RecitationGrade;
  weakWordIndices: number[];
}

const RECITATION_GRADES: readonly RecitationGrade[] = ['excellent', 'very_good', 'good', 'mediocre', 'bad'];

/**
 * Validates the optional recitation fields of saved flashcard states. Invalid values are
 * dropped (never the whole card) so older or hand-edited saves keep loading.
 */
export function sanitizeFlashcardStates(raw: unknown): Record<string, FlashcardProgress> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, FlashcardProgress> = {};
  for (const [cardId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const {
      lastRecitationScore,
      lastRecitationGrade,
      weakWordIndices,
      tier2PlusPassed,
      ...rest
    } = value as FlashcardProgress & Record<string, unknown>;
    const state = { ...rest } as FlashcardProgress;
    if (tier2PlusPassed === true) state.tier2PlusPassed = true;
    if (typeof lastRecitationScore === 'number' && Number.isFinite(lastRecitationScore)) {
      state.lastRecitationScore = Math.max(0, Math.min(100, Math.round(lastRecitationScore)));
    }
    if (typeof lastRecitationGrade === 'string' && RECITATION_GRADES.includes(lastRecitationGrade)) {
      state.lastRecitationGrade = lastRecitationGrade;
    }
    if (Array.isArray(weakWordIndices)) {
      state.weakWordIndices = weakWordIndices
        .filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 500)
        .slice(0, 100);
    }
    result[cardId] = state;
  }
  return result;
}

export interface DailySessionItem {
  card: HadithFlashcard;
  /** Hadith of the card: reviews now mix hadiths in one session. */
  hadithId: string;
  tier: FlashcardTier;
  isNew: boolean;
  isDueReview: boolean;
  progressSnapshot: FlashcardProgress | null;
}

export interface DailyQueueSummary {
  items: DailySessionItem[];
  dueCount: number;
  newCount: number;
  /** Unseen cards left in the current hadith. */
  totalRemainingNewCards: number;
  /** Every card of the current hadith has been introduced (or there is no current hadith). */
  allCardsIntroduced: boolean;
  currentHadithId: string | null;
}

/** Default new cards per day (preference `dailyNewCards`: 3, 5 or 8). */
export const DAILY_NEW_CARDS_LIMIT = 3;

export function createInitialFlashcardProgress(
  cardId: string,
  currentDay = 1
): FlashcardProgress {
  return {
    cardId,
    tier: 1,
    stabilityDays: 0,
    intervalDays: 0,
    dueDay: currentDay,
    reps: 0,
    lapses: 0,
    lastRatedDay: 0,
    easeFactor: 2.2,
  };
}

export const CONFIDENT_RECALL_MAX_MS = 5000;
export const HESITANT_RECALL_MIN_MS = 14000;

export function classifySilentConfidence(
  telemetry?: SilentConfidenceTelemetry
): ConfidenceLevel {
  if (!telemetry) return 'steady';
  if (
    telemetry.hintsUsed > 0 ||
    telemetry.mistakesCount > 0 ||
    telemetry.responseTimeMs > HESITANT_RECALL_MIN_MS
  ) {
    return 'hesitant';
  }
  if (telemetry.responseTimeMs < CONFIDENT_RECALL_MAX_MS) {
    return 'confident';
  }
  return 'steady';
}

export function resolveEffectiveFSRSOutcome(
  rating: FlashcardRating,
  telemetry?: SilentConfidenceTelemetry
): {
  effectiveRating: FlashcardRating;
  confidence: ConfidenceLevel;
  wasDowngraded: boolean;
} {
  const confidence = classifySilentConfidence(telemetry);
  if (rating === 'again') {
    return {
      effectiveRating: 'again',
      confidence: telemetry ? confidence : 'hesitant',
      wasDowngraded: false,
    };
  }
  if (confidence === 'hesitant' && (rating === 'good' || rating === 'easy')) {
    return {
      effectiveRating: 'hard',
      confidence,
      wasDowngraded: true,
    };
  }
  return {
    effectiveRating: rating,
    confidence,
    wasDowngraded: false,
  };
}

function computeScheduledFlashcardState(
  prevState: FlashcardProgress | undefined,
  cardId: string,
  rating: FlashcardRating,
  currentDay: number,
  telemetry?: SilentConfidenceTelemetry
): FlashcardProgress {
  const prev = prevState ?? createInitialFlashcardProgress(cardId, currentDay);
  const currentTier = prev.tier ?? 1;
  const { effectiveRating, confidence } = resolveEffectiveFSRSOutcome(rating, telemetry);
  const confidentBonus = confidence === 'confident' ? 0.5 : 0;

  if (effectiveRating === 'again') {
    const nextTier = (currentTier > 1 ? currentTier - 1 : 1) as FlashcardTier;
    return {
      ...prev,
      cardId,
      tier: nextTier,
      stabilityDays: 0.4,
      intervalDays: 0,
      dueDay: currentDay,
      lapses: prev.lapses + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.max(1.3, Number((prev.easeFactor - 0.2).toFixed(2))),
    };
  }

  if (effectiveRating === 'hard') {
    const nextInterval =
      prev.intervalDays <= 1 ? 1 : Math.max(2, Math.round(prev.intervalDays * 1.25));
    const nextStability = Math.max(1, Number((Math.max(1, prev.stabilityDays) * 1.2).toFixed(2)));
    return {
      ...prev,
      cardId,
      tier: currentTier,
      stabilityDays: nextStability,
      intervalDays: nextInterval,
      dueDay: currentDay + nextInterval,
      reps: prev.reps + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.max(1.4, Number((prev.easeFactor - 0.08).toFixed(2))),
    };
  }

  if (effectiveRating === 'good') {
    let nextInterval = 1;
    if (prev.intervalDays >= 3) {
      nextInterval = Math.max(7, Math.round(prev.intervalDays * 2.3));
    } else if (prev.intervalDays >= 1) {
      nextInterval = 3;
    } else {
      nextInterval = 1;
    }
    const nextTier = Math.min(3, currentTier + 1) as FlashcardTier;
    const nextStability = Math.max(
      nextInterval,
      Number((Math.max(1, prev.stabilityDays) * 1.9 + confidentBonus).toFixed(2))
    );
    return {
      ...prev,
      cardId,
      tier: nextTier,
      stabilityDays: nextStability,
      intervalDays: nextInterval,
      dueDay: currentDay + nextInterval,
      reps: prev.reps + 1,
      lastRatedDay: currentDay,
      lastRating: effectiveRating,
      lastConfidence: confidence,
      easeFactor: Math.min(2.6, Number((prev.easeFactor + 0.05).toFixed(2))),
    };
  }

  // effectiveRating === 'easy'
  let nextInterval = 3;
  if (prev.intervalDays >= 3) {
    nextInterval = Math.max(10, Math.round(prev.intervalDays * 2.8));
  } else if (prev.intervalDays >= 1) {
    nextInterval = 6;
  } else {
    nextInterval = 3;
  }
  const nextTier = Math.min(3, currentTier + 1) as FlashcardTier;
  const nextStability = Math.max(
    nextInterval + 1,
    Number((Math.max(2, prev.stabilityDays) * 2.4 + confidentBonus).toFixed(2))
  );
  return {
    ...prev,
    cardId,
    tier: nextTier,
    stabilityDays: nextStability,
    intervalDays: nextInterval,
    dueDay: currentDay + nextInterval,
    reps: prev.reps + 1,
    lastRatedDay: currentDay,
    lastRating: effectiveRating,
    lastConfidence: confidence,
    easeFactor: Math.min(2.8, Number((prev.easeFactor + 0.15).toFixed(2))),
  };
}

/**
 * Next scheduling state after a rating on schedule day `currentDay` (a day number).
 * Also records `tier2PlusPassed` when the card was shown at tier 2+ (anchor or blind)
 * and the learner's final rating was good or easy.
 */
export function computeNextFlashcardState(
  prevState: FlashcardProgress | undefined,
  cardId: string,
  rating: FlashcardRating,
  currentDay: number,
  telemetry?: SilentConfidenceTelemetry
): FlashcardProgress {
  const next = computeScheduledFlashcardState(prevState, cardId, rating, currentDay, telemetry);
  const shownTier = prevState?.tier ?? 1;
  const passedNow = shownTier >= 2 && (rating === 'good' || rating === 'easy');
  return prevState?.tier2PlusPassed || passedNow ? { ...next, tier2PlusPassed: true } : next;
}

export function formatIntervalLabelAr(intervalDays: number, rating: FlashcardRating): string {
  if (rating === 'again' || intervalDays <= 0) {
    return 'تُعاد في الجلسة';
  }
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const toAr = (n: number) => String(n).replace(/\d/g, (d) => arabicDigits[Number(d)] ?? d);
  if (intervalDays === 1) return 'بعد يوم';
  if (intervalDays === 2) return 'بعد يومين';
  if (intervalDays <= 10) return `بعد ${toAr(intervalDays)} أيام`;
  return `بعد ${toAr(intervalDays)} يوماً`;
}

/**
 * One daily session across all hadiths being learned or reviewed:
 * 1. due reviews from every `reviewHadithIds` hadith, most overdue first;
 * 2. then new cards from the current hadith only, in card order, up to the daily limit
 *    (shared across hadiths);
 * 3. when nothing is due and no new card is left, optional extra practice.
 */
export function buildDailyFlashcardQueue(params: {
  flashcardStates: Record<string, FlashcardProgress>;
  /** Schedule day number (local date + dev offset). */
  today: number;
  newCardsIntroducedDay: number;
  newCardsIntroducedCount: number;
  dailyNewCards?: number;
  /** Learning + learned hadiths, in path order. Default: Jibril only. */
  reviewHadithIds?: string[];
  /** Hadith that new cards come from. Default: the first review hadith. */
  currentHadithId?: string | null;
  getCards?: (hadithId: string) => HadithFlashcard[];
  allowExtraPractice?: boolean;
}): DailyQueueSummary {
  const {
    flashcardStates,
    today,
    newCardsIntroducedDay,
    newCardsIntroducedCount,
    dailyNewCards = DAILY_NEW_CARDS_LIMIT,
    reviewHadithIds = [JIBRIL_HADITH_ID],
    getCards = (hadithId: string) => getHadithCards(hadithId),
    allowExtraPractice = false,
  } = params;
  const currentHadithId =
    params.currentHadithId === undefined ? reviewHadithIds[0] ?? null : params.currentHadithId;

  const pathIndex = new Map(reviewHadithIds.map((id, i) => [id, i]));
  const reviewCards = reviewHadithIds.flatMap((hadithId) =>
    getCards(hadithId).map((card) => ({ card, hadithId }))
  );

  const toItem = (card: HadithFlashcard, hadithId: string, isDueReview: boolean): DailySessionItem => {
    const state = flashcardStates[card.id];
    return {
      card,
      hadithId,
      tier: state?.tier ?? 1,
      isNew: false,
      isDueReview,
      progressSnapshot: state ?? null,
    };
  };
  const byOverdue = (
    a: { card: HadithFlashcard; hadithId: string },
    b: { card: HadithFlashcard; hadithId: string }
  ) =>
    (flashcardStates[a.card.id]?.dueDay ?? 0) - (flashcardStates[b.card.id]?.dueDay ?? 0) ||
    (pathIndex.get(a.hadithId) ?? 0) - (pathIndex.get(b.hadithId) ?? 0) ||
    a.card.order - b.card.order;

  const dueItems = reviewCards
    .filter(({ card }) => {
      const state = flashcardStates[card.id];
      return Boolean(state) && state.dueDay <= today;
    })
    .sort(byOverdue)
    .map(({ card, hadithId }) => toItem(card, hadithId, true));

  const unseenCards = currentHadithId
    ? getCards(currentHadithId).filter((card) => !flashcardStates[card.id])
    : [];
  const usedNewToday = newCardsIntroducedDay === today ? Math.max(0, newCardsIntroducedCount) : 0;
  const remainingNewQuota = Math.max(0, dailyNewCards - usedNewToday);
  const selectedNewItems: DailySessionItem[] = unseenCards.slice(0, remainingNewQuota).map((card) => ({
    card,
    hadithId: currentHadithId as string,
    tier: 1,
    isNew: true,
    isDueReview: false,
    progressSnapshot: null,
  }));

  let items = [...dueItems, ...selectedNewItems];

  // Nothing scheduled today and the learner explicitly asks for more practice.
  if (items.length === 0 && allowExtraPractice) {
    items = reviewCards
      .filter(({ card }) => Boolean(flashcardStates[card.id]))
      .sort(byOverdue)
      .slice(0, 3)
      .map(({ card, hadithId }) => toItem(card, hadithId, false));
  }

  return {
    items,
    dueCount: dueItems.length,
    newCount: selectedNewItems.length,
    totalRemainingNewCards: unseenCards.length,
    allCardsIntroduced: unseenCards.length === 0,
    currentHadithId,
  };
}

/**
 * Repeating a hadith on request: every card again through the full trail, in order. A hadith
 * still being learned repeats only the cards already met, so it never introduces a new one.
 */
export function buildRepeatQueue(params: {
  hadithId: string;
  cards: HadithFlashcard[];
  flashcardStates: Record<string, FlashcardProgress>;
  learned: boolean;
}): DailySessionItem[] {
  const { hadithId, cards, flashcardStates, learned } = params;
  return cards
    .filter((card) => learned || Boolean(flashcardStates[card.id]))
    .sort((a, b) => a.order - b.order)
    .map((card) => ({
      card,
      hadithId,
      tier: 1,
      isNew: true, // the trail starts at «listen»
      isDueReview: false,
      progressSnapshot: flashcardStates[card.id] ?? null,
    }));
}

export function getCardAnchorWords(
  card: HadithFlashcard,
  formatText: (text: string) => string
): string {
  const words = card.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const count = Math.max(1, Math.min(card.anchorWordCount || 2, words.length));
  return formatText(words.slice(0, count).join(' '));
}

export function getCardFirstLetterCueLine(
  card: HadithFlashcard,
  tashkeelEnabled: boolean
): string[] {
  const words = card.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.map((w) => getFlowingMnemonicStub(w, tashkeelEnabled) || '...');
}

/**
 * Determines the starting exercise step for a session card:
 * - New passage (Tier 1 & !isDueReview & isNew): starts at 'listen' -> Ex1 -> Ex2 -> Ex3 -> Ex4 Spot-Bridge -> Ex5 Mnemonic
 * - In-session re-queue after lapse at Tier 1: skips easy MCQs -> 'ex5_mnemonic'
 * - Day 2+ spaced review: skips warm-ups and jumps straight to Tier 2 Anchor or Tier 3 Blind Recall
 */
/** Full trail of a new card, before skipping the warm-ups it does not have. */
export const NEW_CARD_TRAIL: readonly FlashcardCardStep[] = [
  'listen',
  'ex1_meaning',
  'ex2_fill_blank',
  'ex3_word_order',
  'ex4_spot_bridge',
  'ex5_mnemonic',
];

/**
 * The trail steps this card actually has: generated cards may lack a fill-blank (no
 * blankable word), word-order (under 4 words) or spot-bridge (last card) step.
 */
export function getNewCardTrailSteps(card: HadithFlashcard): FlashcardCardStep[] {
  return NEW_CARD_TRAIL.filter((step) => {
    if (step === 'ex2_fill_blank') return Boolean(card.fillBlank);
    if (step === 'ex3_word_order') return Boolean(card.wordOrder);
    if (step === 'ex4_spot_bridge') return Boolean(card.spotBridge);
    return true;
  });
}

/** The step after `step` in this card's trail (the recitation step is the last one). */
export function getNextTrailStep(card: HadithFlashcard, step: FlashcardCardStep): FlashcardCardStep {
  const steps = getNewCardTrailSteps(card);
  const index = steps.indexOf(step);
  if (index < 0 || index + 1 >= steps.length) return 'ex5_mnemonic';
  return steps[index + 1];
}

export function getInitialFlashcardCardStep(item: DailySessionItem): FlashcardCardStep {
  if (item.tier >= 3) return 'tier3_blind';
  if (item.tier === 2) return 'tier2_anchor';
  if (item.isNew && !item.isDueReview) return 'listen';
  return 'ex5_mnemonic';
}

export function getFlashcardTierTitle(tier: FlashcardTier): {
  badge: string;
  instruction: string;
} {
  switch (tier) {
    case 1:
      return {
        badge: 'المستوى ١ · فهم وتدرّج وربط',
        instruction: 'استمع وأضِئ النص، ثم تدرّج من المعنى إلى الفراغ والترتيب والربط فالتسميع.',
      };
    case 2:
      return {
        badge: 'المستوى ٢ · كلمتا البداية والتسميع الصوتي',
        instruction: 'استظهر بقية المقطع غيباً اعتماداً على كلمتي الافتتاح أو استمع للبداية وأكمل بصوتك.',
      };
    case 3:
      return {
        badge: 'المستوى ٣ · استذكار خالص بالعنوان',
        instruction: 'استحضر المقطع كاملاً من الذاكرة بالعنوان فقط دون أي مفاتيح نصية.',
      };
  }
}

export function getFlashcardMasteryContribution(state: FlashcardProgress | undefined): {
  masteryPct: number;
  retentionPct: number;
  isTier3Mastered: boolean;
} {
  if (!state || state.reps <= 0) {
    return {
      masteryPct: 0,
      retentionPct: 0,
      isTier3Mastered: false,
    };
  }

  // Tier 1 passed -> ~32% mastery (cream)
  // Tier 2 reached -> ~70%–78% mastery (amber, unlocks Chain Boss once all 7 passages >= 70%)
  // Tier 3 reached with solid stability -> 86%–98% (Chain Boss pushes total Hadith mastery >= 90%+)
  if (state.tier === 1) {
    return {
      masteryPct: 32,
      retentionPct: Math.min(48, Math.round(22 + state.stabilityDays * 8)),
      isTier3Mastered: false,
    };
  }

  if (state.tier === 2) {
    const bonus = Math.min(10, Math.round(state.stabilityDays * 2));
    return {
      masteryPct: 68 + bonus,
      retentionPct: Math.min(82, Math.round(48 + state.stabilityDays * 7)),
      isTier3Mastered: false,
    };
  }

  // Tier 3 (Blind Cold Recall reached)
  const isStrong = state.stabilityDays >= 3 || state.intervalDays >= 3;
  const masteryPct = isStrong
    ? Math.min(100, 92 + Math.min(8, Math.round(state.stabilityDays)))
    : 85;
  const retentionPct = Math.min(100, Math.round(78 + Math.min(22, state.stabilityDays * 3)));

  return {
    masteryPct,
    retentionPct,
    isTier3Mastered: isStrong,
  };
}
