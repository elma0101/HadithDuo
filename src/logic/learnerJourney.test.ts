/**
 * One learner for 60 days through the real app functions: the plan of the day, the ratings
 * and the unlock rules, as the app calls them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { getChainBossLinks, getHadithCards } from '../content/registry';
import { splitDisplayWords } from './arabicText';
import { dayNumberToIso, isoDateToDayNumber } from './dates';
import type { FlashcardRating } from './flashcardEngine';
import { recordFlashcardRating, type UserProgress } from './lessonEngine';
import { applyProgressionRules, createProgressionContext, getSessionPlan, getDailySessionSummaryForProgress } from './manuscriptMap';
import { createFreshProgress } from './progressStorage';
import { REVIEW_LIMIT, unitsOf, type PlanItem } from './sessionPlan';
import { applyWholeReview, MAX_INTERVAL_DAYS } from './spacing';

const START = isoDateToDayNumber('2026-01-01')!;
const wordsOf = (item: Pick<PlanItem, 'kind' | 'id' | 'hadithId'>) =>
  getHadithCards(item.hadithId)
    .filter((c) => item.kind === 'whole' || c.id === item.id)
    .reduce((n, c) => n + splitDisplayWords(c.text).length, 0);

interface Day {
  day: number;
  units: number;
  reviews: number;
  /** Reviews taken before their day so that three hadiths are mixed. */
  earlyUnits: number;
  largest: number;
  hadiths: number;
  started: number;
  size: number;
  waiting: number;
  fresh: number;
}

/** `slips`: one answer in this many is forgotten. `away`: days without a session. */
function live(goal: 3 | 5 | 8, slips: number, wholeHadiths: boolean, away: (d: number) => boolean = () => false, days = 60) {
  const iso = (day: number) => dayNumberToIso(day);
  let p: UserProgress = {
    ...createFreshProgress({ todayIso: iso(START), allowDayOffset: false, progression: createProgressionContext({ todayIso: iso(START) }) }),
    dailyNewCards: goal,
  };
  const log: Day[] = [];
  const recitedWhole = new Set<string>();
  let answers = 0;
  let longest = 0;
  for (let d = 0; d < days; d++) {
    if (away(d)) continue;
    const day = START + d;
    const todayIso = iso(day);
    const plan = getSessionPlan(p, day, {}, { wholeHadiths });
    const started = new Set(Object.keys(p.flashcardStates).map((id) => id.replace(/-c\d+$/, '')));
    const reviews = plan.items.filter((i) => i.kind === 'review' || i.kind === 'whole');
    const units = reviews.map((i) => unitsOf(wordsOf(i)));
    if (!wholeHadiths) {
      // What the player really gets.
      const summary = getDailySessionSummaryForProgress(p, false, { todayIso });
      assert.deepEqual(summary.items.map((i) => i.card.id), plan.items.filter((i) => i.kind !== 'recall').map((i) => i.id));
      assert.equal(summary.dueCount, reviews.length);
    }
    log.push({
      day: d,
      units: units.reduce((a, b) => a + b, 0),
      reviews: reviews.length,
      earlyUnits: reviews.filter((i) => i.early).reduce((n, i) => n + unitsOf(wordsOf(i)), 0),
      largest: Math.max(0, ...units),
      hadiths: new Set(plan.items.map((i) => i.hadithId)).size,
      started: started.size,
      size: plan.items.length,
      waiting: plan.waiting,
      fresh: plan.items.filter((i) => i.kind === 'new').length,
    });
    for (const item of plan.items) {
      const forgot = slips > 0 && ++answers % slips === 0;
      if (item.kind === 'whole') {
        const ids = getHadithCards(item.id).map((c) => c.id);
        const r = applyWholeReview({
          hadithId: item.id,
          whole: p.hadithReviews[item.id],
          passages: Object.fromEntries(ids.map((id) => [id, p.flashcardStates[id]])),
          slipped: forgot ? [ids[0]] : [],
          rating: 'good',
          today: day,
        });
        p = { ...p, hadithReviews: { ...p.hadithReviews, [item.id]: r.whole }, flashcardStates: { ...p.flashcardStates, ...r.passages } };
        recitedWhole.add(item.id);
        if (forgot) p = recordFlashcardRating(p, ids[0], 'good', todayIso);
      } else {
        const rate = (rating: FlashcardRating) => (p = recordFlashcardRating(p, item.id, rating, todayIso));
        if (forgot && item.kind !== 'new') rate('again');
        rate(answers % 5 === 0 ? 'easy' : 'good');
      }
      p = applyProgressionRules(p, { todayIso });
    }
    // The Chain Boss, as soon as every passage of the hadith was met.
    for (const [id, state] of Object.entries(p.hadithStates)) {
      if (state.status !== 'learning' || getChainBossLinks(id).length === 0) continue;
      if (getHadithCards(id).every((c) => p.flashcardStates[c.id])) {
        p = applyProgressionRules({ ...p, hadithStates: { ...p.hadithStates, [id]: { ...state, chainBossPassed: true, chainBossBestScore: 90 } } }, { todayIso });
      }
    }
    for (const s of [...Object.values(p.flashcardStates), ...Object.values(p.hadithReviews)]) {
      longest = Math.max(longest, s.intervalDays, s.dueDay - day);
    }
  }
  return { p, log, longest, recitedWhole };
}

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const learnedOf = (p: UserProgress) => Object.entries(p.hadithStates).filter(([, s]) => s.status === 'learned');

