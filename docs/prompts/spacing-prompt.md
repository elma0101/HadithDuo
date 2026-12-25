# Task: The daily learning flow, spaced and mixed

You are working on the سراج الحديث repo (formerly HadithDuo). Read `README.md` and `docs/APP_CONTEXT.md` first, especially §5.1 and §5.2.

## Goal
The learner opens one session a day and does not have to plan anything. The app decides what to review, what is new, and in which order. A learner who knows three hadiths, or thirty, always reviews **a mix of them**, spread over time, and what he finished long ago keeps coming back.

The app already spaces the passages. This task keeps that base and repairs what was measured on the real 42 hadiths:

| Today | Measured |
| --- | --- |
| Reviews of the same day are sorted by hadith and by order | About 40% of the items follow one from the same hadith. In about 1 of 4 cases the item before is the previous part, so it gives the answer away |
| No limit after an absence | 42 reviews on one day after a week away (another learner: 30) |
| Practising twice on one day counts as spaced review | 5 times «جيدة» on the same day → next review in 37 days |
| Gaps grow for ever | 448 days, then 1,030, then 2,369 |
| A finished hadith is only reviewed in pieces | It is never recited whole again |
| New passages come only from one hadith, which then waits to be confirmed | The goals of 5 and 8 passages a day finish almost together (119 and 115 days) |

## What you are given
- `src/logic/spacing.ts`: when something comes back. With tests.
- `src/logic/sessionPlan.ts`: what today's session contains and its order. With tests on the real hadiths.
- `docs/design/spacing/simulate.ts`: the simulated learner behind the numbers above and below. Rough code, for comparison only.

Both modules are pure and finished. Connect them; do not rewrite them. If you think a rule is wrong, say so in the PR and wait for the owner.

**Result of the simulation, averaged over 6 learners.** It is a model of memory, not real people: use it to compare the two planners, not as a promise.

| Goal | Planner | All 42 finished | Remembered on day 240 | Item from the same hadith as the one before |
| --- | --- | --- | --- | --- |
| 3 | today / new | day 132 / 128 | 94.8% / 98.2% | 39% / 11% |
| 5 | today / new | day 119 / 90 | 94.8% / 98.4% | 42% / 10% |
| 8 | today / new | day 115 / 71 | 94.9% / 98.2% | 43% / 11% |

The average time per day stays about the same (from 3.7 to 4.2 minutes in the model).

---

## The rules

### The life of a passage
1. **Learned** with the puzzles, then recited.
2. **Asked again in the same session**, at least 3 items later (from the first letters).
3. **The next day**, then after about 3 days, then 7. Each time with less help, as today (tiers 1 to 3).
4. When all the passages of a learned hadith have reached 7 days, they stop coming one by one. **The whole hadith comes back as one item**, after about 2 weeks, 5 weeks, then every 3 months at most.
5. When a passage slips inside a whole hadith, only that passage is learned again on its own. The whole hadith returns once it is steady.

### One session
1. **Reviews first,** the most urgent ones, up to the daily limit (12, 18 or 26 units for the goals 3, 5 and 8; a unit is about 17 words). The rest wait for the next days.
2. **New passages** only when the reviews fit. When reviews take more than 70% of the limit, half of the new ones. When some must wait, none.
3. **From three started hadiths on, the session mixes at least three.** On a quiet day, one item that is not due yet is taken early.
4. **Order:** two items of the same hadith never follow each other when it can be avoided, and a passage never comes right after the one before it.
5. The same data on the same day always gives the same session.

### Honest spacing
- A right answer on the same day changes nothing. A wrong one still counts.
- Something forgotten and then recalled on the same day comes back tomorrow, whatever button is pressed.
- An early review never multiplies the gap. A late one that succeeds counts for a little more.
- No gap is longer than 90 days.

---

## PR A: Connect the engine
1. Replace every scheduling call of `computeNextFlashcardState` with `scheduleReview`: the rating itself (`lessonEngine.ts`) **and the preview under the four lamps**, so both always say the same day.
2. Replace `buildDailyFlashcardQueue` with an adapter over `planSession`: in `manuscriptMap.ts`, in the reminders (`predictDueCount`) and in the path button. Delete the old function when nothing uses it.
3. **Saved data:** add `hadithReviews: Record<hadithId, FlashcardProgress>` to progress v5. Missing or invalid → `{}`. Clean it like the card states. Nothing else changes, no version bump, and no saved card is rewritten: old long gaps shorten at their next review.
4. "Extra practice" takes 5 items from different hadiths, the ones closest to being due. With the new rules it can no longer push reviews away.
5. The interval of a rating must be the same when the session is repeated: do not use the clock or random numbers.

