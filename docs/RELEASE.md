# Releasing سراج الحديث (Siraj al-Hadith) (Google Play internal testing and TestFlight)

A checklist for the owner. Nothing here is automated, and **no signing key, keystore,
password or real API address is ever committed**: keep them in your password manager, on
your machine, or in CI secrets.

---

## 0. Before the first release
- [ ] **Deploy the recitation API** (README › Deploying the API) and note its HTTPS address.
- [x] The contact email is in `server/privacy.ts` (`PRIVACY_CONTACT`). The privacy policy URL is `https://<your-api>/privacy`, and the page about deleting data `https://<your-api>/delete`.
- [ ] **The circle's database** (free, no card), in the Vercel project:
  1. **Storage › Create Database › Neon**, region Frankfurt, plan Free, connected to the project for **Production** only. Vercel adds `DATABASE_URL` by itself.
  2. **Settings › Environment Variables**: add `POINTS_SECRET` for Production, type Secret, with the value of `openssl rand -hex 32`. If it changes later, nothing breaks: voice results made just before the change count as self-rating.
  3. Deploy again (or merge anything into `main`). The tables are created at the first request.
  4. Check `https://<your-api>/api/health`: `"circleAvailable":true` and `"circleVoice":true`.
- [ ] Vercel erases old data once a day by itself (`crons` in `scripts/build-vercel.ts`; see **Settings › Cron Jobs**).
- **A learner writes to be erased** (lost phone): `npm run circle:find -- "نجم ساطع" star` prints two queries for Neon's **SQL Editor**. Run the first, compare points and last day with the message, then run the second with the right id. If two learners match, ask for more details; never erase on a guess.
- [ ] `cp .env.mobile.example .env.mobile` and set `VITE_API_BASE_URL=https://<your-api>`.
- [ ] Icons and launch pictures are final and committed. Only if their drawing changes, make them again (needs Pillow):
  ```bash
  python3 scripts/app-icons.py      # every icon: Android, iOS, web, store/play-icon-512.png
  python3 scripts/splash-images.py  # launch pictures
  ```
  **Do not run `capacitor-assets generate`:** it overwrites the launch pictures and puts back the 16.7% inset around the Android icon.
