# Task: Mobile interface for HadithDuo (menu, path, progress, settings)

You are working on the HadithDuo repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
Today the app looks like a website on a phone: small text links at the top, a card inside a card above the path, and a settings page almost three screens long. Replace this with a real mobile interface: a bottom tab bar, the path as the home screen, bottom sheets for details, and short grouped settings, with small animations that answer every touch.

**The owner has tried a working prototype and approved all of it.** Rebuild that prototype inside the app with real data. Do not redesign it.

## Files you are given (`docs/design/mobile-ui/`)
| File | Use |
| --- | --- |
| `prototype/index.html` | The approved working prototype. Open it with a local server (`npx serve docs/design/mobile-ui/prototype`) and try every "Show" button before you start. It is plain HTML, CSS and JavaScript with **sample data**: copy the look, sizes and motion, not the code structure. |
| `screens/01…15` | Every approved screen, in the app's own fonts. This is what your result is compared with. |
| `screens/16-star-states.png`, `star-node/*.svg` | The star in its 5 states: learned, current, mastered, locked, coming soon. The number is drawn on top by the app. |
| `tokens.css` | All colours, sizes, text styles and animation timings. Use these values. |
| `prototype/now-*.png` | The screens being replaced. |

If the prototype and this prompt disagree, this prompt wins. The differences are listed where they matter.

## Before you start
The second characters pull request (`feat/characters-boss-summary`) must be merged first. It adds a 56 px lantern next to the streak badge in `MemorizationPath.tsx`. This task moves that lantern (§4 and §5) and keeps its logic (`streakLanternState`).

## Rules
1. **No change to learning logic:** scheduling, unlock rules, scoring, XP, streaks, progress data and hadith content stay as they are. This task only changes how things are shown and reached.
2. **Nothing gets lost.** Every feature on today's screens keeps a place. The table in §4 says where.
3. **Calm:** one gold button per screen at most, and no paragraph under a setting.
4. **Hadith text and safety rules for characters** (`docs/prompts/characters-prompt.md`) still apply. A character never sits on or next to hadith text on these screens.
5. **No new dependency** except `@capacitor/haptics`. Icons come from `lucide-react`, already installed. `motion` is already installed: use it only where plain CSS can't do the job, such as dragging a sheet.

## Delivery: 3 pull requests, in order (CI green on each, app fully usable after each)
- **PR A, shell:** §1–§3.
- **PR B, path and progress:** §4–§5.
- **PR C, settings:** §6.

---

## §1 Building blocks (PR A)
Create small reusable components in `src/components/ui/`, styled from `tokens.css`:

- **`BottomSheet`**: slides up over a dimmed screen. Closes with a downward drag (more than 90 px, or a quick flick), a tap outside, Escape or the Android back button. It is a real dialog: focus moves in, stays in, and returns to the button that opened it. Content taller than 85% of the screen scrolls inside, and dragging only starts from the top area or when the content is scrolled to the top.
- **`LanternSwitch`**: the switch from the prototype. `role="switch"`. The whole row is the touch target. On = lit knob with a glow, off = grey knob, so the state never depends on colour alone.
- **`GoldButton`**: the main button. It sinks 5 px when pressed.
- **`ListGroup` / `ListRow`**: rounded groups of rows with an icon, a label, and a value, switch or arrow.
- **`haptics.ts`**: `tapLight()` and `success()` using `@capacitor/haptics`. Does nothing on the web, never throws.

Requirements for all of them: right-to-left, touch targets of at least 44 px, visible keyboard focus, no text under 13 px, and safe areas (notch, home bar) respected.

