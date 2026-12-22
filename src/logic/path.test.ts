import test from 'node:test';
import assert from 'node:assert/strict';
import { getChainBossLinks, getHadith, getHadithCards, JIBRIL_HADITH_ID, listHadiths } from '../content/registry';
import { HADITH_STAGES } from '../data/hadithJibril';
import {
  applyProgressionRules,
  buildHadithPathNodes,
  computeChainBossEligibility,
  computeOverallProgress,
  createProgressionContext,
  getDailySessionSummaryForProgress,
  groupPathByVolume,
  type SessionContext,
} from './manuscriptMap';
import { recordChainBossCompletion, recordFlashcardRating, type UserProgress } from './lessonEngine';
import { createFreshProgress } from './progressStorage';
import { getCurrentHadithId } from './hadithProgress';
import { getHashForView, parseAppViewFromHash, parseReaderHadithId } from './viewRouting';

const DEV = { includeDrafts: true };
const PROD = { includeDrafts: false };

function fresh(contentOptions: { includeDrafts: boolean }, todayIso = '2026-12-01'): UserProgress {
  return createFreshProgress({
    todayIso,
    allowDayOffset: false,
    progression: createProgressionContext({ contentOptions, todayIso }),
  });
}

const stateOf = (nodes: ReturnType<typeof buildHadithPathNodes>, order: number) =>
  nodes.find((n) => n.hadith.order === order)!.state;

// ---------------------------------------------------------------------------
// Content visibility: drafts in dev only
// ---------------------------------------------------------------------------

test('production shows only reviewed hadiths (Jibril); dev also shows the #1 and #16 drafts', () => {
  assert.deepEqual(listHadiths(PROD).map((h) => h.id), [JIBRIL_HADITH_ID]);
  assert.deepEqual(listHadiths(DEV).map((h) => h.id), ['nawawi-1', JIBRIL_HADITH_ID, 'nawawi-16']);
  assert.equal(getHadith('nawawi-1')?.reviewStatus, undefined, 'drafts are hidden by default');
  assert.equal(getHadith('nawawi-1', DEV)?.reviewStatus, 'draft');
  assert.equal(getHadith('nawawi-16', DEV)?.reviewStatus, 'draft');
});

test('production path: Jibril is the only available hadith, the others are "coming soon"', () => {
  const nodes = buildHadithPathNodes(fresh(PROD), { contentOptions: PROD, todayIso: '2026-12-01' });
  assert.equal(nodes.length, 42);
  assert.equal(stateOf(nodes, 2), 'learning');
  assert.equal(nodes.filter((n) => n.isAvailable).length, 1);
  assert.equal(stateOf(nodes, 1), 'coming_soon');
  assert.equal(stateOf(nodes, 16), 'coming_soon');
  assert.equal(stateOf(nodes, 42), 'coming_soon');
});

test('dev path on a fresh install: #1 is current, Jibril and #16 locked, the rest coming soon', () => {
  const ctx: SessionContext = { contentOptions: DEV, todayIso: '2026-12-01' };
  const nodes = buildHadithPathNodes(fresh(DEV), ctx);
  assert.equal(stateOf(nodes, 1), 'learning');
  assert.ok(nodes[0].isCurrent && nodes[0].isSelectable);
  assert.equal(stateOf(nodes, 2), 'locked');
  assert.equal(stateOf(nodes, 16), 'locked');
  assert.equal(stateOf(nodes, 3), 'coming_soon');
  assert.equal(nodes[1].isSelectable, false, 'locked hadiths cannot be selected');
});

test('the path groups 42 hadiths into 4 volumes (10, 10, 10, 12)', () => {
  const volumes = groupPathByVolume(buildHadithPathNodes(fresh(PROD)));
  assert.deepEqual(volumes.map((v) => v.nodes.length), [10, 10, 10, 12]);
  assert.deepEqual(volumes[3].nodes.map((n) => n.hadith.order).slice(-2), [41, 42]);
});

test('#1 has a 4-link Chain Boss; #16 has none', () => {
  assert.equal(getChainBossLinks('nawawi-1', DEV).length, 4);
  assert.equal(getChainBossLinks('nawawi-16', DEV).length, 0);
});

// ---------------------------------------------------------------------------
// End to end on the real content: #1 → Jibril → #16
// ---------------------------------------------------------------------------

const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];

function rateAll(p: UserProgress, hadithId: string, rating: 'good' | 'easy', todayIso: string): UserProgress {
  let next = p;
  for (const card of getHadithCards(hadithId, DEV)) {
    next = applyProgressionRules(recordFlashcardRating(next, card.id, rating, todayIso), {
      contentOptions: DEV,
      todayIso,
    });
  }
  return next;
}

