import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStreakUpdate,
  getDisplayedStreak,
  getStreakTodayIso,
  isStreakFreezeAvailable,
  practiceStreakFields,
  STREAK_FREEZE_COOLDOWN_DAYS,
} from './streak';
import { addDaysIso, dayNumberToIso, isoDateToDayNumber } from './dates';
import { INITIAL_USER_PROGRESS, recordFlashcardRating, type UserProgress } from './lessonEngine';

const fields = (streakDays: number, lastPracticedDate: string | null, streakFreezeUsedFor: string | null = null) => ({
  streakDays,
  lastPracticedDate,
  streakFreezeUsedFor,
});

const progressWith = (over: Partial<UserProgress>): UserProgress => ({ ...INITIAL_USER_PROGRESS, ...over });

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

test('dayNumberToIso is the inverse of isoDateToDayNumber, across month/year/leap boundaries', () => {
  for (const iso of ['1970-01-01', '2026-01-31', '2026-12-31', '2027-01-01', '2028-02-29', '2028-03-01']) {
    assert.equal(dayNumberToIso(isoDateToDayNumber(iso) as number), iso);
  }
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2028-03-01', -1), '2028-02-29');
  assert.equal(addDaysIso('garbage', 1), null);
});

// ---------------------------------------------------------------------------
// computeStreakUpdate
// ---------------------------------------------------------------------------

test('streak: first practice, same day and consecutive days', () => {
  assert.deepEqual(computeStreakUpdate(fields(1, null), '2026-12-19'), { streakDays: 1, freezeUsedFor: null });
  assert.deepEqual(computeStreakUpdate(fields(4, '2026-12-19'), '2026-12-19'), { streakDays: 4, freezeUsedFor: null });
  assert.deepEqual(computeStreakUpdate(fields(4, '2026-12-18'), '2026-12-19'), { streakDays: 5, freezeUsedFor: null });
});

test('streak: a gap of 2 with a freeze available continues (+1) and records the missed day', () => {
  assert.deepEqual(computeStreakUpdate(fields(10, '2026-12-17'), '2026-12-19'), {
    streakDays: 11,
    freezeUsedFor: '2026-12-18',
  });
});

test('streak: a gap of 2 with the freeze used less than 7 days before resets', () => {
  // Freeze covered 2026-12-13; the next missed day 2026-12-18 is only 5 days later.
  assert.deepEqual(computeStreakUpdate(fields(10, '2026-12-17', '2026-12-13'), '2026-12-19'), {
    streakDays: 1,
    freezeUsedFor: '2026-12-13',
  });
});

test('streak: a gap of 3 or more resets, freeze or not', () => {
  assert.equal(computeStreakUpdate(fields(10, '2026-12-16'), '2026-12-19').streakDays, 1);
  assert.equal(computeStreakUpdate(fields(10, '2026-12-01'), '2026-12-19').streakDays, 1);
  assert.equal(computeStreakUpdate(fields(10, '2026-12-16'), '2026-12-19').freezeUsedFor, null);
});

test('streak: a freeze is available again exactly 7 days after the day it covered', () => {
  assert.equal(STREAK_FREEZE_COOLDOWN_DAYS, 7);
  assert.equal(isStreakFreezeAvailable(null, '2026-12-18'), true);
  assert.equal(isStreakFreezeAvailable('2026-12-11', '2026-12-17'), false); // 6 days
  assert.equal(isStreakFreezeAvailable('2026-12-11', '2026-12-18'), true); // 7 days
  // Missed 2026-12-11 (covered), then missed 2026-12-18 exactly 7 days later: covered again.
  assert.deepEqual(computeStreakUpdate(fields(9, '2026-12-17', '2026-12-11'), '2026-12-19'), {
    streakDays: 10,
    freezeUsedFor: '2026-12-18',
  });
});