## §2 Tab bar and navigation (PR A)
- **Three tabs** at the bottom, in this order from the right: **المسار** (`Route` icon), **الأحاديث** (`BookOpen`), **تقدّمي** (`ChartNoAxesColumn`). Icon and label always visible.
- The top bar (`TopBar.tsx`) and the web footer are removed.
- **Settings is not a tab.** It opens from the `SlidersHorizontal` icon at the top of تقدّمي, as a page that slides in from the left, with a back button at the top right.
- **Routes** (`viewRouting.ts`): `#/stages` path, `#/hadiths`, `#/progress`, `#/settings`, `#/reader/<id>`. `#/` opens the path. Every link that works today still works, including `?autostart=1` and notification taps.
- **Each tab keeps its scroll position.** Tapping the open tab again scrolls it to the top; on the path, it scrolls to the current hadith.
- **Hidden tab bar:** during sessions, Chain Boss, lessons, onboarding, the reader and settings.
- **Android back button** (`backNavigation.ts`): skip opening → close sheet → close player → settings back to تقدّمي → reader back to where it was opened → other tabs back to المسار → exit. Update the tests.
- **Wide screens** (900 px and more): the same three tabs stand in a column at the right side, and content stays in a centred column of at most 640 px. Sheets become centred dialogs.
- **Known trap:** panels waiting off-screen can make the whole app scroll sideways in right-to-left layout when something inside them gets focus. This happened in the prototype. Clip the container (`overflow: clip`) and keep closed panels `visibility: hidden`. Test it.

### Opening
- The title page (`FullScreenHeroMenu`, the pixel scene) is no longer a place you navigate to. It becomes part of one opening: the welcome hadith as today, then the scene with the title «الأربعون النووية», with no button and no subtitle, then the path.
- About 3 seconds in total. **One tap skips all of it.** Shown under the same rule as today's intro (at most once a day in the native app, never with `autostart`). The first launch still goes on to the daily goal.

## §3 الأحاديث tab (PR A)
Screens 08 and 09. This replaces `NawawiLibraryDrawer`.
- All 42 hadiths from `buildHadithPathNodes`, grouped by the 4 volumes, with a search field at the top.
- Search ignores tashkeel and letter variants (use the existing normalization in `arabicText.ts`). It matches the title and the number, in Arabic or Western digits. No result: «لا يوجد حديث بهذا الاسم».
- Each row: number, title, state (حُفظ, الحالي, متقن with a crown, or قريبًا). Locked rows are dimmer, with a small lock icon.
- Tapping a row opens the hadith sheet of §4. In PR A it can hold just the title, the state and «اقرأ الحديث كاملًا».

**PR A acceptance:** all three tabs work. المسار still shows today's path content under the new shell. تقدّمي shows the current metrics and streak in a simple form, with the settings icon opening today's settings page. No feature is unreachable.

---

## §4 المسار: the path is the home screen (PR B)
Screens 01 to 07. Rewrite `MemorizationPath.tsx` as small components.

### Layout
- **Sky header:** a strip of `public/cloud-scene.png`, 132 px high plus the safe area, that shrinks to a slim bar while scrolling. On it: the streak chip (right), «محفوظ / ٤٢» count chip (left) and the title of the volume currently on screen.
- **Streak chip:** the lantern (28 px, `streakLanternState`) and the number of days. When characters are off, use the `Flame` icon. A small `Snowflake` shows an available protection day. Tapping it opens تقدّمي.
- **Stars** on a winding road, all 42, with a volume title between groups. Star states:
  - learned: gold;
  - current: pale gold with a slowly breathing halo;
  - mastered: with the crown;
  - locked: dark blue;
  - coming soon: dashed outline.

  More than one hadith can be in the `learning` state (learners from older versions). Only `isCurrent` gets the halo and the student. The others look like the current star without the halo.
- The road is solid gold up to the current hadith and dotted after it. Titles have a background in the screen colour, so the road never crosses the letters.
- **The student** sits beside the current star, away from its title. Hidden when characters are off.
- On opening, the path scrolls to the current hadith.
- **One gold button** floats above the tab bar:
  - work to do: «ابدأ جلسة اليوم», with the real content of today's session at its left, such as «٣ جديدة · ٥ مراجعات» (from `getDailySessionSummaryForProgress`). The prototype shows minutes here; use counts, because the minutes are only an average per goal;
  - nothing left: «مراجعة إضافية سريعة».

