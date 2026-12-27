# سراج الحديث (Siraj al-Hadith) — Complete App Context

> Purpose of this document: give a specification / decision agent a complete, accurate picture of what Siraj al-Hadith is today, how it works, and where its limits are, so that next steps and tasks can be planned.
> Snapshot date: 2026-12-19 · End of Phase 1 (multi-hadith core) · branch `feat/phase-1c-path-library-hadiths`, based on `main` @ `6d42e80`.
> All facts below were verified against the source code. File paths are relative to the repo root.

---

## 1. Product summary

**سراج الحديث (Siraj al-Hadith)** is an app for memorizing prophetic hadith **word-for-word in Arabic**, with short lessons, puzzles, spaced repetition and voice recitation.

Called HadithDuo until December 2026; storage keys keep the old prefix.

- **End objective (owner's goal):** a complete and convenient hadith memorization app, with short daily lessons, covering the **42 hadiths of al-Arbaʿīn al-Nawawiyya**.
- **Current scope:** the engine runs any number of hadiths from JSON content files. Three exist:
  - **#2 Hadith Jibril** — `reviewed`, fully learnable in every build (plus Jibril-only extras: stage lessons, typing tiers, reinforcement drill);
  - **#1 «إنما الأعمال بالنيات»** and **#16 «لا تغضب»** — `draft`, visible in **dev builds only** until the owner reviews them.
  The other hadiths appear as "coming soon" in the path and library.
- **Audience & language:** Arabic speakers. The UI is 100% Arabic, RTL (`<html lang="ar" dir="rtl">`), Western digits (0 1 2 3) throughout, written with `src/logic/numbers.ts` (`percentText` and `plusText` keep the sign on its side). No translation fields.
- **Platform:** responsive web app (desktop + mobile browser). No native app, no PWA/offline mode, no accounts.
- **Origin:** bootstrapped in Google AI Studio. Package `sirajalhadith` (v0.1.0); `metadata.json` and the `DISABLE_HMR` switch are kept so it can still be opened there. Setup: `README.md`.

### Product rules decided by the owner (Phase 1)
1. **Flashcard spaced repetition is the only main learning loop.** New hadiths get flashcards only; stage lessons, typing tiers and the reinforcement drill are Jibril-only extras.
2. **Arabic-speaking audience, Arabic UI.**
3. **Only `reviewed` content reaches learners;** drafts appear only in dev builds.
4. **Mastery never blocks progress.** 90% mastery is only the «رُتبة الإتقان» badge.
5. **Scope is the 42 hadiths of al-Arbaʿīn al-Nawawiyya.**

### Core pedagogical ideas
1. **Chunking** — each hadith is split into short cards (8–20 words, at clause boundaries).
2. **Spaced repetition** (SM-2/FSRS-inspired) on real calendar days, with a daily new-card limit (3 / 5 / 8).
3. **Fading cues** — tier 1 new-card trail → tier 2 anchor words → tier 3 blind recall.
4. **Silent confidence telemetry** — slow or assisted recall silently downgrades over-optimistic ratings for scheduling.
5. **Generated warm-ups** — fill-blank, word order and spot-bridge exercises are built from each card's text.
6. **Honest mastery** — 90%+ needs blind recall / the Chain Boss; it is a badge, never a gate.
7. **Audio-first** — natural Arabic TTS with word-by-word highlighting.
8. **Voice recitation grading** — the learner can recite aloud; a blind transcript is graded word by word (§6).

---

## 2. Tech stack & architecture

| Area | Choice |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, `motion`, `lucide-react` |
| Backend | Express 4 (`server.ts`), run with `tsx` in dev (`npm run dev`) and production (`npm start` = `tsx server.ts --production`) |
| Audio | One pre-rendered MP3 per reviewed hadith (Edge neural voice via `msedge-tts`, `npm run audio:render`) with per-word timings, played by span; dev builds also have the live `/api/tts` (Edge or Gemini) |
| Fonts | Self-hosted Amiri and IBM Plex Sans Arabic (`@fontsource`, Arabic subsets; OFL licenses in `public/licenses/`); the splash title is drawn from Amiri Quran outlines (OFL, `Amiri-Quran-OFL.txt`) |
| Recitation | Blind transcription via Gemini (`gemini-transcribe-1`, `server/recitation.ts`) + deterministic scoring in TypeScript |
| Content | One JSON file per hadith in `src/content/hadiths/`, an explicit-import registry, a validator and an exercise generator (§3) |
| Persistence | Browser `localStorage` only (key `hadithduo_v5_state`, migrated from `hadithduo_v4_state`). No database, no auth, no sync. |
| Tests | Node test runner via `tsx`: `npm test` runs every `*.test.ts` under `src/` and `server/` — about 430 tests, none touching the network. No UI/E2E tests. |
| CI | GitHub Actions on every push and PR to `main`: `npm ci`, `lint` (`tsc --noEmit`), `test`, `build`, a check that no draft hadith is in the production bundle, and a smoke test of the production server without any API key. |
| Tooling | npm only (`package-lock.json`), Node ≥ 22 (`.nvmrc` = 22). |

### Directory map
```
server.ts                      Express server: TTS, word timestamps, recitation route, serves the SPA
server/recitation.ts           POST /api/recitation/assess (blind transcription + scoring)
server/gemini.ts               Shared Gemini clients, serialized request queue, retries
server/contentDrafting.ts      AI drafting (card boundaries as word indices + explanations), checks, retries, fallback
server/contentPipeline.ts      Source file → text checks → draft → JSON file; status of all 42
server/devContent.ts           Dev-only content API /api/dev/content (loopback only, never in production)
scripts/content-*.ts           npm run content:draft / content:status / content:index
scripts/check-bundle-drafts.ts CI: no draft, review screen or dev API in the production bundle
scripts/eval-recitation.ts     Opt-in live evaluation of recitation grading
content-sources/               The owner's verified source texts (nawawi-<n>.md; never bundled)
src/Root.tsx                   Picks the learner app or, in dev builds only, the review screen (#/review)
src/App.tsx                    Root state machine (tabs, pages, sheets, players, progress load/save, unlock rules)
src/components/shell/          Tab bar, push page, الأحاديث / تقدّمي tabs, hadith sheet
src/components/path/           The path screen, star icon, finished-hadith sheet
src/components/puzzles/        New-card session: sky, characters on the rug, the four puzzles and their board
src/components/recite/         Reciting, the result with its lamps, and the session end
src/hooks/useRecitationFlow.ts Microphone, recording, check and problems of one recitation (no display)
src/components/ui/             Gold button, list rows, lantern switch, bottom sheet, haptics
src/review/                    Dev-only review screen (list, hadith editor, learner preview, API client)
src/content/
  hadiths/nawawi-<n>.json      One file per hadith (nawawi-1 draft, nawawi-2 reviewed, nawawi-16 draft)
  types.ts                     JSON schema + resolved card / Chain Boss link types
  registry.ts                  listHadiths / getHadith / getCard / getHadithForCard / getHadithCards / getChainBossLinks
  hadithFiles.generated.ts     Explicit import list of the JSON files (npm run content:index)
  validate.ts                  Content validator: errors + warnings (run on every file by npm test)
  textChecks.ts                Source-text checks (errors block drafting, warnings inform)
  cardSplitter.ts              Rule-based card boundaries (word indices)
  sourceFile.ts                content-sources/*.md parser
  writeHadithFile.ts           The one JSON writer (schema key order, atomic write, index refresh)
  reviewEdits.ts               Pure review operations (boundaries, text edit, review / reopen, blockers)
  style.json                   Project conventions (honorificStyle: null until the owner chooses)
  phraseBoundaries.ts          Where a hadith text may be cut into exercise pieces
  exerciseGenerator.ts         Deterministic warm-ups and Chain Boss links from card text
  distractorWords.json         Fixed distractor list (203 vocalized words + 30 neutral phrases)
  clientContent.ts             Draft visibility for the browser (import.meta.env.DEV)
src/data/
  hadithJibril.ts              Jibril's 7 stages / 33 exercises (stage lessons & typing tiers only)
  hadithFlashcards.ts          Thin adapter over the registry for Jibril (legacy imports)
  nawawiForty.ts               Metadata of all 42 Nawawi hadiths (title, narrator, volume)
src/logic/                     Pure, testable engines (no React)
  lessonEngine.ts              UserProgress v5 types, lesson sessions, progress reducers, streak, schedule day
  flashcardEngine.ts           Scheduler, multi-hadith daily queue, card tiers, trail steps
  hadithProgress.ts            Unlock / learned / mastered-badge rules (pure)
  progressStorage.ts           v5 load/save, v4 → v5 migration, sanitizing
  manuscriptMap.ts             Per-hadith mastery metrics, Chain Boss eligibility, path model, session summary
  recitationView.ts            What the result page marks and lists
  countedNouns.ts              Arabic nouns after a number
  points.ts                    What a recall is worth (no imports; the server will use the same file)
  recitationScoring.ts         Word alignment, scores, grades, weak points
  arabicText.ts                Shared Arabic normalization (client + server)
  pathView.ts                  Star states, road layout, session button text, finished-hadith detection, 7-day squares
  hadithList.ts, settingsView.ts  Search and row labels; settings sample line and row values
  mnemonicEngine.ts, dates.ts, wordTimestamps.ts, viewRouting.ts, backNavigation.ts, ...
src/components/                Screens and players (§4)
src/hooks/useRecitationRecorder.ts   Microphone recording (web backend, swappable)
```

---

## 3. Content model

### 3.1 One JSON file per hadith (`src/content/hadiths/<id>.json`)
```jsonc
{
  "id": "nawawi-1", "order": 1, "volume": 1,           // volume 1..4 (4 = #31–#42)
  "title": "...", "narrator": "...", "source": "...",  // source = takhrij line
  "edition": "...",                                    // optional: edition the text was copied from
  "text": "...",                                       // full vocalized text: single source of truth
  "reviewStatus": "draft" | "reviewed", "reviewedAt": null | "YYYY-MM-DD",
  "cards": [{
    "id": "nawawi-1-c1", "text": "...",                // exact consecutive slice of "text"
    "topicCue": "...", "meaning": "...", "anchorWordCount": 2,   // optional, default 2
    "comprehension": { "question": "...", "correct": "...", "distractors": ["...", "...", "..."] },
    "overrides": {},                                   // optional hand-written warm-ups (win over generated)
    "approved": false,                                 // drafts only: the owner's per-card approval
    "generatorSalt": 1,                                // optional: another stable variant of the generated warm-ups
    "describesPerson": true                            // optional: the card describes a person → no teacher character (owner's decision)
  }],
  "chainBossOverride": null                           // optional custom links
}
```
- **Drafts never ship:** in `vite build`, the `strip-draft-hadiths` plugin (`src/content/stripDrafts.ts`) replaces every non-reviewed file by `null`, so draft text is not in the production bundle (checked in CI by `scripts/check-bundle-drafts.ts`).
- **Registry** (`registry.ts`) imports every file through `hadithFiles.generated.ts` (explicit imports work in Vite, the `tsx` server and tests); a test fails if that list is out of date. Callers decide draft visibility: the client passes `import.meta.env.DEV`, the server `NODE_ENV !== 'production'`.
- **Validator** (`validate.ts`, run by `npm test`): card texts joined equal `text` exactly (whitespace-normalized only), unique ids, card ids prefixed by the hadith id (Jibril's legacy `jibril-c*` ids are the documented exception), `order` ↔ `volume` ↔ file name, review fields, 3 distinct distractors, Chain Boss override covering every card once. Messages name file and field. It returns **errors and warnings**: in drafts, empty explanation fields are warnings ("incomplete draft"); in reviewed files they are errors. `approved` is an error in a reviewed file; a reviewed file without `edition` is a warning.
- **`describesPerson`**: only an explicit `false` lets the teacher character appear on the card; `true` or missing shows the student (safe default). A missing value is a validator warning (one per hadith, listing the cards), a non-boolean an error. Set in the review screen's checkbox, never by AI drafting. Jibril: cards 1, 2, 3, 9 `true`, cards 4–8 `false`.
- **`generatorSalt`** is mixed into the generator's seeds: the next distinct word to blank, another word-order grouping, another distractor draw. Without a salt the seeds are exactly the Phase 1 ones (Jibril, #1 and #16 unchanged).

### 3.2 Generated warm-ups (`exerciseGenerator.ts`)
Deterministic (seeded by card id) and stable (each card depends only on its own hadith and the fixed list):
- **Word order:** 4–6 groups cut at punctuation first (3 in a very short card, with the salutation as its own group); cards under 4 words get none; plus a 2-option step-down cloze.
- **Spot bridge:** answer = the next card's opening (3–4 words, up to 9 to finish a phrase); no wrong option is the beginning of the right one; none on the last card or in single-card hadiths.
- **Where a text may be cut** (`phraseBoundaries.ts`, used by all generated exercises and the Chain Boss openings): never inside a salutation, «رسول الله» or «لا إله إلا الله», nor after a word that needs the next one (negations, prepositions, «قال» without a colon, «أبي», «بن»...). A cut that is not allowed moves to the next allowed place; past 9 words, to the previous one. `phraseBoundaries.test.ts` checks every visible card.
- **Spot bridge:** answer = the next card's opening (3–4 words); none on the last card or in single-card hadiths.
- **Chain Boss links:** one per card, merging cards under 6 words; fewer than 3 links → no Chain Boss.
The flashcard trail skips steps a card does not have and shows only its own steps.

### 3.3 Current content
| # | Title | Status | Cards | Chain Boss | Notes |
|---|---|---|---|---|---|
| 1 | إنما الأعمال بالنيات | draft | 4 | 4 links (generated) | text from sunnah.com, words cross-checked with Arabic Wikisource |
| 2 | حديث جبريل عليه السلام | reviewed | 9 (`jibril-c1…c9`) | 7 links (override) | all warm-ups hand-written (`overrides`); identical to the pre-JSON app (snapshot test) |
| 16 | لا تغضب | draft | 2 | none | text from sunnah.com, words cross-checked with Arabic Wikisource |

Jibril also keeps its **7 stages / 33 exercises** in `src/data/hadithJibril.ts` for the stage lessons and typing tiers.

### 3.4 How to add a hadith (content pipeline, Phase 2)
Non-negotiable: **nothing changes the hadith text** except the owner's explicit edit. The AI only proposes card boundaries **as word indices** (code slices the owner's text) and writes explanations in its own words, never hadith or Quran wording and never attributing a saying to the Prophet ﷺ or a Companion. Everything works without `GEMINI_API_KEY`.

1. **Source file** `content-sources/nawawi-<n>.md`: front matter `id`, `source`, `edition`, then the text copied from the edition ([format](../content-sources/README.md)). It can also be written from the review screen.
2. **Text checks** (`textChecks.ts`): Latin letters, digits, tatweel, invisible characters and unbalanced «» or ( ) are errors that block drafting. Low tashkeel coverage (< 60%), mixed honorific styles, a style differing from `style.json`, a long `source` line and a word repeated twice in a row are warnings.
3. **Draft**: `npm run content:draft -- nawawi-<n>` (or the review screen's "draft" button). Rule-based boundaries (`cardSplitter.ts`: 8–20 words, cut after punctuation first, never inside an honorific), then the AI (`GEMINI_DRAFT_MODEL`, default `gemini-3.7-flash`) proposes boundaries and explanations; its answer is checked and retried twice with the exact errors, else the rule-based split is kept with empty fields. Never overwrites a reviewed file; replaces a draft only with `--overwrite`.
4. **Review screen** (`npm run dev`, `#/review`, dev builds only): the 42 hadiths by volume with status, counts and the next action; per hadith, click gaps to move card boundaries, edit metadata and fields, regenerate a field with the AI, "another variant" (`generatorSalt`), approve each card, preview every exercise and the Chain Boss with the real players (in-memory progress, nothing saved), then **mark reviewed** (allowed only with zero errors and every card approved). A reviewed hadith opens read-only; "reopen" warns that changing its cards affects learners who already study it.
5. `npm run content:status` lists all 42 (no source / source only / draft / reviewed, cards, Chain Boss, errors, warnings).

**Dev content API** (`server/devContent.ts`, registered only when `NODE_ENV !== 'production'`, loopback requests only, its own 1 MB JSON parser): `GET /api/dev/content`, `GET /:id`, `POST /:id/draft`, `PUT /:id` (drafts are saved even with errors; reviewed files only without errors and without text/boundary changes; the status changes only through review/reopen), `POST /:id/regenerate`, `POST /:id/review`, `POST /:id/reopen`.

In the dev server, a change to a hadith JSON file sends a custom Vite event instead of a hot update: the learner app reloads, the review screen keeps its state.

---

## 4. Screens & user flows

Routing is a state machine in `App.tsx` (routes in `viewRouting.ts`). The phone layout (mobile UI prompt, `docs/prompts/mobile-ui-prompt.md`, design in `docs/design/mobile-ui/`) has **four tabs** and two pages:

| Route | Screen |
| --- | --- |
| `#/stages` (also `#/`, unknown hashes, old `#/hero` / `#/review` links) | **المسار** tab, the home screen |
| `#/hadiths` | **الأحاديث** tab |
| `#/circle` | **الحلقة** tab (§5.5) |
| `#/progress` | **تقدّمي** tab |
| `#/settings` | **الإعدادات** page (from the icon at the top of تقدّمي) |
| `#/reader/<id>` (`#/reader` alone opens Jibril) | the **reader** page (from a hadith sheet) |

`?autostart=1` (and a notification tap) opens today's session directly. Players overlay everything and hide the tab bar.

- **Shell** (`src/components/shell/`): `TabBar` (bottom bar; a rail on the right at ≥ 900 px), one mounted panel per tab so each keeps its scroll (re-tapping the open tab scrolls it home), `PushPage` for settings and the reader (slides in from the left, back button at the top right, focus returns to the opener).
- **Android back button** (`backNavigation.ts`): skip opening → close sheet → close player → settings back to تقدّمي → reader back to where it was opened → other tabs back to المسار → exit.
- **Building blocks** (`src/components/ui/`): `GoldButton` (one per screen at most), `ListGroup` / `ListRow`, `LanternSwitch` (`role="switch"`), `BottomSheet` (portal, focus trap, Escape, drag to close, Android back via `sheetStack.ts`; a centred dialog at ≥ 900 px; a touch that starts in a `data-sheet-still` part never drags it, and `data-sheet-focus` takes the focus on opening), `TimeSheet` (the reminder time: two wheels, morning or evening, the sky of that hour; logic in `logic/timeDraft.ts`, kit in `docs/design/time-sheet`; only «حفظ الوقت» changes the time), `haptics.ts` (`@capacitor/haptics`, native only, silent while recording). Tokens are the `--ui-*` variables in `src/index.css`.

1. **Opening** (`IntroHadithSplash`, the living splash; design and prototype in `docs/design/splash/`): the teacher and the student on their rug, the title drawn in calligraphy (`src/components/splash/title.svg`, an `<h1>` for screen readers) and one pixel button «هيّا نبدأ» (`SPLASH_BUTTON_LABEL`; also Enter, Space, Escape).
   - **Scene** (`src/components/splash/LivingSplashScene.tsx`, one canvas in art pixels at 24 frames a second; pure rules in `src/logic/splashAnimation.ts`): the student sways (rows slide by whole pixels, the hips stay), five sways then a rest, a page turning in the rest; the teacher nods; the rug floats; clouds drift in front (portrait). A touch on the student, teacher, lantern or sky answers with a small movement. No star, firefly or shooting star near the title.
   - **Press:** the lantern's light spreads, the view climbs into the night sky, then the welcome hadith when due (once a day in the app) over the empty sky, then the path, already open underneath. Wide screens fade instead. A tap goes straight to the path. No character is ever in view beside the hadith: `settle()` checks it, and the scene is hidden if frames were late.
   - **Reduced motion:** the still picture, a plain fade. Nothing is drawn in the background or once the path is open.
   - **First frame = launch image:** `public/splash/splash-still.png` and `splash-still-wide.png` are the scene's own first frame; `index.html` shows them before the scripts load and the Android and iOS launch images are made from them. After changing a layer or a star: `npx tsx scripts/splash-frame.ts && python3 scripts/splash-images.py` (a test fails if the stills are out of date). `scripts/clear-wide-stars.py` paints out the stars behind the wide title.
2. **المسار** (`src/components/path/PathScreen.tsx`, pure layout and rules in `src/logic/pathView.ts`):
   - **Sky header** (`cloud-scene.png`, shrinks to a slim bar while scrolling): streak chip (28 px lantern, or a flame with characters off; a snowflake when a protection day is available; opens تقدّمي), «محفوظ / 42» count, the volume on screen.
   - **Path world** (path-world prompt): behind the road, one pixel-art journey, one place per volume: night sky above the clouds, mountains, dunes at first light, gardens and a village at dawn (`public/path/volume-*.png`, 240 art px wide, shown at 2 CSS px per art pixel, repeating sideways). The layer runs from 140 px above the road to 116 px below its end, takes no taps and is hidden from screen readers; it stays with characters off. The sky header fades into its top colour (`#2f3763`) with a dithered edge.
   - **Night:** `#0f122a` at 62 % with a dithered top edge (`night-edge.png`), over the scenery and under stones, stars and titles. It starts 100 px below the lowest star reached (learning, learned or mastered; `nightTop`), is gone once hadith 42 is learned, and slides down in 1.1 s when a hadith is finished.
   - **42 stars** (`StarIcon`, pixel images `public/path/star-<state>-base.png` and `-face.png`, 88 × 92 px; the face and the number move 6 px when pressed) on a road of stones, volume titles between groups. States: learned (gold), current (pale gold, pulsing halo ring `star-halo.png` centred on the face, the student beside it), mastered (crown), locked (dark blue), coming soon (dotted outline); an older second hadith in progress uses the current look without the halo. Only the `isCurrent` hadith gets the halo and the student.
   - **Layout** (`layoutPath`): stars 144 px apart, 96 px more before a volume's first star, a volume title 148 px below the last star before it. Star x is a % of a centred 390 px band (`starLeftPx`), the width the art was drawn for. Stones (`roadStones`, 20 × 14 px) about every 25 px along the curves, on even pixels, none within 50 px of a star; gold up to the current star, dark after it.
   - **Titles:** one rounded dark label per title (`#14172b` at 90 %, at most 148 px, balanced lines); volume titles a larger label with a thin gold outline.
   - **Redrawing the art:** `docs/design/path-world/source/` holds the Python scripts (`draw.py` for the scenery, `parts.py` for stars, stones, halo and night edge) and `layout.json`, the star positions they draw around. `src/logic/pathWorld.test.ts` checks that `layoutPath([10, 10, 10, 12])` still equals that file; if the layout changes, update `layout.json` and run the scripts again (`python3 draw.py`, `python3 parts.py` in that folder, Pillow), then copy the PNGs to `public/path/`. The scenery has no people, animals or writing and never illustrates a hadith. The approved screens and the prototype are in `docs/design/path-world/`.
   - **One floating gold button**: «ابدأ جلسة اليوم» with today's counts («3 جديدة، 5 مراجعات»), or «مراجعة إضافية سريعة».
   - One-line banners: «سلسلتك محمية اليوم…» and the dismissible daily-goal notice.
   - **Hadith sheet** (`shell/HadithSheet.tsx`, from a star or a الأحاديث row): number and state, cards in memory, the three numbers on one line, what the hadith still needs, «تابع الحفظ» (current hadith only), «اقرأ الحديث كاملًا» and «التسميع المتصل» (disabled with a lock and its readiness count until ready; absent without a Chain Boss), the typing challenge for Jibril when enabled. Locked: «يُفتح بعد حفظ ما قبله»; coming soon: «قريبًا».
   - **Repeating** («كرّر الحديث» on a learned hadith, «كرّر ما حفظته» on the current one once a card was met): every card again through the full trail, listening to recitation (`buildRepeatQueue`). It counts for the streak (`recordRepeatRating`), gives no points (the end says so once) and never changes a card's review date, tier or mastery; a hadith being learned repeats only the cards already met.
   - **Finishing a hadith**: hadith states are compared before and after a session, Chain Boss or lesson (`detectHadithMilestone`, in memory only, nothing stored). A sheet celebrates («أتممت الحديث!» or «نِلت رُتبة الإتقان»); while it is open the road, the night and the student wait at the finished star. Then the new stones light up one after another (110 ms apart, a small hop), the night slides down, both stars pop and the student walks there. Plays once.
3. **الأحاديث** (`shell/HadithsTab.tsx`, design in `docs/design/tabs/`): a paper strip to search (title or number; tashkeel, letter variants and both digit styles ignored) and the 42 rows, one board per volume, each with its path star, title and state in words (locked: a lock); a row opens the hadith sheet.
4. **تقدّمي** (`shell/ProgressTab.tsx`): the days in a row, the student and the lantern on their rug (the lantern sleeps and has no glow when the streak is 0; the lamp picture alone with characters off), the last 7 days as small lamps (practised / protection day / none, from `streakWeek`) with one line under them, the current hadith on the illuminated page with its three bars (or «ابدأ أول جلسة لترى تقدّمك هنا»), and «سماء الأربعين»: 42 stars, `pip-off` not learned, `pip-on` learned, `seal` mastered; tapping one writes its number, title and state on the board, which otherwise shows learned, mastered and points (`fortySkyLines`). The settings button is at the top left.
   - **Look of the tabs, settings and sheets** (`shell/tabs.css`, art in `public/ui/`, 2 CSS px per art pixel): `.tb-board` is the dark 9-slice frame, `PixelIcon` the small drawings, `SessionSky calm` the sky without stars behind text. `LanternSwitch` is a lit or dark lamp.
5. **Daily flashcard session** (`FlashcardSessionPlayer`) — the main loop:
   - Due reviews from every learning/learned hadith first (most overdue first), then new cards of the current hadith.
   - New card trail: Listen → Meaning → Fill blank → Word order → Spot bridge → Recitation (steps a card lacks are skipped). Tier 2: anchor words; tier 3: topic only.
   - **Puzzles** (`src/components/puzzles/`, kit in `docs/design/puzzles/`, art in `public/session/`): the steps before the recitation happen above the clouds. `NewCardStage` draws the screen: `SessionSky` (moves up with each finished step, night to sunrise; clouds pause in the background), `StepPips` (one star per step), the title, the puzzle, `PuzzleCast` (student and lantern on the rug: they move up with the board and fade out when a card needs their place) and `PuzzleFooter` (the explanation and «متابعة»).
     - Meaning: four scrolls, one tap. Gap: a word card dragged or tapped into the page. Order: phrases become a staircase with a ledge on both sides (owner's choice; the prototype's was one-sided) and the student walks down it (a tap skips the walk). Joining: a string of lights pulled or tapped to the next phrase. Every drag has a tap equivalent (`useTileDrag`); keys 1–4, Tab and Enter work; results are announced with `aria-live`.
     - Light is right, evening violet is wrong: no green or red in the puzzles. A wrong word goes back at once and the learner tries again.
     - **Scoring** (`logic/puzzleAttempts.ts`, pure, tested against the rules before the puzzles): only the first check counts (one mistake at most, time up to that check). Puzzles give no points. Ordering: a first check with some phrases in place is a hint; the next wrong one is the mistake and the phrases then go to their places. Texts are compared, never ids.
     - Phones: 2 CSS px per art pixel; every card's puzzles fit 360 × 640 without scrolling. Reduced motion: final places at once, colours still change.
   - **Reciting** (`src/components/recite/`, kit in `docs/design/recite/`): `ReciteStep` shows the cues on the page (first letters; the opening words and a rosette per hidden word in tier 2; only the topic in tier 3), the student and the lantern, and a board whose main button is the microphone. Without recitation the main button is «أظهر النص» and one line says why. Reviews name their hadith under the title.
   - **Result** (`ResultStep`): a scroll with the grade and the word count (no percentage), the hadith alone on its page (words to work on violet with a dotted line, close ones with gold dots), and cards under it: what was heard for a tapped word, extra words, «وأكملتَ من المقطع التالي أيضًا!» when `wordsAfter` ≥ 2. Four lamps rate Again/Hard/Good/Easy (keys 1–4), capped by a voice-recitation grade when one was recorded.
   - **Session end** (`SessionEnd`): a star per finished passage (6 at most, then «+ 3»), the three numbers as gold bars, and what the current hadith still needs (Chain Boss, or the number of tier-2 reviews left).
6. **Chain Boss** (`ChainBossPlayer`) for the selected hadith: recite each link from its opening, reveal, rate Forgot / Hard / Fluent; optional voice recitation per link. Same screens as the daily session (three lamps).
7. **Typing challenge** «تحدي الكتابة» (Jibril only, `components/typing/`, rules in `logic/typingRun.ts`, art and prototype in `docs/design/typing`): level 1 is listen, meaning, typing with three step stars; levels 2–4 open on the typing.
   - `TypingFrame` is as tall as the phone keyboard leaves visible (`visualViewport`): top and bottom stay, the page scrolls between them and follows the active slot or the word being heard.
   - **What is typed never reaches the page.** It stays on the strip (`LetterBoard`, a real input with `inputMode="none"`); `TypingPage` gets no typed text, and a hidden word is not in the page's code: its slot has the word's measured width, the given letters and the label «كلمة ناقصة». Given letters: the first one, or «ال» and the next one when the word has more than 4 letters.
   - A try is checked at the last letter, or with space or Enter: one mistake, and its right beginning stays. Letters of another alphabet are left out and are no mistake. «أظهر حرفًا» adds one letter; its cost is said once per level.
   - 33 letter keys (`data-sound="key"`; the key that ends a word is silent, because the answer is heard), or the phone's own keyboard, remembered on the device (`hadithduo_typing_phone_keyboard`).
   - The end is `SessionEnd` with four lamps (`level`) and «المسار» / «أعد المستوى» (`again`).
   - **`LessonPlayer`** (stage quizzes, reinforcement drill) is no longer opened by any screen; its removal waits for the owner.
8. **Reader** (`FullHadithView`, design in `docs/design/tabs/`): the whole hadith on one tall 9-slice page (Amiri bold 21, 24 or 28 px), back and display buttons fixed at the top, the lantern on the page's edge. Passages are the cards (`readerSections`); a recalled one has a gold wash and `mark-on`, others `mark-off` (CSS drawings, never copied). «استمع للحديث» plays everything; tapping a passage, or its row under «مقاطع الحديث», plays only that one. `Word` and `Passage` are memoized, so only changing words are drawn again; the page follows the reading, a hand scroll stops that until the next passage. Voice problems are one sentence on the bottom board. Font size and marking are kept on the device (`readerDisplay.ts`, `hadithduo_reader_display_v1`), apart from the progress.
9. **الإعدادات** (`SettingsView.tsx`): grouped rows, no paragraph under any row; details live in sheets.
   - **الحفظ:** هدفك اليومي (sheet: 3 / 5 / 8 new cards, the student plays `happy` on a new pick), التذكير اليومي (switch, then the time; native app only; the blocked-by-the-phone message and button stay).
   - **الصوت:** صوت القارئ (sheet: a tap selects and plays a reviewed card; hidden when only one voice is bundled), القراءة التلقائية, المؤثرات الصوتية (`soundEnabled`), أجواء الفجر (disabled and dimmed while effects are off).
   - **العرض:** a sample line from a reviewed card (`settingsSample`) that cross-fades with the tashkeel switch, إظهار التشكيل, الشخصيات المتحركة.
   - **خيارات متقدمة** (sheet): النسخ الاحتياطي (export, import, undo, last export date), typing challenge, privacy policy, reset progress; dev builds only: simulate the next day and the voice source. Reset opens a confirmation sheet; it offers to export first, only «احذف تقدّمي» deletes, while «إلغاء», Escape, dragging or tapping outside cancel.

### Motion (mobile UI §7)
- Durations: press 80 ms; tab change 280 ms (content 200 ms); sheet 320 ms; push page 280 ms; switch 240 ms; bars 320 ms from the right; hadith finished about 550 ms per step.
- Only the halo and the characters move continuously; the halo pauses off screen and on hidden tabs. The path's scenery never moves on its own (no drifting clouds, parallax or twinkling); in a new-card session the clouds drift slowly. Only `transform` and `opacity` animate (a lit stone swaps its image at the start of its hop).
- Reduced motion: no sliding, popping or halo; stones and night change at once.
- Haptics: light for tabs, switches and the goal choice; success for a finished hadith and a right answer in a session; never while recording.

### Button sounds (`docs/design/sounds/`)
- Eight short files in `public/sounds/ui/` (wood and paper, loudness already balanced; one common volume in `utils/sound.ts`). `docs/design/sounds/pixel-set/` is the other set, not shipped.
- One listener on `click` (`utils/buttonSounds.ts`); the rule is pure in `logic/buttonSound.ts`. A button says its sound with `data-sound`: `main` (gold buttons), `tab`, `on`/`off` (switches), `open`, `back`, `key` (puzzle tiles, on `pointerdown`; also the time wheels at half volume), `none`; without it, `tap`. The shared components set it once.
- One press, one sound: the listener waits for the press to finish and stays silent if it played `correct`, `wrong`, `match`, `complete` or `welcome`. Tiles whose tap is the answer (missing word, thread) and lamps that rate with a sound are `none`.
- Silent: while a hadith is read or loading, the buttons that start or stop a reading, from the press on the microphone until the recording ends (`isMicrophoneOn`, the signal that also stops vibrations), and with «المؤثرات الصوتية» off.
- Android: on silent or vibrate every effect is muted (`RingerModePlugin.java`, read at the start and on each return to the app). The hadith audio and the dawn ambience are not affected.
- A new button that starts a reading or a recording needs `data-sound="none"`.

### 4.1 Animated pixel characters (characters prompt)
Three pixel characters from the home scene: **student** (الطالب), **teacher** (المعلّم), **lantern** (السراج). They have no names, never voice, quote or explain a hadith, never answer for the learner, never show disappointment, and never cover text or a control. No sounds.
- **Drawing:** `src/characters/pixelRig.ts`, a typed port of the approved prototype (`docs/prompts/characters/characters.js`). Each frame is drawn in code on a 56 × 56 grid; a golden test (`characters.golden.json`) pins the pixels of all 27 character/state pairs. States: `idle`, `listen`, `think`, `cover`, `hear`, `sleep` (loops) and `happy` (1.75 s), `encourage` (2.75 s), `celebrate` (3.5 s) one-shots.
- **`PixelCharacter`:** canvas, `aria-hidden`, `pointer-events: none`. One shared 8 fps clock (`characterClock.ts`) that stops when nothing is mounted, the page is hidden or the native app is in the background. One-shots end by elapsed time, then return to the state that applies. Reduced motion: one still frame per state (tick 3). Sizes are rounded down to whole device pixels per art pixel: 112 px, 84 px on screens up to 720 px tall, 56 px on the path. A frame costs about 0.9 ms with 4× CPU throttling.
- **Decisions:** all in `src/logic/characterCues.ts`; lines in `src/characters/lines.ts` (a test checks no line shares 3 consecutive words with any hadith). Lines are chosen by card and step, never the same line twice in a row; bubbles are hidden from screen readers.
- **Where:**
  - **Daily session:** on the rug above the clouds with the lantern while reciting, on the edge of the page for the result; no bubble. Student for listen and exercises; teacher for the recitation steps (ex5, tier 2, tier 3) only on cards with `describesPerson: false`, otherwise the student.

    | Situation | Character · state | Line |
    | --- | --- | --- |
    | listen, audio playing / not | `listen` / `idle` | «استمع معي بتركيز» / none |
    | exercise open | `think` | none |
    | correct / wrong answer | `happy` / `encourage` → `idle` | «أحسنت!» · «إجابة صحيحة» · «ممتاز، تابع» / «لا بأس، سنثبّتها معًا» · «اقتربت، تأمّل العبارة الصحيحة» |
    | word order partly right | `encourage` → `think` | «بعضها في مكانه، أكمل الباقي» |
    | recitation: text hidden / recording / analysing | `cover` / `hear` / `think` | «لن أنظر! سمّع من حفظك» / «أنا أنصت إليك» / «لحظة من فضلك…» |
    | revealed without recitation | `idle` | «قارن ما قلته بالنص» |
    | grade excellent | `happy` → `idle` | «ما شاء الله!» |
    | grade very good / good | `happy` → `idle` | «أحسنت، واصل التثبيت» |
    | grade mediocre / bad | `encourage` → `idle` | «راجع المواضع المعلّمة ثم أعد المحاولة» |
    | no speech, wrong passage, offline, recorder error | `idle` | none (the app shows its own message) |
  - **Chain Boss:** the same recitation rows on the active link (student when any card of the link describes a person or is unmarked). Final screen: the student and the lantern on their rug, `celebrate` on a pass, `encourage` otherwise (with today's scoring floor of 75 % a Chain Boss always passes).
  - **Session summary:** the student and the lantern on their rug: `celebrate` once when a session was completed, `idle` when there was nothing to do.
  - **Path:** the student beside the current star (84 px), walking to the next star when a hadith is finished; a 28 px lantern in the streak chip: lit (`idle`) when the streak is active or protected, `sleep` when it has ended for a learner who has practised before, never asleep for a new learner. تقدّمي shows the same lantern at 112 px; the finished-hadith sheet shows it celebrating.
  - **Settings:** the student in the daily goal sheet (`happy` on a new pick).
  - **First launch** (`DailyGoalOnboarding.tsx`, `first-launch.css`, art and prototype in `docs/design/typing`): two screens on the calm session sky, with the student and the lantern on their rug and the gold button always visible. «ما هدفك اليومي؟»: three lamps, the chosen row is lit paper, the lantern's glow grows with the goal. «متى نذكّرك؟» (native app only; without it there are no step stars): 7:00, 5:00, 8:00, «وقت آخر» (the time sheet; a ready time saved there selects its choice) or «بلا تذكير»; the sky follows the time (`reminderChoice.ts`, also the word for each hour: `clockPhrase`). The arrow and the Android back button return to the goal and keep the choice (`pushSheet`). The notification permission is asked after «ابدأ الحفظ».
  - **Goal minutes** (10 / 15 / 20): a full day, measured by `scripts/goal-minutes.ts` with the current planner; run it again when the planner changes.
- **Small screens:** when a step opens, a character row is hidden for that step if it would push the step's main button (visible without scrolling today) out of view. The decision is made once per step, so nothing jumps; on a 360 × 640 phone this hides it on many steps.
- **Setting `charactersEnabled`** (progress v5, default `true`): off removes every character, bubble and reserved space and shows the previous icons (check, crown).

---

### 4.2 Logo
The logo is the smiling lantern (السراج), approved by the owner; every version is in `docs/design/logo/overview.png`. `scripts/app-icons.py` draws it on a 64 × 64 grid and makes every icon: Android launcher (background, foreground and monochrome layers of 108 dp, no inset), notification (`ic_stat_hadithduo`, its own 24 px drawing), iOS (normal, dark, tinted), browser tab and Play icon. `public/icons/og-image.png` and `store/play-feature-1024x500.png` (the banner) come from the logo kit, not from the script. Android 12+ shows the lantern alone on navy just before the launch picture. The logo never appears beside hadith text in the app. Never run `capacitor-assets generate`. The letter ن (`spare-letter-nun-1024.png`) is a spare idea and is not used.

## 5. Learning engines — exact rules

### 5.1 Spaced repetition (`spacing.ts`, `sessionPlan.ts`, `flashcardEngine.ts`)
- **Today** = the learner's local calendar day (`isoDateToDayNumber(getLocalDateIso())`) + a **dev-only** day offset. `dueDay` / `lastRatedDay` are day numbers (days since 1970-01-01).
- **When a card comes back** (`scheduleReview`, used by the rating and by the preview under the rating buttons, so both say the same day): tiers 1 → 3 (good/easy promote, again demotes); Again → today · Hard → 1 day or ×1.25 · Good → 1 → 3 → ×2.3 (min 7) · Easy → 3 → 6 → ×2.8 (min 10), then:
  - a right answer on the same day changes nothing; forgotten then recalled on the same day → tomorrow;
  - an early review keeps the gap, a late one that succeeds counts for a little more;
  - gaps from 7 days on are spread by ±12% (fixed per card and repetition, no randomness), never above **90 days**. Longer gaps in old saves shorten at their next review.
- **The session** (`planSession`, connected by `getSessionPlan` / `getSessionSummaryForDay` in `manuscriptMap.ts`, also used by the reminders): most urgent reviews first, up to **12 / 18 / 26 units** a day for the goals 3 / 5 / 8 (a unit is about 17 words). New cards only when the reviews fit: half of them above 70% of the limit, none when some must wait. From three started hadiths on, at least three are mixed (one item may be taken early). Two items of one hadith don't follow each other when avoidable. Reviews already done today count, so a second session gets only what is left of the day.
- **Extra practice** when nothing is left: 5 cards, one per hadith first, the closest to being due; it cannot push a review away.
- **Whole hadiths and the second recall of a new card** are planned but not shown yet (`PLAYER_SHOWS_WHOLE_HADITHS = false`): until the player supports them, a learned hadith keeps coming back card by card. `progress.hadithReviews` is ready for them.
- `docs/design/spacing/simulate.ts` compares the old and new planners on a simulated learner; `learnerJourney.test.ts` follows one for 60 days through the app's functions.
- **Silent confidence:** hesitant (> 14 s, a hint or a mistake) downgrades Good/Easy to Hard for scheduling.
- `tier2PlusPassed`: set once a card shown at tier 2+ is rated good/easy by the learner (used by the unlock rule).

### 5.2 Unlock and mastery rules (`hadithProgress.ts`)
- **Current hadith:** the first in path order whose status is `learning`. New cards come only from it.
- **Learned:** every card introduced, **and** the Chain Boss passed (hadiths with one), **or** every card recalled once at tier 2+ with good/easy (hadiths without one). The next locked hadith then becomes `learning` (`unlockedAt` set).
- **Mastered badge:** a learned hadith reaching **90%** mastery gets `masteredAt`. Never a gate (`MASTERY_BADGE_THRESHOLD`).
- Mastery / retention / accuracy are **per hadith**: Jibril = max(flashcards, stage lessons); others = flashcards only. With a Chain Boss, flashcard mastery stays < 90% until it is passed.
- **Chain Boss unlock:** every passage introduced, so it is open as soon as the app asks for it (mastery is never a gate). Every link ≥ 70% mastery is only needed for the mastery badge. **Pass:** score ≥ 70. When nothing is due and only the Chain Boss is missing, the path button, the hadith sheet and the session end all lead to it (`getWholeRecitationDue`).

### 5.3 Jibril-only extras (`lessonEngine.ts`, `mnemonicEngine.ts`)
Stage quizzes (hearts, combo, adaptive step-down, deferred reviews), 4 typing tiers with a cap per level (tier 4 clean pass → 90–100%), cold recall, reinforcement drill — unchanged.

### 5.4 Points (`points.ts`, circle PR A)
Points reward memorization, not tapping. `progress.xp` is the running total; points from before the rule stay in it.

| What | Points |
|---|---|
| A new passage, at its first right recall | 15 |
| A review in the session of the day | 10 |
| × precision | voice: score / 100, 0 under 60. Own rating: 0.7 good or easy, 0.5 hard, 0.4 when forgotten first the same day |
| × firmness, days since the passage last gave points | 0–2: 1 · 3–6: 1.15 · 7–13: 1.3 · 14–29: 1.4 · 30+: 1.5 |
| The session of the day finished | 20, once a day |

- Each result is rounded. A passage gives points once a day at most (`lastPointsDay`); «again» gives 0. After 150 points in a day the next ones count for a quarter (`pointsToday`).
- Repeating, extra practice, puzzles, lessons and the typing challenge give 0; they still count for the streak.
- The precision comes from the rating the learner chose; hesitation only changes the review date (`resolveEffectiveFSRSOutcome`).
- The Chain Boss counts as each of its passages, with the precision of its link: all of them until it is passed, then only the passages that are due.
- The end of a session shows what `progress.xp` gained since it began.
- `docs/design/circle/source/simulate-points.ts` plays months of simulated learners with this module: `npx tsx docs/design/circle/source/simulate-points.ts`. Week 12: about 980 points a week for a goal of 3, 1100 for 5, 460 for one day in two; a careful beginner's first week about 630.

### 5.5 The circle (الحلقة: server in circle PR B, screens in PR C; design in `docs/design/circle/`)
A weekly ranking the learner may join. Until then **nothing about the progress leaves the phone**.
- **Files:** `server/circle.ts` (routes), `circleRules.ts` (rules, on any store), `circleStore.ts` (the interface and the in-memory version for tests), `circlePostgres.ts` (Postgres, driver `postgres`), `receipts.ts`; shared: `src/logic/circleNames.ts`, `circleWeek.ts`, `points.ts`; on the phone: `src/logic/circleOutbox.ts` (pure) and `src/utils/circle.ts` (storage `hadithduo_circle_v1`, requests).
- **Stored, and nothing else:** a random id, the hash of a secret token, noun / adjective / emblem indices, the week of the last rename, the last active day; events (passage, day, kind, precision, points, receipt number, time received); the circle of each week. No IP, no name, no free text.
- **Routes** `/api/circle`: `POST /join`, `POST /events` (204), `GET /mine`, `GET /all`, `PATCH /me` (once a week), `DELETE /me`, `GET /clean-up` (Vercel cron, once a day; it only erases what is due, so it needs no key). Errors are codes: `unknown_learner` 401, `too_soon` / `name_taken` 409, `invalid` 400, `unavailable` 503 (also without `DATABASE_URL`).
- **The server computes the points** and never reads a number of points. A voice score counts only with the receipt signed by `/api/recitation/assess` (HMAC, `POINTS_SECRET`): its own passages, once in the whole circle, under 3 days old. Anything else is self-rating.
- **Time:** the phone sends its clock and the time of each event, the server uses only the difference, so a wrong clock does not matter. Days and weeks are UTC (Saturday 00:00 to Friday 24:00). An event counts if it is at most 3 days old and its week is still open; an older one (up to 8 weeks) is kept as `known`, without points, so that firmness stays right.
- **One event per learner, day and passage** (primary key): sending twice changes nothing. Requests of one learner, and entries into the circles of one week, wait for each other (advisory locks).
- **Circles:** entered with the first points of the week, at most 30 people, by level of the previous week (none, < 300, 300–700, > 700) once 90 learners are active this week or last. A name already in the circle gets another adjective, saved as the learner's name. Equal points: better average precision, then who reached them first.
- **On the phone:** `App.tsx` compares the progress before and after each rating (`eventsBetween`) and queues what gave points; the queue is sent at once, at start, on `online` and on returning to the app. The token and the queue are apart from the progress, so a backup never holds them.
- **Screens** (`src/components/circle/`): `CircleTab` (invitation → name and emblem → rankings «حلقتي» / «الجميع»), `Ranking` (steps, board, climb, the copy of the learner's row), `CircleSheets` (my points, how they are counted from the constants of `points.ts`, end of the week), `CircleSettings` (row and leaving, only once joined). Words and rules: `src/logic/circleView.ts` (pure, tested).
  - The server is asked only while the tab is open and only after joining: on opening, on returning to the app, on `online`, and when the week ends.
  - `hadithduo_circle_view_v1` keeps the last rankings (shown with their time when there is no network), the points last seen (the climb plays once) and the last result shown. It is erased on leaving and is never in a backup.
  - Time left = server's end − server's now − time passed on the phone, so a wrong phone clock does not matter.
  - Never: a red zone, an arrow down, «X overtook you», a notification about places, or an invitation elsewhere in the app.
- `CIRCLE_IN_MEMORY=1 npm run dev` tries it without a database.

### 5.6 Private rooms (الغرف: engine and server in rooms PR A, screens in PR B; design in `docs/design/rooms/`)

- **What:** 2–10 friends with a 5-digit code answer the same questions at the same time. Room points never touch circle points, XP, review dates, the streak or unlocking.
- **Files:** `src/logic/roomEngine.ts` (every rule: state + event + time → state; `viewRoom` is what one phone may see), `roomQuestions.ts` (the questions of a round), `roomClient.ts` (the phone's side: when to ask, the clock difference, sending an answer again), `roomTypes.ts` (`ROOM_PROTOCOL`); `server/rooms.ts` (routes), `roomService.ts` (codes, one room per learner), `roomStore.ts` (interface and in-memory version), `roomPostgres.ts`.
- **No connection, no background job.** The server gives `showAt`, `openAt`, `closeAt`, and any request brings the room to the present (`advance`), one at a time per room (row lock). The next question travels with the result of the previous one.
- **Phones ask** every 2 s in the waiting room, every 1 s once they answered or the time is over; never while a question is open and unanswered, never in the background. So a silent phone with an open question is not «absent»: `got` (last question received) tells them apart. **Every reply that carries a question must set it.**
- **Never sent before the result:** the right answer, the passage. Never sent at all: other players' learned hadiths, marks or missed passages. Options are shuffled per seat and answered by id.
- **Questions:** the existing exercises (`spotBridge`, `fillBlank`, `wordOrder`), only from hadiths that all the players learned, always with the title. A question where another option also fits is left out (one gap question today); equal pieces may change places. About 14 words are shown around a gap.
- **Routes** `/api/rooms`: `POST create, join, settings, start, answer, again, leave, remove`, `GET state`. The token is the circle's, or a random one made by the phone for someone not in the circle; the server keeps its hash only. Raise `ROOM_PROTOCOL` when older apps could not show the questions (they get 426 `update`).
- **Erased:** a room closes 30 min after its last activity; it is erased by the next request about it, the next room made, or the daily `/api/circle/clean-up`. Its code stays 24 h. `DELETE /api/circle/me` also takes the learner out of the room.
- **Requests:** about 190 for 10 questions with 4 players; 434 with one player who always answers at the last second; 578 if one never answers with the screen on. `server/rooms.test.ts` prints the first number.

### 5.6 Gamification
XP (§5.4), daily **streak** (consecutive local calendar days, `computeNextStreak`), hearts (cosmetic), mastery %, path node states, the mastered badge, Chain Boss. **Not present:** leagues, achievements, daily goals, streak freeze, reminders, social features.

---

## 6. Audio & recitation

### Bundled audio (offline)
- `public/audio/<voice>/<hadithId>.mp3` + `.json` (one timing per word of `text`, strictly increasing) + `manifest.json` (hadith, voice, duration, size, SHA-256 of `text`, render date). Only the default voice (Charon / `ar-SA-HamedNeural`, 96 kbps) is bundled. MP3s in Git LFS.
- `resolveAudioSpan(text)` (`src/logic/audioSpan.ts`) maps any spoken text (card, Chain Boss link, weak point, Jibril stage, reader) to a hadith and word range, ignoring tashkeel and punctuation; the player seeks to the span and stops before the next word (rAF + timeupdate guard), highlighting with the span's timings.
- Playback order: bundled span → (dev builds only) `/api/tts` → «الصوت غير متاح لهذا المقطع.». The Gemini voice source and the voice picker are dev-only (one bundled voice).

### Server modes (`server/app.ts`)
- Production: only `GET /api/health`, `POST /api/recitation/assess`, `/api/circle` (§5.5), `/api/rooms` (§5.6), `GET /privacy`, `GET /delete` (+ the web app unless `API_ONLY=1`). TTS and dev content routes exist in development only.
- CORS on `/api/*`: Capacitor origins + `ALLOWED_ORIGINS`, other cross-origin requests 403.
- Recitation limits: 20/min per IP and `RECITATION_DAILY_LIMIT` (60) per day per anonymous device id (`X-Device-Id`, a UUID made on first launch; in memory, resets on restart; refused requests don't count). Over the limit: 429 with an Arabic message, the app falls back to self-rating.
- `server/vercel.ts`, `scripts/build-vercel.ts`, `vercel.json`: the API as one Vercel Function (free plan, Paris). Free hosts let an idle server sleep, so `probeRecitationServer` waits up to 90 s for it to wake (3 failed connections in a row mean offline); the app calls it on opening, and `wakeRecitationServer` before a recording and before sending when there was no answer for 10 minutes. The board says so in one line when the wait is long.
- `Dockerfile` (Node 22, `npm ci`, build, `npm start`, `PORT` from env); deployment notes in the README.
- `/privacy`: recordings processed in memory and never stored, no transcripts kept, progress on device unless the learner joins the circle, exactly what the circle stores and for how long, no accounts/ads/analytics/tracking, anonymous device id for the daily limit only; `/delete`: how to erase the circle's data, also without the phone; the owner's contact email (`PRIVACY_CONTACT`).

### Dev TTS (`server/ttsRoutes.ts`, `server/edgeTts.ts`)
- `POST /api/tts` → MP3 (free neural Edge voices, default) or WAV (Gemini, needs `GEMINI_API_KEY`). `POST /api/tts/timestamps` → word timings for highlighting. In-memory + disk cache (`.cache/tts`).

### Voice recitation grading (`server/recitation.ts`, `src/logic/recitationScoring.ts`)
- Shown as «سمّع بصوتك» whenever the passage is hidden: new-card recitation step, tier 2, tier 3, each Chain Boss link. Hidden when `/api/health` reports `recitationAvailable: false` (no API key); every failure falls back to reveal + self-rating.
- **Going on into the next part costs nothing** (`src/logic/recitationContinuation.ts`, called by `gradeTranscript` on the server): words that follow the neighbouring cards or links of the same hadith are set aside before scoring and counted in the optional `wordsBefore` / `wordsAfter`. Two words in order are needed. If what is left cannot be graded, the whole transcript decides.
- **Content version** (`src/content/contentVersion.ts`): a hash of the published card ids and texts, in `/api/health`. The app logs once when the server's differs: the server must be deployed again. An unknown card answers 404 with `code: 'unknown_target'`.
- **Problems:** every server or network failure shows «تعذّر التقييم الآن. ليس الخطأ منك…» (`recitationProblemMessage`); only the limits and "too long" keep the server's sentence.
- `POST /api/recitation/assess?targetType=card|chainLink&targetId=<cardId>|<hadithId>:<linkOrder>&mode=full|after_anchor` with a raw audio body (client converts to 16 kHz WAV; ≤ 120 s, ≤ 8 MB, 20 requests/min/IP). The server resolves the reference text from the registry (drafts in dev only).
- **Blind transcription:** the model never receives the reference text; default model `gemini-transcribe-1` (override `GEMINI_TRANSCRIBE_MODEL`), chosen by live evaluation because it keeps the learner's word order.
- **Deterministic scoring:** word alignment with affine gaps (correct / minor / self-corrected / substituted / missing / order / optional honorific), score 0–100, grades ممتاز / جيد جدًا / جيد / متوسط / ضعيف, up to 3 weak points; `no_speech` and `wrong_passage` special results. Words only (no tashkeel/tajwid). The grade caps the self-rating.
- Privacy: recordings are processed in memory and never stored; transcripts are never logged.
- Free-tier Gemini allows 3 transcriptions per minute.

---

## 7. State & persistence (progress v5)

Saved to `localStorage['hadithduo_v5_state']`. Load order: v5 → else migrate `hadithduo_v4_state` (left in storage as a safety copy) → else fresh. Every field is sanitized; bad data never crashes the app.

```ts
version: 5,
flashcardStates: Record<cardId, { tier, stabilityDays, intervalDays, dueDay, reps, lapses, lastRatedDay, easeFactor,
                                  lastRating?, lastConfidence?, lastRecitationScore?, lastRecitationGrade?, weakWordIndices?, tier2PlusPassed?,
                                  lastPointsDay? (null: never gave points; missing: saved before the rule, read as lastRatedDay) }>,
hadithReviews: Record<hadithId, same as a card state>,   // whole-hadith schedule (added after v5 shipped: missing or invalid → {})
hadithStates: Record<hadithId, { status: 'locked'|'learning'|'learned', unlockedAt, learnedAt,
                                 chainBossPassed, chainBossBestScore, masteredAt }>,
newCardsIntroducedDay, newCardsIntroducedCount, dailyNewCards: 3|5|8, dayOffset (dev only),
xp, pointsToday: { day, earned, sessionDone } | null, streakDays, lastPracticedDate,   // pointsToday added after v5 shipped
completedStageIds, bestAccuracyByStage, passageProgressByStage, scheduledReviews,   // Jibril stage lessons
preferences: typingChallengeEnabled, soundEnabled, autoReadVoice, voiceName, voiceSource, fajrAmbienceEnabled, tashkeelEnabled,
             charactersEnabled (added after v5 shipped: missing or invalid → true)
```
- **v4 → v5:** Jibril keeps every card state, its stage / tier / passage progress, its Chain Boss result, XP, streak and preferences; simulated days become real dates (`dueDay → today + (dueDay − currentDay)`). Jibril starts `learning`; the unlock rules mark it `learned` if complete, which unlocks the next hadith (#1 in a dev build).
- Dates are the device's **local** calendar date (`getLocalDateIso()`); streak and schedule compare calendar days.
- Progress is per-browser, lost on clearing storage, not synced.

---

## 7b. Mobile app (Capacitor, Phase 3)
- `android/` and `ios/` (Capacitor 9), `webDir: dist`, app id `com.sirajalhadith.app` (`capacitor.config.ts`). `npm run build:mobile` = `vite build --mode mobile` (reads `.env.mobile`, requires `VITE_API_BASE_URL`) + `cap sync`. Plugins: preferences, app, splash-screen, status-bar, local-notifications, haptics.
- **Backup files** (`src/logic/backup.ts`, `src/utils/backupFile.ts`, `BackupSection.tsx`): `{ app: "sirajalhadith", format: 1, exportedAt, progressVersion, progress }`, without the device id. Web: a download; app: `@capacitor/filesystem` (cache folder) + the share sheet of `@capacitor/share`. Import goes through the same sanitizer and v4 migration as a normal load, shows a summary, and first keeps the replaced progress in `hadithduo_pre_import_backup` (undo in Settings until the app restarts). `lastBackupAt` in progress drives a one-line reminder in Settings after 30 days.
- **Storage** (`src/logic/storageAdapter.ts`, `progressPersistence.ts`, `src/appStorage.ts`): async adapter (localStorage on the web, Preferences in the app). Progress and the device id load before the first render (short navy screen); saves are debounced (400 ms) and flushed when the page hides or the app goes to the background. First native launch copies `hadithduo_v5_state` / v4 / device id from the WebView's localStorage once (marker `hadithduo_web_copy_done`).
- **Phone shell** (`src/hooks/useNativeShell.ts`, `src/logic/backNavigation.ts`): back button follows the order in §4 (opening, sheet, player, settings, reader, tabs, exit). Background: stops voice, ambience (stays off until the next tap) and any recording (discarded, «التسجيل توقف»), saves progress.
- **Touch devices** (`(hover: none)` or native): no fullscreen, no button callouts; safe-area insets on the sky header, page headers, player headers, sheets and the tab bar; they come only from `--safe-top/right/bottom/left` (`src/index.css`), which Capacitor's `SystemBars` fills on Android (`insetsHandling: 'css'`; `env()` is wrong in WebViews before 140); session headers are sticky and `SkyVeil` repeats the sky behind them, so content fades out below the stars; `viewport-fit=cover`; status bar dark style over the navy theme. Intro splash at most once a day in the app.
- **Microphone:** WebView `getUserMedia` with `RECORD_AUDIO` / `MODIFY_AUDIO_SETTINGS` (Android) and `NSMicrophoneUsageDescription` (iOS, Arabic then English). Offline or API unreachable → «التسميع الصوتي يحتاج اتصالًا بالإنترنت», self-rating continues.
- CI builds the mobile bundle and an Android debug APK; `docs/RELEASE.md` is the store checklist.

## 8. What is implemented vs. not

### ✅ Implemented and working
- Multi-hadith engine: JSON content, registry, validator, generated warm-ups, per-hadith progress, unlock rules, one daily session across hadiths, real-date scheduling.
- Hadith Jibril fully learnable (plus stage lessons, typing tiers, Chain Boss); #1 and #16 as dev-only drafts.
- Mobile interface: tab bar (المسار, الأحاديث, تقدّمي), the 42-star path as home screen with hadith sheets and the finished-hadith celebration, searchable hadith list, progress tab, grouped settings with sheets, reader per hadith.
- Natural Arabic TTS, word highlighting, voice recitation grading with weak points.
- Content pipeline (Phase 2): source files, text checks, rule-based splitter, AI drafting with checks and fallback, `content:draft` / `content:status`, dev content API and review screen with learner preview.
- Animated pixel characters (§4.1) in the session, Chain Boss, summary, path streak and onboarding, with a setting to turn them off.
- 340 unit tests and CI on every push (CI also checks that no draft hadith, review screen or dev API is in the production bundle).

### ⚠️ Partially implemented
- **Content:** 1 reviewed hadith, 2 drafts awaiting review, 39 without content.
- **Hearts** are decorative; Chain Boss score floor (75) makes failing nearly impossible.
- Recitation grading checks words, not tashkeel or tajwid; free-tier rate limit; swapped words inside very well-known formulas may be "autocorrected" by the transcriber.

### ❌ Not implemented
- Accounts, cloud sync, backend database; store submission of the apps (owner, `docs/RELEASE.md`); translations; human reciter audio; E2E tests; ESLint/Prettier.

---

## 9. Open questions for the specification / decision agent

1. **Honorific convention:** `src/content/style.json` has `honorificStyle: null`; the owner chooses vocalized, plain or ﷺ.
2. **Source of record for texts:** which printed/digital edition is canonical when sources differ (e.g. #16 takhrij «رواه البخاري» vs «رواه البخاري ومسلم»)?
3. **Accounts & sync:** stay local-first or add auth + backend?
4. **Audio:** keep TTS or add human recitation; bundle audio for offline (Phase 3)?
5. **Recitation:** paid transcription tier, or another provider (Whisper) for the free tier limit?
6. **Gamification depth:** achievements, streak freeze, daily goals, reminders (Phase 4)?
7. **Quality:** E2E tests; split the two ~2k-line player components before more features?
