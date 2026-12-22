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
| TTS | `msedge-tts` (Microsoft Edge neural voices, free) + optional Gemini TTS (`@google/genai`) |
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
scripts/eval-recitation.ts     Opt-in live evaluation of recitation grading
src/App.tsx                    Root state machine (views, players, progress load/save, unlock rules)
src/content/
  hadiths/nawawi-<n>.json      One file per hadith (nawawi-1 draft, nawawi-2 reviewed, nawawi-16 draft)
  types.ts                     JSON schema + resolved card / Chain Boss link types
  registry.ts                  listHadiths / getHadith / getCard / getHadithForCard / getHadithCards / getChainBossLinks
  validate.ts                  Content validator (run on every file by npm test)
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
  "text": "...",                                       // full vocalized text: single source of truth
  "reviewStatus": "draft" | "reviewed", "reviewedAt": null | "YYYY-MM-DD",
  "cards": [{
    "id": "nawawi-1-c1", "text": "...",                // exact consecutive slice of "text"
    "topicCue": "...", "meaning": "...", "anchorWordCount": 2,   // optional, default 2
    "comprehension": { "question": "...", "correct": "...", "distractors": ["...", "...", "..."] },
    "overrides": {}                                    // optional hand-written warm-ups (win over generated)
  }],
  "chainBossOverride": null                           // optional custom links
}
```
- **Drafts never ship:** in `vite build`, the `strip-draft-hadiths` plugin (`src/content/stripDrafts.ts`) replaces every non-reviewed file by `null`, so draft text is not in the production bundle (checked in CI by `scripts/check-bundle-drafts.ts`).
- **Registry** (`registry.ts`) imports every file explicitly (works in Vite, the `tsx` server and tests); a test fails if a file is missing from it. Callers decide draft visibility: the client passes `import.meta.env.DEV`, the server `NODE_ENV !== 'production'`.
- **Validator** (`validate.ts`, run by `npm test`): card texts joined equal `text` exactly (whitespace-normalized only), unique ids, card ids prefixed by the hadith id (Jibril's legacy `jibril-c*` ids are the documented exception), `order` ↔ `volume` ↔ file name, review fields, 3 distinct distractors, Chain Boss override covering every card once. Messages name file and field.

### 3.2 Generated warm-ups (`exerciseGenerator.ts`)
Deterministic (seeded by card id) and stable (each card depends only on its own hadith and the fixed list):
- **Fill blank:** a long meaningful word; never honorifics (صلى الله عليه وسلم، رضي الله عنه، عليه السلام) or particles; 3 distractors of similar length, from the same hadith first, then the fixed list.
- **Word order:** 4–6 groups cut at punctuation first, honorifics kept whole; cards under 4 words get none; plus a 2-option step-down cloze.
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

### 3.4 How to add a hadith
1. Create `src/content/hadiths/nawawi-<n>.json` with the exact vocalized text (never written from memory), `reviewStatus: "draft"`.
2. Split it into cards at clause boundaries; write topic cues, meanings and comprehension questions.
3. Import it in `src/content/registry.ts`.
4. Run `npm test` (validator + generator checks). The title/narrator must match `src/data/nawawiForty.ts`.
5. The owner reviews, then sets `reviewStatus: "reviewed"` and `reviewedAt`.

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
7. **Settings**: sound, auto-read, Fajr ambience, tashkeel, typing challenge, voice and voice source, **«عدد المقاطع الجديدة يوميًا»** (3 / 5 / 8), reset progress, and — **dev builds only** — "simulate next day".
8. **Top bar**: navigation and the overall count «N/٤٢ محفوظ · M برُتبة الإتقان».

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

### TTS (`server.ts`)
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
preferences: typingChallengeEnabled, soundEnabled, autoReadVoice, voiceName, voiceSource, fajrAmbienceEnabled, tashkeelEnabled
```
- **v4 → v5:** Jibril keeps every card state, its stage / tier / passage progress, its Chain Boss result, XP, streak and preferences; simulated days become real dates (`dueDay → today + (dueDay − currentDay)`). Jibril starts `learning`; the unlock rules mark it `learned` if complete, which unlocks the next hadith (#1 in a dev build).
- Dates are the device's **local** calendar date (`getLocalDateIso()`); streak and schedule compare calendar days.
- Progress is per-browser, lost on clearing storage, not synced.

---

## 8. What is implemented vs. not

### ✅ Implemented and working
- Multi-hadith engine: JSON content, registry, validator, generated warm-ups, per-hadith progress, unlock rules, one daily session across hadiths, real-date scheduling.
- Hadith Jibril fully learnable (plus stage lessons, typing tiers, Chain Boss); #1 and #16 as dev-only drafts.
- 42-node path by volume, focus card per hadith, library, reader per hadith, overall top-bar count.
- Natural Arabic TTS, word highlighting, voice recitation grading with weak points.
- 155 unit tests and CI on every push (CI also checks that no draft hadith is in the production bundle).

### ⚠️ Partially implemented
- **Content:** 1 reviewed hadith, 2 drafts awaiting review, 39 without content.
- **Hearts** are decorative; Chain Boss score floor (75) makes failing nearly impossible.
- Recitation grading checks words, not tashkeel or tajwid; free-tier rate limit; swapped words inside very well-known formulas may be "autocorrected" by the transcriber.

### ❌ Not implemented
- Accounts, cloud sync, backend database; draft-authoring script and review screen (Phase 2); bundled audio and Capacitor apps (Phase 3); reminders and daily goals (Phase 4); translations; human reciter audio; E2E tests; ESLint/Prettier.

---

## 9. Open questions for the specification / decision agent

1. **Content pipeline:** draft script + review screen to produce the remaining 39 hadiths (Phase 2)?
2. **Source of record for texts:** which printed/digital edition is canonical when sources differ (e.g. #16 takhrij «رواه البخاري» vs «رواه البخاري ومسلم»)?
3. **Accounts & sync:** stay local-first or add auth + backend?
4. **Audio:** keep TTS or add human recitation; bundle audio for offline (Phase 3)?
5. **Recitation:** paid transcription tier, or another provider (Whisper) for the free tier limit?
6. **Gamification depth:** achievements, streak freeze, daily goals, reminders (Phase 4)?
7. **Quality:** E2E tests; split the two ~2k-line player components before more features?
