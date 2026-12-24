# Task: Animated pixel characters for HadithDuo

You are working on the HadithDuo repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
Three pixel characters accompany the learner through a session and react to what happens: a **student**, a **teacher** and a **lantern**. They come from the app's own home scene (`public/cloud-scene.png`). The owner has seen the prototype and approved the drawings and the animations. **Your job is to put them in the app, not to redesign them.**

## Files you are given (`docs/prompts/characters/`)
- **`characters.js`**: the approved prototype, as a browser script with no dependencies. It draws each character in code on a 56 × 56 grid.
  - `frame(who, state, tick)` returns 56 × 56 colours (`null` = transparent).
  - `draw(ctx, who, state, tick)` paints one frame.
  - `STATES` lists the 9 animations. `loop: false` ones last `ticks` frames. The clock is **8 frames per second** (125 ms).
- **`characters.golden.json`**: a SHA-256 for each character and state over ticks 0–55. It proves that your port draws the same pixels.

| State | Meaning |
| --- | --- |
| `idle` | waiting |
| `listen` | listening to the hadith audio, eyes lowered |
| `think` | a question is open |
| `happy` | right answer (one-shot, 1.75 s) |
| `encourage` | wrong answer (one-shot, 2.75 s) |
| `cover` | the text is hidden, eyes covered |
| `hear` | the learner is reciting |
| `celebrate` | a big win (one-shot, 3.5 s) |
| `sleep` | the streak has ended |

## Rules that must never be broken
1. **A character never voices the hadith.** No lip-sync, no mouth movement and no talking animation while hadith audio plays. It listens, like the learner.
2. **A character never quotes, paraphrases or explains a hadith, and never answers for the learner.** Speech bubbles contain only the fixed lines in §3.
3. **A character never illustrates a hadith and is never presented as the Prophet ﷺ, an angel, a Companion or a narrator.** In code and in the UI they are only "student", "teacher" and "lantern" (الطالب، المعلّم، السراج). Give them no personal names.
4. **The teacher does not appear on cards that describe a person** (§4). For example, Jibril card 2 describes a man in white clothes, so a robed figure above it could be taken for him.
5. **No disappointment, guilt or pressure.** No sad or angry animation, and no line that blames the learner.
6. **A character never covers the hadith text or a control, and never delays the learner.** Every button stays usable while an animation plays.
7. **No new sounds**, and no change to scoring, scheduling, unlock rules, XP or hadith text.

## Delivery: 2 pull requests, in order (CI green on each)
- **PR A, characters in the daily session:** §1–§5.
- **PR B, Chain Boss, session summary and streak lantern:** §6.

---

## §1 The drawing code (PR A)
- Port `characters.js` to typed TypeScript in `src/characters/pixelRig.ts`, with `CharacterId`, `CharacterState`, `STATES`, `SIZE`, `frame` and `draw` exported. Keep the drawing code as it is, apart from types and readability.
- **Golden test:** for every character and state, hash ticks 0–55 exactly as described in the golden file's `method` field and compare. If a hash differs, your port is wrong: never update the golden file. Commit it as a test fixture.
- No image files, no animation library and no new dependency.

## §2 The `PixelCharacter` component (PR A)
`src/components/PixelCharacter.tsx` takes `who`, `state` and `size`.

- **Canvas:** 56 × 56 with `image-rendering: pixelated`. Decorative: `aria-hidden="true"` and `pointer-events: none`.
- **Size:** 112 CSS px by default, 84 on short screens. Use only sizes that give whole device pixels per art pixel on common phones (2× and 3× screens). Never use an arbitrary scale.
- **Clock:** one shared 8 fps ticker for all mounted characters. It stops when nothing is mounted, when the page is hidden and when the native app goes to the background (see `src/utils/appLifecycle.ts`).
- **One-shots:** a one-shot plays from its first frame, then returns to the state that currently applies. A new event replaces it at once. End one-shots by elapsed time, not by counting drawn frames, so they also end when the animation is paused or reduced.
- **Reduced motion** (`prefers-reduced-motion: reduce`): show one still frame per state (tick 3), with no jumping and no sparkles moving. The state still changes, so the reaction is still visible.
- Measure the cost of drawing a frame on a mid-range Android phone, or with 4× CPU throttling in Chrome, and report it. If it is over 2 ms, cache the rendered frames.

