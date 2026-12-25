import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectHadithMilestone,
  layoutPath,
  sessionButtonText,
  starState,
  streakWeek,
  studentX,
  volumeTheme,
} from './pathView';
import { applyProgressionRules, buildHadithPathNodes, createProgressionContext, getDailySessionSummaryForProgress } from './manuscriptMap';
import { createFreshProgress, loadProgress, saveProgress } from './progressStorage';
import { INITIAL_USER_PROGRESS, type UserProgress } from './lessonEngine';
import { getDisplayedStreak, practiceStreakFields } from './streak';

const DEV = { includeDrafts: true };
const TODAY = '2026-12-24'; // a Thursday
const ctx = { contentOptions: DEV, todayIso: TODAY };
const fresh = (): UserProgress =>
  createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext(ctx) });

test('star state for each kind of path node', () => {
  assert.equal(starState({ state: 'learning', isCurrent: true }), 'current');
  assert.equal(starState({ state: 'learning', isCurrent: false }), 'learning');
  assert.equal(starState({ state: 'learned', isCurrent: false }), 'learned');
  assert.equal(starState({ state: 'mastered', isCurrent: false }), 'mastered');
  assert.equal(starState({ state: 'locked', isCurrent: false }), 'locked');
  assert.equal(starState({ state: 'coming_soon', isCurrent: false }), 'coming_soon');
  const nodes = buildHadithPathNodes(fresh(), ctx);
  assert.equal(nodes.filter((n) => starState(n) === 'current').length, 1, 'a fresh install has one current star');
});

test('a learner from an older version with two hadiths in progress has one current star', () => {
  const p = fresh();
  const [first] = buildHadithPathNodes(p, ctx).filter((n) => n.isAvailable);
  const second = buildHadithPathNodes(p, ctx).filter((n) => n.isAvailable)[1];
  const two: UserProgress = {
    ...p,
    hadithStates: {
      ...p.hadithStates,
      [first.hadith.id]: { ...p.hadithStates[first.hadith.id], status: 'learning' },
      [second.hadith.id]: { ...(p.hadithStates[second.hadith.id] ?? p.hadithStates[first.hadith.id]), status: 'learning' },
    },
  };
  const states = buildHadithPathNodes(two, ctx).map(starState);
  assert.equal(states.filter((s) => s === 'current').length, 1);
  assert.equal(states.filter((s) => s === 'learning').length, 1);
});

test('session button text for every combination of new and due', () => {
  assert.deepEqual(sessionButtonText({ newCount: 3, dueCount: 5 }), {
    label: 'ابدأ جلسة اليوم',
    detail: '٣ جديدة، ٥ مراجعات',
    extraPractice: false,
  });
  assert.equal(sessionButtonText({ newCount: 3, dueCount: 0 }).detail, '٣ جديدة');
  assert.equal(sessionButtonText({ newCount: 0, dueCount: 1 }).detail, 'مراجعة واحدة');
  assert.equal(sessionButtonText({ newCount: 4, dueCount: 2 }).detail, '٤ جديدة، مراجعتان');
  assert.equal(sessionButtonText({ newCount: 1, dueCount: 10 }).detail, 'جديدة واحدة، ١٠ مراجعات');
  assert.equal(sessionButtonText({ newCount: 2, dueCount: 0 }).detail, 'جديدتان');
  // Never a middle dot beside a digit: «٢ ·» reads as «٢٠».
  assert.ok(!/[٠-٩] ·|· [٠-٩]/.test(sessionButtonText({ newCount: 4, dueCount: 3 }).detail ?? ''));
  assert.equal(sessionButtonText({ newCount: 0, dueCount: 12 }).detail, '١٢ مراجعة');
  assert.deepEqual(sessionButtonText({ newCount: 0, dueCount: 0 }), {
    label: 'مراجعة إضافية سريعة',
    detail: null,
    extraPractice: true,
  });
  // Only the whole recitation is left: it is the button, but never before today's work.
  assert.deepEqual(sessionButtonText({ newCount: 0, dueCount: 0 }, true), { label: 'سمّع الحديث كاملًا', detail: null, extraPractice: false });
  assert.equal(sessionButtonText({ newCount: 0, dueCount: 2 }, true).label, 'ابدأ جلسة اليوم');
  const summary = getDailySessionSummaryForProgress(fresh(), false, ctx);
  assert.equal(sessionButtonText(summary).label, 'ابدأ جلسة اليوم', 'a fresh install has work to do');
});

