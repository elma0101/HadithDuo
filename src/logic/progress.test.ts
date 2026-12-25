import test from 'node:test';
import assert from 'node:assert/strict';
import v4Snapshot from './__fixtures__/v4-progress-snapshot.json';
import {
  createFreshProgress,
  loadProgress,
  migrateV4ToV5,
  PROGRESS_KEY_V4,
  PROGRESS_KEY_V5,
  saveProgress,
  type LoadOptions,
  type ProgressStorageLike,
} from './progressStorage';
import {
  applyHadithProgression,
  getCurrentHadithId,
  getHadithRequirement,
  getNextHadithId,
  getReviewHadithIds,
  type ProgressionContext,
} from './hadithProgress';
import {
  INITIAL_USER_PROGRESS,
  recordChainBossCompletion,
  recordFlashcardRating,
  type UserProgress,
} from './lessonEngine';
import { splitDisplayWords } from './arabicText';
import type { FlashcardProgress } from './flashcardEngine';
import { REVIEW_LIMIT, unitsOf } from './sessionPlan';
import { createProgressionContext, getDailySessionSummaryForProgress } from './manuscriptMap';
import { isoDateToDayNumber } from './dates';
import { getHadithCards, JIBRIL_HADITH_ID, listHadiths } from '../content/registry';

const TODAY = '2026-12-19';
const TODAY_DAY = isoDateToDayNumber(TODAY)!;
const JIBRIL_CARD_IDS = getHadithCards(JIBRIL_HADITH_ID).map((c) => c.id);
/** The first reviewed hadith in path order: where a fresh production install starts. */
const FIRST_HADITH_ID = listHadiths()[0].id;
const FIRST_CARD_ID = getHadithCards(FIRST_HADITH_ID)[0].id;

function memoryStorage(initial: Record<string, string> = {}): ProgressStorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

/** The real build context: only reviewed content (Jibril today). */
function realOptions(todayIso = TODAY, allowDayOffset = false): LoadOptions {
  return { todayIso, allowDayOffset, progression: createProgressionContext({ todayIso }) };
}

/** A fake path #1 → Jibril → #16 (the drafts arrive in PR C). */
function fakePath(
  masteries: Record<string, number> = {},
  todayIso = TODAY
): ProgressionContext {
  const cards: Record<string, string[]> = {
    'nawawi-1': ['nawawi-1-c1', 'nawawi-1-c2'],
    [JIBRIL_HADITH_ID]: JIBRIL_CARD_IDS,
    'nawawi-16': ['nawawi-16-c1'],
  };
  return {
    pathIds: ['nawawi-1', JIBRIL_HADITH_ID, 'nawawi-16'],
    getCardIds: (id) => cards[id] ?? [],
    hasChainBoss: (id) => id === JIBRIL_HADITH_ID,
    masteryOf: (_p, id) => masteries[id] ?? 0,
    todayIso,
  };
}

const fakeOptions = (ctx = fakePath(), todayIso = TODAY): LoadOptions => ({
  todayIso,
  allowDayOffset: false,
  progression: ctx,
});

/** Rates a card and applies the unlock rules, as the app does. */
function rate(p: UserProgress, cardId: string, rating: 'again' | 'hard' | 'good' | 'easy', iso: string, ctx: ProgressionContext) {
  return applyHadithProgression(recordFlashcardRating(p, cardId, rating, iso), { ...ctx, todayIso: iso });
}

// ---------------------------------------------------------------------------
// §4 Progress v5: fresh, migration, reload, corrupted data
// ---------------------------------------------------------------------------

test('fresh install: the first available hadith in path order is learning, the rest locked', () => {
  const { progress, source } = loadProgress(memoryStorage(), realOptions());
  assert.equal(source, 'fresh');
  assert.equal(progress.version, 5);
  assert.equal(progress.hadithStates[FIRST_HADITH_ID].status, 'learning');
  assert.equal(progress.hadithStates[FIRST_HADITH_ID].unlockedAt, TODAY);
  for (const h of listHadiths().slice(1)) assert.equal(progress.hadithStates[h.id].status, 'locked', h.id);

  const withPath = createFreshProgress(fakeOptions());
  assert.equal(withPath.hadithStates['nawawi-1'].status, 'learning');
  assert.equal(withPath.hadithStates[JIBRIL_HADITH_ID].status, 'locked');
  assert.equal(withPath.hadithStates['nawawi-16'].status, 'locked');
});

