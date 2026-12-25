import test from 'node:test';
import assert from 'node:assert/strict';
import { getHadithCards, listHadiths } from '../content/registry';
import { recordChainBossCompletion, recordFlashcardRating, type UserProgress } from './lessonEngine';
import {
  applyProgressionRules,
  computeChainBossEligibility,
  computeHadithMasteryMetrics,
  createProgressionContext,
  getCurrentHadithRequirement,
  getDailySessionSummaryForProgress,
  getWholeRecitationDue,
} from './manuscriptMap';
import { createFreshProgress } from './progressStorage';

const TODAY = '2026-12-25';
const ctx = { todayIso: TODAY };
const JIBRIL = 'nawawi-2';

/** Hadith 1 is learned; every Jibril passage was introduced today with one «hard». */
function allIntroducedToday(): UserProgress {
  const fresh = createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext(ctx) });
  const first = { ...fresh.hadithStates['nawawi-1'], status: 'learned' as const, chainBossPassed: true, learnedAt: TODAY };
  let p: UserProgress = { ...fresh, hadithStates: { 'nawawi-1': first } };
  for (const card of getHadithCards('nawawi-1')) p = recordFlashcardRating(p, card.id, 'good', TODAY);
  for (const card of getHadithCards(JIBRIL)) p = recordFlashcardRating(p, card.id, 'hard', TODAY);
  return applyProgressionRules(p, ctx);
}

test('nothing due and only the whole recitation missing: it is open, today', () => {
  const p = allIntroducedToday();
  assert.equal(getDailySessionSummaryForProgress(p, false, ctx).items.length, 0);
  assert.equal(getCurrentHadithRequirement(p, ctx)?.missing, 'chain_boss');
  assert.equal(getWholeRecitationDue(p, ctx), JIBRIL);
  const chain = computeChainBossEligibility(p);
  assert.equal(chain.unlocked, true);
  assert.equal(chain.allReady, false, 'the passages are not mastered yet');
  assert.equal(chain.introducedCount, chain.totalLinks);
});

test('it stays closed while one passage is new', () => {
  const p = allIntroducedToday();
  const { 'jibril-c9': _last, ...flashcardStates } = p.flashcardStates;
  const partial = { ...p, flashcardStates };
  assert.equal(computeChainBossEligibility(partial).unlocked, false);
  assert.equal(getWholeRecitationDue(partial, ctx), null);
});

test('passing it opens the next hadith, but gives no mastery badge to fresh passages', () => {
  const p = applyProgressionRules(recordChainBossCompletion(allIntroducedToday(), 100, TODAY, JIBRIL), ctx);
  assert.equal(p.hadithStates[JIBRIL].status, 'learned');
  assert.equal(p.hadithStates['nawawi-3'].status, 'learning');
  assert.equal(p.hadithStates[JIBRIL].masteredAt, null);
  assert.ok(computeHadithMasteryMetrics(p, undefined, { hadithId: JIBRIL }).masteryPct < 90);
  assert.equal(getWholeRecitationDue(p, ctx), null);
});

test('no hadith can ask for a recitation that is locked', () => {
  for (const hadith of listHadiths()) {
    const cards = getHadithCards(hadith.id);
    let p = allIntroducedToday();
    for (const card of cards) p = recordFlashcardRating(p, card.id, 'again', TODAY);
    const chain = computeChainBossEligibility(p, undefined, hadith.id);
    if (chain.totalLinks > 0) assert.equal(chain.unlocked, true, hadith.id);
  }
});