test('finishing a hadith: learned, then the next star; mastered; nothing; the last hadith', () => {
  let p = fresh();
  const nodes0 = buildHadithPathNodes(p, ctx);
  const first = nodes0.find((n) => n.isCurrent)!;
  const before = p;
  // The current hadith becomes learned; the real unlock rules then open the next one.
  p = applyProgressionRules(
    {
      ...p,
      hadithStates: {
        ...p.hadithStates,
        [first.hadith.id]: { ...p.hadithStates[first.hadith.id], status: 'learned', learnedAt: TODAY, chainBossPassed: true },
      },
    },
    createProgressionContext(ctx)
  );
  const nodes1 = buildHadithPathNodes(p, ctx);
  const m = detectHadithMilestone(before, p, nodes1);
  assert.equal(p.hadithStates[first.hadith.id].status, 'learned', 'the fixture finishes the hadith');
  {
    assert.equal(m?.kind, 'learned');
    assert.equal(m?.hadithId, first.hadith.id);
    const next = nodes1.find((n) => n.isCurrent);
    assert.equal(m?.nextHadithId, next && next.hadith.order > first.hadith.order ? next.hadith.id : null);
  }
  assert.equal(detectHadithMilestone(p, p, nodes1), null, 'nothing changed → nothing plays');

  const learned = { status: 'learned' as const, unlockedAt: TODAY, learnedAt: TODAY, chainBossPassed: true, chainBossBestScore: 90, masteredAt: null };
  const a = { hadithStates: { 'nawawi-1': learned } };
  const b = { hadithStates: { 'nawawi-1': { ...learned, masteredAt: TODAY } } };
  const lastNodes = [{ hadith: { id: 'nawawi-42', order: 42 }, isCurrent: false, state: 'learned' }] as never;
  assert.deepEqual(detectHadithMilestone(a, b, buildHadithPathNodes(fresh(), ctx)), { kind: 'mastered', hadithId: 'nawawi-1', nextHadithId: null });
  assert.deepEqual(
    detectHadithMilestone({ hadithStates: {} }, { hadithStates: { 'nawawi-42': learned } }, lastNodes),
    { kind: 'learned', hadithId: 'nawawi-42', nextHadithId: null },
    'after hadith 42 there is no next star'
  );
});

test('7-day squares: practised days, a protection day, a broken streak, a new learner', () => {
  const base = { ...INITIAL_USER_PROGRESS, dayOffset: 0 };
  assert.deepEqual(streakWeek(base, TODAY).map((d) => d.square), Array(7).fill('empty'));
  assert.deepEqual(streakWeek(base, TODAY).map((d) => d.initial), ['ج', 'س', 'ح', 'ن', 'ث', 'ر', 'خ']);
  assert.equal(streakWeek(base, TODAY)[6].iso, TODAY);

  // 4 days ending today
  const four = { ...base, streakDays: 4, lastPracticedDate: TODAY, streakFreezeUsedFor: null };
  assert.deepEqual(streakWeek(four, TODAY).map((d) => d.square).join(','), 'empty,empty,empty,practised,practised,practised,practised');

  // practised 12-18 … 12-21, missed 12-22 (covered), practised 12-23 and 12-24: streak 6
  let p: UserProgress = { ...base };
  for (const day of ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-23', '2026-12-24']) {
    p = { ...p, ...practiceStreakFields(p, day) };
  }
  assert.equal(p.streakDays, 6);
  assert.equal(p.streakFreezeUsedFor, '2026-12-22');
  assert.deepEqual(
    streakWeek(p, TODAY).map((d) => d.square).join(','),
    'practised,practised,practised,practised,protected,practised,practised'
  );

  // broken: last practice 4 days ago after a 2-day streak; the days practised still show
  const broken = { ...base, streakDays: 2, lastPracticedDate: '2026-12-20', streakFreezeUsedFor: null };
  assert.equal(getDisplayedStreak(broken, TODAY).status, 'broken');
  assert.deepEqual(streakWeek(broken, TODAY).map((d) => d.square).join(','), 'empty,practised,practised,empty,empty,empty,empty');

  // a streak longer than the window fills it, nothing before is read
  const long = { ...base, streakDays: 30, lastPracticedDate: TODAY, streakFreezeUsedFor: '2026-11-30' };
  assert.equal(streakWeek(long, TODAY).every((d) => d.square === 'practised'), true);
});

test('path layout: 42 stars going down, volume titles between groups, student beside the star', () => {
  const l = layoutPath([10, 10, 10, 12]);
  assert.equal(l.stars.length, 42);
  assert.ok(l.stars.every((s, i) => i === 0 || s.y > l.stars[i - 1].y));
  assert.equal(l.volumes.length, 4);
  for (const v of [1, 2, 3]) {
    const last = l.stars[v * 10 - 1].y;
    const next = l.stars[v * 10].y;
    assert.ok(l.volumes[v].y > last + 38 && l.volumes[v].y < next - 38, 'the title sits between two stars');
  }
  assert.ok(l.height > l.stars[41].y);
  assert.ok(l.stars.every((s) => studentX(s.x) >= 20 && studentX(s.x) <= 80));
  assert.equal(volumeTheme('المجلد الأول · أصول الدين والعبادات'), 'أصول الدين والعبادات');
});

test('existing progress loads unchanged and no progress field is added', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const p = { ...fresh(), xp: 120, streakDays: 3, lastPracticedDate: '2026-12-23' };
  saveProgress(storage, p);
  const loaded = loadProgress(storage, { todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext(ctx) }).progress;
  assert.deepEqual(Object.keys(loaded).sort(), Object.keys(INITIAL_USER_PROGRESS).sort());
  assert.equal(loaded.xp, 120);
  assert.equal(loaded.streakDays, 3);
});