test('v4 → v5: Jibril keeps every card, stage, Chain Boss result, XP, streak and preferences', () => {
  const v4 = v4Snapshot as Record<string, any>;
  const storage = memoryStorage({ [PROGRESS_KEY_V4]: JSON.stringify(v4) });
  const { progress, source } = loadProgress(storage, realOptions());
  assert.equal(source, 'v4');

  const shift = TODAY_DAY - v4.currentDay;
  for (const [cardId, old] of Object.entries(v4.flashcardStates as Record<string, FlashcardProgress>)) {
    const migrated = progress.flashcardStates[cardId];
    assert.equal(migrated.tier, old.tier, cardId);
    assert.equal(migrated.reps, old.reps, cardId);
    assert.equal(migrated.lapses, old.lapses, cardId);
    assert.equal(migrated.intervalDays, old.intervalDays, cardId);
    assert.equal(migrated.easeFactor, old.easeFactor, cardId);
    assert.equal(migrated.dueDay, old.dueDay + shift, `${cardId}: due ${old.dueDay - v4.currentDay} days from "today", as before`);
    assert.equal(migrated.lastRecitationGrade, old.lastRecitationGrade, cardId);
  }
  assert.equal(progress.newCardsIntroducedDay, v4.newCardsIntroducedDay + shift);
  assert.deepEqual(progress.completedStageIds, v4.completedStageIds);
  assert.deepEqual(progress.passageProgressByStage, v4.passageProgressByStage);
  assert.deepEqual(progress.bestAccuracyByStage, v4.bestAccuracyByStage);
  assert.equal(progress.xp, v4.xp);
  assert.equal(progress.streakDays, v4.streakDays);
  assert.equal(progress.lastPracticedDate, v4.lastPracticedDate);
  assert.equal(progress.voiceName, v4.voiceName);
  assert.equal(progress.tashkeelEnabled, v4.tashkeelEnabled);
  assert.equal(progress.fajrAmbienceEnabled, v4.fajrAmbienceEnabled);
  const jibril = progress.hadithStates[JIBRIL_HADITH_ID];
  assert.equal(jibril.chainBossPassed, true);
  assert.equal(jibril.chainBossBestScore, v4.chainBossBestScore);
  // all 9 cards introduced + Chain Boss passed → learned
  assert.equal(jibril.status, 'learned');
  assert.equal(jibril.learnedAt, TODAY);
  assert.equal('currentDay' in progress, false);
  assert.equal('chainBossPassed' in progress, false);
});

test('v4 → v5: reviews stay due on the right real dates', () => {
  const v4 = v4Snapshot as Record<string, any>;
  const progress = migrateV4ToV5(v4, realOptions());
  const summary = getDailySessionSummaryForProgress(progress, false, { todayIso: TODAY });
  const expectedDue = Object.entries(v4.flashcardStates as Record<string, FlashcardProgress>)
    .filter(([, s]) => s.dueDay <= v4.currentDay)
    .map(([id]) => id)
    .sort();
  assert.deepEqual(summary.items.filter((i) => i.isDueReview).map((i) => i.card.id).sort(), expectedDue);
  // a card due in 2 v4-days is due on the real date 2 days from now
  const later = Object.entries(v4.flashcardStates as Record<string, FlashcardProgress>).find(
    ([, s]) => s.dueDay - v4.currentDay === 2
  )!;
  const twoDaysLater = getDailySessionSummaryForProgress(progress, false, { todayIso: '2026-12-21' });
  assert.ok(twoDaysLater.items.some((i) => i.card.id === later[0]));
  assert.ok(!summary.items.some((i) => i.card.id === later[0]));
});

