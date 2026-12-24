/** The daily queue the app used before `planSession`, kept only so that simulate.ts can compare. */
import { getHadithCards, JIBRIL_HADITH_ID } from '../../../src/content/registry.ts';
import type { HadithFlashcard } from '../../../src/content/types.ts';
import { DAILY_NEW_CARDS_LIMIT, type DailyQueueSummary, type DailySessionItem, type FlashcardProgress } from '../../../src/logic/flashcardEngine.ts';

type OldQueue = Omit<DailyQueueSummary, 'waiting' | 'newHeldBack'>;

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
}): OldQueue {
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
