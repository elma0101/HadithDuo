import test from 'node:test';
import assert from 'node:assert/strict';
import { getHadithCards, listHadiths } from '../content/registry';
import { computeNextFlashcardState, getInitialFlashcardCardStep } from './flashcardEngine';
import { recordRepeatRating, type UserProgress } from './lessonEngine';
import { createProgressionContext, getDailySessionSummaryForProgress, getRepeatItemsForProgress } from './manuscriptMap';
import { createFreshProgress } from './progressStorage';

const TODAY = '2026-12-24';
const ID = 'nawawi-1';
const cards = getHadithCards(ID);

function withCards(status: 'learned' | 'learning' | 'locked', met: number): UserProgress {
  const p = createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext({ todayIso: TODAY }) });
  const base = p.hadithStates[ID];
  return {
    ...p,
    hadithStates: { ...p.hadithStates, [ID]: { ...base, status } },
    flashcardStates: Object.fromEntries(cards.slice(0, met).map((c) => [c.id, computeNextFlashcardState(undefined, c.id, 'good', 100)])),
  };
}

test('a learned hadith repeats all its cards in order, each from the listening step', () => {
  assert.ok(listHadiths().some((h) => h.id === ID));
  const items = getRepeatItemsForProgress(withCards('learned', cards.length), ID);
  assert.deepEqual(items.map((i) => i.card.id), cards.map((c) => c.id));
  assert.ok(items.every((i) => getInitialFlashcardCardStep(i) === 'listen' && i.hadithId === ID));
});

test('a hadith being learned repeats only the cards already met; a locked one repeats nothing', () => {
  assert.deepEqual(getRepeatItemsForProgress(withCards('learning', 1), ID).map((i) => i.card.id), [cards[0].id]);
  assert.equal(getRepeatItemsForProgress(withCards('learning', 0), ID).length, 0);
  assert.equal(getRepeatItemsForProgress(withCards('locked', cards.length), ID).length, 0);
});

test('repeating gives points and the streak, and changes no card, hadith or daily session', () => {
  const before = withCards('learned', cards.length);
  let after = before;
  for (const rating of ['again', 'hard', 'good', 'easy', 'easy'] as const) after = recordRepeatRating(after, rating, TODAY);
  assert.equal(after.xp, before.xp + 2 + 8 + 12 + 18 + 18);
  assert.equal(after.lastPracticedDate, TODAY);
  assert.deepEqual(after.flashcardStates, before.flashcardStates);
  assert.deepEqual(after.hadithStates, before.hadithStates);
  assert.equal(after.newCardsIntroducedCount, before.newCardsIntroducedCount);
  const session = (p: UserProgress) => getDailySessionSummaryForProgress(p, false, { todayIso: TODAY });
  assert.deepEqual(session(after), session(before));
});
