# سراج الحديث · Siraj al-Hadith

> احفظ أحاديث الأربعين النووية بلفظها خطوة بخطوة، بتمارين قصيرة ومراجعة منتظمة.

Siraj al-Hadith is an app for memorizing prophetic hadiths **word for word in Arabic**. It combines short lessons, puzzles, spaced repetition, fading first-letter cues and natural Arabic text-to-speech, with an honest mastery score that only reaches 90%+ after clean blind recall. The interface is entirely in Arabic (right-to-left).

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
| `RECITATION_DAILY_LIMIT` | `60` | Recitations per anonymous device per day (in memory, resets when the server restarts). |
| `ALLOWED_ORIGINS` | _(empty)_ | Extra browser origins allowed to call the API, comma-separated. The Capacitor origins are always allowed. |
| `API_ONLY` | _(unset)_ | `1` in production: serve the API and `/privacy` only, not the web app. |
| `TRUST_PROXY` | _(unset)_ | Express `trust proxy` (e.g. `1` on Cloud Run) so per-IP limits see the client IP. |
| `PORT` | `3000` | Port of the Express server, in development and production. |
| `DISABLE_HMR` | _(unset)_ | Set to `true` to turn off hot reloading and file watching (useful in hosted editors such as AI Studio). |

## Server modes

- **Development** (`npm run dev`): everything, including the live TTS routes (`/api/tts`, `/api/tts/timestamps`) and the dev content API.
- **Production** (`npm start`, `NODE_ENV=production`): only `GET /api/health`, `POST /api/recitation/assess` and `GET /privacy` (the privacy policy), plus the built web app unless `API_ONLY=1`. The live TTS routes are **not registered**: the app plays its bundled audio.
- **CORS** on `/api/*`: the Capacitor origins (`capacitor://localhost`, `https://localhost`, `http://localhost`) and `ALLOWED_ORIGINS`; other cross-origin requests get 403. Same-origin requests (the web app on this server) are unaffected.
- **Limits** on recitations: 20 per minute per IP, and `RECITATION_DAILY_LIMIT` (60) per day per anonymous device id. The app makes a random UUID on first launch and sends it as `X-Device-Id`; over the limit it gets a 429 with an Arabic message and continues with self-rating. The daily counts are in memory and reset when the server restarts; requests without a device id are limited per IP only.

## Mobile app (Capacitor)

The same React app runs in native Android and iOS shells (`android/`, `ios/`, Capacitor 9, app id `com.sirajalhadith.app` in `capacitor.config.ts`). Everything works offline except voice recitation grading, which calls the hosted API.

```bash
cp .env.mobile.example .env.mobile   # set VITE_API_BASE_URL to your hosted API
npm run build:mobile                 # production build with .env.mobile, then cap sync
npx cap open android                 # Android Studio (or: cd android && ./gradlew assembleDebug)
npx cap open ios                     # Xcode, macOS only
```

