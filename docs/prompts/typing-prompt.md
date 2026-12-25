# Task: The first launch and the typing challenge

You are working on the سراج الحديث repo. Read `README.md` and `docs/APP_CONTEXT.md` first. Start from the current `main`, which already has the puzzles, reciting, tabs and reader.

## Goal
Two places still have the old dark cards, the red heart and the flat buttons:
1. The first launch: the daily goal and the reminder.
2. The typing challenge («تحدي الكتابة»): `LessonPlayer` and `MnemonicRecallExercise`.

Bring them into the app's world, and fix the problems listed in PR B. These two are the last users of `LearningCloudBackdrop`.

## Files you are given
- `docs/design/typing/prototype/`: open `index.html` through a local web server. It is the reference for look, sizes and timing, in one sketch file. **Do not copy its structure.** Scores in it are examples.
- `docs/design/typing/screens/`: every state.
- `public/ui/`: the letter keys (`key`, `key-down`, `key-lit`, `key-shade`, `key-night`, `key-night-down`; 9-slice, 3 px at the top and sides, 5 px at the bottom) and new icons. 1 art pixel = 2 CSS pixels.
- `docs/design/typing/source/keys-and-icons.py`: how they were drawn, for reference only.

All other images are already in `public/session/`, `public/ui/` and `public/splash/`.

**Reuse what exists:** `SessionSky` (calm), `HadithPage`, `StepPips`, `ListenStep`, `MeaningPuzzle`, `PuzzleFooter`, `PuzzleCast`, `PixelGoldButton`, `SessionEnd`, `countedNouns.ts`, `--safe-top` and `--safe-bottom`. Do not write a second version of any of them.

---

## PR A: The first launch

Two short screens instead of one long one. Today the start button is below the fold on a phone. In the web version there is no reminder, so there is only the first screen, with no step stars and the button «ابدأ الحفظ».

**1. «ما هدفك اليومي؟»**
- Under it: «كم مقطعًا جديدًا كل يوم؟ يمكنك تغييره متى شئت.»
- Three rows with a lamp whose light grows: `lamp-1` خفيف, `lamp-2` منتظم, `lamp-3` مكثف. Each has one line, such as «٣ مقاطع · نحو ١٠ دقائق».
- The chosen row turns to lit paper with dark ink and a gold seal. The others stay dark boards.
- The student and the lantern sit on the rug. The lantern's glow grows with the goal.
- Gold button «التالي», always visible.

**Check the minutes.** `dailyGoal.ts` says 10, 20 and 30, measured with the old scheduler. The planner has changed since. Measure again with the current one and correct the numbers if needed.

**2. «متى نذكّرك؟»**
- Three choices side by side: صباحًا ٧:٠٠, عصرًا ٥:٠٠, مساءً ٨:٠٠ (chosen at first, as today). Then «وقت آخر», which opens the phone's own time picker and then shows the time in Arabic («٩:٣٠ مساءً»), and «بلا تذكير».
- The sky follows the choice: sunrise for the morning, dusk for the afternoon, night for the evening.
- A back arrow returns to the goal and keeps the choice. The Android back button does the same.
- Gold button «ابدأ الحفظ». Ask for the notification permission after it, exactly as today.

Use the paper and board look for `TimeInput` and `ReminderBlockedNotice` in the settings too.

---

## PR B: The typing challenge

### Problems to fix
1. **A wrong try is shown inside the hadith.** The typed letters replace the hidden word in the text, for example a wrong word in place of «الله». This must never happen. What is typed stays on its own strip, and only the right word enters the page.
2. **The phone keyboard hides the work.** It covers the input or the active word, it may be in French, and its suggestions can give the answer.
3. **The counter stays at ٠/٤.** `MnemonicRecallExercise` never moves the lesson queue forward. Remove this bar.
4. **The heart** says nothing useful, and the app has no lives. Remove it from the screen.
5. **The dots after a first letter** («شـ...») look like dots of the letter. Use an empty slot instead.
6. **«ا...» is no help for a word with «ال».** Show the article and the letter after it («الْخَـ»), only when the word has more than 4 letters without marks. «الله» shows «ا». Keep `getFlowingMnemonicStub` as it is, because the daily session uses it.
7. **A wrong answer to the meaning question** leads to other old exercises (gap, order, pairs) before the typing. Use `MeaningPuzzle` instead: a wrong scroll rolls shut, and the learner tries again.

### The steps
**Listen, meaning, typing** for level 1, with three step stars at the top. Levels 2, 3 and 4 open directly on the typing, as today, without stars. The top has only the close button. Tashkeel, automatic reading and sound stay in the settings, so remove the gear, its menu and the «قراءة تلقائية» button.

