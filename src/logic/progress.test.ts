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
import { buildDailyFlashcardQueue, type FlashcardProgress } from './flashcardEngine';
import { createProgressionContext, getDailySessionSummaryForProgress } from './manuscriptMap';
import { isoDateToDayNumber } from './dates';
import { getHadithCards, JIBRIL_HADITH_ID, listHadiths } from '../content/registry';
import type { HadithFlashcard } from '../content/types';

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

/** Two hadiths: a 3-card "#1" (Jibril's first cards under other ids) and Jibril. */
const jibrilCards = getHadithCards(JIBRIL_HADITH_ID);
const fakeFirst: HadithFlashcard[] = jibrilCards.slice(0, 3).map((c, i) => ({
  ...c,
  id: `nawawi-1-c${i + 1}`,
  hadithId: 'nawawi-1',
  order: i + 1,
}));
const cardsOf = (id: string) => (id === 'nawawi-1' ? fakeFirst : id === JIBRIL_HADITH_ID ? jibrilCards : []);
const state = (cardId: string, dueDay: number, tier: 1 | 2 | 3 = 2): FlashcardProgress => ({
  cardId,
  tier,
  stabilityDays: 1,
  intervalDays: 1,
  dueDay,
  reps: 1,
  lapses: 0,
  lastRatedDay: dueDay - 1,
  easeFactor: 2.2,
});

test('daily session: due reviews from every hadith first, most overdue first; then new cards of the current hadith', () => {
  const T = TODAY_DAY;
  const queue = buildDailyFlashcardQueue({
    flashcardStates: {
      'nawawi-1-c1': state('nawawi-1-c1', T - 1),
      'nawawi-1-c2': state('nawawi-1-c2', T + 1), // not due
      'nawawi-1-c3': state('nawawi-1-c3', T - 5),
      'jibril-c1': state('jibril-c1', T - 3),
      'jibril-c2': state('jibril-c2', T),
    },
    today: T,
    newCardsIntroducedDay: 0,
    newCardsIntroducedCount: 0,
    dailyNewCards: 3,
    reviewHadithIds: ['nawawi-1', JIBRIL_HADITH_ID],
    currentHadithId: JIBRIL_HADITH_ID,
    getCards: cardsOf,
  });
  assert.deepEqual(
    queue.items.map((i) => i.card.id),
    ['nawawi-1-c3', 'jibril-c1', 'nawawi-1-c1', 'jibril-c2', 'jibril-c3', 'jibril-c4', 'jibril-c5']
  );
  assert.deepEqual(
    queue.items.map((i) => i.hadithId),
    ['nawawi-1', JIBRIL_HADITH_ID, 'nawawi-1', JIBRIL_HADITH_ID, JIBRIL_HADITH_ID, JIBRIL_HADITH_ID, JIBRIL_HADITH_ID]
  );
  assert.equal(queue.dueCount, 4);
  assert.equal(queue.newCount, 3);
  assert.equal(queue.currentHadithId, JIBRIL_HADITH_ID);
});

test('daily session: the new-card limit is a preference shared across hadiths', () => {
  const base = {
    flashcardStates: {},
    today: TODAY_DAY,
    reviewHadithIds: [JIBRIL_HADITH_ID],
    currentHadithId: JIBRIL_HADITH_ID,
    getCards: cardsOf,
  };
  const used2 = buildDailyFlashcardQueue({ ...base, newCardsIntroducedDay: TODAY_DAY, newCardsIntroducedCount: 2, dailyNewCards: 3 });
  assert.equal(used2.newCount, 1);
  const five = buildDailyFlashcardQueue({ ...base, newCardsIntroducedDay: 0, newCardsIntroducedCount: 0, dailyNewCards: 5 });
  assert.equal(five.newCount, 5);
  const eight = buildDailyFlashcardQueue({ ...base, newCardsIntroducedDay: TODAY_DAY - 1, newCardsIntroducedCount: 8, dailyNewCards: 8 });
  assert.equal(eight.newCount, 8, "yesterday's count does not reduce today's quota");
  const none = buildDailyFlashcardQueue({ ...base, currentHadithId: null, newCardsIntroducedDay: 0, newCardsIntroducedCount: 0 });
  assert.equal(none.newCount, 0, 'no current hadith (all learned) → no new cards');
});

test('daily session: extra practice when nothing is due and no new card is left', () => {
  const states = Object.fromEntries(fakeFirst.map((c, i) => [c.id, state(c.id, TODAY_DAY + 3 + i)]));
  const params = {
    flashcardStates: states,
    today: TODAY_DAY,
    newCardsIntroducedDay: 0,
    newCardsIntroducedCount: 0,
    reviewHadithIds: ['nawawi-1'],
    currentHadithId: 'nawawi-1',
    getCards: cardsOf,
  };
  assert.equal(buildDailyFlashcardQueue(params).items.length, 0);
  const extra = buildDailyFlashcardQueue({ ...params, allowExtraPractice: true });
  assert.deepEqual(extra.items.map((i) => i.card.id), ['nawawi-1-c1', 'nawawi-1-c2', 'nawawi-1-c3']);
  assert.ok(extra.items.every((i) => !i.isDueReview && !i.isNew));
});
