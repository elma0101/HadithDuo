# HadithDuo

> منصة تفاعلية ممتعة لحفظ الأحاديث النبوية بلفظها خطوة بخطوة على طريقة دولينجو.

HadithDuo is a Duolingo-style web app for memorizing prophetic hadiths **word for word in Arabic**. It combines short lessons, spaced-repetition flashcards, fading first-letter cues and natural Arabic text-to-speech, with an honest mastery score that only reaches 90%+ after clean blind recall. The interface is entirely in Arabic (right-to-left).

**Current scope:** the app runs any number of hadiths from JSON content files; the target is Imam al-Nawawi's complete collection (42 hadiths). **Hadith Jibril** (#2) is reviewed and learnable in every build. **#1** «إنما الأعمال بالنيات» and **#16** «لا تغضب» are drafts awaiting the owner's review, so they appear in development builds only. The other hadiths show as "coming soon".

## Requirements

- **Node.js 22** or newer (`.nvmrc` pins 22; with nvm run `nvm use`).
- npm (bundled with Node). The repository uses `package-lock.json`; please don't commit other lockfiles.
- **Git LFS** for the bundled hadith audio (`public/audio/**/*.mp3`): install it once (`git lfs install`) before cloning or pulling, otherwise the MP3s are small pointer files and audio won't play.

## Getting started

```bash
npm install
npm run dev          # Express + Vite dev server with hot reload → http://localhost:3000
```

Production build:

```bash
npm run build        # builds the frontend into dist/
npm start            # serves dist/ and the API from the same Express server → http://localhost:3000
```

The app runs without any configuration; see the environment variables below for optional features.

## Environment variables

