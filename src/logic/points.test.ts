import test from 'node:test';
import assert from 'node:assert/strict';
import { getHadithCards } from '../content/registry';
import { recordChainBossCompletion, recordDailySessionFinished, recordFlashcardRating, recordRepeatRating, type UserProgress } from './lessonEngine';
import { createProgressionContext } from './manuscriptMap';
import { addToDay, dayTotal, finishSessionOfDay, firmnessPercent, passagePoints, precisionPercent, type DayPoints } from './points';
import { createFreshProgress, sanitizeProgressV5 } from './progressStorage';
import { addDaysIso, isoDateToDayNumber } from './dates';

const TODAY = '2026-12-26';
const DAY = isoDateToDayNumber(TODAY)!;
const later = (days: number) => addDaysIso(TODAY, days)!;
const options = { todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext({ todayIso: TODAY }) };
const fresh = () => createFreshProgress(options);
const [A, B] = getHadithCards('nawawi-1').map((c) => c.id);
const voice = (score: number) => ({ score, grade: 'good' as const, weakWordIndices: [] });
const gained = (before: UserProgress, after: UserProgress) => after.xp - before.xp;

test('the table: a new passage 15, a review 10, times the precision', () => {
  assert.equal(passagePoints({ rating: 'good', voiceScore: 100 }, DAY, null), 15);
  assert.equal(passagePoints({ rating: 'good', voiceScore: 100 }, DAY, DAY - 1), 10);
  const rows: [Parameters<typeof precisionPercent>[0], number][] = [
    [{ rating: 'easy' }, 70],
    [{ rating: 'good' }, 70],
    [{ rating: 'hard' }, 50],
    [{ rating: 'good', forgotten: true }, 40],
    [{ rating: 'hard', forgotten: true }, 40],
    [{ rating: 'again' }, 0],
    [{ rating: 'again', voiceScore: 95 }, 0],
    [{ rating: 'good', voiceScore: 87 }, 87],
    [{ rating: 'good', voiceScore: 87, forgotten: true }, 87],
    [{ rating: 'hard', voiceScore: 60 }, 60],
    [{ rating: 'hard', voiceScore: 59 }, 0],
    [{ rating: 'good', voiceScore: 250 }, 100],
    [{ rating: 'good', voiceScore: Number.NaN }, 0],
  ];
  for (const [recall, percent] of rows) assert.equal(precisionPercent(recall), percent, JSON.stringify(recall));
});

test('the table: firmness by days since the passage last gave points', () => {
  const days = [-5, 0, 2, 3, 6, 7, 13, 14, 29, 30, 400];
  assert.deepEqual(days.map(firmnessPercent), [100, 100, 100, 115, 115, 130, 130, 140, 140, 150, 150]);
});

test('each result is rounded, exact halves up', () => {
  assert.equal(passagePoints({ rating: 'good' }, DAY, null), 11, '15 × 0.7 = 10.5');
  assert.equal(passagePoints({ rating: 'hard' }, DAY, null), 8, '15 × 0.5 = 7.5');
  assert.equal(passagePoints({ rating: 'good' }, DAY, DAY - 3), 8, '10 × 0.7 × 1.15 = 8.05');
  assert.equal(passagePoints({ rating: 'hard' }, DAY, DAY - 7), 7, '10 × 0.5 × 1.3 = 6.5');
  assert.equal(passagePoints({ rating: 'good' }, DAY, DAY - 30), 11, '10 × 0.7 × 1.5 = 10.5');
});

test('after 150 points in a day the next ones count for a quarter, however they arrive', () => {
  assert.deepEqual([0, 149, 150, 154, 190, 250].map(dayTotal), [0, 149, 150, 151, 160, 175]);
  let day: DayPoints | null = null;
  let total = 0;
  for (let i = 0; i < 40; i++) {
    const next = addToDay(day, DAY, 7);
    day = next.day;
    total += next.added;
  }
  assert.equal(total, dayTotal(280));
  assert.equal(addToDay(day, DAY + 1, 10).added, 10, 'a new day starts from zero');
});

test('the session of the day gives 20, once a day', () => {
  const first = finishSessionOfDay(null, DAY);
  assert.equal(first.added, 20);
  assert.equal(finishSessionOfDay(first.day, DAY).added, 0);
  assert.equal(finishSessionOfDay(first.day, DAY + 1).added, 20);
  const p = recordDailySessionFinished(fresh(), TODAY);
  assert.equal(p.xp, 20);
  assert.equal(recordDailySessionFinished(p, TODAY).xp, 20);
});

test('a passage gives points once a day, and never when it was forgotten', () => {
  const start = fresh();
  const forgot = recordFlashcardRating(start, A, 'again', TODAY);
  assert.equal(gained(start, forgot), 0);
  const recalled = recordFlashcardRating(forgot, A, 'good', TODAY);
  assert.equal(gained(forgot, recalled), 6, 'still a new passage: 15 × 0.4');
  assert.equal(gained(recalled, recordFlashcardRating(recalled, A, 'easy', TODAY)), 0, 'twice in a day');
  const tomorrow = recordFlashcardRating(recalled, A, 'good', later(1));
  assert.equal(gained(recalled, tomorrow), 7, 'forgotten yesterday does not count today');
});