- Requirements: **Node.js 24+** (the Capacitor CLI; the web app and server still run on 22), JDK 21 and the Android SDK for Android; macOS with Xcode for iOS.
- Mobile builds contain reviewed hadiths only, the bundled audio of the default voice, and no live TTS.
- **Storage:** progress, settings and the device id are saved with `@capacitor/preferences` in the app (not the WebView's `localStorage`, which the OS may clear), debounced and immediately when the app goes to the background. On the first launch, progress found in the WebView's `localStorage` is copied over once.
- **Phone behaviour:** safe areas, no fullscreen on touch devices, no effects while an Android phone is on silent, the intro splash once a day, the Android back button (player → path → exit), audio/ambience/recording stop in the background, and an offline message on the recitation button.
- Plugins: `@capacitor/preferences`, `@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`.
- Icons are drawn by `scripts/app-icons.py` and launch pictures by `scripts/splash-images.py`. Do not run `capacitor-assets generate`: it overwrites both.
- CI builds the mobile bundle and an Android debug APK on every push. Releasing: [`docs/RELEASE.md`](docs/RELEASE.md).

## Deploying the API

The mobile app talks to one server only: this API, for voice recitation grading and for the circle (الحلقة), the weekly ranking a learner may join, and its private rooms. Everything else works offline. You choose the host and hold the keys; nothing in the repository deploys anything.

1. **Build the image** (from a clone with the Git LFS files pulled):
   ```bash
   docker build -t sirajalhadith .
   ```
2. **Run it locally** to check:
   ```bash
   docker run --rm -p 8080:8080 -e API_ONLY=1 -e GEMINI_API_KEY=your-key sirajalhadith
   curl http://localhost:8080/api/health   # {"ok":true,"recitationAvailable":true,"contentVersion":"…"}
   ```
   With `--env-file`, write the values **without quotes**: Docker keeps quotes as part of the value (unlike `dotenv`).
3. **Deploy.** The free way is [Vercel](https://vercel.com)'s Hobby plan (personal, non-commercial use). `vercel.json` and `npm run build:vercel` pack the API alone as one function:
   - in Vercel: **Add New › Project**, import this repository, change no build setting, add the environment variable `GEMINI_API_KEY`, **Deploy**;
   - check `https://<project>.vercel.app/api/health`;
   - it deploys again by itself on every change to `main`; other branches are not deployed;
   - it accepts 4.5 MB per request (the longest recording, 90 s, is 2.9 MB). The limits kept in memory start again with each new copy of the function.

   Or a container host with the image above, for example Google Cloud Run (needs a billing account; so did Render in our test):
   - push the image to a registry (`gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/REPO/sirajalhadith`), or let Cloud Run build from source;
   - create the service from the image with the environment variables below; Cloud Run sets `PORT` itself;
   - keep `GEMINI_API_KEY` in a secret manager (e.g. `--set-secrets GEMINI_API_KEY=gemini-key:latest`), never in the image;
   - one small instance is enough to start; note that the daily device limit is per instance and resets when an instance restarts.
4. **Environment variables:**

   | Variable | Value |
   |---|---|
   | `GEMINI_API_KEY` | required for recitation grading (secret) |
   | `GEMINI_TRANSCRIBE_MODEL` | optional, default `gemini-transcribe-1` |
   | `RECITATION_DAILY_LIMIT` | optional, default `60` |
   | `DATABASE_URL` | optional: Postgres for the circle and the rooms (secret). Without it they are not available |
   | `POINTS_SECRET` | optional: signs voice results for the circle (secret, `openssl rand -hex 32`) |
   | `ALLOWED_ORIGINS` | optional: a hosted web app's origin, if any |
   | `API_ONLY` | `1` for an API-only service |
   | `TRUST_PROXY` | `1` on Cloud Run and most load balancers |
5. **Deploy again after every content change**, before publishing the app (docs/RELEASE.md, section 3).
6. Put the service URL in `.env.mobile` (`VITE_API_BASE_URL=https://…`) before `npm run build:mobile`, and use `https://…/privacy` as the privacy policy URL in the stores.

## Checks

```bash
npm run lint         # TypeScript type-check (tsc --noEmit)
npm test             # unit tests: every *.test.ts under src/ and server/, Node test runner via tsx
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres npx tsx --test --test-concurrency=1 server/circle.test.ts server/rooms.test.ts   # the circle and the rooms on a real, local, empty Postgres too
npm run eval:recitation -- --dry-run   # recitation scoring evaluation (add a running server + key for the live run)
```

Tests are pure and never call the network (no Gemini, no Edge TTS).

**Continuous integration** (`.github/workflows/ci.yml`) runs on every push and on pull requests to `main`: `npm ci`, `npm run lint`, `npm test`, `npm run build`, then a smoke test that starts the production server without any API key and checks that `GET /api/health` answers 200 and `GET /` serves the HTML page.

## How learning works

- **One daily session** («ابدأ جلسة اليوم») mixes reviews from every hadith being learned or reviewed, the most urgent first and up to a daily limit, with new cards from the current hadith, up to the daily limit set in Settings (3, 5 or 8).
- Spaced repetition runs on the learner's **local calendar days**. Development builds add a "simulate next day" button in Settings.
- **Unlocking:** hadiths follow the Nawawi order. A hadith is *learned* when all its cards have been introduced and its Chain Boss (recite the whole hadith link by link) is passed. Hadiths too short for a Chain Boss are learned instead once every card has been recalled from its anchor words or blind with a good/easy rating. The next hadith then unlocks.
- **90% mastery is only a badge** («رُتبة الإتقان»). It never blocks progress.
- **Voice recitation** («سمّع بصوتك», needs `GEMINI_API_KEY`): the learner recites a hidden passage aloud and gets a grade and up to 3 weak points. The transcription is blind (the model never sees the hadith) and grading is deterministic. Words and their order are checked, not tashkeel or tajwid. Recordings are never stored.
- **Progress** lives in the browser (`localStorage` key `hadithduo_v5_state`). Saves from older versions (`hadithduo_v4_state`) are migrated once and kept as a backup copy.
- **Backup files:** Settings › «خيارات متقدمة» exports the progress as a JSON file the learner keeps, and imports it on another device. An import shows a summary first and can be undone until the app restarts.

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
   - tick «يصف هذا المقطع شخصًا (لا يظهر المعلّم)» on every card that describes a person (for example a man in white clothes). This sets the card's `describesPerson` field. The teacher character appears only on cards where it is explicitly unticked (`false`); a card left unset shows the student instead, and the validator warns about it. The AI never fills this field: you decide it;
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
server.ts                Starts the server (configuration from the environment)
server/app.ts            The Express app: production routes, CORS, limits, dev-only routes
server/ttsRoutes.ts      Dev-only live TTS routes (/api/tts, /api/tts/timestamps)
server/cors.ts, privacy.ts  CORS for the app origins; the /privacy page
Dockerfile               Container image of the server (API_ONLY=1 for the API only)
capacitor.config.ts      Capacitor config (APP_ID, APP_NAME)
android/, ios/           Native projects (Capacitor)
resources/               Main icon and launch pictures (made by scripts/)
src/appStorage.ts        Start-up: durable storage, web → native copy, progress before first render
src/hooks/useNativeShell.ts  App lifecycle and Android back button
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