for (const goal of [3, 5, 8] as const) {
  for (const slips of [0, 7]) {
    test(`60 days, goal ${goal}, ${slips ? 'one answer in seven forgotten' : 'nothing forgotten'}`, () => {
      const r = live(goal, slips, false);
      for (const d of r.log) {
        assert.ok(d.units <= REVIEW_LIMIT[goal], `day ${d.day}: ${d.units} units`);
        if (d.started >= 3 && d.size > 0) assert.ok(d.hadiths >= 3, `day ${d.day}: ${d.hadiths} hadiths`);
      }
      assert.ok(r.longest <= MAX_INTERVAL_DAYS, `${r.longest} days`);
      assert.ok(learnedOf(r.p).length >= 20);
    });

    // The player shows whole hadiths from PR B on; the plan and the saved data are ready.
    test(`60 days with whole hadiths, goal ${goal}, ${slips ? 'some forgotten' : 'nothing forgotten'}`, () => {
      const r = live(goal, slips, true);
      for (const d of r.log) {
        // Items taken early to mix three hadiths are not limited by the planner.
        assert.ok(d.units - d.earlyUnits <= REVIEW_LIMIT[goal], `day ${d.day}: ${d.units - d.earlyUnits} units`);
        if (d.started >= 3 && d.size > 0) assert.ok(d.hadiths >= 3, `day ${d.day}: ${d.hadiths} hadiths`);
      }
      assert.ok(r.longest <= MAX_INTERVAL_DAYS, `${r.longest} days`);
      const old = learnedOf(r.p).filter(([, s]) => isoDateToDayNumber(s.learnedAt!)! - START <= 30);
      assert.ok(old.length >= 10);
      for (const [id] of old) assert.ok(r.recitedWhole.has(id), `${id} was never recited whole`);
    });
  }
}

test('ten days away: the return is within the limit, without new passages, and is caught up in the next days', () => {
  const r = live(5, 7, false, (d) => d >= 40 && d < 50);
  const back = r.log.filter((d) => d.day >= 50);
  assert.ok(back[0].waiting > 0, 'more was due than one day holds');
  assert.equal(back[0].fresh, 0);
  assert.ok(back.every((d) => d.units <= REVIEW_LIMIT[5]));
  assert.ok(back.some((d) => d.waiting === 0 && d.fresh > 0), 'new passages come back');
});

test('a second session on the same day gets what is left of the day, not a new day', () => {
  const r = live(3, 7, false, (d) => d >= 40, 41);
  const day = START + 55;
  const todayIso = dayNumberToIso(day);
  let p = r.p;
  const first = getDailySessionSummaryForProgress(p, false, { todayIso });
  assert.ok(first.waiting > 0 && first.newHeldBack);
  for (const item of first.items) p = recordFlashcardRating(p, item.card.id, 'good', todayIso);
  const second = getDailySessionSummaryForProgress(p, false, { todayIso });
  const units = sum([...first.items, ...second.items].map((i) => unitsOf(splitDisplayWords(i.card.text).length)));
  assert.ok(units <= REVIEW_LIMIT[3], `${units} units in one day`);
  assert.equal(second.newCount, 0, 'no new passage while reviews wait');

  // Leaving in the middle: the rest of the same limit.
  let half = r.p;
  for (const item of first.items.slice(0, 5)) half = recordFlashcardRating(half, item.card.id, 'good', todayIso);
  const rest = getDailySessionSummaryForProgress(half, false, { todayIso });
  const done = sum([...first.items.slice(0, 5), ...rest.items].map((i) => unitsOf(splitDisplayWords(i.card.text).length)));
  assert.ok(done <= REVIEW_LIMIT[3], `${done} units`);
});

test('thirty finished hadiths: a mixed session within the limit, the same whenever it is asked', () => {
  const r = live(8, 0, false, () => false, 80);
  assert.ok(learnedOf(r.p).length >= 30);
  const day = START + 100;
  const plan = getSessionPlan(r.p, day);
  assert.ok(new Set(plan.items.map((i) => i.hadithId)).size >= 10);
  plan.items.forEach((x, i) => i && assert.notEqual(x.hadithId, plan.items[i - 1].hadithId));
  assert.deepEqual(getSessionPlan(r.p, day), plan);
});