## §3 Which character, which animation, which line (PR A)
Put all the decisions in one pure, tested function in `src/logic/characterCues.ts`. It takes the session situation and returns `{ who, state, line }`. Components only pass the situation in; they never choose an animation themselves.

### Who
- **Student:** `listen`, `ex1_meaning`, `ex2_fill_blank`, `ex3_word_order`, `ex4_spot_bridge`.
- **Teacher:** the recitation steps `ex5_mnemonic`, `tier2_anchor`, `tier3_blind`. The student replaces him on cards where he may not appear (§4).
- **Lantern:** only the `excellent` recitation grade in this PR.

### What (in `FlashcardSessionPlayer.tsx`)
| Situation | State | Line (pick one) |
| --- | --- | --- |
| `listen` step, audio playing | `listen` | «استمع معي بتركيز» |
| `listen` step, audio not playing | `idle` | none |
| Exercise open, no answer checked yet | `think` | none |
| `warmupFeedback.status === 'correct'` | `happy`, then `idle` | «أحسنت!» · «إجابة صحيحة» · «ممتاز، تابع» |
| `warmupFeedback.status === 'wrong'` | `encourage`, then `idle` | «لا بأس، سنثبّتها معًا» · «اقتربت، تأمّل العبارة الصحيحة» |
| Word order partly right (`partialNudgeActive`) | `encourage`, then `think` | «بعضها في مكانه، أكمل الباقي» |
| Recitation step, text hidden, recorder `idle` | `cover` | «لن أنظر! سمّع من حفظك» |
| Recorder `recording` | `hear` | «أنا أنصت إليك» |
| Recorder `analysing` | `think` | «لحظة من فضلك…» |
| Text revealed without a recitation | `idle` | «قارن ما قلته بالنص» |
| Grade `excellent` | lantern `celebrate`, then `idle` | «ما شاء الله!» |
| Grade `very_good` or `good` | `happy`, then `idle` | «أحسنت، واصل التثبيت» |
| Grade `mediocre` or `bad` | `encourage`, then `idle` | «راجع المواضع المعلّمة ثم أعد المحاولة» |
| No speech, wrong passage, offline or a recorder error | `idle` | none: the app already shows its own message |

- Choose among several lines deterministically (by card id and step), and never show the same line twice in a row.
- Keep the lines in one file, `src/characters/lines.ts`, so the owner can edit them.
- The existing feedback panels, colours and messages stay as they are. The character adds to them and never replaces information.
- Bubbles that only repeat what the screen already says are hidden from screen readers. Don't add a second live announcement.

## §4 Cards where the teacher may not appear (PR A)
- Add an optional card field `describesPerson: boolean` to `CardContent` (`src/content/types.ts`), to the file writer's key order and to the validator.
- **Safe by default:** the teacher appears only when the field is explicitly `false`. When it is `true` or missing, the student takes his place.
- The validator **warns** when the field is missing. It never blocks, so existing files stay valid.
- Add the field to the 9 Jibril cards in `nawawi-2.json` and change nothing else in that file. Set `true` for `jibril-c1`, `jibril-c2`, `jibril-c3` and `jibril-c9`, and `false` for the others. List these values in the PR so the owner can confirm them.
- In the review screen (`src/review/`), add a checkbox to each card, «يصف هذا المقطع شخصًا (لا يظهر المعلّم)», saved like the other fields. AI drafting must not fill this field: the owner decides.
- The learner preview in the review screen uses the real player, so it must show the same character as the app.