- [ ] Choose the honorific convention and finish reviewing content (`npm run content:status`), then `npm run audio:render` (a test fails while a reviewed hadith has no audio).
- [ ] **App id / name:** `com.sirajalhadith.app` / `سراج الحديث` are set in `capacitor.config.ts` (`APP_ID`, `APP_NAME`). They were copied into the native projects when they were created. To change them **before the first upload** (store ids can't change afterwards):
  - Android: `applicationId` in `android/app/build.gradle`, `package` / `namespace`, the Java package folder of `MainActivity`, and `app_name` / `package_name` in `android/app/src/main/res/values/strings.xml`;
  - iOS: the bundle identifier and display name in Xcode (target App › General).
- [ ] Bump the version for every upload: Android `versionCode` (integer, +1) and `versionName` in `android/app/build.gradle`; iOS "Version" and "Build" in Xcode.

## 1. Accounts
- [ ] **Google Play Console**: create a developer account (one-time fee), then create the app «سراج الحديث», default language Arabic, category Education, free.
- [ ] **Apple Developer Program** (yearly fee): enroll, then in App Store Connect create the app with bundle id `com.sirajalhadith.app` (register it first under Certificates, Identifiers & Profiles).

## 2. Signing keys (never committed)
- **Android:** create an upload key once and keep it and its passwords safe (losing it means asking Google to reset it):
  ```bash
  keytool -genkeypair -v -keystore ~/keys/sirajalhadith-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
  ```
  Use **Play App Signing** (default): Google holds the app signing key, you sign uploads with the upload key. To sign from Gradle without committing anything, put the values in `~/.gradle/gradle.properties` (outside the repo) or in CI secrets, and reference them from a `signingConfigs.release` block.
- **iOS:** let Xcode manage signing (target App › Signing & Capabilities › your team). Certificates stay in your Keychain / Apple account.

## 3. Build
**After every content change** (a hadith added, published or corrected): deploy the recitation API again **first**, then build and publish the app. A server built from older content does not know the new cards and cannot grade them. To check, `curl https://<your-api>/api/health` and compare `contentVersion` with the app's: the app logs one warning in its console («Recitation server content … differs») when they differ.

```bash
npm ci
git lfs pull                 # the bundled audio
npm run build:mobile         # production web build with .env.mobile, then cap sync (Node 24+)
```
- **Android release bundle (AAB):** `cd android && ./gradlew bundleRelease` (signed with your upload key), or in Android Studio: Build › Generate Signed App Bundle. Output: `android/app/build/outputs/bundle/release/app-release.aab`.
- **iOS archive (macOS + Xcode only):** `npx cap open ios`, select "Any iOS Device (arm64)", Product › Archive, then Distribute App › App Store Connect › Upload. Swift Package Manager resolves the Capacitor plugins on first open (no CocoaPods).
- CI builds a debug APK on every push (artifact `sirajalhadith-debug-apk`) with a dummy API address; it is for testing only, never for the store.

## 4. Upload
- [ ] **Play Console › Testing › Internal testing**: create a release, upload the AAB, add testers (email list), roll out. Testers install from the opt-in link.
- [ ] **App Store Connect › TestFlight**: the uploaded build appears after processing; add internal testers (your team), or external testers after Beta App Review.

## 5. Store listing (draft, Arabic)
**Name, Arabic (≤ 30 characters):** سراج الحديث: الأربعون النووية

**Name, English (≤ 30 characters):** Siraj al-Hadith: 40 Nawawi

**App Store subtitle (≤ 30 characters):** احفظ الحديث خطوة بخطوة

**Short description (≤ 80 characters):**
> احفظ الأربعين النووية خطوة بخطوة بتمارين قصيرة وتكرار متباعد وتسميع صوتي.

**Full description:**
> سراج الحديث رفيقك اليومي لحفظ أحاديث الأربعين النووية حفظًا متقنًا يبقى معك.
>
> • **حفظ مقطعًا مقطعًا:** يُقسَّم كل حديث إلى مقاطع قصيرة، تستمع إليها بصوت عربي واضح مع إضاءة الكلمات، ثم تتدرّج في تمارين خفيفة: المعنى، وإكمال الكلمة الناقصة، وترتيب الكلمات، وربط المقطع بما بعده.
> • **تكرار متباعد:** يذكّرك التطبيق بمراجعة كل مقطع في الوقت المناسب حتى يثبت في الذاكرة، في جلسة يومية واحدة تجمع مراجعاتك كلها.
> • **التسميع الصوتي:** سمّع المقطع بصوتك واحصل على تقييم يبيّن الكلمات التي تحتاج إلى مراجعة.
> • **الحلقة:** انضم إن شئت إلى حلقة أسبوعية من 30 متعلمًا على الأكثر، باسم مستعار، يُرتَّبون بما حفظوه وراجعوه.
> • **تحدّي السلسلة:** اربط مقاطع الحديث كلها وسمّعه متصلًا من أوله إلى آخره.
> • **يعمل دون إنترنت:** النصوص والصوت داخل التطبيق، ولا يحتاج الاتصال إلا للتسميع الصوتي والحلقة.
> • **خصوصيتك محفوظة:** لا حساب ولا كلمة مرور، ولا إعلانات، ولا تتبّع. يبقى تقدّمك على جهازك ما لم تنضم إلى الحلقة، وتخرج منها متى شئت فيُحذف كل ما حُفظ عنك فيها.
>
> النصوص منقولة من طبعات معتمدة ومراجَعة قبل نشرها.

*(Have the Arabic proofread, and keep it truthful as features change. Publish the lines about the circle only with a version whose app shows it.)*

**Graphics:** app icon `store/play-icon-512.png` (512 px) and feature graphic `store/play-feature-1024x500.png`, both uploaded by hand.

**Category:** Education · **Content rating:** answer the questionnaire (no violence, no user-generated content: names in the circle come from fixed lists, and there is no chat, no ads) · **Screenshots:** phone screenshots of the path, a card, the reader and the recitation feedback.

## 6. Data safety (Play) and App Privacy (Apple)
Answer consistently with `/privacy`:
| Question | Answer |
|---|---|
| Data collected | **Audio (voice recordings)**: only when the learner uses voice recitation. **App activity** (passages recalled, day, precision, points) and a **random user id**: only after joining the circle. In a private room: the list of learned hadiths, answers and points, only while the room exists |
| Purpose | App functionality (grading the recitation; the weekly ranking) |
| Processing | Sent to our server and Google Gemini for transcription, **processed in memory, not stored**; transcripts not kept. The circle's data is stored on our server (Vercel, Neon) for about 8 weeks; a room is erased within a day |
| Shared with third parties | Processed by a service provider (Google Gemini) on our behalf; not sold, not used for ads |
| Optional? | Yes: the app works fully without the microphone (self-rating), without the circle and without the rooms |
| Encrypted in transit | Yes (HTTPS) |
| Account / deletion | No accounts (random id, pseudonym from a fixed list). The learner can erase everything: in the app (الإعدادات › الحلقة), or through `https://<your-api>/delete`, the URL to give for data deletion |
| Device id | A random anonymous id, used only for the daily recitation limit (Apple: "Other data", not linked to the user, not used for tracking) |
| Tracking, ads, analytics | **None** (Apple: "Data Not Used to Track You") |
| Progress | Stays on the device; not collected unless the learner joins the circle or enters a room (then only what is listed above) |

- **Privacy policy URL:** `https://<your-api>/privacy`.
- **Microphone permission text** is in `ios/App/App/Info.plist` (`NSMicrophoneUsageDescription`, Arabic then English) and Android asks at runtime (`RECORD_AUDIO`).
- Apple export compliance: the app uses only standard HTTPS → "None of the algorithms mentioned".

## 7. Before each release: test on real devices
- [ ] Fresh install: fonts, safe areas (notch, home indicator), RTL layout.
- [ ] **Airplane mode:** start a session, learn new cards with audio and word highlighting, do reviews; the recitation button says «التسميع الصوتي يحتاج اتصالًا بالإنترنت».
- [ ] Online: record a recitation and get a grade.
- [ ] Kill and reopen: progress, streak and settings kept.
- [ ] Android back button: closes a player, then returns to the path, then exits.
- [ ] Background during playback (audio stops, nothing resumes) and during recording («التسجيل توقف»).
- [ ] iPhone with the **silent switch on** and with **Bluetooth headphones**: note whether hadith audio plays.
