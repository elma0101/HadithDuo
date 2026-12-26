import test from 'node:test';
import assert from 'node:assert/strict';
import v4Snapshot from './__fixtures__/v4-progress-snapshot.json';
import v5Snapshot from './__fixtures__/v5-progress-snapshot.json';
import {
  applyOnboardingMigration,
  createFreshProgress,
  hasLearnerActivity,
  loadProgress,
  migrateV4ToV5,
  PROGRESS_KEY_V5,
  sanitizeProgressV5,
  type LoadOptions,
} from './progressStorage';
import { createProgressionContext } from './manuscriptMap';
import { INITIAL_USER_PROGRESS } from './lessonEngine';
import { DAILY_GOAL_OPTIONS, dailyGoalDetail, dailyGoalShort } from './dailyGoal';
import { formatNumber } from './numbers';

const TODAY = '2026-12-23';
const options = (todayIso = TODAY): LoadOptions => ({
  todayIso,
  allowDayOffset: false,
  progression: createProgressionContext({ todayIso }),
});
const storageWith = (value: unknown) => ({
  getItem: (key: string) => (key === PROGRESS_KEY_V5 ? JSON.stringify(value) : null),
  setItem: () => {},
});

test('a fresh learner has not completed onboarding and gets no notice card', () => {
  const p = createFreshProgress(options());
  assert.equal(p.onboardingCompletedAt, null);
  assert.equal(p.goalNoticePending, false);
  assert.equal(p.streakFreezeUsedFor, null);
  assert.equal(p.streakFreezeNoticeShownFor, null);
  assert.equal(hasLearnerActivity(p), false);
});

test('a pre-Phase-4 v5 save loads unchanged, plus the new fields (existing learner skips onboarding)', () => {
  const { progress, source } = loadProgress(storageWith(v5Snapshot), options());
  assert.equal(source, 'v5');
  // Every field that existed before this phase keeps its value.
  for (const [key, value] of Object.entries(v5Snapshot)) {
    if (key === 'hadithStates') continue;
    assert.deepEqual(progress[key as keyof typeof progress], value, `field ${key} changed`);
  }
  // Saved hadith states are kept; hadiths published since then are added, locked.
  for (const [id, state] of Object.entries(v5Snapshot.hadithStates)) assert.deepEqual(progress.hadithStates[id], state, id);
  for (const [id, state] of Object.entries(progress.hadithStates)) {
    if (!(id in v5Snapshot.hadithStates)) assert.equal(state.status, 'locked', `${id} added locked`);
  }
  assert.equal(progress.onboardingCompletedAt, TODAY);
  assert.equal(progress.goalNoticePending, true);
  assert.equal(progress.streakFreezeUsedFor, null);
  assert.deepEqual(progress.reminder, { enabled: false, time: '20:00' }); // PR B: off until chosen
});

test('a v4 learner migrated to v5 also skips onboarding', () => {
  const p = migrateV4ToV5(v4Snapshot, options());
  assert.equal(p.onboardingCompletedAt, TODAY);
  assert.equal(p.goalNoticePending, true);
});

test('the migration runs once: a dismissed notice and a completed onboarding are kept', () => {
  const saved = { ...v5Snapshot, onboardingCompletedAt: '2026-12-01', goalNoticePending: false };
  const p = sanitizeProgressV5(saved, options());
  assert.equal(p.onboardingCompletedAt, '2026-12-01');
  assert.equal(p.goalNoticePending, false);
});

test('a v5 save with no activity yet still shows onboarding', () => {
  const p = sanitizeProgressV5({ ...INITIAL_USER_PROGRESS }, options());
  assert.equal(p.onboardingCompletedAt, null);
  assert.equal(p.goalNoticePending, false);
  assert.equal(applyOnboardingMigration(p, TODAY), p);
});

test('bad values in the new fields fall back safely', () => {
  const p = sanitizeProgressV5(
    {
      ...v5Snapshot,
      onboardingCompletedAt: 'yesterday',
      goalNoticePending: 'yes',
      streakFreezeUsedFor: 42,
      streakFreezeNoticeShownFor: '2026-02-30',
    },
    options()
  );
  assert.equal(p.onboardingCompletedAt, TODAY); // invalid → null → existing learner → today
  assert.equal(p.goalNoticePending, true);
  assert.equal(p.streakFreezeUsedFor, null);
  assert.equal(p.streakFreezeNoticeShownFor, null);
});

test('the three daily goals set 3, 5 and 8 new cards, with honest minute labels', () => {
  assert.deepEqual(DAILY_GOAL_OPTIONS.map((o) => [o.name, o.cards]), [
    ['خفيف', 3],
    ['منتظم', 5],
    ['مكثف', 8],
  ]);
  assert.equal(dailyGoalDetail(DAILY_GOAL_OPTIONS[0], formatNumber), '3 مقاطع جديدة يوميًا · نحو 10 دقائق');
  assert.equal(dailyGoalDetail(DAILY_GOAL_OPTIONS[2], formatNumber), '8 مقاطع جديدة يوميًا · نحو 20 دقيقة');
  assert.equal(dailyGoalShort(DAILY_GOAL_OPTIONS[1], formatNumber), '5 مقاطع · نحو 15 دقيقة');
});
