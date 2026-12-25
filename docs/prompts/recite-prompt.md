# Task: Reciting, the result and the end of the session

You are working on the سراج الحديث repo (formerly HadithDuo). Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
The puzzles now have the new look: sky, clouds, illuminated page, light for right and shade for wrong. Three screens of the same session still use the old dark cards: reciting from the first letters, the graded result with the rating buttons, and the session summary. Bring them into the same world. Fix three problems the owner met on his phone on the way.

## Files you are given
- `docs/design/recite/prototype/`: open `index.html` through a local web server. It is the reference for look, sizes and timing, in one sketch file. **Do not copy its structure.**
- `docs/design/recite/screens/`: every state.
- `public/session/*.png`: the four lamps (`lamp-0` to `lamp-3`), `lamp-no` for a choice that is not available, the icons, and a new `sky.png`. **It replaces the old sky:** the stars near the titles are gone, because beside Arabic letters they look like dots.
- `src/logic/recitationContinuation.ts` and its test: finished code for PR A.

Start from the branch with the puzzles, once it is merged. Reuse the components made there (page, scroll, board, characters on the rug, gold button). Everything in `puzzles-prompt.md` and `characters-prompt.md` still applies.

---

## PR A: Three problems

### 1. Continuing the hadith must not cost points
The owner recited all 13 words correctly and went on into the next part. He got 85% and «جيد جدًا», because the 8 correct words that followed were counted as extra words. It also locked the best rating.

- Call `trimNeighbourText` on the server, before `assessRecitation`. `before` and `after` are the texts of the cards before and after this one **in the same hadith**, in order. Do the same for chain links with their neighbouring links. Pass the same `anchorWordCount`.
- Add `wordsBefore` and `wordsAfter` to the response, as optional fields, so an older app still works.
- The scoring rules inside the passage do not change. The given test covers all 161 cards recited alone, continued, half continued, and inside the whole hadith.
- The search takes about 0.4 s for the longest hadith recited in full, and almost nothing in normal use. Keep it on the server.

### 2. «المقطع المطلوب غير موجود»
The server answers this (404) when it does not know the card. The likely cause is that the deployed server was built before the new hadiths were added. Check this first, and tell the owner if he must deploy again.
- Add a short content version to the recitation status answer (for example a hash of the published card ids). When it differs from the app's own, log it once in the app.
- Never show this sentence to the learner. Show the calm message of PR B.
- Add to `docs/RELEASE.md`: deploy the server again after **every** content change, before publishing the app.

### 3. The top of the screen runs under the status bar
On the owner's Android phone the close button touches the battery icon, and the progress stars slide over the clock when he scrolls. The likely cause is that `env(safe-area-inset-top)` is 0 on older Android WebViews (below 140), while `StatusBar.overlaysWebView` is on. Read `node_modules/@capacitor/core/system-bars.md`: `insetsHandling: 'css'` gives reliable `--safe-area-inset-*` values.
- Use one CSS variable for the top space everywhere, for example `--safe-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px))`. Do the same for the bottom.
- The progress stars stay fixed under the status bar, and scrolling content fades out below them.
- Check on a real phone or an emulator with an old and a recent WebView. Do not guess: put both screenshots in the PR.

---

## PR B: The three screens

### Reciting (`ex5_mnemonic`, `tier2_anchor`, `tier3_blind`, `RecitationRecorder`)
- Title «سمّع المقطع من ذاكرتك» and the topic under it. The first letters are in dark ink on the illuminated page. One title only: today "مقطع ١" appears twice.
- `tier2_anchor` shows its first words in ink and a gold rosette for each hidden word. `tier3_blind` shows no words at all: only the topic, on the page.
- **The microphone is the main button** («سمّع بصوتك»). «أظهر النص وقيّم نفسك» is the link under it. When recitation is not available (offline, not supported, no server), the gold button is «أظهر النص» and one quiet line says why.
- **Recording:** «السراج يستمع إليك» with the time left. The real microphone level moves the small gold blocks and widens the lantern's glow. The student uses `hear`. Buttons: «انتهيت», start again, cancel, with labels for screen readers.
- **Checking:** «لحظة، نراجع تسميعك» with three stars that light in turn, and «إلغاء».
- **A problem:** one calm message on the board, with no red box, and only one «أظهر النص». Use a short title and one sentence. Server or network problem: «تعذّر التقييم الآن» / «ليس الخطأ منك. حاول بعد قليل، أو أظهر النص وقيّم نفسك.» Keep the existing messages for no speech, wrong passage and a refused microphone, in the same place.
- The first explanation about the microphone uses the same board.