- **Listen:** `ListenStep` with «استمع واقرأ بتركيز» and the passage title. Follow the reading when the passage is taller than the screen. Do not show «أكمل بصوتك» here.
- **Meaning:** `MeaningPuzzle` with the first question of the passage, then the board with its explanation.

### Typing
- Top: the passage title and what is left («بقيت ١٧ كلمة», with the right form for 1, 2, 3 to 10 and 11 or more).
- **The page:** dark ink, Amiri. Each hidden word is a carved slot, as wide as the word, so that lines never move. The given letters are in brown. The active slot is gold with a dark frame.
- The hidden word must not be readable in the page's code by a screen reader. Announce «كلمة ناقصة» and the given letters.
- **The letter board**, fixed at the bottom: the strip of paper with what is typed, then 33 letter keys in the usual Arabic order (from the left: ض ص ث …), then erase, «أظهر حرفًا» and the phone keyboard button.
- The page scrolls by itself, so the active slot is always visible above the board.
- **Right word:** the strip lights up, the word appears in the page with its tashkeel, a few gold sparks, and the next slot opens. No button to press.
- **Wrong word:** checked when the number of letters is reached, or with space or enter on a real keyboard. The strip turns violet and shakes. Then its right beginning stays and the rest is erased. The line above says «البداية صحيحة، أكملها» or «جرّب كلمة أخرى». One try counts as one mistake, as today. After two mistakes on a word, «أظهر حرفًا» moves gently.
- **«أظهر حرفًا»** adds the next right letter to the slot in the page. The first time in a level, the line above says «كل حرف تكشفه يقلّل الدقة قليلًا». Do not show the live accuracy or the number of hints: they appear at the end.
- **The strip is a real input** (`mnemonic-typing-input`) with `inputMode="none"`, so a real keyboard and screen readers work and the phone keyboard stays closed. The phone keyboard button opens the system keyboard and hides the letters. The strip and the active slot then stay visible above it. Remember this choice on the device.
- Keys react on press (`pointerdown`), with the existing `tap` sound and a light vibration if the settings allow them.
- **Level 4:** the page starts empty and is written word by word, with one empty slot at a time. The few words of the previous passage come first, on their own small page («من المقطع السابق: أركان الإيمان»). The student and the lantern sit under the page while there is room (`PuzzleCast` already decides this).

### End of a level
Use `SessionEnd`, and extend it only where needed.
- Four lamps for the four levels, lit up to this one. The fourth shines (`lamp-3`).
- «أتممتَ المستوى ١», then «كتبتَ ١٩ كلمة · التالي: الحرف الأول».
- Two gold bars: الدقة and إتقان المقطع. For level 4 with a previous passage, add «المقطع السابق».
- Gold button «المستوى التالي». Under it «المسار» and «أعد المستوى».
- Level 4, passed cleanly: «كتبتَ المقطع من ذاكرتك!» and the button «المقطع التالي», when there is one.
- Level 4 with too many hints or mistakes: «أتممتَ المقطع كله», then «أعده بتلميحين على الأكثر ليكتمل ضوؤه», and the button «أعد هذا المستوى». If the hints were 2 or fewer and the mistakes were the reason, write «أعده بأخطاء أقل ليكتمل ضوؤه».
- Remove «الصدق المعرفي», «سقف المستوى» and the 90% wording.

---

## PR C: Remove what is no longer used
After PR B, look for code that nothing opens any more: the old exercises and summary inside `LessonPlayer`, the reinforcement lesson, the hearts, `progressGauge`, `LearningCloudBackdrop`, `CharacterRow` (keep `useCueMemory`), and their styles. **List what you found, with the proof that nothing reaches it, and wait for the owner's yes before deleting.** Saved progress must still load, so keep every saved field.

## Do not change
- The hadith text. `isTypedWordMatch`, `evaluateMnemonicTierRun`, the levels, which words are hidden, the scores, and the saved data.
- When the typing challenge is offered: Hadith Jibril only, when it is on in the settings.
- Every existing `data-testid` whose element still exists.
- No new sound, no new dependency, no red and no green.
- The characters never speak the hadith and never cover it.
- With reduced motion, everything appears in its final place. Nothing depends on colour alone.

## Every PR
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass.
- New tests: the given letters of a slot («الْخَطَّابِ», «اللَّهِ», «وَلَا»), every hidden word of the 7 passages can be written with the 33 keys, and the wrong letters never appear inside the page.
- Check at 360 × 640 and 390 × 844, with the longest passage (`stage-7`), with characters turned off and without tashkeel. At 360 × 640, at least three lines of the page stay visible above the letters.
- Test on a phone: the first launch from a clean install, the time picker, a whole level 1, the phone keyboard in French and in Arabic, and a Bluetooth keyboard if you have one.
- Put screenshots beside the matching picture from `screens/`, update `docs/APP_CONTEXT.md`, and stop for the owner's review before the next PR.
