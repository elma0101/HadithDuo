# Task: تقدّمي, الأحاديث and the full hadith reader

You are working on the سراج الحديث repo (formerly HadithDuo). Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
The path, the splash and the puzzles have the sky, the illuminated page and the pixel art. The progress tab, the hadith list and the reader still have flat dark cards. Bring them into the same world, with the tab bar that joins them. Fix four problems found in the code on the way.

## Files you are given
- `docs/design/tabs/prototype/`: open `index.html` through a local web server. It is the reference for look, sizes and timing, in one sketch file. **Do not copy its structure.** Its progress numbers are examples.
- `docs/design/tabs/screens/`: every state.
- `public/ui/*.png`: the dark board frame, tab icons, small icons, day lamps, and the marks between passages. 1 art pixel = 2 CSS pixels, always `image-rendering: pixelated`.
- `public/session/sky-calm.png`: the sky with no stars in its upper part. Use it on these screens, because a star beside an Arabic letter looks like a dot.
- `docs/design/tabs/source/icons.py`: how the icons were drawn, for reference only.

The page frame, medal, gold button, `glow-*`, `seal`, `pip-*`, `rug`, `word` and `stop` images come from the puzzles and reciting kits. The numbered stars are already in `public/path/`. If one is missing on your branch, take it from the prototype folder.

**Start after `feat/path-world` and the puzzles are merged.** Reuse the components made there (page, board, characters on the rug, gold button). If they are not merged, stop and tell the owner.

---

## PR A: Four problems

1. **The hadith is too faint to read.** `.hadith-word` and `.hadith-word-unread` are at 36% strength, and the reader uses them even when nothing plays. At rest, the text must be at full strength. Unread words are softer only while audio plays. `FlashcardSessionPlayer` uses the same classes, so give the reader its own styles and leave the session as it is.
2. **Memorized passages are not marked in Hadith Jibril.** `FullHadithView` reads `completedStageIds`, which the daily session never fills. Use the cards (`getHadithCards`) and `flashcardStates[id].reps > 0` for every hadith, Jibril too. The reader then shows his 9 passages, not the 7 old stages. The joined cards must give exactly the full text: add a test for all 42 hadiths.
3. **Wrong Arabic for the number of days.** `ProgressTab` always writes «يومًا متتاليًا». Add one tested helper and use it everywhere a streak is written, including the label in `PathScreen`:
   - 0: «ابدأ سلسلتك اليوم», with no number
   - 1: «يوم واحد»
   - 2: «يومان متتاليان»
   - 3 to 10: «٤ أيام متتالية»
   - 11 to 99: «١٢ يومًا متتاليًا»
   - 100 and above: follow the last two digits (100 «١٠٠ يوم متتالٍ», 103 «١٠٣ أيام متتالية», 111 «١١١ يومًا متتاليًا»)
4. **The top of the screen.** The reader's `main` has no safe-area space at all. In the two tabs, `ui-safe-top` and `pt-[18px]` both set `padding-top`, so one cancels the other. Use one top space everywhere: the safe area **plus** the margin. If the reciting work already added `--safe-top`, use it. This also corrects a guess in `recite-prompt.md`: the owner's screenshots suggest his phone does report the safe area, and the screens do not add it properly. Confirm on a phone before you change how the inset is read.

---

## PR B: تقدّمي, الأحاديث and the tab bar

### Tab bar
- The dark board colour with a gold line on top. Pixel icons: `tab-path` (المسار), `tab-book` (الأحاديث), `tab-lamp` (تقدّمي), and `-on` when open. The open tab also has the cut-corner plate and bold text. Keep the slide between tabs, and the side rail on wide screens.

### تقدّمي, from top to bottom
- Title and the settings button (`i-tune` in a small board).
- The number of days, large, with its phrase under it.
- The student and the lantern on the rug. The lantern keeps its states from `streakLanternState`, and its glow follows them: no glow when it sleeps. The student is `happy` once when he practised today, then `idle`.
- **The week** on a board: seven small lamps, `day-on`, `day-off` and `day-safe` (cool light, protected day). Today has a gold frame and the word «اليوم». Under it, the existing protection line. When the streak is 0: «السراج نائم. جلسة قصيرة توقظه.»
- **The current hadith** on the illuminated page: its title in Amiri, «حفظتَ ٤ من ٩ مقاطع», then الدقة، الرسوخ and الإتقان as gold bars that fill in steps. Before the first session, only «ابدأ أول جلسة لترى تقدّمك هنا». The sentence must be right for 1, 2 and 11 or more passages.
- **«سماء الأربعين»:** 42 stars, 7 in a row. Dark `pip-off` when not learned, gold `pip-on` when learned, larger `seal` when mastered, gold frame on the current one. Tapping a star writes its number, title and state on the board under it. Before a tap, that board shows how many are lit, and the points. This replaces the «المجموع» list and must still give learned, mastered and points.
- Each star is a button of at least 44 px with a full label. At 360 px wide, reduce the side margins, not the stars.