## PR B: The session
1. The player accepts the four kinds of `PlanItem`:
   - `new`: the puzzles, as today.
   - `recall`: starts at `ex5_mnemonic`. Small title: «هل ما زلت تذكره؟».
   - `review`: tier 1, 2 or 3, as today, with the title of its hadith.
   - `whole`: see below.
2. The first recitation of a new passage is saved at once, so leaving the session early loses nothing. Its later recall uses the same-day rule. If the learner leaves before it, it is dropped: the passage comes back tomorrow anyway.
3. **After «نسيتها»:** the passage returns at least 3 items later, not in a row with its own hadith if possible. After a second miss, let him listen to it once more, then leave it for tomorrow. Never ask the same passage a third time in one session.
4. **The whole hadith:**
   - Only the title is shown: «سمّع الحديث كاملًا».
   - Hadiths without a Chain Boss are at most 37 words long: one recording. Add the target type `hadith` to the server. For the others, use the Chain Boss links one after another, without showing their openings.
   - The result page shows the full hadith. With a recording, the passages that contain missing, different or misplaced words are marked. Without one, the learner taps the passages that slipped. He can always correct the marks.
   - Save with `applyWholeReview`. The slipped passages are asked again later in the same session.
   - The slow-answer rule (`SilentConfidenceTelemetry`) does not apply to a whole hadith.
   - The first pass of the Chain Boss counts as the first whole review.
5. **Summary:** «راجعتَ اليوم من أربعة أحاديث» with the names, and a star for each.

## PR C: The path
1. **A second hadith can begin while the first is being confirmed.** When every passage of the current hadith has been introduced, the next one opens for new passages. At most **two** hadiths are unconfirmed at the same time. The rule for the gold star does not change (Chain Boss passed, or every passage recalled at tier 2 or higher).
   - `getCurrentHadithId` is now the first `learning` hadith that still has new passages. Check every place that uses it: path, summary, reminders, reader, characters.
   - The confirming hadith keeps its place on the path with a softer light and «قيد التثبيت». Its sheet says what is missing.
2. **Words, never debt.** Never show how many reviews are waiting or late, and use no red.
   - Button on the path: «ابدأ جلسة اليوم», with «٣ جديدة، ٧ مراجعات من ٤ أحاديث».
   - When new passages are held back: «اليوم نثبّت ما حفظته» and «المقاطع الجديدة تنتظرك غدًا».
   - After an absence: «أهلًا بعودتك، نبدأ بمراجعة خفيفة».
   - Use the app's Arabic number helper for all counts.
3. Recalculate the minutes shown for the three goals with the new planner, and update `docs/APP_CONTEXT.md` §5.1 and §5.2 completely.

## PR D: «من أي حديث؟» (only after the owner agrees)
A short puzzle that trains the learner not to confuse hadiths. From three learned hadiths on, at most one per session, between two reviews.
- Show one passage and three titles of hadiths he has learned, on scrolls. He taps the right one.
- Choose only passages that belong to one hadith, have 6 words or more, are not the first passage, and share no important word with the title. About 69 of the 161 passages qualify, from 26 hadiths. If none fits, skip the puzzle.
- A wrong answer changes no schedule and costs nothing: the passage simply comes back in the same session.
- Put the full list of possible questions in the PR for the owner to review.

---

## Do not change
- The hadith texts, the puzzles, the grades, the rule that a recitation limits the rating, the points, the streak and the mastery badge.
- Storage keys, and the progress of existing learners.
- No timer, no lost lives, no blame. No new dependency.

## Every PR
- `npm run lint`, `npm test` and `npm run build` pass. Update the old tests that describe the replaced rules, and say in the PR which ones and why.
- Add a test that follows one learner for 60 days through the real app functions (not the simulation): no day above the limit, at least three hadiths in every session once three are started, no gap above 90 days, and every learned hadith recited whole.
- Test by hand with the developer setting that moves the date: day 1, day 2, a week of normal use, 10 days away, and a learner with 30 finished hadiths.
- Test with a saved progress from the current version: nothing is lost, and the first session is not longer than the limit.
- Stop after each PR for the owner's review.
