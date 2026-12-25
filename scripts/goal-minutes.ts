/**
 * How long a day lasts for each daily goal, with the app's own planner (labels in
 * `src/logic/dailyGoal.ts`). A learner practises every day; one review in `slips` is forgotten.
 *   npx tsx scripts/goal-minutes.ts
 * Times are estimates: a new passage's steps ~100 s, a review ~25 s for 17 words (audio of
 * that length: ~10.5 s), a forgotten review once more, the challenge that ends a hadith as long
 * as reviewing all of it.
 */
import { getChainBossLinks, getHadithCards } from '../src/content/registry.ts';
import { splitDisplayWords } from '../src/logic/arabicText.ts';
import { dayNumberToIso, isoDateToDayNumber } from '../src/logic/dates.ts';
import { recordFlashcardRating, type UserProgress } from '../src/logic/lessonEngine.ts';
import { applyProgressionRules, createProgressionContext, getSessionPlan } from '../src/logic/manuscriptMap.ts';
import { createFreshProgress } from '../src/logic/progressStorage.ts';
import { applyWholeReview } from '../src/logic/spacing.ts';

const START = isoDateToDayNumber('2026-01-01')!;
const NEW_S = 100;
const REVIEW_S = 25;
const WORDS = 17;
const words = (hadithId: string, id?: string) =>
  getHadithCards(hadithId).filter((c) => !id || c.id === id).reduce((n, c) => n + splitDisplayWords(c.text).length, 0);

function minutes(goal: 3 | 5 | 8, slips: number, days: number): number[] {
  const first = dayNumberToIso(START);
  let p: UserProgress = {
    ...createFreshProgress({ todayIso: first, allowDayOffset: false, progression: createProgressionContext({ todayIso: first }) }),
    dailyNewCards: goal,
  };
  let answers = 0;
  return Array.from({ length: days }, (_, d) => {
    const day = START + d;
    const todayIso = dayNumberToIso(day);
    let seconds = 0;
    for (const item of getSessionPlan(p, day, {}).items) {
      if (item.kind === 'recall') continue; // planned, but the player does not show it yet
      const forgot = item.kind !== 'new' && ++answers % slips === 0;
      const review = (REVIEW_S * words(item.hadithId, item.kind === 'whole' ? undefined : item.id)) / WORDS;
      seconds += item.kind === 'new' ? NEW_S : review * (forgot ? 2 : 1);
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
      } else {
        if (forgot) p = recordFlashcardRating(p, item.id, 'again', todayIso);
        p = recordFlashcardRating(p, item.id, 'good', todayIso);
      }
      p = applyProgressionRules(p, { todayIso });
    }
    for (const [id, state] of Object.entries(p.hadithStates)) {
      if (state.status !== 'learning' || getChainBossLinks(id).length === 0) continue;
      if (getHadithCards(id).every((c) => p.flashcardStates[c.id])) {
        if (!state.chainBossPassed) seconds += (REVIEW_S * words(id)) / WORDS;
        p = applyProgressionRules({ ...p, hadithStates: { ...p.hadithStates, [id]: { ...state, chainBossPassed: true, chainBossBestScore: 90 } } }, { todayIso });
      }
    }
    return seconds / 60;
  });
}

const mean = (n: number[]) => (n.reduce((a, b) => a + b, 0) / n.length).toFixed(1);
for (const goal of [3, 5, 8] as const) {
  for (const slips of [7, 1000]) {
    const m = minutes(goal, slips, 60);
    console.log(
      `goal ${goal}, ${slips === 7 ? 'one in seven forgotten' : 'nothing forgotten'}: ` +
        [[0, 7], [7, 14], [14, 30], [30, 45], [45, 60]].map(([a, b]) => `days ${a + 1}-${b}: ${mean(m.slice(a, b))}`).join(' · ') +
        ` · 60 days: ${mean(m)} · one day in ten over ${[...m].sort((a, b) => b - a)[6].toFixed(0)} · longest ${Math.max(...m).toFixed(0)}`
    );
  }
}
