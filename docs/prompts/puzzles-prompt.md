# Task: Interactive puzzles in the daily session

You are working on the HadithDuo repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
Today every exercise in a new card works the same way: read, tap a box, press «تحقق». Turn them into five small puzzles that the learner does by hand, and add one new step where the words fade while he recites. The owner has played the prototype and wants this feel. The exercise data, the scoring and the scheduling stay as they are.

## Before you start
Start from `main` once `feat/path-world` and `content/nawawi-sources-sunnah` are merged. This work needs `components/ui/*`, `public/path/*` and the full set of 42 hadiths. If they are not merged, stop and tell the owner.

## Files you are given
- `docs/design/puzzles/prototype/`: open `index.html` through any local web server. It is the reference for feel, timing and sizes. It is a sketch in one file, so **do not copy its structure**.
- `docs/design/puzzles/screens/`: what each puzzle looks like.
- `docs/design/puzzles/cut-phrases.md`: content problems to fix in PR A.
- `public/session/*.png`: all the art. One art pixel is 2 CSS px, with `image-rendering: pixelated`. The slice values are in the prototype's CSS; copy them exactly. Put the `border-image` on a `::before` behind the text, with a plain colour under it, otherwise thin lines show between the slices.
- `docs/design/puzzles/source/art.py`: draws that art, if a size or colour must change.

Reuse what exists: `GoldButton`, `haptics.ts`, `SessionCharacter`, `characterCues.ts`, `playSoundEffect`, `public/path/star-*.png`. Add no dependency; `motion` is already there.

## Rules that must never be broken
1. **The hadith text is never changed.** Show it exactly as it is in the content files.
2. **A wrong word never stays inside the hadith.** In the gap puzzle it goes back at once. In the ordering puzzle the wrong phrases go back to the tray after the check.
3. **The words slide, settle and light up.** They never break, explode, burn or fall. Sparks start at the edges of a tile, last under 0.8 s and never rest near letters, where they would look like dots.
4. **No timer, no lives, no lost points, no message that blames.**
5. **Every drag has a tap that does the same thing.** Everything also works with a keyboard and a screen reader (`aria-live` for the result).
6. **Motion never makes the learner wait.** «متابعة» appears within 0.6 s of the right answer, and at most 2.5 s after it on the staircase. A tap anywhere during the staircase walk skips it.
7. **Reduced motion:** things appear in their final place, with colour changes only.
8. All rules in `docs/prompts/characters-prompt.md` still apply. The student never stands on or in front of the hadith text and never speaks it.
9. No new sounds and no music.

## The look
**Light means right, shade means wrong. There is no green and no red anywhere in the session.** The owner rejected flat coloured boxes on an empty background.

