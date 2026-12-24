# HadithDuo — Complete App Context

> Purpose of this document: give a specification / decision agent a complete, accurate picture of what HadithDuo is today, how it works, and where its limits are, so that next steps and tasks can be planned.
> Snapshot date: 2026-12-19 · End of Phase 1 (multi-hadith core) · branch `feat/phase-1c-path-library-hadiths`, based on `main` @ `6d42e80`.
> All facts below were verified against the source code. File paths are relative to the repo root.

---

## 1. Product summary

**HadithDuo** is a Duolingo-style web app for memorizing prophetic hadith **word-for-word in Arabic**.

- **End objective (owner's goal):** a complete and convenient hadith memorization app in Duolingo style, covering the **42 hadiths of al-Arbaʿīn al-Nawawiyya**.
- **Current scope:** the engine runs any number of hadiths from JSON content files. Three exist:
  - **#2 Hadith Jibril** — `reviewed`, fully learnable in every build (plus Jibril-only extras: stage lessons, typing tiers, reinforcement drill);
  - **#1 «إنما الأعمال بالنيات»** and **#16 «لا تغضب»** — `draft`, visible in **dev builds only** until the owner reviews them.
  The other hadiths appear as "coming soon" in the path and library.
- **Audience & language:** Arabic speakers. The UI is 100% Arabic, RTL (`<html lang="ar" dir="rtl">`), Arabic-Indic digits throughout. No translation fields.
- **Platform:** responsive web app (desktop + mobile browser). No native app, no PWA/offline mode, no accounts.
- **Origin:** bootstrapped in Google AI Studio. Package `hadithduo` (v0.1.0); `metadata.json` and the `DISABLE_HMR` switch are kept so it can still be opened there. Setup: `README.md`.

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
| Fonts | Self-hosted Amiri and IBM Plex Sans Arabic (`@fontsource`, Arabic subsets; OFL licenses in `public/licenses/`) |
| Recitation | Blind transcription via Gemini (`gemini-transcribe-1`, `server/recitation.ts`) + deterministic scoring in TypeScript |
| Content | One JSON file per hadith in `src/content/hadiths/`, an explicit-import registry, a validator and an exercise generator (§3) |
| Persistence | Browser `localStorage` only (key `hadithduo_v5_state`, migrated from `hadithduo_v4_state`). No database, no auth, no sync. |
| Tests | Node test runner via `tsx`: `npm test` runs every `*.test.ts` under `src/` and `server/` — **155 tests**, none touching the network (`lessonEngine` 28, `dates` 14, `recitationScoring` 39, `server/recitation` 15, `content` 18, `exerciseGenerator` 16, `progress` 17, `path` 8). No UI/E2E tests. |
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
src/App.tsx                    Root state machine (views, players, progress load/save, unlock rules)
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
  recitationScoring.ts         Word alignment, scores, grades, weak points
  arabicText.ts                Shared Arabic normalization (client + server)
  mnemonicEngine.ts, dates.ts, wordTimestamps.ts, viewRouting.ts, ...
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

Routing is a state machine in `App.tsx`. Hash views: `#/` (hero), `#/stages`, `#/settings`, `#/reader`, `#/reader/<id>` (`#/reader` alone opens Jibril). Players overlay the views. `?autostart=1` opens today's session directly.

1. **Intro splash** and **hero** screen (pixel-art scene, start CTA).
2. **Path** (`MemorizationPath`, `#/stages`):
   - **Winding path of all 42 hadiths** in Nawawi order (#1 → #42), grouped under the 4 volume headings. Node states: locked, learning (current), learned, learned + mastered badge (gold crown), "coming soon" (no content in this build).
   - **Focus card** for the selected hadith (tap a learning/learned node; default the current one): its accuracy / retention / mastery, what it still needs to unlock the next hadith, its **Chain Boss** button when it has one, «اقرأ الحديث كاملًا», and — only when Jibril is selected — the typing challenge.
   - One **daily session CTA** «ابدأ جلسة اليوم» (the session spans all hadiths).
   - **Library drawer**: 42 entries by volume with their state.
3. **Daily flashcard session** (`FlashcardSessionPlayer`) — the main loop:
   - Due reviews from every learning/learned hadith first (most overdue first), then new cards of the current hadith.
   - New card trail: Listen → Meaning → Fill blank → Word order → Spot bridge → Recitation (steps a card lacks are skipped). Tier 2: anchor words; tier 3: topic only.
   - Review cards show their hadith title. Self-rating Again/Hard/Good/Easy (keys 1–4), capped by a voice-recitation grade when one was recorded.
   - The summary says what the current hadith still needs (Chain Boss, or the number of tier-2 reviews left).
4. **Chain Boss** (`ChainBossPlayer`) for the selected hadith: recite each link from its opening, reveal, rate Forgot / Hard / Fluent; optional voice recitation per link.
5. **Lesson player** (Jibril only): stage quizzes, typing tiers with fading cues, reinforcement drill.
6. **Reader** (`FullHadithView`, `#/reader/<id>`): full text with TTS and word highlighting; Jibril by stages, other hadiths by cards.
7. **Settings**: sound, auto-read, Fajr ambience, **«الشخصيات المتحركة»** (animated characters, default on), tashkeel, typing challenge, voice and voice source, **«عدد المقاطع الجديدة يوميًا»** (3 / 5 / 8), reset progress, and — **dev builds only** — "simulate next day".
8. **Top bar**: navigation and the overall count «N/٤٢ محفوظ · M برُتبة الإتقان».

### 4.1 Animated pixel characters (characters prompt)
Three pixel characters from the home scene: **student** (الطالب), **teacher** (المعلّم), **lantern** (السراج). They have no names, never voice, quote or explain a hadith, never answer for the learner, never show disappointment, and never cover text or a control. No sounds.
- **Drawing:** `src/characters/pixelRig.ts`, a typed port of the approved prototype (`docs/prompts/characters/characters.js`). Each frame is drawn in code on a 56 × 56 grid; a golden test (`characters.golden.json`) pins the pixels of all 27 character/state pairs. States: `idle`, `listen`, `think`, `cover`, `hear`, `sleep` (loops) and `happy` (1.75 s), `encourage` (2.75 s), `celebrate` (3.5 s) one-shots.
- **`PixelCharacter`:** canvas, `aria-hidden`, `pointer-events: none`. One shared 8 fps clock (`characterClock.ts`) that stops when nothing is mounted, the page is hidden or the native app is in the background. One-shots end by elapsed time, then return to the state that applies. Reduced motion: one still frame per state (tick 3). Sizes are rounded down to whole device pixels per art pixel: 112 px, 84 px on screens up to 720 px tall, 56 px on the path. A frame costs about 0.9 ms with 4× CPU throttling.
- **Decisions:** all in `src/logic/characterCues.ts`; lines in `src/characters/lines.ts` (a test checks no line shares 3 consecutive words with any hadith). Lines are chosen by card and step, never the same line twice in a row; bubbles are hidden from screen readers.
- **Where:**
  - **Daily session:** on the top edge of the card, start side. Student for listen and exercises; teacher for the recitation steps (ex5, tier 2, tier 3) only on cards with `describesPerson: false`, otherwise the student; lantern for an excellent grade.

    | Situation | Character · state | Line |
    | --- | --- | --- |
    | listen, audio playing / not | `listen` / `idle` | «استمع معي بتركيز» / none |
    | exercise open | `think` | none |
    | correct / wrong answer | `happy` / `encourage` → `idle` | «أحسنت!» · «إجابة صحيحة» · «ممتاز، تابع» / «لا بأس، سنثبّتها معًا» · «اقتربت، تأمّل العبارة الصحيحة» |
    | word order partly right | `encourage` → `think` | «بعضها في مكانه، أكمل الباقي» |
    | recitation: text hidden / recording / analysing | `cover` / `hear` / `think` | «لن أنظر! سمّع من حفظك» / «أنا أنصت إليك» / «لحظة من فضلك…» |
    | revealed without recitation | `idle` | «قارن ما قلته بالنص» |
    | grade excellent | lantern `celebrate` → `idle` | «ما شاء الله!» |
    | grade very good / good | `happy` → `idle` | «أحسنت، واصل التثبيت» |
    | grade mediocre / bad | `encourage` → `idle` | «راجع المواضع المعلّمة ثم أعد المحاولة» |
    | no speech, wrong passage, offline, recorder error | `idle` | none (the app shows its own message) |
  - **Chain Boss:** the same recitation rows on the active link (student when any card of the link describes a person or is unmarked). Final screen: the lantern replaces the crown, `celebrate` on a pass, `encourage` otherwise (with today's scoring floor of 75 % a Chain Boss always passes).
  - **Session summary:** the lantern replaces the check icon: `celebrate` once when a session was completed, `idle` when there was nothing to do.
  - **Path:** a 56 px lantern next to the streak badge: lit (`idle`) when the streak is active or protected, `sleep` when it has ended for a learner who has practised before, never asleep for a new learner.
  - **Daily-goal onboarding:** the student at the top with «أهلًا بك! لنبدأ بخطوة صغيرة كل يوم».
- **Small screens:** when a step opens, a character row is hidden for that step if it would push the step's main button (visible without scrolling today) out of view. The decision is made once per step, so nothing jumps; on a 360 × 640 phone this hides it on many steps and on the onboarding.
- **Setting `charactersEnabled`** (progress v5, default `true`): off removes every character, bubble and reserved space and shows the previous icons (check, crown).

---

## 5. Learning engines — exact rules

### 5.1 Spaced repetition (`flashcardEngine.ts`)
- **Today** = the learner's local calendar day (`isoDateToDayNumber(getLocalDateIso())`) + a **dev-only** day offset. `dueDay` / `lastRatedDay` are day numbers (days since 1970-01-01).
- **Daily queue** (`buildDailyFlashcardQueue`): due cards of every `learning` and `learned` hadith, most overdue first; then unseen cards of the **current hadith** in card order, up to `dailyNewCards` (3, 5 or 8, shared across hadiths). Extra practice (3 earliest-due cards) when nothing is left.
- Card tiers 1 → 3 (good/easy promote, again demotes). Intervals: Again → today · Hard → 1 day or ×1.25 · Good → 1 → 3 → ×2.3 (min 7) · Easy → 3 → 6 → ×2.8 (min 10).
- **Silent confidence:** hesitant (> 14 s, a hint or a mistake) downgrades Good/Easy to Hard for scheduling.
- `tier2PlusPassed`: set once a card shown at tier 2+ is rated good/easy by the learner (used by the unlock rule).

### 5.2 Unlock and mastery rules (`hadithProgress.ts`)
- **Current hadith:** the first in path order whose status is `learning`. New cards come only from it.
- **Learned:** every card introduced, **and** the Chain Boss passed (hadiths with one), **or** every card recalled once at tier 2+ with good/easy (hadiths without one). The next locked hadith then becomes `learning` (`unlockedAt` set).
- **Mastered badge:** a learned hadith reaching **90%** mastery gets `masteredAt`. Never a gate (`MASTERY_BADGE_THRESHOLD`).
- Mastery / retention / accuracy are **per hadith**: Jibril = max(flashcards, stage lessons); others = flashcards only. With a Chain Boss, flashcard mastery stays < 90% until it is passed.
- **Chain Boss unlock:** every link ≥ 70% mastery. **Pass:** score ≥ 70.

### 5.3 Jibril-only extras (`lessonEngine.ts`, `mnemonicEngine.ts`)
Stage quizzes (hearts, combo, adaptive step-down, deferred reviews), 4 typing tiers with an honesty cap (tier 4 clean pass → 90–100%), cold recall, reinforcement drill — unchanged.

### 5.4 Gamification
XP, daily **streak** (consecutive local calendar days, `computeNextStreak`), hearts (cosmetic), mastery %, path node states, the mastered badge, Chain Boss. **Not present:** leagues, achievements, daily goals, streak freeze, reminders, social features.

---

## 6. Audio & recitation

### Bundled audio (offline)
- `public/audio/<voice>/<hadithId>.mp3` + `.json` (one timing per word of `text`, strictly increasing) + `manifest.json` (hadith, voice, duration, size, SHA-256 of `text`, render date). Only the default voice (Charon / `ar-SA-HamedNeural`, 96 kbps) is bundled. MP3s in Git LFS.
- `resolveAudioSpan(text)` (`src/logic/audioSpan.ts`) maps any spoken text (card, Chain Boss link, weak point, Jibril stage, reader) to a hadith and word range, ignoring tashkeel and punctuation; the player seeks to the span and stops before the next word (rAF + timeupdate guard), highlighting with the span's timings.
- Playback order: bundled span → (dev builds only) `/api/tts` → «الصوت غير متاح لهذا المقطع.». The Gemini voice source and the voice picker are dev-only (one bundled voice).

### Server modes (`server/app.ts`)
- Production: only `GET /api/health`, `POST /api/recitation/assess`, `GET /privacy` (+ the web app unless `API_ONLY=1`). TTS and dev content routes exist in development only.
- CORS on `/api/*`: Capacitor origins + `ALLOWED_ORIGINS`, other cross-origin requests 403.
- Recitation limits: 20/min per IP and `RECITATION_DAILY_LIMIT` (60) per day per anonymous device id (`X-Device-Id`, a UUID made on first launch; in memory, resets on restart; refused requests don't count). Over the limit: 429 with an Arabic message, the app falls back to self-rating.
- `Dockerfile` (Node 22, `npm ci`, build, `npm start`, `PORT` from env); deployment notes in the README.
- `/privacy`: recordings processed in memory and never stored, no transcripts kept, progress on device, no accounts/ads/analytics/tracking, anonymous device id for the daily limit only; contact email placeholder for the owner.

### Dev TTS (`server/ttsRoutes.ts`, `server/edgeTts.ts`)
- `POST /api/tts` → MP3 (free neural Edge voices, default) or WAV (Gemini, needs `GEMINI_API_KEY`). `POST /api/tts/timestamps` → word timings for highlighting. In-memory + disk cache (`.cache/tts`).

### Voice recitation grading (`server/recitation.ts`, `src/logic/recitationScoring.ts`)
- Shown as «سمّع بصوتك» whenever the passage is hidden: new-card recitation step, tier 2, tier 3, each Chain Boss link. Hidden when `/api/health` reports `recitationAvailable: false` (no API key); every failure falls back to reveal + self-rating.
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
                                  lastRating?, lastConfidence?, lastRecitationScore?, lastRecitationGrade?, weakWordIndices?, tier2PlusPassed? }>,
hadithStates: Record<hadithId, { status: 'locked'|'learning'|'learned', unlockedAt, learnedAt,
                                 chainBossPassed, chainBossBestScore, masteredAt }>,
newCardsIntroducedDay, newCardsIntroducedCount, dailyNewCards: 3|5|8, dayOffset (dev only),
xp, streakDays, lastPracticedDate,
completedStageIds, bestAccuracyByStage, passageProgressByStage, scheduledReviews,   // Jibril stage lessons
preferences: typingChallengeEnabled, soundEnabled, autoReadVoice, voiceName, voiceSource, fajrAmbienceEnabled, tashkeelEnabled,
             charactersEnabled (added after v5 shipped: missing or invalid → true)
```
- **v4 → v5:** Jibril keeps every card state, its stage / tier / passage progress, its Chain Boss result, XP, streak and preferences; simulated days become real dates (`dueDay → today + (dueDay − currentDay)`). Jibril starts `learning`; the unlock rules mark it `learned` if complete, which unlocks the next hadith (#1 in a dev build).
- Dates are the device's **local** calendar date (`getLocalDateIso()`); streak and schedule compare calendar days.
- Progress is per-browser, lost on clearing storage, not synced.

---

## 7b. Mobile app (Capacitor, Phase 3)
- `android/` and `ios/` (Capacitor 9), `webDir: dist`, app id `com.hadithduo.app` (`capacitor.config.ts`). `npm run build:mobile` = `vite build --mode mobile` (reads `.env.mobile`, requires `VITE_API_BASE_URL`) + `cap sync`. Plugins: preferences, app, splash-screen, status-bar.
- **Storage** (`src/logic/storageAdapter.ts`, `progressPersistence.ts`, `src/appStorage.ts`): async adapter (localStorage on the web, Preferences in the app). Progress and the device id load before the first render (short navy screen); saves are debounced (400 ms) and flushed when the page hides or the app goes to the background. First native launch copies `hadithduo_v5_state` / v4 / device id from the WebView's localStorage once (marker `hadithduo_web_copy_done`).
- **Phone shell** (`src/hooks/useNativeShell.ts`, `src/logic/backNavigation.ts`): back button skips the intro, closes the open player (like its ✕), returns to the path, else exits. Background: stops voice, ambience (stays off until the next tap) and any recording (discarded, «التسجيل توقف»), saves progress.
- **Touch devices** (`(hover: none)` or native): no hover sounds, no fullscreen, no button callouts; safe-area insets on the top bar, player headers, hero, drawer and page bottom; `viewport-fit=cover`; status bar dark style over the navy theme. Intro splash at most once a day in the app.
- **Microphone:** WebView `getUserMedia` with `RECORD_AUDIO` / `MODIFY_AUDIO_SETTINGS` (Android) and `NSMicrophoneUsageDescription` (iOS, Arabic then English). Offline or API unreachable → «التسميع الصوتي يحتاج اتصالًا بالإنترنت», self-rating continues.
- CI builds the mobile bundle and an Android debug APK; `docs/RELEASE.md` is the store checklist.

## 8. What is implemented vs. not

### ✅ Implemented and working
- Multi-hadith engine: JSON content, registry, validator, generated warm-ups, per-hadith progress, unlock rules, one daily session across hadiths, real-date scheduling.
- Hadith Jibril fully learnable (plus stage lessons, typing tiers, Chain Boss); #1 and #16 as dev-only drafts.
- 42-node path by volume, focus card per hadith, library, reader per hadith, overall top-bar count.
- Natural Arabic TTS, word highlighting, voice recitation grading with weak points.
- Content pipeline (Phase 2): source files, text checks, rule-based splitter, AI drafting with checks and fallback, `content:draft` / `content:status`, dev content API and review screen with learner preview.
- Animated pixel characters (§4.1) in the session, Chain Boss, summary, path streak and onboarding, with a setting to turn them off.
- 206 unit tests and CI on every push (CI also checks that no draft hadith, review screen or dev API is in the production bundle).

### ⚠️ Partially implemented
- **Content:** 1 reviewed hadith, 2 drafts awaiting review, 39 without content.
- **Hearts** are decorative; Chain Boss score floor (75) makes failing nearly impossible.
- Recitation grading checks words, not tashkeel or tajwid; free-tier rate limit; swapped words inside very well-known formulas may be "autocorrected" by the transcriber.

### ❌ Not implemented
- Accounts, cloud sync, backend database; store submission of the apps (owner, `docs/RELEASE.md`); reminders and daily goals (Phase 4); translations; human reciter audio; E2E tests; ESLint/Prettier.

---

## 9. Open questions for the specification / decision agent

1. **Honorific convention:** `src/content/style.json` has `honorificStyle: null`; the owner chooses vocalized, plain or ﷺ.
2. **Source of record for texts:** which printed/digital edition is canonical when sources differ (e.g. #16 takhrij «رواه البخاري» vs «رواه البخاري ومسلم»)?
3. **Accounts & sync:** stay local-first or add auth + backend?
4. **Audio:** keep TTS or add human recitation; bundle audio for offline (Phase 3)?
5. **Recitation:** paid transcription tier, or another provider (Whisper) for the free tier limit?
6. **Gamification depth:** achievements, streak freeze, daily goals, reminders (Phase 4)?
7. **Quality:** E2E tests; split the two ~2k-line player components before more features?
