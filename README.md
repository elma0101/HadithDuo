# HadithDuo

> منصة تفاعلية ممتعة لحفظ الأحاديث النبوية بلفظها خطوة بخطوة على طريقة دولينجو.

HadithDuo is a Duolingo-style web app for memorizing prophetic hadiths **word for word in Arabic**. It combines short lessons, spaced-repetition flashcards, fading first-letter cues and natural Arabic text-to-speech, with an honest mastery score that only reaches 90%+ after clean blind recall. The interface is entirely in Arabic (right-to-left).

**Current scope:** the app runs any number of hadiths from JSON content files; the target is Imam al-Nawawi's complete collection (42 hadiths). **Hadith Jibril** (#2) is reviewed and learnable in every build. **#1** «إنما الأعمال بالنيات» and **#16** «لا تغضب» are drafts awaiting the owner's review, so they appear in development builds only. The other hadiths show as "coming soon".

## Requirements

- **Node.js 22** or newer (`.nvmrc` pins 22; with nvm run `nvm use`).
- npm (bundled with Node). The repository uses `package-lock.json`; please don't commit other lockfiles.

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
| `GEMINI_API_KEY` | _(empty)_ | Enables the optional Gemini cloud voice **and voice recitation grading** («سمّع بصوتك»). The default Arabic voice (Microsoft Edge neural TTS) is free and needs no key. |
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

1. Create `src/content/hadiths/nawawi-<n>.json` (format in `src/content/types.ts`, examples in the same folder). `text` must be the exact vocalized text from a trusted edition, never typed from memory. Start with `"reviewStatus": "draft"`.
2. Split the text into cards at clause boundaries (about 8–20 words each). Card texts joined with spaces must equal `text` exactly. Write a topic cue, a one-line meaning and a comprehension question with 3 distractors for each card.
3. Import the file in `src/content/registry.ts`. Its title and narrator must match `src/data/nawawiForty.ts`.
4. Run `npm test`. The validator names any problem by file and field. The fill-blank, word-order and spot-bridge exercises and the Chain Boss are generated automatically; add an `overrides` entry to a card only to hand-write one.
5. Drafts are visible in `npm run dev` only. After review, set `"reviewStatus": "reviewed"` and `"reviewedAt": "YYYY-MM-DD"` to publish.

## Project structure

```
server.ts                Express server: TTS, word timestamps, recitation route, serves the app
server/recitation.ts     Voice recitation assessment (blind transcription + scoring)
src/App.tsx              Root state machine (views, players, progress load/save, unlock rules)
src/content/             Hadith content
  hadiths/*.json           One file per hadith (the single source of truth)
  registry.ts              Lists hadiths and resolves cards (drafts in dev only)
  validate.ts              Content validator (run by npm test)
  exerciseGenerator.ts     Generated warm-ups and Chain Boss links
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