Copy `.env.example` to `.env` to set them. All are optional.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | _(empty)_ | Enables **voice recitation grading** («سمّع بصوتك») and, in dev builds, the optional Gemini cloud voice. Hadith audio is bundled and needs no key. |
| `VITE_API_BASE_URL` | _(empty)_ | Build-time address of the API. Empty on the web (same-origin `/api/...`); set to the hosted API for mobile builds. |
| `GEMINI_DRAFT_MODEL` | `gemini-3.7-flash` | Model used by `npm run content:draft` to draft card splits (word indices only) and explanations. Chosen by a live comparison: first-time valid answers, with meanings closest to the classical commentaries (Ibn Daqīq al-ʿĪd, Ibn Rajab). |
| `GEMINI_TRANSCRIBE_MODEL` | `gemini-transcribe-1` | Model used for blind recitation transcription (chosen because it does not "autocorrect" the learner's word order). |
| `PORT` | `3000` | Port of the Express server, in development and production. |
| `DISABLE_HMR` | _(unset)_ | Set to `true` to turn off hot reloading and file watching (useful in hosted editors such as AI Studio). |

## Checks

```bash
npm run lint         # TypeScript type-check (tsc --noEmit)
npm test             # unit tests: every *.test.ts under src/ and server/, Node test runner via tsx
npm run eval:recitation -- --dry-run   # recitation scoring evaluation (add a running server + key for the live run)
```

Tests are pure and never call the network (no Gemini, no Edge TTS).

**Continuous integration** (`.github/workflows/ci.yml`) runs on every push and on pull requests to `main`: `npm ci`, `npm run lint`, `npm test`, `npm run build`, then a smoke test that starts the production server without any API key and checks that `GET /api/health` answers 200 and `GET /` serves the HTML page.

## How learning works

- **One daily session** («ابدأ جلسة اليوم») mixes due reviews from every hadith being learned or reviewed, most overdue first, then new cards from the current hadith, up to the daily limit set in Settings (3, 5 or 8).
- Spaced repetition runs on the learner's **local calendar days**. Development builds add a "simulate next day" button in Settings.
- **Unlocking:** hadiths follow the Nawawi order. A hadith is *learned* when all its cards have been introduced and its Chain Boss (recite the whole hadith link by link) is passed. Hadiths too short for a Chain Boss are learned instead once every card has been recalled from its anchor words or blind with a good/easy rating. The next hadith then unlocks.
- **90% mastery is only a badge** («رُتبة الإتقان»). It never blocks progress.
- **Voice recitation** («سمّع بصوتك», needs `GEMINI_API_KEY`): the learner recites a hidden passage aloud and gets a grade and up to 3 weak points. The transcription is blind (the model never sees the hadith) and grading is deterministic. Words and their order are checked, not tashkeel or tajwid. Recordings are never stored.
- **Progress** lives in the browser (`localStorage` key `hadithduo_v5_state`). Saves from older versions (`hadithduo_v4_state`) are migrated once and kept as a backup copy.

## Adding a hadith

The flow: **source file → `content:draft` → review screen → mark reviewed.** No tool ever changes the hadith text: the AI only proposes where cards start (as word positions) and drafts explanations, which you review.

1. **Source file.** Copy the verified vocalized text from your chosen edition into `content-sources/nawawi-<n>.md` (format and rules in [`content-sources/README.md`](content-sources/README.md)), or paste it in the review screen. Never type a hadith from memory.
2. **Draft.** `npm run content:draft -- nawawi-<n>` (or the "draft" button in the review screen). The text is checked first: Latin letters, digits, tatweel, invisible characters and unbalanced «» or ( ) block the draft; low tashkeel, mixed honorific spellings and repeated words are warnings.
   - **With `GEMINI_API_KEY`:** the model proposes the card boundaries **as word indices only** (code slices your text) and drafts topic cues, meanings and comprehension questions. Its answer is checked and retried up to 2 times.
   - **Without a key, or if the AI keeps failing:** rule-based splits, with the explanation fields left empty for you to write.
   - An existing draft is replaced only with `--overwrite`; a reviewed file is never overwritten. `--all-sources` drafts every source file that has no JSON yet.
3. **Review.** Run `npm run dev` and open [`http://localhost:3000/#/review`](http://localhost:3000/#/review) (dev builds only; the API answers loopback requests only):
   - click the gap between two words to add or remove a card boundary;
   - edit the metadata (title, narrator, `source`, `edition`) and every card field; regenerate one field with the AI; "another variant" picks a different fill-blank word, word-order grouping and distractors;
   - **preview** each card's exercises and the Chain Boss exactly as a learner sees them (nothing is saved to progress);
   - approve each card, then **mark reviewed**. That needs zero errors and every card approved; it sets `reviewedAt` and removes the approval flags.
   - A reviewed hadith opens read-only. "Reopen" turns it back into a draft; changing its cards then affects learners who already study it.
4. The hadith now appears on the learner path (dev builds show drafts too; production builds ship reviewed hadiths only).

Other content commands:
- `npm run content:status`: a table of all 42 hadiths (no source / source only / draft / reviewed, cards, Chain Boss, errors, warnings). Exits with an error only on validator errors.
- `npm run content:index`: regenerates `src/content/hadithFiles.generated.ts` (the registry's import list). The file writer does this automatically when it creates a file, and a test fails if it's out of date.

Drafts are visible in `npm run dev` only and are stripped from production builds, like the review screen and the dev content API. In drafts, empty explanation fields are warnings ("incomplete draft"); in reviewed files they are errors.

## Hadith audio (offline)

Every text the app speaks is a run of consecutive words of one hadith, so the app ships **one recording per reviewed hadith** and plays any span of it:

- `npm run audio:render` renders each **reviewed** hadith once with the Edge neural voice into `public/audio/<voice>/<hadithId>.mp3`, with one timing per word in `<hadithId>.json`, and writes `public/audio/manifest.json` (duration, size, SHA-256 of the text, date). It re-renders only when the text or voice changes (`-- --force` to redo everything). Drafts are never rendered. If the word timings can't be mapped, it stops with an error for that hadith and writes nothing for it.
- Run it after marking a hadith reviewed: a test fails while a reviewed hadith has no audio, or audio rendered from an older text.
- Only the default voice (Charon, `ar-SA-HamedNeural`, 96 kbps) is bundled: all three voices for the 42 hadiths would exceed the 30 MB budget. Production builds hide the voice choice and the Gemini voice source.
- The player (`src/utils/voicePlayer.ts`) finds the hadith and word range of a text (`src/logic/audioSpan.ts`), seeks to the first word and stops before the next one, with word highlighting from the same timings. In dev builds, text without bundled audio (drafts, other voices) still goes through the server's `/api/tts`.
- The MP3s are stored with **Git LFS** (`.gitattributes`).

## Project structure

```
server.ts                Express server: dev TTS, word timestamps, recitation route, serves the app
server/edgeTts.ts        Edge neural TTS (dev /api/tts and npm run audio:render)
scripts/render-audio.ts  npm run audio:render
public/audio/            Bundled hadith audio + word timings + manifest (MP3s in Git LFS)
server/recitation.ts     Voice recitation assessment (blind transcription + scoring)
src/App.tsx              Root state machine (views, players, progress load/save, unlock rules)
src/content/             Hadith content
  hadiths/*.json           One file per hadith (the single source of truth)
  registry.ts              Lists hadiths and resolves cards (drafts in dev only)
  validate.ts              Content validator: errors and warnings (run by npm test)
  exerciseGenerator.ts     Generated warm-ups and Chain Boss links
  textChecks.ts            Source-text checks (errors block drafting, warnings inform)
  cardSplitter.ts          Rule-based card boundaries (word indices)
  writeHadithFile.ts       The one JSON writer (stable key order, atomic write)
  style.json               Project conventions (honorific style: not chosen yet)
content-sources/         The owner's verified source texts (never bundled)
server/contentDrafting.ts  AI drafting (Gemini) with checks, retries and rule-based fallback
server/contentPipeline.ts  Source → checks → draft → file; status of all 42
server/devContent.ts       Dev-only content API used by the review screen
src/review/              Dev-only review screen (#/review)
scripts/content-*.ts     npm run content:draft / content:status / content:index
src/data/                Jibril's stage lessons (hadithJibril.ts) and the 42-hadith library metadata (nawawiForty.ts)
src/logic/               Pure, testable engines (no React)
  flashcardEngine.ts       Scheduler and the daily session across hadiths
  hadithProgress.ts        Unlock / learned / mastered-badge rules
  progressStorage.ts       Progress v5 load/save and v4 migration
  manuscriptMap.ts         Per-hadith mastery metrics, path model, Chain Boss eligibility
  recitationScoring.ts     Recitation alignment, scores, grades, weak points
  lessonEngine.ts          Progress types, Jibril stage lessons, streak
src/components/          Screens and players (path, session, Chain Boss, reader, settings)
scripts/eval-recitation.ts  Opt-in live evaluation of recitation grading
.github/workflows/ci.yml Continuous integration
```

For a complete description of the app (content model, learning rules, audio pipeline, known gaps), see [`docs/APP_CONTEXT.md`](docs/APP_CONTEXT.md).