- **Setting:** the session happens above the clouds, like the opening screen. `sky.png` is one tall picture (240 × 730). It moves up by 122 CSS px for each finished step, so the card begins at night and ends at sunrise. Two cloud layers from the splash (`public/splash/splash-cloud-*.png`) drift slowly and get brighter with each step.
- **Characters:** the student and the lantern sit on `rug.png`, on the clouds under the text. They move up when the bottom board opens. If a long card needs the space, they fade out. They never cover text.
- **Hadith text** is always on the illuminated page (`page.png`, `medal.png`), in Amiri and dark ink (#38230f). Right words are written in brown ink (#a5560c). When the page is complete, use `page-lit.png`.
- **Meaning answers** are scrolls (`roller` + `sheet`). **Loose words** are small cards (`word`). **Ordered phrases** become stone steps (`step`).
- **Right:** the `-lit` art, a gold seal on the scroll, and a flare of the lantern. **Wrong:** the `-dim` art (evening violet) and a short shake.
- **Never by colour alone:** a right answer also gets the seal or changes place, a wrong one closes or goes back, and the result is announced to screen readers.
- **Progress:** six small stars at the top (`pip-on`, `pip-off`) replace the text labels of the steps. Give them an accessible label.
- Pause the clouds when the app is in the background, and with reduced motion.

## Scoring stays the same
The learner may now try again until he is right, but only the **first check** of an exercise counts:
- `mistakesCountRef` goes up by at most 1 per exercise. The 4 XP are given only if the first check was right.
- Ordering keeps today's logic: the first check with some phrases right is a hint (`hintsUsedRef`), and the next wrong check is the mistake. After that mistake the phrases glide to their right places by themselves.
- Keep the comparisons as they are (`normalizeArabicForTyping`, `evaluateWordOrderPartialCredit`), and compare **text, not ids**: three cards contain the same phrase twice (`nawawi-6-c4`, `nawawi-10-c4`, `nawawi-42-c3`), so the two tiles must be interchangeable.
- Keep the elapsed-time measurement up to the first check.

Put this in a pure module, `src/logic/puzzleAttempts.ts`, with tests. For the same first answers, the rating given to the scheduler must be the same as before your change.

---

## PR A: Fix where phrases are cut
Do this first, because the puzzles make it far more visible. `exerciseGenerator.ts` takes a fixed number of words (`openingOf`, `slice(-4)`), so some exercises cut a phrase in half. Example, `nawawi-9-c1`: the right answer is «سَمِعْت رَسُولَ اللَّهِ صلى». In `nawawi-10-c1` the answer stops at «إنَّ اللَّهَ طَيِّبٌ لَا».

1. Add `src/content/phraseBoundaries.ts`: a function that says whether a cut between two words is allowed. Never cut inside:
   - the salutation on the Prophet ﷺ, and «رضي الله عنه / عنها / عنهما» with its variants;
   - «رسول الله», «يا رسول الله», «لا إله إلا الله»;
   - right after a negation (لا، لم، لن، ما), or after a word that needs the next one (في، من، على، إلى، عن، أن، إن، يا).
2. When a cut is not allowed, extend the piece to the next allowed place. For the start of the first half, extend backwards. If the result is longer than 9 words, shorten to the previous allowed place instead.
3. Use it for the joining exercise (both halves and the wrong options), for `splitIntoWordGroups`, for the gap, and for the chain-boss links.
4. Hand-written `overrides` in the JSON files are not touched.
5. Test **all visible cards of all hadiths**: no piece starts or ends at a forbidden place, and each right answer is still what follows in the hadith.
6. In the PR description, list every exercise that changed, before and after, so the owner can review them.

## PR B: The puzzles
Split the exercise steps out of `FlashcardSessionPlayer.tsx` (about 2,000 lines) into `src/components/puzzles/`: `MeaningPuzzle`, `GapPuzzle`, `StairsPuzzle`, `ThreadPuzzle`, plus shared `PuzzleTile`, `useTileDrag` and `PuzzleFooter`. The player keeps the queue, the scoring and the navigation. It must get shorter. Keep the existing `data-testid` values where the element still exists.

| Step | What the learner does | Right | Wrong |
| --- | --- | --- | --- |
| `listen` | Words light up as they are heard (already there). A word being heard lifts 5 px. | | |
| `ex1_meaning` | Four scrolls unroll one after another. He taps one. No «تحقق» button. | The scroll lights up and gets a gold seal, and the others roll shut and disappear | The scroll goes violet, shakes 0.42 s, then rolls itself shut and stays shut |
| `ex2_fill_blank` | Drags the tile into the gap, or taps it | The card becomes brown ink on the page, the line closes around it, and light passes through the sentence (80 ms per word) | The card goes back to its place, violet for 0.9 s |
| `ex3_word_order` | Drags phrases onto the steps, or taps them in order. The check runs when the steps are full. | The student walks down the steps, and each one lights as he reaches it | Right steps light up and lock. Wrong ones go violet, shake and glide back to the tray |
| `ex4_spot_bridge` | Pulls a string of small lights from the page to the continuation, or taps the continuation | Light runs along the string, then the continuation is written on the same page | The card goes violet and the string goes back |

Details:
- **Footer:** after a right answer a dark board with a gold line slides up from the bottom (0.4 s) with a short line, the exercise's `explanation`, and «متابعة». The `explanation` was left out of the prototype, but it must be there.
- **Staircase:** the right edges are aligned, and each step is wider than the one above it by 32 px (20 px with 5 or 6 phrases), so a real staircase appears and the student has a place to stand. Steps are 64 px high (54 px with 5 or 6 phrases). The longest phrase in the content has 44 letters: it may wrap to two lines, and it is never cut or shrunk below 16 px.
- **Drag:** a move under 7 px counts as a tap. A lifted tile follows the finger exactly and tilts at most 4°. Accept a drop within 26 px of the target. Use pointer events with capture, handle `pointercancel`, and make sure a second finger does nothing.
- **Scrolling:** at 360 × 640 every puzzle must fit without scrolling for typical cards. Where a long card must scroll, dragging a tile must not scroll the page, and touching anywhere else must.
- **Joining across cards:** in most cards the continuation is the start of the *next* card. The joined line shows the two pieces only, with no added punctuation.
- **Lantern:** the lantern on the rug gets a wider glow (`glow-1` to `glow-3`) with right first answers in a row. A wrong answer takes the glow back to normal, with no sad animation and no message. This is not saved.
- **Haptics:** light on snap, success on a right answer, nothing on a wrong one.
- Reviews (`tier2_anchor`, `tier3_blind`) do not change.

## PR C: Fading words and the end of the card
1. New step `ex5_fading` («من الذاكرة») in `NEW_CARD_TRAIL`, just before `ex5_mnemonic`, only for cards of 6 words or more. Update `getNewCardTrailSteps`, `characterCues.ts` and the affected tests. The student uses `cover`, so follow the character rules for recitation steps.
2. Three rounds: about 30%, 65%, then 100% of the words are covered by a gold rosette (`rosette.png`), like the marks between verses in a manuscript. A hidden word keeps its exact width, so no line moves. The learner starts each round himself. The words are chosen with the existing seeded shuffle.
3. Tapping a rosette shows the word for 1.3 s. For a screen reader the hidden word is a button named «كلمة مخفية».
4. After the last round «سمّعت، اكشف النص» shows the text again.
5. **Peeking never changes the rating, the interval or the XP.** It is help, not a mistake.
6. In the session summary, list the peeked words (at most 5 per card) under «كلمات تحتاج نظرة أخرى». Keep them in memory only. Do not promise a date, because the schedule does not change.
7. End of the card: the sun is up, the full passage is on the lit page with the peeked words in brown ink, and the lantern plays `celebrate`. The learner's rating step comes after `ex5_mnemonic`, exactly as today.

## Every PR
- `npm run lint`, `npm test` and `npm run build` pass.
- Test by hand at 360 × 640 and 390 × 844, with touch emulation, with reduced motion, and with a keyboard only.
- Try these cards: `nawawi-1-c1` (six phrases), `nawawi-21-c2` (longest phrase), `nawawi-10-c4` (the same phrase twice), `jibril-c4`, `jibril-c6`.
- Put screenshots of each puzzle (open, wrong, right) in the PR beside the matching picture from `screens/`, update `docs/APP_CONTEXT.md`, and stop for the owner's review before starting the next PR.