test('v4 → v5: #1 becomes learning only if Jibril is already learned', () => {
  const learned = migrateV4ToV5(v4Snapshot, fakeOptions());
  assert.equal(learned.hadithStates[JIBRIL_HADITH_ID].status, 'learned');
  assert.equal(learned.hadithStates['nawawi-1'].status, 'learning');
  assert.equal(learned.hadithStates['nawawi-1'].unlockedAt, TODAY);

  const midJibril = migrateV4ToV5({ ...v4Snapshot, chainBossPassed: false }, fakeOptions());
  assert.equal(midJibril.hadithStates[JIBRIL_HADITH_ID].status, 'learning');
  assert.equal(midJibril.hadithStates['nawawi-1'].status, 'locked');
  assert.equal(getCurrentHadithId(midJibril, fakePath().pathIds), JIBRIL_HADITH_ID);
});

test('v4 → v5: the v4 copy stays in storage; v5 reloads to the same state', () => {
  const v4Raw = JSON.stringify(v4Snapshot);
  const storage = memoryStorage({ [PROGRESS_KEY_V4]: v4Raw });
  const first = loadProgress(storage, realOptions());
  saveProgress(storage, first.progress);
  assert.equal(storage.data[PROGRESS_KEY_V4], v4Raw, 'v4 safety copy untouched');
  const second = loadProgress(storage, realOptions());
  assert.equal(second.source, 'v5');
  assert.deepEqual(second.progress, first.progress);
});

test('corrupted v5 fields never crash and fall back to safe values', () => {
  const corrupted = {
    version: 'x',
    xp: 'lots',
    streakDays: -4,
    completedStageIds: 'stage-1',
    voiceName: 'Robot',
    dailyNewCards: 7,
    dayOffset: -3,
    lastPracticedDate: 'yesterday',
    hadithStates: {
      [JIBRIL_HADITH_ID]: { status: 'flying', chainBossPassed: 'yes', chainBossBestScore: 900, masteredAt: 42 },
      'not-a-hadith': { status: 'learned' },
    },
    flashcardStates: {
      'jibril-c1': { tier: '3', dueDay: 'soon', reps: -2, lapses: 1.7, easeFactor: 99 },
      'jibril-c2': 'garbage',
    },
  };
  const { progress } = loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: JSON.stringify(corrupted) }), realOptions());
  assert.equal(progress.version, 5);
  assert.equal(progress.xp, 0);
  assert.equal(progress.streakDays, 1);
  assert.deepEqual(progress.completedStageIds, []);
  assert.equal(progress.voiceName, 'Charon');
  assert.equal(progress.dailyNewCards, 3);
  assert.equal(progress.dayOffset, 0);
  assert.equal(progress.lastPracticedDate, null);
  assert.ok(JIBRIL_HADITH_ID in progress.hadithStates);
  assert.ok(!('not-a-hadith' in progress.hadithStates), 'unknown hadith ids are dropped');
  const jibril = progress.hadithStates[JIBRIL_HADITH_ID];
  assert.equal(
    jibril.status,
    FIRST_HADITH_ID === JIBRIL_HADITH_ID ? 'learning' : 'locked',
    'invalid status → locked (then reconciled: the first hadith in path order becomes current)'
  );
  assert.equal(progress.hadithStates[FIRST_HADITH_ID].status, 'learning');
  assert.equal(jibril.chainBossPassed, false);
  assert.equal(jibril.chainBossBestScore, 100);
  assert.equal(jibril.masteredAt, null);
  const c1 = progress.flashcardStates['jibril-c1'];
  assert.equal(c1.tier, 1);
  assert.equal(c1.dueDay, TODAY_DAY);
  assert.equal(c1.reps, 0);
  assert.equal(c1.lapses, 1);
  assert.equal(c1.easeFactor, 3);
  assert.equal(progress.flashcardStates['jibril-c2'], undefined);
});

