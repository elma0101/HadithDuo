# Task: Rename the app to سراج الحديث

You are working on the HadithDuo repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
The app has a new name, chosen by the owner. The old one was too close to Duolingo. Change it everywhere people can see it, and change the app id, because it can never change after the first store upload. **Nothing else changes: no screen, no lesson, no scoring, no saved progress.** This is one small PR.

| Use | Value |
| --- | --- |
| Name (app, phone, stores in Arabic) | **سراج الحديث** |
| Name in Latin letters (English texts, docs) | **Siraj al-Hadith** |
| App id (Android and iOS) | **`com.sirajalhadith.app`** |
| Technical name (package, Docker image, server) | **`sirajalhadith`** |

## Before you start
- Start from `main` once `feat/path-world` and the logo PR are merged, because they touch the same files. Name the branch `feat/rename`.
- **Ask the owner whether any version was already uploaded to Google Play or App Store Connect.** If yes, stop: the id of an uploaded app cannot change.
- Copy the kit over the repo root. It replaces `store/play-feature-1024x500.png` and `public/icons/og-image.png` with versions that carry the new name.

## Change
1. **`capacitor.config.ts`:** `APP_ID` and `APP_NAME` (the Arabic name).
2. **Android:**
   - `android/app/build.gradle`: `namespace` and `applicationId`.
   - `res/values/strings.xml`: `app_name` and `title_activity_main` (Arabic name), `package_name` and `custom_url_scheme` (new id).
   - Move `java/com/hadithduo/app/` to `java/com/sirajalhadith/app/` with `git mv`, and change the `package` line of both classes.
3. **iOS:**
   - `project.pbxproj`: `PRODUCT_BUNDLE_IDENTIFIER`, in both places.
   - `Info.plist`: `CFBundleDisplayName` (Arabic name).
   - `CapacitorView.swift`: rename `HadithDuoBridgeViewController` to `AppBridgeViewController`.
4. **Web:** in `index.html`, change the `<title>` and `og:title` to `سراج الحديث: احفظ الأربعين النووية`. The three descriptions (`description`, `og:description`, and the one in `metadata.json`) still speak only of Hadith Jibril. Use: `احفظ أحاديث الأربعين النووية بلفظها خطوة بخطوة، بتمارين قصيرة ومراجعة منتظمة.`
5. **Privacy page (`server/privacy.ts`):** the title and both headings: «سياسة الخصوصية لتطبيق سراج الحديث» and "Siraj al-Hadith privacy policy".
6. **Technical names:** `name` in `package.json`, `package-lock.json` and `metadata.json`; the `User-Agent` in `server/gemini.ts`; the log line in `server.ts`; the comments in `Dockerfile` and `.env.example`; the artifact name in `.github/workflows/ci.yml` (`sirajalhadith-debug-apk`).
7. **Docs:** `README.md`, `docs/APP_CONTEXT.md`, `docs/RELEASE.md`. Also remove "Duolingo-style", «على طريقة دولينجو» and "in Duolingo style": describe what the app does instead (short lessons, puzzles, spaced repetition). Do the same for the comment in `FlashcardSessionPlayer.tsx`. Add one line to `APP_CONTEXT.md`: "Called HadithDuo until December 2026; storage keys keep the old prefix."
8. **Store listing in `docs/RELEASE.md` §5:**
   - Name, Arabic (29 characters, limit 30): `سراج الحديث: الأربعون النووية`
   - Name, English (26 characters): `Siraj al-Hadith: 40 Nawawi`
   - App Store subtitle (22 characters, limit 30): `احفظ الحديث خطوة بخطوة`
   - First line of the full description: `سراج الحديث رفيقك اليومي لحفظ أحاديث الأربعين النووية حفظًا متقنًا يبقى معك.`

## Do not change
**These names are invisible to learners, and changing the first group would erase their progress:**
- Every storage key: `hadithduo_v5_state`, `hadithduo_v4_state`, `hadithduo_device_id`, `hadithduo_web_copy_done`, `hadithduo_intro_shown_on`, `hadithduo_mic_intro_seen_v1`, and the prefixes `hadithduo_audio_v1:` and `hadithduo_ts_v1:`.
- Internal event names (`hadithduo:background`, `hadithduo:foreground`, `hadithduo:content-changed`), test folder names, and the file name `ic_stat_hadithduo`.
- The title on the opening screen: it stays «الأربعون النووية». It is the book, and سراج الحديث is the app.
- Old prompts and prototypes in `docs/prompts/` and `docs/design/`.

Add a short comment above `PROGRESS_KEY_V5` that says why the old prefix stays. Add a test that fixes the exact value of every storage key above, so nobody renames them later by mistake.

## Check before the PR
- `git grep -i hadithduo` returns only the "Do not change" list, the new line in `APP_CONTEXT.md` and the repo address.
- `npm run lint`, `npm test`, `npm run build`, `npx cap sync` and the Android debug build pass.
- On an Android device or emulator: the name under the icon is «سراج الحديث» and is not cut, the app opens, a reminder arrives, and the button that opens the notification settings works.
- On the web: open the app with saved progress from before the change, and check that it is all still there.
- On iPhone, if a Mac is available: the name under the icon. If not, say in the PR that this was not checked.
- Put screenshots in the PR and stop for the owner's review.

## Tell the owner in the PR
- On a phone, the new version installs **beside** the old test app, because the id is different. Progress in the old test app does not move to the new one.
- Renaming the GitHub repository is the owner's choice (Settings › General). GitHub redirects the old address.
