# HadithDuo

> منصة تفاعلية ممتعة لحفظ الأحاديث النبوية بلفظها خطوة بخطوة على طريقة دولينجو.

HadithDuo is a Duolingo-style web app for memorizing prophetic hadiths **word for word in Arabic**. It combines short lessons, spaced-repetition flashcards, fading first-letter cues and natural Arabic text-to-speech, with an honest mastery score that only reaches 90%+ after clean blind recall. The interface is entirely in Arabic (right-to-left).

**Current scope:** one hadith is fully learnable, **Hadith Jibril** (Nawawi #2). The target is Imam al-Nawawi's complete collection (42 hadiths); the others are already listed in the in-app library but have no lessons yet.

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

## Project structure

```
server.ts                Express server: TTS + word-timestamp API, serves the app
src/App.tsx              Root state machine (views, active players, progress persistence)
src/data/                Hand-authored content
  hadithJibril.ts          Canonical hadith text + 7 stages with 33 exercises
  hadithFlashcards.ts      9 flashcards (4 warm-up exercises each) + 7 Chain Boss links
  nawawiForty.ts           Library metadata (title, narrator, volume, availability)
  welcomeHadith.ts         Splash-screen hadith
src/logic/               Pure, testable engines (no React)
  lessonEngine.ts          Progress model, lesson sessions, answer evaluation, progress reducers, streak
  flashcardEngine.ts       Spaced-repetition scheduler, daily queue, card tiers
  mnemonicEngine.ts        4-tier fading-cue typing recall, Arabic normalization
  manuscriptMap.ts         Aggregated mastery metrics, Chain Boss eligibility, learning path
  dates.ts                 Local calendar dates ("today" is always the learner's local date)
  wordTimestamps.ts        Word timing alignment for audio highlighting
src/components/          Screens and players (lessons, flashcard session, Chain Boss, reader, settings)
src/utils/               Voice player, sound effects, ambience, fullscreen helpers
.github/workflows/ci.yml Continuous integration
```

Progress is stored in the browser only (`localStorage` key `hadithduo_v4_state`); there are no accounts or backend database yet.

For a complete description of the app (content model, learning rules, audio pipeline, known gaps), see [`docs/APP_CONTEXT.md`](docs/APP_CONTEXT.md).