## §5 Placement and the setting (PR A)
- **Placement:** the character sits on the top edge of the session card (`data-testid="flashcard-card"`), at the start side (right, in RTL), with its base overlapping the border by a few pixels. The bubble is beside it. This space is empty today on phones.
- **Small screens:** at 360 × 640, any main button that is visible without scrolling today must stay visible. Use the 84 px size, and if that isn't enough for a step, hide the character on that step.
- **No layout jumps:** the character's row keeps the same height for the whole card, whether or not a bubble is showing.
- **Changing character** between steps: a quick fade (150 ms or less), and none with reduced motion.
- **Setting:** a new preference `charactersEnabled`, default `true`, in progress v5 (additive, sanitized, same storage key), with a switch in Settings next to the sound options: «الشخصيات المتحركة». When off, no character, bubble or reserved space is shown.
- Existing saved progress must load unchanged, with characters on.

**PR A acceptance**
1. Learn one new card from listening to recitation: each row of the §3 table that you can trigger shows the right character and animation.
2. Jibril card 2 never shows the teacher in any step, including recitation.
3. Turning the setting off gives exactly today's screens.
4. With reduced motion on, nothing moves and the states still change.
5. Rapid answers and leaving in the middle of an animation cause no errors and no leftover timers.

---

## §6 Chain Boss, summary and streak lantern (PR B)
- **`ChainBossPlayer.tsx`:** the teacher during recitation, with the same recorder states and grades as §3. A link counts as "describes a person" if **any** of the cards it covers does. Hide the character if the link list leaves no room on a phone. On the final screen (`phase === 'celebrate'`), the lantern plays `celebrate` when the Chain Boss is passed, and `encourage` when it isn't.
- **Session summary** (`flashcard-session-summary`): the lantern replaces the check icon at the top. It plays `celebrate` once when the session is completed. When there was nothing to do (`initialItems.length === 0`), it stays `idle`.
- **Path screen** (`MemorizationPath.tsx`): a small lantern (56 px) next to the streak badge, using `getDisplayedStreak`:
  - `active` or `protected`: `idle`, lit;
  - `broken` **and** the learner has practised before (`lastPracticedDate` is set): `sleep`;
  - a learner who has never practised: `idle`, never `sleep`.

  The existing streak text stays the source of information.
- **Daily goal onboarding** (`DailyGoalOnboarding.tsx`): the student at the top of the screen, `idle`, with the line «أهلًا بك! لنبدأ بخطوة صغيرة كل يوم». Hide it if the start button would no longer fit on a 360 × 640 screen.

**PR B acceptance**
1. Pass and fail a Chain Boss: the lantern reacts differently and the score is unchanged.
2. A fresh install shows a lit lantern. A learner with a broken streak sees it asleep, and lit again after one session.
3. The summary celebrates once and doesn't replay when the screen re-renders.

---

## Tests
- Golden hashes for all 27 character and state pairs (§1).
- `characterCues`: every row of the §3 table, the teacher's replacement when `describesPerson` is `true` or missing, never the same line twice in a row, and Chain Boss links that cover several cards.
- **A content safety test:** no line in `lines.ts` shares 3 or more consecutive words with any hadith text in the registry. Compare after the existing Arabic normalization.
- Progress: old v5 data without `charactersEnabled` loads with `true`, and a corrupted value falls back to `true`.
- Validator: `describesPerson` missing gives a warning, and a wrong type gives an error.

## Out of scope
New characters or animations, redrawing the approved ones, talking or lip-sync, voices for the characters, characters in the full hadith reader or in the Jibril-only stage lessons and typing challenge, shops, outfits or customisation, and notifications sent by a character.

## Engineering rules
- Pure, tested logic in `src/logic/` and `src/characters/`; thin components. `FlashcardSessionPlayer.tsx` is already about 2,000 lines: mount one component there and pass it the situation, nothing more.
- Every PR passes `npm run lint`, `npm test`, `npm run build`, the CI smoke test and the Android build job.
- At the end of PR B, update `docs/APP_CONTEXT.md` (characters, cue table, new field, setting) and the README section on adding a hadith (`describesPerson`).

## Deliverable for each PR
The PR link, a short summary, the test count before and after, the measured time per frame (PR A), phone-size screenshots of each state in the app, a short screen recording of one full card, and any decision this prompt didn't cover.