test('characters setting: old v5 data loads with characters on; a corrupted value falls back to on', () => {
  const v4Raw = JSON.stringify(v4Snapshot);
  const migrated = loadProgress(memoryStorage({ [PROGRESS_KEY_V4]: v4Raw }), realOptions()).progress;
  const { charactersEnabled: _omit, ...oldV5 } = migrated;
  const old = loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: JSON.stringify(oldV5) }), realOptions());
  assert.equal(old.source, 'v5');
  assert.equal(old.progress.charactersEnabled, true);
  assert.deepEqual({ ...old.progress, charactersEnabled: undefined }, { ...migrated, charactersEnabled: undefined }, 'everything else unchanged');
  for (const bad of ['no', 0, null, {}, [true]]) {
    const raw = JSON.stringify({ ...oldV5, charactersEnabled: bad });
    assert.equal(loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: raw }), realOptions()).progress.charactersEnabled, true);
  }
  const off = JSON.stringify({ ...oldV5, charactersEnabled: false });
  assert.equal(loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: off }), realOptions()).progress.charactersEnabled, false);
});

test('unreadable storage falls back: broken v5 JSON → v4 migration, broken both → fresh', () => {
  const v4Only = loadProgress(
    memoryStorage({ [PROGRESS_KEY_V5]: '{not json', [PROGRESS_KEY_V4]: JSON.stringify(v4Snapshot) }),
    realOptions()
  );
  assert.equal(v4Only.source, 'v4');
  const neither = loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: '[]', [PROGRESS_KEY_V4]: 'oops' }), realOptions());
  assert.equal(neither.source, 'fresh');
  const throwing: ProgressStorageLike = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  assert.equal(loadProgress(throwing, realOptions()).source, 'fresh');
  assert.doesNotThrow(() => saveProgress(throwing, INITIAL_USER_PROGRESS));
});

// ---------------------------------------------------------------------------
// §5 Real calendar days
// ---------------------------------------------------------------------------

test('a card due tomorrow is not in today’s queue, and is the next calendar day', () => {
  let p = createFreshProgress(realOptions());
  p = recordFlashcardRating(p, FIRST_CARD_ID, 'good', TODAY); // interval 1 day
  assert.equal(p.flashcardStates[FIRST_CARD_ID].dueDay, TODAY_DAY + 1);
  const today = getDailySessionSummaryForProgress(p, false, { todayIso: TODAY });
  assert.ok(!today.items.some((i) => i.card.id === FIRST_CARD_ID));
  const tomorrow = getDailySessionSummaryForProgress(p, false, { todayIso: '2026-12-20' });
  const item = tomorrow.items.find((i) => i.card.id === FIRST_CARD_ID);
  assert.ok(item && item.isDueReview);
});

test('the dev day offset moves "today" forward, and is dropped outside dev builds', () => {
  let p = createFreshProgress(realOptions());
  p = recordFlashcardRating(p, FIRST_CARD_ID, 'good', TODAY);
  const shifted = { ...p, dayOffset: 1 };
  const summary = getDailySessionSummaryForProgress(shifted, false, { todayIso: TODAY });
  assert.ok(summary.items.some((i) => i.card.id === FIRST_CARD_ID && i.isDueReview));
  const raw = JSON.stringify(shifted);
  assert.equal(loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: raw }), realOptions(TODAY, false)).progress.dayOffset, 0);
  assert.equal(loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: raw }), realOptions(TODAY, true)).progress.dayOffset, 1);
});

// ---------------------------------------------------------------------------
// §6 Unlock and mastery rules
// ---------------------------------------------------------------------------

test('no unlock while a card is still unseen', () => {
  const ctx = fakePath();
  let p = createFreshProgress(fakeOptions(ctx));
  p = rate(p, 'nawawi-1-c1', 'good', '2026-12-19', ctx);
  p = rate(p, 'nawawi-1-c1', 'good', '2026-12-20', ctx); // tier-2 pass on c1
  assert.equal(p.hadithStates['nawawi-1'].status, 'learning');
  assert.equal(getHadithRequirement(p, 'nawawi-1', ctx).missing, 'new_cards');
});