### Result (`RecitationFeedback` and the rating)
- A scroll unrolls with the grade («ممتاز») and «١٣ من ١٣ كلمة» under it. Hide the percentage: the grade and the word count are enough. The student sits on the edge of the page and never covers the text.
- **The page shows the hadith and nothing else.** Right words are in dark ink. The salutation and «رضي الله عنه» are in the same ink, no longer grey. Words to work on are violet (#6a5f9e) with a dotted line. Words that were close use dark ink with a gold dotted line.
- **Words that were heard but do not belong never appear inside the hadith.** Tapping a marked word opens a card under the page: the word, what was heard, and «استمع» for that part. Extra words are listed in the same kind of card.
- This card replaces the list «مواضع تحتاج إلى تثبيت» and the legend. If there are weak points, the first card says «المس الكلمة المنقّطة لترى ما سمعناه».
- When `wordsAfter` is 2 or more: a lit card «وأكملتَ من المقطع التالي أيضًا!». Nothing for `wordsBefore`.
- On a perfect recitation the page uses its lit frame.
- «استمع للمقطع» and «أعد التسميع» are at the foot of the page. Keep the rule about recording again (the lower grade counts).
- **Rating:** four lamps on a board fixed at the bottom: نسيتها (asleep), بصعوبة, جيدة, متقنة (shining). Under each one, when it comes back, taken from the existing interval labels. The suggested one has a gold frame and a small star. The ones above the cap use `lamp-no` and cannot be pressed. The line above says «السراج المضيء هو المقترح لك», or «كيف كان حفظك لهذا المقطع؟» without a recitation. Keys 1 to 4 still work.
- The content scrolls above the board, and its last line can always be scrolled fully into view.

### End of the session (`flashcard-session-summary`)
- Sunrise. One gold star for each finished passage, lighting one after another (at most 6, then «+ ٣»). «اكتملت جلسة اليوم», then the number of passages and the points.
- الدقة، الرسوخ and الإتقان as three gold bars on a small illuminated page, with their numbers.
- When something is missing before the next hadith opens: the gold star, a road of stones, the dark star, and one line: «سمّع الحديث كاملًا لينفتح الحديث التالي», or the number of reviews left.
- Replace «تم تثبيت ٢ إعادة مراجعة داخل الجلسة بنجاح» (wrong grammar) with «راجعتَ مقطعًا مرة أخرى حتى ثبت», with the right form for two and for more. Use the app's own Arabic number helper.
- The lantern plays `celebrate` once. The empty session and extra practice keep their own titles in the same design. One gold button: «العودة إلى المسار».
- Give the end of the chain boss (`ChainBossPlayer`) the same result and summary design, because it uses the same parts.

## Do not change
- Scoring inside a passage, grades, the rating cap, intervals, points and saved data.
- The hadith text, and every existing `data-testid` whose element still exists.
- No new sound, no new dependency, no red and no green.
- With reduced motion, everything appears in its final place. Every state is announced to screen readers, and nothing depends on colour alone.

## Every PR
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass.
- Check at 360 × 640 and 390 × 844, with the longest passages (`jibril-c4`, `nawawi-21-c2`) and with characters turned off.
- Test on a phone: a perfect recitation, one that continues, one with a wrong word and a missing word, no speech, airplane mode, and no microphone permission.
- Put screenshots beside the matching picture from `screens/`, update `docs/APP_CONTEXT.md`, and stop for the owner's review before the next PR.
