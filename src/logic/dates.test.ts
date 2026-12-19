import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDaysBetween, getLocalDateIso, isoDateToDayNumber } from './dates';
import {
  computeNextStreak,
  INITIAL_USER_PROGRESS,
  recordChainBossCompletion,
  recordFlashcardRating,
  recordStageCompletion,
  createLessonSession,
} from './lessonEngine';
import { HADITH_STAGES } from '../data/hadithJibril';

/** Runs `fn` with the process time zone temporarily set to `tz`. */
function withTimeZone<T>(tz: string, fn: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = tz;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

// ---------------------------------------------------------------------------
// getLocalDateIso
// ---------------------------------------------------------------------------

test('getLocalDateIso returns the LOCAL date, not the UTC date (UTC+3 at 1 a.m.)', () => {
  // 2026-03-10 22:30 UTC = 2026-03-11 01:30 in Riyadh
  const instant = new Date('2026-03-10T22:30:00Z');
  withTimeZone('Asia/Riyadh', () => {
    assert.equal(getLocalDateIso(instant), '2026-03-11');
  });
  assert.equal(instant.toISOString().slice(0, 10), '2026-03-10'); // the old, wrong value
});

test('getLocalDateIso works west of UTC too (UTC−5 late evening)', () => {
  // 2026-07-01 02:00 UTC = 2026-06-30 22:00 in New York (EDT)
  withTimeZone('America/New_York', () => {
    assert.equal(getLocalDateIso(new Date('2026-07-01T02:00:00Z')), '2026-06-30');
  });
});

test('getLocalDateIso pads months and days and defaults to now', () => {
  withTimeZone('UTC', () => {
    assert.equal(getLocalDateIso(new Date('2027-01-05T12:00:00Z')), '2027-01-05');
  });
  assert.match(getLocalDateIso(), /^\d{4}-\d{2}-\d{2}$/);
});

// ---------------------------------------------------------------------------
// Calendar math
// ---------------------------------------------------------------------------

test('calendarDaysBetween counts calendar days across month, year and leap boundaries', () => {
  assert.equal(calendarDaysBetween('2026-01-31', '2026-02-01'), 1);
  assert.equal(calendarDaysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(calendarDaysBetween('2028-02-28', '2028-02-29'), 1); // leap year
  assert.equal(calendarDaysBetween('2027-02-28', '2027-03-01'), 1); // non-leap year
  assert.equal(calendarDaysBetween('2026-03-10', '2026-03-10'), 0);
  assert.equal(calendarDaysBetween('2026-03-12', '2026-03-10'), -2);
});

test('calendarDaysBetween is unaffected by daylight-saving transitions in any time zone', () => {
  // Europe DST starts 2026-03-29 and ends 2026-10-25; US DST starts 2026-03-08.
  for (const tz of ['Europe/Paris', 'America/New_York', 'Asia/Riyadh', 'Australia/Lord_Howe']) {
    withTimeZone(tz, () => {
      assert.equal(calendarDaysBetween('2026-03-28', '2026-03-29'), 1, tz);
      assert.equal(calendarDaysBetween('2026-03-29', '2026-03-30'), 1, tz);
      assert.equal(calendarDaysBetween('2026-10-24', '2026-10-25'), 1, tz);
      assert.equal(calendarDaysBetween('2026-03-07', '2026-03-09'), 2, tz);
    });
  }
});

test('isoDateToDayNumber rejects malformed or impossible dates', () => {
  assert.equal(isoDateToDayNumber('2026-02-30'), null);
  assert.equal(isoDateToDayNumber('2026-13-01'), null);
  assert.equal(isoDateToDayNumber('2026-1-5'), null);
  assert.equal(isoDateToDayNumber('not a date'), null);
  assert.equal(isoDateToDayNumber('1970-01-02'), 1);
});

// ---------------------------------------------------------------------------
// computeNextStreak
// ---------------------------------------------------------------------------

test('computeNextStreak: first practice ever starts at 1', () => {
  assert.equal(computeNextStreak(1, null, '2026-12-19'), 1);
  assert.equal(computeNextStreak(7, null, '2026-12-19'), 1);
});

test('computeNextStreak: practising again the same day keeps the streak', () => {
  assert.equal(computeNextStreak(4, '2026-12-19', '2026-12-19'), 4);
});

test('computeNextStreak: the next calendar day adds one', () => {
  assert.equal(computeNextStreak(4, '2026-12-18', '2026-12-19'), 5);
});

test('computeNextStreak: a gap of 2+ days restarts at 1', () => {
  assert.equal(computeNextStreak(4, '2026-12-17', '2026-12-19'), 1);
  assert.equal(computeNextStreak(30, '2026-01-01', '2026-12-19'), 1);
});

test('computeNextStreak: month, year and leap-day boundaries count as the next day', () => {
  assert.equal(computeNextStreak(2, '2026-01-31', '2026-02-01'), 3);
  assert.equal(computeNextStreak(2, '2026-12-31', '2027-01-01'), 3);
  assert.equal(computeNextStreak(2, '2028-02-28', '2028-02-29'), 3);
  assert.equal(computeNextStreak(2, '2028-02-29', '2028-03-01'), 3);
  assert.equal(computeNextStreak(2, '2027-02-28', '2027-03-02'), 1);
});

test('computeNextStreak: a last date in the future or an unreadable date restarts at 1 (as before)', () => {
  assert.equal(computeNextStreak(5, '2026-12-20', '2026-12-19'), 1);
  assert.equal(computeNextStreak(5, 'garbage', '2026-12-19'), 1);
});

test('computeNextStreak: Riyadh learner at 1 a.m. continues yesterday’s local streak', () => {
  // Practised on the evening of 2026-03-10 (local), then at 01:30 local on 2026-03-11.
  const lastLocal = withTimeZone('Asia/Riyadh', () => getLocalDateIso(new Date('2026-03-10T17:00:00Z')));
  const todayLocal = withTimeZone('Asia/Riyadh', () => getLocalDateIso(new Date('2026-03-10T22:30:00Z')));
  assert.equal(lastLocal, '2026-03-10');
  assert.equal(todayLocal, '2026-03-11');
  assert.equal(computeNextStreak(3, lastLocal, todayLocal), 4);
});

// ---------------------------------------------------------------------------
// The reducers all share the same streak rule
// ---------------------------------------------------------------------------

test('every progress reducer applies the shared streak rule', () => {
  const base = { ...INITIAL_USER_PROGRESS, streakDays: 3, lastPracticedDate: '2026-12-18' };
  const stage = HADITH_STAGES[0];
  const nextDay = '2026-12-19';
  const afterGap = '2026-12-25';

  const session = { ...createLessonSession(stage, true), phase: 'summary' as const };
  assert.equal(recordStageCompletion(base, stage, session, nextDay).streakDays, 4);
  assert.equal(recordStageCompletion(base, stage, session, afterGap).streakDays, 1);
  assert.equal(recordFlashcardRating(base, 'jibril-c1', 'good', nextDay).streakDays, 4);
  assert.equal(recordFlashcardRating(base, 'jibril-c1', 'good', '2026-12-18').streakDays, 3);
  assert.equal(recordChainBossCompletion(base, 90, nextDay).streakDays, 4);
  assert.equal(recordChainBossCompletion({ ...base, lastPracticedDate: null }, 90, nextDay).streakDays, 1);
});