test('unlock without a Chain Boss: every card recalled at tier 2+ with good/easy', () => {
  const ctx = fakePath();
  let p = createFreshProgress(fakeOptions(ctx));
  p = rate(p, 'nawawi-1-c1', 'good', '2026-12-19', ctx);
  p = rate(p, 'nawawi-1-c2', 'good', '2026-12-19', ctx);
  assert.equal(p.hadithStates['nawawi-1'].status, 'learning', 'tier-1 ratings do not count');
  assert.equal(getHadithRequirement(p, 'nawawi-1', ctx).missing, 'reviews');
  assert.equal(getHadithRequirement(p, 'nawawi-1', ctx).reviewsRemaining, 2);
  p = rate(p, 'nawawi-1-c1', 'hard', '2026-12-20', ctx);
  p = rate(p, 'nawawi-1-c2', 'again', '2026-12-20', ctx);
  assert.equal(getHadithRequirement(p, 'nawawi-1', ctx).reviewsRemaining, 2, 'hard / again do not count');
  p = rate(p, 'nawawi-1-c1', 'good', '2026-12-21', ctx); // still tier 2 after "hard"
  assert.equal(getHadithRequirement(p, 'nawawi-1', ctx).reviewsRemaining, 1);
  p = rate(p, 'nawawi-1-c2', 'good', '2026-12-21', ctx); // tier 1 after "again"
  p = rate(p, 'nawawi-1-c2', 'easy', '2026-12-22', ctx); // tier 2 → counts
  assert.equal(p.hadithStates['nawawi-1'].status, 'learned');
  assert.equal(p.hadithStates['nawawi-1'].learnedAt, '2026-12-22');
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].status, 'learning');
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].unlockedAt, '2026-12-22');
  assert.equal(getCurrentHadithId(p, ctx.pathIds), JIBRIL_HADITH_ID);
});

test('unlock with a Chain Boss: every card introduced and the Chain Boss passed', () => {
  const ctx = fakePath();
  let p = createFreshProgress(fakeOptions(ctx));
  p = { ...p, hadithStates: { ...p.hadithStates, 'nawawi-1': { ...p.hadithStates['nawawi-1'], status: 'learned' } } };
  p = applyHadithProgression(p, ctx);
  assert.equal(getCurrentHadithId(p, ctx.pathIds), JIBRIL_HADITH_ID);
  for (const id of JIBRIL_CARD_IDS) p = rate(p, id, 'good', '2026-12-19', ctx);
  assert.equal(getHadithRequirement(p, JIBRIL_HADITH_ID, ctx).missing, 'chain_boss');
  p = applyHadithProgression(recordChainBossCompletion(p, 60, '2026-12-19', JIBRIL_HADITH_ID), ctx);
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].status, 'learning', 'a failed Chain Boss does not unlock');
  p = applyHadithProgression(recordChainBossCompletion(p, 85, '2026-12-19', JIBRIL_HADITH_ID), ctx);
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].status, 'learned');
  assert.equal(p.hadithStates['nawawi-16'].status, 'learning');
});

test('the mastered badge never gates progress', () => {
  const low = fakePath({ 'nawawi-1': 40 });
  let p = createFreshProgress(fakeOptions(low));
  for (const day of ['2026-12-19', '2026-12-20']) {
    p = rate(p, 'nawawi-1-c1', 'good', day, low);
    p = rate(p, 'nawawi-1-c2', 'good', day, low);
  }
  assert.equal(p.hadithStates['nawawi-1'].status, 'learned', 'learned at 40% mastery');
  assert.equal(p.hadithStates['nawawi-1'].masteredAt, null);
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].status, 'learning');

  const high = fakePath({ 'nawawi-1': 95, [JIBRIL_HADITH_ID]: 95 });
  const badged = applyHadithProgression(p, { ...high, todayIso: '2026-12-25' });
  assert.equal(badged.hadithStates['nawawi-1'].masteredAt, '2026-12-25');
  assert.equal(badged.hadithStates[JIBRIL_HADITH_ID].masteredAt, null, 'only learned hadiths get the badge');
  assert.equal(badged.hadithStates[JIBRIL_HADITH_ID].status, 'learning', 'high mastery alone does not unlock');
});

