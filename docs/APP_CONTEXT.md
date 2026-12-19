# HadithDuo — Complete App Context

> Purpose of this document: give a specification / decision agent a complete, accurate picture of what HadithDuo is today, how it works, and where its limits are, so that next steps and tasks can be planned.
> Snapshot date: 2026-12-19 · Phase 0 baseline (branch `chore/phase-0-baseline`, based on `main` @ `0e3551b`).
> All facts below were verified against the source code. File paths are relative to the repo root.

---

## 1. Product summary

**HadithDuo** is a Duolingo-style web app for memorizing prophetic hadith **word-for-word in Arabic**.

- **End objective (owner's goal):** a complete and convenient hadith memorization app in Duolingo style.
- **Current scope:** one fully learnable hadith — **Hadith Jibril** (Nawawi's 40, #2, narrated by ʿUmar ibn al-Khaṭṭāb). The other 39 Nawawi hadiths appear in the UI as a locked library / roadmap only.
- **Audience & language:** Arabic speakers (or Arabic readers). The UI is 100% Arabic, RTL (`<html lang="ar" dir="rtl">`), Arabic-Indic digits throughout.
- **Platform:** responsive web app (desktop + mobile browser). No native app, no PWA/offline mode, no accounts.
- **Origin:** generated/bootstrapped in Google AI Studio. Package name `hadithduo` (v0.1.0); `metadata.json` and the `DISABLE_HMR` switch in `vite.config.ts` are kept on purpose so the project can still be opened in AI Studio. Setup instructions are in `README.md`.

### Core pedagogical ideas already implemented
1. **Chunking** — the hadith is split into short passages and cards.
2. **Spaced repetition** (SM-2/FSRS-inspired) with a daily new-card limit.
3. **Fading cues / desirable difficulty** — first-letter cues progressively removed until blind recall.
4. **Silent confidence telemetry** — response time, hints and mistakes silently downgrade over-optimistic self-ratings.
5. **Adaptive step-down** — after repeated misses an exercise gets easier (hint → 2 choices / guided cloze) instead of locking the learner out.
6. **Interleaved review** — missed exercises are scheduled to reappear in later stages; "cold recall" of a previous passage is embedded in later tiers.
7. **Honest mastery** — mastery % is capped per tier; 90%+ requires clean blind recall or passing the Chain Boss.
8. **Audio-first** — every passage can be listened to with natural Arabic TTS and word-by-word highlighting.

---

## 2. Tech stack & architecture

| Area | Choice |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, `motion` (animations), `lucide-react` (icons) |
| Backend | Express 4 (`server.ts`), run with `tsx` in dev (`npm run dev`) and production (`npm start` = `tsx server.ts --production`) |
| TTS | `msedge-tts` (Microsoft Edge neural voices, free) + optional `@google/genai` (Gemini TTS) |
| Persistence | Browser `localStorage` only (key `hadithduo_v4_state`). No database, no auth, no sync. |
| Content | Hand-authored TypeScript data files in `src/data/` (no CMS, no runtime AI generation of content) |
| Tests | Node built-in test runner via `tsx`: `npm test` runs every `*.test.ts` under `src/` and `server/` — 92 tests, all passing (`lessonEngine.test.ts` 28, `dates.test.ts` 14, `recitationScoring.test.ts` 37, `server/recitation.test.ts` 13), none touching the network. No UI/E2E tests (but components carry many `data-testid` attributes). |
| CI | GitHub Actions (`.github/workflows/ci.yml`) on every push and on PRs to `main`: `npm ci`, `npm run lint` (`tsc --noEmit`), `npm test`, `npm run build`, then a smoke test of the production server (`/api/health` 200, `/` serves the HTML) without any API key. |
| Tooling | npm only (`package-lock.json`), Node ≥ 22 (`.nvmrc` = 22). |
| Size | ~15k lines of TS/TSX. Largest: `LessonPlayer.tsx` (2.1k), `FlashcardSessionPlayer.tsx` (1.9k). |

### Run
- `npm install`, then `npm run dev` → Express + Vite middleware on `http://localhost:3000`.
- `npm run build` → `dist/`; `npm start` serves `dist/` statically plus the API from the same Express server (port `PORT`, default 3000).
- `GEMINI_API_KEY` is **optional**; the default neural voice works without any key.

### Directory map
```
server.ts                      Express server: TTS + word-timestamp API, serves the SPA
src/App.tsx                    Root state machine (views, active players, progress persistence)
src/data/
  hadithJibril.ts              Canonical hadith text + 7 stages with 33 exercises
  hadithFlashcards.ts          9 flashcards (each with 4 warm-up exercises) + 7 Chain Boss links
  nawawiForty.ts               Metadata for all 40 Nawawi hadiths (title, narrator, volume, isAvailableNow)
  welcomeHadith.ts             Splash-screen hadith ("مَنْ يُرِدِ اللَّهُ بِهِ خَيْرًا يُفَقِّهْهُ فِي الدِّينِ")
src/logic/                     Pure, testable engines (no React)
  lessonEngine.ts              UserProgress model, lesson sessions, answer evaluation, progress reducers
  flashcardEngine.ts           Spaced-repetition scheduler, daily queue, card tiers, confidence telemetry
  mnemonicEngine.ts            4-tier fading-cue typing recall, Arabic normalization, cold recall
  manuscriptMap.ts             Aggregated mastery metrics, Chain Boss eligibility, path nodes, reinforcement drill
  dates.ts                     Local calendar dates (`getLocalDateIso`, calendar-day differences)
  wordTimestamps.ts            Word timing alignment for audio highlighting
  speechPrompt.ts              Voice / voice-source options
  viewRouting.ts               Hash routing helpers
  progressGauge.ts, pixelHeroScene.ts, ambienceControl.ts, hoverClassifier.ts   UI helpers
src/components/                Screens and players (see §4)
src/utils/                     voicePlayer (TTS client + caching), sound (SFX), fajrAmbience (Web Audio soundscape), fullscreen, hover sounds
```

---

## 3. Content model

### 3.1 Canonical text & integrity guarantee
`CANONICAL_HADITH_TEXT` (`src/data/hadithJibril.ts`) is the single source of truth, fully vocalized (with tashkeel).
The text is segmented **three independent ways**, and tests verify that each segmentation re-joined equals the canonical text exactly (no word lost or altered):
- `verifyCanonicalHadithIntegrity()` — stages
- `verifyFlashcardDeckCanonicalIntegrity()` — flashcards
- `verifyChainBossCanonicalIntegrity()` — chain links

### 3.2 Stages (`HADITH_STAGES`, 7)
| # | Title | Subtitle | XP reward |
|---|---|---|---|
| 1 | مقدم السائل الغريب | الراوي ووصف الرجل وهيئة جلوسه | 25 |
| 2 | أركان الإسلام | السؤال الأول وتعجّب الصحابة | 30 |
| 3 | أركان الإيمان | الستة التي يقوم عليها الاعتقاد | 25 |
| 4 | حقيقة الإحسان | أعلى مراتب الدين ومراقبة الله | 20 |
| 5 | الساعة وأماراتها | علم الساعة وعلامات قربها | 30 |
| 6 | ختام الحديث ومعلم الأمة | انصراف السائل وبيان حقيقته | 25 |
| 7 | التسميع الشامل للحديث | مراجعة جامعة (master review, `isMasterReview: true`) | 50 |

**Exercises:** 33 total — 10 `comprehension`, 8 `fill_blank`, 8 `word_order`, 6 `match_pairs`, 1 `complete_reply`.
Every exercise has: `instruction`, `hint`, `explanation`, and a `cognitivePhase` ∈ `encoding` (الفهم العام) → `recall` (التذكّر في السياق) → `reconstruction` (تركيب المقاطع) → `synthesis` (التثبيت والربط). `word_order` exercises also carry a `stepDownCloze` (2-option fallback).

### 3.3 Flashcards (`HADITH_JIBRIL_FLASHCARDS`, 9)
Cards `jibril-c1` … `jibril-c9`, each with a `topicCue` (e.g. "راوي الحديث ومطلع المجلس", "السؤال عن الإسلام وأركانه الخمسة", "انصراف السائل وبيان أنه جبريل"), the card text, `anchorWordCount: 2`, and **4 warm-up exercises**: comprehension, fill-blank, word-order (with step-down cloze), and **spot-bridge** (identify the clause that links to the next one).
Each card has `hadithId: 'nawawi-2'` — the data model anticipates multiple hadiths.

### 3.4 Chain Boss links (`CHAIN_BOSS_LINKS`, 7)
7 ordered passages (card 1–3 merged into link 1, then one card per link) with a title and an `anchorOpening` (first words shown as a cue).

### 3.5 Nawawi library (`nawawiForty.ts`)
40 entries (id, order, title, narrator, `isAvailableNow`), grouped into 4 thematic volumes of 10. Only #2 is `isAvailableNow: true`. **No text or exercises exist for the other 39.**

### 3.6 Content gaps worth noting
- No translation (e.g. English/French), no word-by-word glossary, no sharh/explanation beyond per-exercise `explanation` strings.
- No source/grading metadata (takhrij) beyond the welcome hadith.
- All content is hand-written in TS; adding a hadith today means writing ~1.5k lines of data by hand.

---

## 4. Screens & user flows (what the user actually sees)

Routing is a hand-rolled state machine in `App.tsx`. Base views are hash-routed: `#/` (hero), `#/stages`, `#/settings`, `#/reader`. Full-screen "players" overlay the base views. `?autostart=1` skips the splash and opens today's session directly.

1. **Intro splash** (`IntroHadithSplash`) — animated welcome hadith with dust-particle canvas; shown on every load.
2. **Hero / start screen** (`FullScreenHeroMenu` + `PixelIlmHeroScene`) — calligraphic title, pixel-art night scene (lantern, twinkling stars, dust motes), "start" CTA (label changes if the user has already started). First click attempts desktop fullscreen.
3. **Journey map / path** (`MemorizationPath`, `#/stages`) — main hub:
   - **Winding path** of 7 hadith nodes (Nawawi #2, 1, 3, 4, 5, 6, 7). Only Hadith Jibril is active; the next node shows "next_unlocked" once mastery ≥ 90%, the rest are locked. Node glow/color reflects mastery (slate → cream → amber → gold).
   - **Focus card** for the active hadith with 3 metrics: **accuracy**, **retention**, **mastery** (%).
   - **Daily queue summary** (due reviews + new cards) and the main CTA **"ابدأ جلسة اليوم"** (start today's session) or "مراجعة التثبيت اليومية" after mastery.
   - **Chain Boss** button (locked with per-passage readiness status until unlocked).
   - **Typing challenge** button (only if enabled in settings) → opens the recommended stage at the recommended mnemonic tier.
   - **Nawawi library drawer** (`NawawiLibraryDrawer`) — browse all 40 hadiths by volume (locked except #2).
4. **Daily flashcard session** (`FlashcardSessionPlayer`) — the **primary learning loop**:
   - **New card (tier 1)** goes through a 6-step trail: **Listen** (الاستماع) → **Meaning** MCQ (المعنى) → **Fill blank** (الفراغ) → **Word order** (الترتيب) → **Spot-bridge** (الربط) → **Recitation / reveal** (التسميع).
   - **Tier 2 review** — "anchor" mode: only the first words are shown; recite the rest (optionally an oral bridge plays the opening).
   - **Tier 3 review** — "blind" mode: only the topic cue; recite entirely from memory.
   - After revealing, the user self-rates **Again / Hard / Good / Easy** (keys 1–4, Arabic digits too). "Again" re-inserts the card 3 positions later at a lower tier. Telemetry (time, hints, mistakes) may silently downgrade the rating.
   - Session summary with XP earned. Keyboard shortcuts: 1–4, Enter, Space.
5. **Lesson player** (`LessonPlayer`) — stage-based lessons, two modes:
   - **Quiz lesson** (legacy stage flow): optional **preview** (listen to the passage with word-by-word highlighting), then the stage's exercises with **5 hearts**, **combo** bonus, retry-on-miss, hints after 1 miss, step-down after 2 misses; then a summary (accuracy, XP, "90% gate" messaging, reinforcement CTA).
   - **Mnemonic tier run** (`MnemonicRecallExercise`): tier 1 starts with a meaning phase, then typing recall of the passage with fading cues; optional **cold recall** of a previous passage; per-tier summary (accuracy, mastery awarded, cold-recall accuracy) and buttons to launch the next tier / next stage.
   - **Reinforcement drill**: auto-built 4-exercise lesson targeting scheduled reviews and the weakest stage.
6. **Chain Boss** (`ChainBossPlayer`) — recite all 7 links in sequence. For each link: see the anchor opening → recite mentally/aloud → reveal → rate **Forgot / Hard / Fluent**. "Forgot" hides and repeats the link. Ends with a celebration screen.
7. **Full hadith reader** (`FullHadithView`, `#/reader`) — whole hadith with TTS playback and **word-by-word illumination** (unread / active / read), tashkeel toggle, CTA to practice.
8. **Settings** (`SettingsView`, `#/settings`) — sound on/off, auto-read voice, Fajr ambience, tashkeel on/off, typing challenge on/off, voice choice (3 voices) and voice source (neural / Gemini), **"simulate next day"** (dev/testing aid for spaced repetition, shows current simulated day), **reset progress** (keeps preferences).
9. **Top bar** (`TopBar`) — logo, navigation, compact mastery badge (e.g. "٤٥٪ • ٣/٩").

### Ambient / feel
- **Fajr ambience**: procedurally generated dawn soundscape (Web Audio: soft air + distant bird chirps), auto-ducked while the voice speaks.
- SFX for correct / wrong / tap / complete; hover sounds on all buttons (shimmer on "start" buttons).
- Dark manuscript/night aesthetic (navy `#14172b`, cream `#faeccb`, gold `#f2b857`), cloud backdrop, Arabic calligraphic fonts.

---

## 5. Learning engines — exact rules

### 5.1 Lesson sessions (`lessonEngine.ts`)
- Stages unlock sequentially (stage N requires stage N-1 completed).
- Session: queue = stage exercises + up to 2 **scheduled review** exercises from earlier stages.
- Correct: +10 XP, +5 bonus when combo ≥ 3. Wrong: combo reset, −1 heart (floor 0 — **hearts never block the user**), exercise re-queued at the end.
- Adaptive view per exercise: miss 1 → hint shown; miss ≥ 2 → step-down (2-choice for MCQ/match, guided cloze for word order) and the exercise is **deferred** → scheduled to reappear in the next stage.
- Word order gives partial-credit feedback (locked vs misplaced slots).
- Answer comparison ignores tashkeel and extra whitespace.
- Accuracy = unique correct / (unique correct + mistakes).
- Stage completion grants `earnedXp + stage.xpReward` and sets tier-1 passage mastery to `25 × accuracy`.

### 5.2 Spaced repetition (`flashcardEngine.ts`)
- **Daily new-card limit: 3.** Daily queue = all due cards (`dueDay ≤ currentDay`) + up to 3 unseen cards. If nothing is due, "extra practice" offers the 3 earliest-due practiced cards.
- Days are a **simulated integer counter** (`currentDay`), advanced via Settings — not wall-clock based (the streak, however, uses the learner's real **local** calendar date, see §7).
- Card tiers 1 → 3 (good/easy promote one tier; again demotes one tier).
- Intervals: Again → same day, stability 0.4, ease −0.2 · Hard → 1 day or ×1.25 · Good → 1 → 3 → ×2.3 (min 7) · Easy → 3 → 6 → ×2.8 (min 10). Ease factor bounded 1.3–2.8.
- **Silent confidence:** confident < 5 s with no hints/mistakes (+0.5 stability bonus); hesitant > 14 s or any hint/mistake → a Good/Easy rating is downgraded to Hard.
- XP per rating: again 2, hard 8, good 12, easy 18.
- Card mastery contribution: tier 1 → 32%; tier 2 → 68–78%; tier 3 → 85% (or 92–100% when stability/interval ≥ 3 days).

### 5.3 Mnemonic typing tiers (`mnemonicEngine.ts`)
| Tier | Cues | Max mastery |
|---|---|---|
| 1 | ~35% of words (longest first) blanked with first-letter stub | 25% |
| 2 | ~all words as first-letter stubs | 55% |
| 3 | blanks everywhere; first letter only at clause starts (clauses split on punctuation or every 6 words) | 75% |
| 4 | fully blank, no cues | 100% |

- Typing is forgiving: strips tashkeel, tatweel, punctuation; normalizes alef/hamza variants; per-letter hint button reveals letters.
- Accuracy = 100 − hint penalty − mistake penalty (floor 15%).
- **Tier 4 "honesty cap":** clean pass (accuracy ≥ 88% and ≤ 2 hints) → 90–100% mastery; otherwise capped at 85%.
- **Cold recall:** tiers include a blank-recall of a fixed snippet from an earlier stage (mapping hard-coded per stage order).
- Tier XP: 20 / 35 / 50 / 80 (clean) or 40.
- Passage color: slate (0) → cream (≤ 30%) → amber → gold (≥ 90% + clean tier 4).

### 5.4 Aggregated mastery (`manuscriptMap.ts`)
- Overall **mastery = max(flashcard-deck mastery, stage/tier mastery)**; **retention** and **accuracy** computed similarly with penalties for overdue cards and pending scheduled reviews.
- Without the Chain Boss, flashcard-deck mastery is capped at 88%; stage mastery is capped at 89% unless all passages cleared tier 4 cleanly.
- **Chain Boss unlock:** all 7 passages ≥ 70% mastery (per passage = max of its cards' average and its stage mastery).
- **Chain Boss pass:** score ≥ 70 (score = average of fluent 100 / hard 78 / forgot-then-recovered 70, floor 75 → effectively always passes once completed). Passing pushes overall mastery to ≥ 92% and grants +60 XP (+20 otherwise).
- **Next hadith unlock threshold: 90% mastery** (`MASTERY_UNLOCK_THRESHOLD`) — currently only changes the path node visual; there is no next hadith to open.
- Recommendation engine picks the first unstarted passage, else the lowest-tier passage without clean tier 4.

### 5.5 Gamification summary
XP (many sources), daily **streak** (consecutive local calendar days, one shared rule `computeNextStreak`), hearts (cosmetic, non-blocking), combo, mastery %, colored scroll passages, boss fight, path nodes. **Not present:** leagues/leaderboards, achievements/badges, daily goal selection, gems/shop, streak freeze, notifications/reminders, social features.

---

## 6. Audio system

### Server API (`server.ts`)
- `GET /api/health` — readiness flags.
- `POST /api/tts` `{ text ≤ 2500 chars, voiceName, styleMode: 'hadith'|'prompt'|'word', voiceSource: 'neural'|'gemini' }` → MP3 (neural) or WAV (Gemini).
- `POST /api/tts/timestamps` → `{ words: [{word, startSec, endSec}], source, cached }`.
- **Neural (default, free, unlimited):** Edge voices `ar-SA-HamedNeural` (Charon), `ar-AE-HamdanNeural` (Fenrir), `ar-JO-TaimNeural` (Puck), with fallback to Hamed. Word timings come from native WordBoundary metadata.
- **Gemini (optional):** Gemini TTS model with style prompts per mode; serialized queue (400 ms spacing) + retries on 500/503; timestamps obtained by asking a Gemini transcription model to align audio to the reference words. 429 → user-facing suggestion to switch to the free voice.
- Caching: in-memory LRU-ish (250 entries) + disk cache `.cache/tts/<sha256>.{mp3,wav,json}`; HTTP `Cache-Control: max-age=86400`.

### Client (`src/utils/voicePlayer.ts`)
Fetches audio + timestamps, caches small clips (≤ 450 KB) in localStorage, exposes playback state for word highlighting, and handles stop/ducking.

### Notable limitation
Audio is **synthetic TTS**, not a human reciter; no recording of the user's own voice, no speech recognition / pronunciation checking. "Recite" steps rely on honest self-rating.

---

## 7. State & persistence

`UserProgress` (`src/logic/lessonEngine.ts`) — single object saved to `localStorage['hadithduo_v4_state']` on every change, validated/sanitized on load:

```ts
completedStageIds, xp, streakDays, lastPracticedDate,
bestAccuracyByStage, passageProgressByStage (per-stage tier mastery/accuracy, tier4CleanPassed, coldRecallAccuracy),
scheduledReviews (deferred exercise ids → target stage),
currentDay, newCardsIntroducedDay, newCardsIntroducedCount,
flashcardStates (per card: tier, stability, interval, dueDay, reps, lapses, ease, last rating/confidence),
chainBossPassed, chainBossBestScore,
preferences: typingChallengeEnabled, soundEnabled, autoReadVoice, voiceName, voiceSource, fajrAmbienceEnabled, tashkeelEnabled
```

Dates: `lastPracticedDate` and "today" are the device's **local** calendar date (`getLocalDateIso()` in `src/logic/dates.ts`; previously the UTC date, which counted a learner in UTC+3 practising at 1 a.m. on the previous day). The streak rule (`computeNextStreak` in `lessonEngine.ts`) compares calendar days, so time zones and daylight saving cannot shift it.

Implications: progress is per-browser, lost on clearing storage, not shareable across devices, no analytics, and the whole model is implicitly single-hadith (flashcard ids, stage ids, chain boss flags are global, not keyed by hadith).

---

## 8. What is implemented vs. not

### ✅ Implemented and working
- Full learning experience for **Hadith Jibril**: 7 stages / 33 exercises, 9 flashcards / 36 warm-ups, 4-tier typing recall, cold recall, Chain Boss.
- Spaced repetition with daily queue, card tiers, confidence telemetry.
- Adaptive difficulty, scheduled interleaved reviews, reinforcement drill.
- Mastery / retention / accuracy metrics, recommendations, unlock rules.
- Natural Arabic TTS (free) + optional Gemini TTS, word-level highlighting, caching.
- Full hadith reader, settings, tashkeel toggle, ambience & SFX, polished themed UI, keyboard shortcuts.
- Unit tests (92 passing: data integrity, engines, dates/streak, recitation scoring and route) and CI on every push.

### ⚠️ Partially implemented / placeholders
- **Multi-hadith:** Nawawi 40 library and winding path exist visually; 39 hadiths have metadata only. Engines import Jibril data directly; progress model not keyed by hadith.
- **Day simulation** instead of real calendar scheduling for spaced repetition.
- **Hearts** are decorative (never block); Chain Boss score floor makes failing nearly impossible.
- **Typing challenge** hidden behind a settings toggle.
- Two parallel progress systems (stage/tier vs flashcards) merged only in `manuscriptMap.ts`.

### ❌ Not implemented
- User accounts, cloud sync, multi-device, backend database.
- Content pipeline/CMS or tooling to author new hadiths (data is hand-coded TS).
- Translations / multilingual UI (Arabic only), meaning glossary, sharh.
- Human recitation audio, speech recognition / recitation verification.
- Notifications / reminders, daily goals, achievements, leaderboards, social/sharing.
- PWA / offline support, native mobile apps.
- Onboarding (level test, goal setting), analytics, accessibility audit.
- E2E/UI tests; linting/formatting beyond the TypeScript type-check (no ESLint/Prettier).

---

## 9. Open questions for the specification / decision agent

1. **Scaling content:** how to go from 1 to 40+ hadiths — data schema per hadith, authoring tool, AI-assisted generation with human review, or import format (JSON/CMS)?
2. **Which learning loop is primary?** Flashcards (current main CTA), stage lessons, or typing tiers — unify or keep three modes?
3. **Progress model refactor:** key everything by `hadithId`; define cross-hadith review queue and unlock rules (90% threshold?).
4. **Real-time scheduling:** move from simulated days to real dates; notifications.
5. **Accounts & sync:** stay local-first or add auth + backend (which stack/hosting)?
6. **Audience & language:** Arabic-only or add translated UI/meanings for non-Arabic speakers?
7. **Recitation verification:** add speech recognition (e.g. Gemini/Whisper) to grade spoken recitation instead of self-rating?
8. **Audio quality:** keep TTS or add human reciter recordings?
9. **Gamification depth:** leagues, achievements, streak freeze, daily goals?
10. **Platform:** PWA/offline first, or native mobile (React Native/Capacitor)?
11. **Quality baseline:** README, test script and CI now exist (phase 0); add E2E tests and break up the two 2k-line player components before scaling?