test('a fresh install learns #1, then Jibril, then #16 through the real unlock rules', () => {
  const ctx = (todayIso: string): SessionContext => ({ contentOptions: DEV, todayIso });
  const pathIds = listHadiths(DEV).map((h) => h.id);
  let p = fresh(DEV, DAYS[0]);

  // #1: introduce every card, review them, then pass its Chain Boss.
  assert.equal(getCurrentHadithId(p, pathIds), 'nawawi-1');
  p = { ...p, dailyNewCards: 8 };
  p = rateAll(p, 'nawawi-1', 'easy', DAYS[0]);
  p = rateAll(p, 'nawawi-1', 'easy', DAYS[2]);
  assert.equal(p.hadithStates['nawawi-1'].status, 'learning', 'Chain Boss still missing');
  assert.equal(computeChainBossEligibility(p, HADITH_STAGES, 'nawawi-1', DEV).unlocked, true);
  p = applyProgressionRules(recordChainBossCompletion(p, 90, DAYS[2], 'nawawi-1'), ctx(DAYS[2]));
  assert.equal(p.hadithStates['nawawi-1'].status, 'learned');
  assert.equal(getCurrentHadithId(p, pathIds), JIBRIL_HADITH_ID);

  // Jibril: 9 cards + its 7-link Chain Boss.
  p = rateAll(p, JIBRIL_HADITH_ID, 'easy', DAYS[3]);
  p = rateAll(p, JIBRIL_HADITH_ID, 'easy', DAYS[5]);
  assert.equal(computeChainBossEligibility(p, HADITH_STAGES, JIBRIL_HADITH_ID, DEV).unlocked, true);
  p = applyProgressionRules(recordChainBossCompletion(p, 92, DAYS[5], JIBRIL_HADITH_ID), ctx(DAYS[5]));
  assert.equal(p.hadithStates[JIBRIL_HADITH_ID].status, 'learned');
  assert.equal(getCurrentHadithId(p, pathIds), 'nawawi-16');
  assert.equal(p.hadithStates['nawawi-16'].unlockedAt, DAYS[5]);

  // #16 has no Chain Boss: it unlocks through tier-2 reviews.
  p = rateAll(p, 'nawawi-16', 'good', DAYS[5]);
  assert.equal(p.hadithStates['nawawi-16'].status, 'learning');
  p = rateAll(p, 'nawawi-16', 'good', DAYS[6]);
  assert.equal(p.hadithStates['nawawi-16'].status, 'learned');
  assert.equal(getCurrentHadithId(p, pathIds), null, 'no more available hadiths in this build');

  const nodes = buildHadithPathNodes(p, ctx(DAYS[6]));
  for (const order of [1, 2, 16]) assert.match(stateOf(nodes, order), /^(learned|mastered)$/);
  assert.equal(computeOverallProgress(p).learnedCount, 3);
});

test('one daily session mixes due reviews from all three hadiths', () => {
  let p = fresh(DEV, DAYS[0]);
  p = { ...p, dailyNewCards: 8 };
  p = rateAll(p, 'nawawi-1', 'good', DAYS[0]);
  p = applyProgressionRules(recordChainBossCompletion(p, 90, DAYS[0], 'nawawi-1'), { contentOptions: DEV, todayIso: DAYS[0] });
  p = rateAll(p, JIBRIL_HADITH_ID, 'good', DAYS[0]);
  p = applyProgressionRules(recordChainBossCompletion(p, 90, DAYS[0], JIBRIL_HADITH_ID), { contentOptions: DEV, todayIso: DAYS[0] });
  p = rateAll(p, 'nawawi-16', 'good', DAYS[0]);
  // every card was rated "good" once on day 0 → all due the next day
  const session = getDailySessionSummaryForProgress(p, false, { contentOptions: DEV, todayIso: DAYS[1] });
  assert.deepEqual(
    [...new Set(session.items.filter((i) => i.isDueReview).map((i) => i.hadithId))].sort(),
    ['nawawi-1', 'nawawi-16', JIBRIL_HADITH_ID].sort()
  );
});

// ---------------------------------------------------------------------------
// Reader route
// ---------------------------------------------------------------------------

test('reader route: #/reader/<id> opens that hadith, #/reader alone opens Jibril', () => {
  assert.equal(parseAppViewFromHash('#/reader/nawawi-16'), 'reader');
  assert.equal(parseReaderHadithId('#/reader/nawawi-16'), 'nawawi-16');
  assert.equal(parseReaderHadithId('#/reader'), null);
  assert.equal(parseReaderHadithId('#/reader/../../etc'), null);
  assert.equal(getHashForView('reader', 'nawawi-1'), '#/reader/nawawi-1');
  assert.equal(getHashForView('reader'), '#/reader');
  assert.equal(getHashForView('stages', 'nawawi-1'), '#/stages');
});