test('the last hadith (#42) has no next hadith', () => {
  const path = ['nawawi-41', 'nawawi-42'];
  assert.equal(getNextHadithId('nawawi-42', path), null);
  assert.equal(getNextHadithId('nawawi-41', path), 'nawawi-42');
  const ctx: ProgressionContext = {
    pathIds: path,
    getCardIds: (id) => [`${id}-c1`],
    hasChainBoss: () => false,
    masteryOf: () => 0,
    todayIso: TODAY,
  };
  let p = createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: ctx });
  for (const id of path) {
    p = rate(p, `${id}-c1`, 'good', '2026-12-19', ctx);
    p = rate(p, `${id}-c1`, 'good', '2026-12-20', ctx);
  }
  assert.equal(p.hadithStates['nawawi-42'].status, 'learned');
  assert.equal(getCurrentHadithId(p, path), null);
  assert.deepEqual(getReviewHadithIds(p, path), path, 'learned hadiths keep being reviewed');
});

// ---------------------------------------------------------------------------
// §7 One daily session across all hadiths
// ---------------------------------------------------------------------------

const state = (cardId: string, dueDay: number, intervalDays = 1): FlashcardProgress => ({
  cardId,
  tier: 2,
  stabilityDays: intervalDays,
  intervalDays,
  dueDay,
  reps: 1,
  lapses: 0,
  lastRatedDay: dueDay - intervalDays,
  easeFactor: 2.2,
});
const learnedState = { status: 'learned' as const, unlockedAt: TODAY, learnedAt: TODAY, chainBossPassed: true, chainBossBestScore: 90, masteredAt: null };
/** Hadiths `learned` are finished, `current` is being learned; `cards` gives the saved schedules. */
const learner = (learned: string[], current: string | null, cards: FlashcardProgress[], over: Partial<UserProgress> = {}): UserProgress => ({
  ...INITIAL_USER_PROGRESS,
  hadithStates: {
    ...Object.fromEntries(learned.map((id) => [id, learnedState])),
    ...(current ? { [current]: { ...learnedState, status: 'learning' as const, learnedAt: null, chainBossPassed: false } } : {}),
  },
  flashcardStates: Object.fromEntries(cards.map((c) => [c.cardId, c])),
  ...over,
});
/** Saved, then loaded again. */
const load = ({ v5 }: { v5: unknown }) => loadProgress(memoryStorage({ [PROGRESS_KEY_V5]: JSON.stringify(v5) }), realOptions());
const session = (p: UserProgress, extra = false) => getDailySessionSummaryForProgress(p, extra, { todayIso: TODAY });

test('daily session: due reviews of every hadith, never two of one hadith in a row when avoidable, then new cards', () => {
  const T = TODAY_DAY;
  const queue = session(
    learner(['nawawi-1'], JIBRIL_HADITH_ID, [
      state('nawawi-1-c1', T - 1),
      state('nawawi-1-c2', T + 1), // not due
      state('nawawi-1-c3', T - 5),
      state('jibril-c1', T - 3),
      state('jibril-c2', T),
    ])
  );
  const reviews = queue.items.filter((i) => i.isDueReview);
  assert.deepEqual(reviews.map((i) => i.card.id).sort(), ['jibril-c1', 'jibril-c2', 'nawawi-1-c1', 'nawawi-1-c3']);
  assert.deepEqual(queue.items.filter((i) => i.isNew).map((i) => i.card.id), ['jibril-c3', 'jibril-c4', 'jibril-c5']);
  assert.equal(queue.items[0].isNew, false, 'reviews first');
  assert.equal(queue.dueCount, 4);
  assert.equal(queue.newCount, 3);
  assert.equal(queue.currentHadithId, JIBRIL_HADITH_ID);
});

test('daily session: the new-card limit is a preference shared across hadiths', () => {
  const at = (over: Partial<UserProgress>, current: string | null = JIBRIL_HADITH_ID) => session(learner([], current, [], over)).newCount;
  assert.equal(at({ newCardsIntroducedDay: TODAY_DAY, newCardsIntroducedCount: 2, dailyNewCards: 3 }), 1);
  assert.equal(at({ dailyNewCards: 5 }), 5);
  assert.equal(at({ newCardsIntroducedDay: TODAY_DAY - 1, newCardsIntroducedCount: 8, dailyNewCards: 8 }), 8, "yesterday's count does not reduce today's quota");
  assert.equal(at({}, null), 0, 'no current hadith (all learned) → no new cards');
});