### Where today's content goes
| Today | New place |
| --- | --- |
| Accuracy, retention, mastery | تقدّمي (§5) and the hadith sheet, as one line |
| What the next hadith needs (`focus-hadith-requirement`) | Hadith sheet of the current hadith |
| «س من ص مقاطع في الذاكرة» | Hadith sheet |
| Chain Boss button, its lock and its readiness count | Hadith sheet |
| Typing challenge (Jibril only, when enabled) | Hadith sheet |
| Read the whole hadith | Hadith sheet |
| Streak, protection day, «سلسلتك محمية اليوم» | Streak chip and تقدّمي. When protected, also a one-line banner above the path |
| Daily goal notice for existing learners | A dismissible banner above the path |
| Library button | الأحاديث tab |

### Hadith sheet
Opened by tapping any star or any row in الأحاديث.
- Title, number and state in one line, then the cards learned out of the total.
- **Current hadith:** what is still needed for the next one, and the gold button «تابع الحفظ», which starts today's session.
- **Learned hadith:** no gold button. The prototype's «راجع الآن» is dropped, because the app has no review session for a single hadith.
- **Two buttons side by side:** «اقرأ الحديث كاملًا» and «التسميع المتصل». When the Chain Boss is locked, its button is disabled with a lock and the readiness count. Hadiths without a Chain Boss show only the first button.
- **Locked:** «يُفتح بعد حفظ ما قبله». **Coming soon:** «قريبًا». Neither has an action other than closing, as today.

### Finishing a hadith
When a session or Chain Boss makes a hadith `learned`, the return to the path plays once:
1. a sheet with the lantern celebrating, «أتممت الحديث!», the title and «متابعة»;
2. then the road to the next star turns gold, both stars pop, and the student moves to the new current star.

- Compare the hadith states before and after the session with a pure, tested function. Do not store anything new in progress.
- If the learner earns the mastered badge instead, show the same sheet with «نِلت رُتبة الإتقان» and the crown appearing on the star.
- After hadith 42, or when the next hadith isn't available yet, only step 1 plays.
- With characters off, the sheet shows the star instead of the lantern.

## §5 تقدّمي (PR B)
Screen 10.
- **Streak card:** the lantern at 112 px, the number of days, and the last 7 days ending today as small squares (practised, covered by a protection day with a snowflake, or empty). The app doesn't store a history, so derive the squares from `getDisplayedStreak`, `lastPracticedDate` and `streakFreezeUsedFor` with a tested function, and leave empty what isn't known. State whether a protection day is available, in one line.
- **الحديث الحالي:** the title and three bars: accuracy, retention, mastery. For a learner with no card studied yet, show «ابدأ أول جلسة لترى تقدّمك هنا» instead of three zeros.
- **المجموع:** hadiths learned, hadiths mastered, points (XP).
- The settings icon at the top left.

**PR B acceptance**
1. A fresh install sees the sky, the first star with the student, and one gold button, with no zeros and no text to read first.
2. Every item of the table above is reachable in at most two taps.
3. Finish a hadith (with the dev day offset): the celebration plays once, not again after a reload or a tab change.
4. A learner from an older version with two hadiths in progress sees one halo and one student.

---

## §6 الإعدادات (PR C)
Screens 11 to 15. Rewrite `SettingsView.tsx`. **No paragraph under any row.** If a setting needs an explanation, it goes in its sheet.

| Group | Rows |
| --- | --- |
| الحفظ | **هدفك اليومي** (shows the current choice, opens a sheet) · **التذكير اليومي** (switch, and the time as a second row when on; native app only) |
| الصوت | **صوت القارئ** (opens a sheet; hidden when only one voice is bundled, as today) · **القراءة التلقائية** · **المؤثرات الصوتية** · **أجواء الفجر** |
| العرض | a line of sample text · **إظهار التشكيل** · **الشخصيات المتحركة** |
| (no title) | **خيارات متقدمة** |