test('streak: month and year boundaries, with and without a freeze', () => {
  assert.equal(computeStreakUpdate(fields(2, '2026-01-31'), '2026-02-01').streakDays, 3);
  assert.equal(computeStreakUpdate(fields(2, '2026-12-31'), '2027-01-01').streakDays, 3);
  // Missed 2027-01-01 (year boundary) → freeze covers it.
  assert.deepEqual(computeStreakUpdate(fields(5, '2026-12-31'), '2027-01-02'), {
    streakDays: 6,
    freezeUsedFor: '2027-01-01',
  });
  // Missed 2028-02-29 (leap day) → covered; 2027-02-28 → 2027-03-02 misses 03-01 only.
  assert.equal(computeStreakUpdate(fields(5, '2028-02-28'), '2028-03-01').freezeUsedFor, '2028-02-29');
  assert.equal(computeStreakUpdate(fields(5, '2027-02-28'), '2027-03-02').freezeUsedFor, '2027-03-01');
  // Cooldown measured across a month boundary: covered 01-28, next miss 02-04 (7 days) → available.
  assert.equal(isStreakFreezeAvailable('2026-01-28', '2026-02-04'), true);
  assert.equal(isStreakFreezeAvailable('2026-01-28', '2026-02-03'), false);
});

test('streak: a last date in the future or unreadable restarts at 1', () => {
  assert.equal(computeStreakUpdate(fields(5, '2026-12-20'), '2026-12-19').streakDays, 1);
  assert.equal(computeStreakUpdate(fields(5, 'garbage'), '2026-12-19').streakDays, 1);
});

// ---------------------------------------------------------------------------
// getDisplayedStreak
// ---------------------------------------------------------------------------

test('displayed streak: active when practised today or yesterday', () => {
  assert.deepEqual(getDisplayedStreak(progressWith({ streakDays: 6, lastPracticedDate: '2026-12-19' }), '2026-12-19'), {
    days: 6,
    status: 'active',
    freezeAvailable: true,
  });
  assert.equal(getDisplayedStreak(progressWith({ streakDays: 6, lastPracticedDate: '2026-12-18' }), '2026-12-19').status, 'active');
});

test('displayed streak: protected when only yesterday was missed and a freeze can cover it', () => {
  const d = getDisplayedStreak(progressWith({ streakDays: 6, lastPracticedDate: '2026-12-17' }), '2026-12-19');
  assert.deepEqual(d, { days: 6, status: 'protected', freezeAvailable: true });
});

test('displayed streak: broken shows 0 (the stale stored streak is never shown)', () => {
  // A week away: the stored 12 must not be shown.
  assert.deepEqual(getDisplayedStreak(progressWith({ streakDays: 12, lastPracticedDate: '2026-12-12' }), '2026-12-19'), {
    days: 0,
    status: 'broken',
    freezeAvailable: true,
  });
  // Missed yesterday but the freeze was used 3 days before → broken, no snowflake.
  const used = getDisplayedStreak(
    progressWith({ streakDays: 6, lastPracticedDate: '2026-12-17', streakFreezeUsedFor: '2026-12-15' }),
    '2026-12-19'
  );
  assert.deepEqual(used, { days: 0, status: 'broken', freezeAvailable: false });
  // Never practised.
  assert.equal(getDisplayedStreak(INITIAL_USER_PROGRESS, '2026-12-19').days, 0);
});

// ---------------------------------------------------------------------------
// Reducers and the dev day offset
// ---------------------------------------------------------------------------

test('the dev day offset shifts the streak today (0 in production)', () => {
  assert.equal(getStreakTodayIso({ dayOffset: 0 }, '2026-12-19'), '2026-12-19');
  assert.equal(getStreakTodayIso({ dayOffset: 2 }, '2026-12-31'), '2027-01-02');
  const fields2 = practiceStreakFields(
    progressWith({ streakDays: 4, lastPracticedDate: '2026-12-19', dayOffset: 2 }),
    '2026-12-19'
  );
  assert.deepEqual(fields2, { streakDays: 5, lastPracticedDate: '2026-12-21', streakFreezeUsedFor: '2026-12-20' });
});

test('a reducer records the freeze it used and the next freeze waits 7 days', () => {
  const card = 'nawawi-2-c1';
  let p = progressWith({ streakDays: 8, lastPracticedDate: '2026-12-10' });
  p = recordFlashcardRating(p, card, 'good', '2026-12-12'); // missed 12-11 → freeze
  assert.equal(p.streakDays, 9);
  assert.equal(p.streakFreezeUsedFor, '2026-12-11');
  p = recordFlashcardRating(p, card, 'good', '2026-12-13');
  p = recordFlashcardRating(p, card, 'good', '2026-12-15'); // missed 12-14: only 3 days later → reset
  assert.equal(p.streakDays, 1);
  assert.equal(p.streakFreezeUsedFor, '2026-12-11');
  assert.equal(addDaysIso('2026-12-11', 7), '2026-12-18');
});