test('daily session: extra practice takes 5 passages, one per hadith first, and never moves a review', () => {
  const ids = ['nawawi-1', 'nawawi-3', 'nawawi-4', 'nawawi-5', 'nawawi-6', 'nawawi-7'];
  const cards = ids.flatMap((id, h) => getHadithCards(id).map((c) => state(c.id, TODAY_DAY + 3 + h, 10)));
  const p = learner(ids, null, cards);
  assert.equal(session(p).items.length, 0);
  const extra = session(p, true);
  assert.deepEqual(extra.items.map((i) => i.hadithId).sort(), ids.slice(0, 5));
  assert.ok(extra.items.every((i) => !i.isDueReview && !i.isNew));
  assert.deepEqual([extra.dueCount, extra.newCount], [0, 0]);
  // Practised again and again on one day, the next review stays where the first rating put it.
  const id = extra.items[0].card.id;
  const once = recordFlashcardRating(p, id, 'good', TODAY);
  let often = once;
  for (let i = 0; i < 5; i++) often = recordFlashcardRating(often, id, 'easy', TODAY);
  assert.deepEqual(often.flashcardStates[id], once.flashcardStates[id]);
  // One started hadith only: it fills the five by itself.
  const alone = learner([], JIBRIL_HADITH_ID, getHadithCards(JIBRIL_HADITH_ID).map((c) => state(c.id, TODAY_DAY + 3, 10)));
  assert.equal(session(alone, true).items.length, 5);
});

test('hadithReviews: missing or invalid → none, cleaned like the cards, kept by save and load', () => {
  const p = learner(['nawawi-1'], JIBRIL_HADITH_ID, [state('nawawi-1-c1', TODAY_DAY)]);
  const { hadithReviews: _, ...before } = p;
  assert.deepEqual(load({ v5: before }).progress.hadithReviews, {});
  assert.deepEqual(load({ v5: { ...p, hadithReviews: 'x' } }).progress.hadithReviews, {});
  const saved = state('nawawi-1', TODAY_DAY + 20, 20);
  const cleaned = load({ v5: { ...p, hadithReviews: { 'nawawi-1': saved, evil: saved, 'nawawi-2': null, 'nawawi-3': { dueDay: 'x', intervalDays: -4 } } } }).progress.hadithReviews;
  assert.deepEqual(cleaned['nawawi-1'], saved);
  assert.deepEqual(Object.keys(cleaned).sort(), ['nawawi-1', 'nawawi-3']);
  assert.deepEqual([cleaned['nawawi-3'].intervalDays, cleaned['nawawi-3'].dueDay], [0, TODAY_DAY]);
});

test('a save of the previous version: no card is rewritten, the first session is within the limit, long gaps shorten when reviewed', () => {
  const ids = listHadiths().slice(0, 20).map((h) => h.id);
  const cards = ids.flatMap((id, h) => getHadithCards(id).map((c, i) => (h === 0 ? state(c.id, TODAY_DAY, 448) : state(c.id, TODAY_DAY - i, 3 + h))));
  const { hadithReviews: _, ...old } = learner(ids.slice(0, 19), ids[19], cards, { xp: 900 });
  const { progress } = load({ v5: old });
  assert.deepEqual(progress.flashcardStates, old.flashcardStates);
  assert.equal(progress.xp, 900);
  const first = session(progress);
  const units = first.items.reduce((n, i) => n + unitsOf(splitDisplayWords(i.card.text).length), 0);
  assert.ok(units <= REVIEW_LIMIT[3] && first.waiting > 0, `${units} units, ${first.waiting} waiting`);
  assert.ok(recordFlashcardRating(progress, 'nawawi-1-c1', 'easy', TODAY).flashcardStates['nawawi-1-c1'].intervalDays <= 90);
});