- **Daily goal sheet:** the student and the three existing options (`DAILY_GOAL_OPTIONS`). The student plays `happy` when a new one is picked. The choice applies at once.
- **Voice sheet:** tapping a voice selects it and plays a short sample from a reviewed hadith.
- **Reminder:** keep all of today's behaviour, including the permission request only when it is turned on, and the message and button when the phone blocks it.
- **Effects off:** «أجواء الفجر» is disabled and visibly dimmed while «المؤثرات الصوتية» is off, because the ambience depends on it today.
- **Sample line:** a few words from a reviewed card, read from the registry, shown with the app's own tashkeel function. It cross-fades when the switch changes.
- **Advanced sheet:** the typing challenge switch, the privacy policy, and reset. In dev builds only, also the day simulation and the voice source.
- **Reset is dangerous today: one tap deletes all progress with no question.** Add a confirmation sheet: «سيُحذف تقدّمك كله: الأحاديث المحفوظة والسلسلة والنقاط. لا يمكن التراجع.» with «إلغاء» as the main button and «احذف تقدّمي» in the danger colour. No drag or tap outside may trigger the deletion.
- If the backup feature (Phase 4C) exists when you start, its section goes at the top of خيارات متقدمة, and the reset sheet offers to export first.

**PR C acceptance**
1. Every setting that exists today still exists and still works.
2. On a 390 × 844 screen, the list needs at most a short scroll.
3. Reset can't happen without the second, explicit tap.

---

## §7 Motion (all PRs)
| Moment | Animation | Time |
| --- | --- | --- |
| Press a button, star or row | sinks or tints at once | 80 ms |
| Change tab | gold pill slides, icon grows slightly, content fades in | 280 ms, content 200 ms |
| Open or close a sheet | slides up or down, follows the finger while dragged | 320 ms |
| Open settings or the reader | slides in from the left | 280 ms |
| Switch | knob slides, then lights | 240 ms |
| Progress bars | grow from the right when تقدّمي opens | 320 ms |
| Hadith finished | road, stars and student | about 550 ms each, overlapping |
| Always moving | only the current star's halo and the characters | — |

- **An animation never delays the learner.** Taps work while it plays, and state changes at once.
- Animate only `transform` and `opacity` (the road's line drawing is the one exception), so it stays smooth on cheap phones. Nothing animates off-screen or in the background.
- **Reduced motion:** no sliding, popping or halo. Screens and sheets simply appear, and characters follow their existing rule.
- **Vibration** (native only): light for tabs, switches and goal choice; success for a finished hadith and a right answer in a session. It follows the phone's own setting. Never during a recitation recording, because the microphone would pick it up.
- **Sound:** no new sounds.

## Tests
- Routing: old and new hashes, `autostart`, unknown hashes.
- Back button: every step of the order in §2.
- Pure functions: finished-hadith detection, the 7-day squares (including a protection day and a broken streak), star state for each `PathNode`, search with tashkeel, letter variants and both digit styles, session button text for each combination of new and due.
- Existing progress loads unchanged, and no progress field is added.
- Every existing test still passes. If a test only checked the old markup, update it and list it in the PR.

## Check on screens
Compare with `screens/` at 390 × 844, and test at 360 × 640, 430 × 932 and 1280 × 800: with long titles (hadiths 10 and 41), large system text, characters off, reduced motion, and keyboard only. On a real Android phone and iPhone: safe areas, the back button, sheet dragging and scrolling speed.

## Out of scope
The session player, Chain Boss and lesson screens, the reader's content, the daily goal onboarding (except using the new button style), accounts, a light theme, new characters, and new settings.

## Engineering rules
- Pure, tested logic in `src/logic/`; thin components. Delete what is replaced (`TopBar`, `NawawiLibraryDrawer`, the old focus card, unused styles) instead of leaving it unused.
- Every PR passes `npm run lint`, `npm test`, `npm run build`, the CI smoke test and the Android build job.
- After PR C, update `docs/APP_CONTEXT.md` (navigation, components, motion rules) and the screenshots in `README.md` if there are any.

## Deliverable for each PR
The PR link, a short summary, the test count before and after, screenshots at 390 × 844 beside the matching approved screen, a short screen recording of the animations, and any decision this prompt didn't cover.