test('a voice score replaces the rating; under 60 the passage has not given its points yet', () => {
  const start = fresh();
  const low = recordFlashcardRating(start, A, 'hard', TODAY, undefined, voice(55));
  assert.equal(gained(start, low), 0);
  const right = recordFlashcardRating(low, A, 'good', later(1), undefined, voice(90));
  assert.equal(gained(low, right), 14, 'its first right recall: 15 × 0.9 = 13.5');
  assert.equal(gained(right, recordFlashcardRating(right, A, 'good', later(8), undefined, voice(90))), 12, '10 × 0.9 × 1.3 = 11.7');
});

test('the learner’s own rating gives the precision; hesitation only changes the review date', () => {
  const slow = { responseTimeMs: 60_000, hintsUsed: 2, mistakesCount: 1 };
  assert.equal(recordFlashcardRating(fresh(), A, 'good', TODAY, slow).xp, 11);
});

test('a repeat and extra practice give nothing, count for the streak and do not use up the day', () => {
  const learned = recordFlashcardRating(fresh(), A, 'good', TODAY);
  for (const practise of [
    (p: UserProgress) => recordRepeatRating(p, later(1)),
    (p: UserProgress) => recordFlashcardRating(p, A, 'good', later(1), undefined, undefined, { givesPoints: false }),
  ]) {
    const after = practise(learned);
    assert.equal(gained(learned, after), 0);
    assert.equal(after.lastPracticedDate, later(1));
    assert.equal(after.flashcardStates[A].lastPointsDay, DAY);
    assert.equal(gained(after, recordFlashcardRating(after, A, 'good', later(1))), 7);
  }
});

test('a whole hadith counts as each of its passages, with the precision of each', () => {
  let p = fresh();
  for (const id of [A, B]) p = recordFlashcardRating(p, id, 'good', TODAY);
  const recalls = [
    { cardId: A, rating: 'good' as const, voiceScore: 92 },
    { cardId: B, rating: 'hard' as const, forgotten: true },
  ];
  assert.equal(gained(p, recordChainBossCompletion(p, 90, TODAY, 'nawawi-1', recalls)), 0, 'they gave their points today');

  const first = recordChainBossCompletion(p, 90, later(3), 'nawawi-1', recalls);
  assert.equal(gained(p, first), 11 + 5, '10 × 0.92 × 1.15, and 10 × 0.4 × 1.15');
  assert.deepEqual([first.flashcardStates[A].dueDay, first.flashcardStates[A].intervalDays], [p.flashcardStates[A].dueDay, p.flashcardStates[A].intervalDays], 'review dates stay');
  assert.equal(gained(first, recordChainBossCompletion(first, 90, later(3), 'nawawi-1', recalls)), 0);
});

test('once passed, reciting a whole hadith gives points only for the passages that are due', () => {
  let p = fresh();
  for (const id of [A, B]) p = recordFlashcardRating(p, id, 'good', TODAY);
  p = recordChainBossCompletion(p, 90, TODAY, 'nawawi-1');
  p = { ...p, flashcardStates: { ...p.flashcardStates, [B]: { ...p.flashcardStates[B], dueDay: DAY + 20 } } };
  const recalls = [A, B].map((cardId) => ({ cardId, rating: 'good' as const }));
  assert.equal(gained(p, recordChainBossCompletion(p, 90, later(2), 'nawawi-1', recalls)), 7);
});

test('an older save keeps its total, and its passages are reviews since their last rating', () => {
  const p = recordFlashcardRating(fresh(), A, 'good', TODAY);
  const { lastPointsDay: _, ...oldCard } = p.flashcardStates[A];
  const { pointsToday: __, ...oldSave } = { ...p, xp: 540, flashcardStates: { [A]: oldCard } };
  const loaded = sanitizeProgressV5(JSON.parse(JSON.stringify(oldSave)), options);
  assert.equal(loaded.xp, 540);
  assert.equal(loaded.pointsToday, null);
  assert.equal(gained(loaded, recordFlashcardRating(loaded, A, 'good', later(7))), 9, '10 × 0.7 × 1.3');
  const forgot = recordFlashcardRating(loaded, A, 'again', later(7));
  assert.equal(gained(forgot, recordFlashcardRating(forgot, A, 'good', later(7))), 5, '10 × 0.4 × 1.3');
});

test('the points of the day survive a save, and broken values are dropped', () => {
  const p = recordDailySessionFinished(recordFlashcardRating(fresh(), A, 'good', TODAY), TODAY);
  const reload = (raw: unknown) => sanitizeProgressV5(JSON.parse(JSON.stringify(raw)), options);
  assert.deepEqual(reload(p).pointsToday, { day: DAY, earned: 31, sessionDone: true });
  assert.equal(reload(p).flashcardStates[A].lastPointsDay, DAY);
  assert.equal(reload({ ...p, pointsToday: { day: 'x' } }).pointsToday, null);
  const broken = { ...p, flashcardStates: { [A]: { ...p.flashcardStates[A], lastPointsDay: 'x' } } };
  assert.equal('lastPointsDay' in reload(broken).flashcardStates[A], false);
});
