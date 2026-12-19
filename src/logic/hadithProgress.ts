/**
 * Unlock and mastery rules across hadiths (pure).
 *
 * - The current hadith is the first one in path order whose status is `learning`;
 *   new cards come only from it.
 * - A hadith becomes `learned` when every card has been introduced and either its
 *   Chain Boss is passed, or (no Chain Boss) every card was recalled once at tier 2+
 *   with a final rating of good or easy. The next locked hadith then becomes `learning`.
 * - Mastery never blocks progress: 90% only sets the `masteredAt` badge.
 */
import {
  createLockedHadithState,
  type HadithProgressState,
  type UserProgress,
} from './lessonEngine';

export const MASTERY_BADGE_THRESHOLD = 90;

export interface ProgressionContext {
  /** Hadiths available in this build (reviewed, plus drafts in dev), in path order. */
  pathIds: string[];
  getCardIds: (hadithId: string) => string[];
  hasChainBoss: (hadithId: string) => boolean;
  /** Mastery percentage of a hadith, used only for the badge. */
  masteryOf: (progress: UserProgress, hadithId: string) => number;
  /** Learner's local date, stamped on unlock / learned / mastered events. */
  todayIso: string;
}

export function getHadithState(progress: UserProgress, hadithId: string): HadithProgressState {
  return progress.hadithStates?.[hadithId] ?? createLockedHadithState();
}

/** First hadith in path order whose status is `learning`. */
export function getCurrentHadithId(progress: UserProgress, pathIds: string[]): string | null {
  return pathIds.find((id) => getHadithState(progress, id).status === 'learning') ?? null;
}

/** Hadiths whose cards are reviewed: every `learning` and `learned` one, in path order. */
export function getReviewHadithIds(progress: UserProgress, pathIds: string[]): string[] {
  return pathIds.filter((id) => getHadithState(progress, id).status !== 'locked');
}

export interface HadithRequirement {
  hadithId: string;
  cardCount: number;
  unseenCardCount: number;
  hasChainBoss: boolean;
  chainBossPassed: boolean;
  /** Cards still needing a tier-2+ good/easy recall (hadiths without a Chain Boss). */
  reviewsRemaining: number;
  /** All conditions to become `learned` are met. */
  isComplete: boolean;
  /** What is missing once every card has been introduced. */
  missing: 'new_cards' | 'chain_boss' | 'reviews' | null;
}

export function getHadithRequirement(
  progress: UserProgress,
  hadithId: string,
  ctx: Pick<ProgressionContext, 'getCardIds' | 'hasChainBoss'>
): HadithRequirement {
  const cardIds = ctx.getCardIds(hadithId);
  const states = progress.flashcardStates ?? {};
  const unseenCardCount = cardIds.filter((id) => !states[id]).length;
  const hasChainBoss = ctx.hasChainBoss(hadithId);
  const chainBossPassed = getHadithState(progress, hadithId).chainBossPassed;
  const reviewsRemaining = hasChainBoss ? 0 : cardIds.filter((id) => !states[id]?.tier2PlusPassed).length;
  const allIntroduced = cardIds.length > 0 && unseenCardCount === 0;
  const isComplete = allIntroduced && (hasChainBoss ? chainBossPassed : reviewsRemaining === 0);
  let missing: HadithRequirement['missing'] = null;
  if (!allIntroduced) missing = 'new_cards';
  else if (hasChainBoss && !chainBossPassed) missing = 'chain_boss';
  else if (!hasChainBoss && reviewsRemaining > 0) missing = 'reviews';
  return {
    hadithId,
    cardCount: cardIds.length,
    unseenCardCount,
    hasChainBoss,
    chainBossPassed,
    reviewsRemaining,
    isComplete,
    missing,
  };
}

function withHadithState(
  progress: UserProgress,
  hadithId: string,
  patch: Partial<HadithProgressState>
): UserProgress {
  return {
    ...progress,
    hadithStates: {
      ...progress.hadithStates,
      [hadithId]: { ...getHadithState(progress, hadithId), ...patch },
    },
  };
}

/**
 * Ensures every available hadith has a state and that there is a current hadith:
 * when none is `learning`, the first locked hadith in path order is unlocked.
 */
export function reconcileHadithStates(
  progress: UserProgress,
  ctx: Pick<ProgressionContext, 'pathIds' | 'todayIso'>
): UserProgress {
  let next = progress;
  const missing = ctx.pathIds.filter((id) => !next.hadithStates?.[id]);
  if (missing.length > 0) {
    const hadithStates = { ...next.hadithStates };
    for (const id of missing) hadithStates[id] = createLockedHadithState();
    next = { ...next, hadithStates };
  }
  if (!getCurrentHadithId(next, ctx.pathIds)) {
    const firstLocked = ctx.pathIds.find((id) => getHadithState(next, id).status === 'locked');
    if (firstLocked) {
      next = withHadithState(next, firstLocked, { status: 'learning', unlockedAt: ctx.todayIso });
    }
  }
  return next;
}

/**
 * Applies the unlock and badge rules until nothing changes. Returns the same object
 * when no rule applies (so React state is not needlessly replaced).
 */
export function applyHadithProgression(progress: UserProgress, ctx: ProgressionContext): UserProgress {
  let next = reconcileHadithStates(progress, ctx);

  // Learned → unlock the next hadith (cascades if several are already complete).
  for (let guard = 0; guard < ctx.pathIds.length; guard++) {
    const current = getCurrentHadithId(next, ctx.pathIds);
    if (!current || !getHadithRequirement(next, current, ctx).isComplete) break;
    next = withHadithState(next, current, { status: 'learned', learnedAt: ctx.todayIso });
    next = reconcileHadithStates(next, ctx);
  }

  // Mastered badge: never a gate, set once.
  for (const id of ctx.pathIds) {
    const state = getHadithState(next, id);
    if (state.status === 'learned' && !state.masteredAt && ctx.masteryOf(next, id) >= MASTERY_BADGE_THRESHOLD) {
      next = withHadithState(next, id, { masteredAt: ctx.todayIso });
    }
  }
  return next;
}

/** The hadith after `hadithId` in path order, or null for the last one (#42). */
export function getNextHadithId(hadithId: string, pathIds: string[]): string | null {
  const index = pathIds.indexOf(hadithId);
  return index >= 0 && index + 1 < pathIds.length ? pathIds[index + 1] : null;
}
