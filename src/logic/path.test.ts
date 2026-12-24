import test from 'node:test';
import { splitDisplayWords } from './arabicText';
import { REVIEW_LIMIT, unitsOf } from './sessionPlan';
import assert from 'node:assert/strict';
import { ALL_HADITH_CONTENT, getChainBossLinks, getHadith, getHadithCards, JIBRIL_HADITH_ID, listHadiths } from '../content/registry';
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

// These tests run on the real content and derive their expectations from it, so they keep
// testing the same rules as hadiths are drafted and reviewed (Phase 2 content pipeline).
const reviewedIds = () => ALL_HADITH_CONTENT.filter((h) => h.reviewStatus === 'reviewed').map((h) => h.id);

test('production shows only reviewed hadiths; dev also shows the drafts', () => {
  assert.deepEqual(listHadiths(PROD).map((h) => h.id), reviewedIds());
  assert.ok(reviewedIds().includes(JIBRIL_HADITH_ID));
  assert.deepEqual(listHadiths(DEV).map((h) => h.id), ALL_HADITH_CONTENT.map((h) => h.id));
  for (const draft of ALL_HADITH_CONTENT.filter((h) => h.reviewStatus === 'draft')) {
    assert.equal(getHadith(draft.id), undefined, `${draft.id}: drafts are hidden by default`);
    assert.equal(getHadith(draft.id, DEV)?.reviewStatus, 'draft');
  }
});

test('production path: the first reviewed hadith is current, other reviewed ones locked, the rest "coming soon"', () => {
  const nodes = buildHadithPathNodes(fresh(PROD), { contentOptions: PROD, todayIso: '2026-12-01' });
  const reviewed = reviewedIds();
  assert.equal(nodes.length, 42);
  assert.equal(nodes.filter((n) => n.isAvailable).length, reviewed.length);
  for (const node of nodes) {
    const index = reviewed.indexOf(node.hadith.id);
    assert.equal(node.state, index === 0 ? 'learning' : index > 0 ? 'locked' : 'coming_soon', node.hadith.id);
  }
});

test('dev path on a fresh install: #1 is current, every other file locked, the rest coming soon', () => {
  const ctx: SessionContext = { contentOptions: DEV, todayIso: '2026-12-01' };
  const nodes = buildHadithPathNodes(fresh(DEV), ctx);
  const withFile = new Set(ALL_HADITH_CONTENT.map((h) => h.id));
  assert.equal(stateOf(nodes, 1), 'learning');
  assert.ok(nodes[0].isCurrent && nodes[0].isSelectable);
  for (const node of nodes.slice(1)) {
    assert.equal(node.state, withFile.has(node.hadith.id) ? 'locked' : 'coming_soon', node.hadith.id);
  }
  assert.equal(stateOf(nodes, 2), 'locked');
  assert.equal(stateOf(nodes, 16), 'locked');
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

/** Consecutive real dates from 2026-12-01 (enough for every hadith of the path). */
const DAYS = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));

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

/** Learns one hadith through the real unlock rule that applies to it. */
function learnHadith(p: UserProgress, hadithId: string, firstDay: number): UserProgress {
  const ctx = (todayIso: string): SessionContext => ({ contentOptions: DEV, todayIso });
  if (getChainBossLinks(hadithId, DEV).length > 0) {
    // With a Chain Boss: introduce and review every card, then pass the Chain Boss.
    p = rateAll(p, hadithId, 'easy', DAYS[firstDay]);
    p = rateAll(p, hadithId, 'easy', DAYS[firstDay + 2]);
    assert.equal(p.hadithStates[hadithId].status, 'learning', `${hadithId}: Chain Boss still missing`);
    assert.equal(computeChainBossEligibility(p, HADITH_STAGES, hadithId, DEV).unlocked, true);
    return applyProgressionRules(recordChainBossCompletion(p, 90, DAYS[firstDay + 2], hadithId), ctx(DAYS[firstDay + 2]));
  }
  // Without a Chain Boss: every card recalled at tier 2+.
  p = rateAll(p, hadithId, 'good', DAYS[firstDay]);
  assert.equal(p.hadithStates[hadithId].status, 'learning');
  return rateAll(p, hadithId, 'good', DAYS[firstDay + 1]);
}

test('a fresh install learns every hadith in path order (#1 → Jibril → … → #42) through the real unlock rules', () => {
  const pathIds = listHadiths(DEV).map((h) => h.id);
  assert.deepEqual([pathIds[0], pathIds[1], pathIds.at(-1)], ['nawawi-1', JIBRIL_HADITH_ID, 'nawawi-42']);
  const p = learnWholePath(pathIds);
  assert.equal(getCurrentHadithId(p, pathIds), null, 'no more available hadiths in this build');
  const nodes = buildHadithPathNodes(p, { contentOptions: DEV, todayIso: DAYS.at(-1)! });
  for (const id of pathIds) assert.match(nodes.find((n) => n.hadith.id === id)!.state, /^(learned|mastered)$/);
  assert.equal(computeOverallProgress(p).learnedCount, pathIds.length);
});

/** Learns the whole dev path in order; returns the progress. */
function learnWholePath(pathIds: string[]): UserProgress {
  let p: UserProgress = { ...fresh(DEV, DAYS[0]), dailyNewCards: 8 };
  pathIds.forEach((hadithId, index) => {
    assert.equal(getCurrentHadithId(p, pathIds), hadithId);
    p = learnHadith(p, hadithId, index * 3);
    assert.equal(p.hadithStates[hadithId].status, 'learned', hadithId);
    const next = pathIds[index + 1];
    if (next) assert.ok(p.hadithStates[next].unlockedAt, `${next} unlocked`);
  });
  return p;
}

test('months later, one daily session mixes many hadiths and stays within the daily limit', () => {
  const pathIds = listHadiths(DEV).map((h) => h.id);
  const p = learnWholePath(pathIds);
  const session = getDailySessionSummaryForProgress(p, false, { contentOptions: DEV, todayIso: DAYS.at(-1)! });
  const units = session.items.reduce((n, i) => n + unitsOf(splitDisplayWords(i.card.text).length), 0);
  assert.ok(units <= REVIEW_LIMIT[8], `${units} units`);
  assert.ok(new Set(session.items.map((i) => i.hadithId)).size >= 10);
  session.items.forEach((x, i) => i && assert.notEqual(x.hadithId, session.items[i - 1].hadithId));
  assert.ok(session.waiting > 0, 'the rest waits for the next days');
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