### الأحاديث
- The search field looks like a strip of paper. Keep its clear button and the empty result.
- One board for each volume, with the volume title above it. Each row has the hadith's path star with its number inside, the title, and its state in words. Locked rows show `i-lock` and keep a readable title.
- A row opens the hadith sheet, as today.

### Settings and sheets
`SettingsView`, `HadithSheet` and `BottomSheet` use the same flat groups. Give them the board frame, dotted lines between rows, the cut corners and the gold button. Do not change what they do. For `LanternSwitch`, use `day-on` and `day-off` and keep `role="switch"`.

**Stop for the owner's review.**

---

## PR C: The reader

- **Top:** only two buttons, back (`i-back`) and display (`i-tune`). They stay in place, and the text fades out before it reaches them.
- **Title:** «الحديث ٢» and the title in Amiri. The lantern sits on the top edge of the page, beside the title, and never covers the text. Remove «النص الكامل للحديث الشريف» and the sentence under it.
- **The page:** one tall illuminated page with the whole hadith, dark ink #38230f, Amiri bold 24 px, line height 2.05, justified. Do not stretch the frame image: use 9-slice, as on the puzzle page.
- **What was memorized:** a soft gold wash behind the words. A small rosette ends each passage: `mark-on` when memorized, `mark-off` when not. The rosettes are drawings outside the text. They are hidden from screen readers and are never copied with the hadith.
- **Listening:** one gold button at the bottom, «استمع للحديث». While it plays:
  - The words not yet read are #786036, the words already read are dark ink, and the current word has a gold background. The gold wash is hidden during playback.
  - The bottom board shows small gold blocks, the topic, «المقطع ٣ من ٩» and a stop button. The lantern uses `listen`.
  - The page follows the reading. If the user scrolls, stop following until the next passage begins.
  - At the end, everything goes back to rest.
- **One passage:** tapping it in the text, or its row under the page, plays only that passage. The rows under «مقاطع الحديث» have the rosette, the topic and `i-speak`. Keyboard and screen-reader users have the rows, so the words themselves need no button role.
- **Remove «تدرّب».** All of these buttons open the same daily session, whatever passage was tapped. The session starts from the path or from the hadith sheet.
- **Display:** a board with the font size (21, 24 and 28 px), «التشكيل» and «تمييز ما حفظته». Changing one keeps the reading position. Save the size and the marking on the device.
- **Loading and errors:** a short loading state on the button. A problem with the voice is one calm sentence on the bottom board, with «استخدم الصوت المجاني» when that choice exists today. No red box.
- Leaving the page stops the audio, as today. The bundled recordings already find any passage by its text, so no new audio is needed.

## Do not change
- The hadith text, its order and its tashkeel. Audio, points, streak rules, intervals and saved progress.
- Every existing `data-testid` whose element still exists. Move the ones for learned, mastered and points to the new board.
- No new sound, no new dependency, no red and no green.
- The characters never speak the hadith, never illustrate it and never cover it.
- With characters turned off, keep the lamp icon and the layout without a hole.
- With reduced motion, everything appears in its final place and the page jumps instead of gliding. Nothing depends on colour alone.

## Every PR
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass.
- Check at 360 × 640, 390 × 844 and one wide screen; with 0, 1, 2, 4, 11 and 100 days; with no hadith learned and with all 42; with the longest and the shortest hadith; at all three font sizes; and without tashkeel.
- Test on a phone: the status bar, scrolling the whole of Hadith Jibril while it plays (it must stay smooth, so only the words that change are redrawn), and airplane mode.
- Put screenshots beside the matching picture from `screens/`, update `docs/APP_CONTEXT.md`, and stop for the owner's review before the next PR.
