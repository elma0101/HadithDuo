# Task: Private rooms (الغرف)

You are working on the سراج الحديث repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

**Start after parts A and B of `circle-prompt.md` are merged.** The rooms use the same database, the same anonymous identity (name and emblem) and the same `/privacy` page. If they are not merged, stop and tell the owner.

## Goal
2 to 10 learners meet in a private room with a code and race to recall hadiths they all know. Being right comes first, being fast comes second. A learner needs 3 learned hadiths to enter.

The idea comes from quiz games in class. Do not copy any of them: no four coloured shapes, no music, no similar name.

## Files you are given
- `docs/design/rooms/prototype/`: open `index.html` through a local web server and play a round. It is the reference for look, words, timing and motion, in one sketch file. **Do not copy its structure.** The friends in it are simulated.
- `docs/design/rooms/screens/`: every state.
- `public/ui/i-share.png`: the only new image. Everything else exists (`public/circle/`, `public/session/`, `public/ui/`).
- `docs/design/rooms/source/check-questions.mts`: counts the questions and finds ambiguous ones.

---

## The rules of a round

**Questions.** Only from hadiths that **every** player in the room has learned. Three kinds, all made by the existing generators (`resolveHadithCards`):

| Kind | Made from | Time to answer |
|---|---|---|
| «ماذا يأتي بعد هذا؟» | `spotBridge` | 15 s |
| «ما الكلمة الناقصة؟» | `fillBlank` | 15 s |
| «رتّب المقطع» | `wordOrder` | 30 s |

- About half are «ماذا يأتي بعد هذا؟», a quarter each of the others, mixed. A passage appears once in a round. A second round starts with the passages not yet used.
- The host chooses 5, 10 or 15 questions, and «عادي» or «أطول» (all times doubled, for children and for people who read slowly). With 3 hadiths there are only 16 passages, so all three choices work.
- **Always show the title of the hadith above the question.** Checked on the 42 hadiths: 22 of the 120 «ماذا يأتي بعد هذا؟» questions have several right answers without the title («سمعت رسول الله ﷺ يقول…»), and none with it.
- Leave out a question if a wrong option is also right at the same place of the same hadith (one gap question today). In an ordering question, two pieces with the same words are interchangeable (3 passages).
- For the missing word, show at most about 14 words around it, cut with `phraseBoundaries.ts`.

**Points.** Right: 100, plus up to 50 for speed: `50 × (1 − time used ÷ time allowed)`. Wrong or nothing: 0. Equal points: the smaller total time first. If still equal, they share the place.

**Reading comes before racing.** The question is shown first with the scrolls closed (1.2 s plus 0.25 s per word, between 2 and 5 s). Then the scrolls open for everyone and the time starts.

**What a room never touches:** the points of the circle (friends could help each other climb), `progress.xp`, the review dates, the streak, the unlock rules. At the end, each learner sees the passages he missed, **on his own phone only**.

---

## PR A: The room engine and the server

**No permanent connection.** Vercel closes connections after a few minutes and does not link players who are on different instances. Use plain requests and a timetable decided by the server:
- When a question starts, the server sends its texts and its times: `showAt`, `openAt`, `closeAt`. Each phone runs it by itself.
- The right answer is sent only with the result.
- The next question comes together with the result of the previous one, so a slow phone already has it.
- A phone asks for news every 2 s in the waiting room, and every second only after it has answered or when the time is over. Never while a question is open and unanswered. Never in the background.
- The result comes when every present player has answered, or at `closeAt` + 1.5 s. Then 3 s for the result, 3 s for the standings, and the next question.
- No job runs in the background: any request moves the room forward when its time has come. Two requests at the same moment must not move it twice (lock the row).

**Time and fairness**
- Phone clocks are wrong. Measure the difference with the server's clock when joining and at each answer, and keep the measure with the shortest round trip.
- The speed is measured on the phone, from the moment the scrolls are open to the press, so a slow network costs nothing. The server refuses less than 300 ms, more than the time allowed, and more than what passed on its own clock (with 1.5 s of tolerance).
- The server builds the questions and judges the answers from its own content. The app shows what it receives, so two phones with different app versions see the same question. Shuffle the options per player, and send the chosen option by its id, not by its position.

**Rooms**
- Code: 5 digits, not starting with 0, unique among open rooms, not reused for 24 h.
- At most 10 wrong codes in 10 minutes per learner and per IP address (kept in memory, never stored).
- A room closes 30 minutes after its last activity and is erased the same day, with its players and answers. No history is kept.
- One room at a time per learner. Entering another one leaves the first.
- The app sends the list of learned hadiths when it enters. Common hadiths = those of all the players. Under 3 in common, the round cannot start, and the room says so.
- Someone who is not in the circle can enter a room: same choice of name and emblem, but he is not ranked. Keep these as two separate choices.
- `DELETE /api/circle/me` also removes the learner from his room.

**Routes** under `/api/rooms`: create, join, state, settings, start, answer, leave, remove a player. Each has a rate limit and checks who may do it. Write the rules as one pure module (`src/logic/roomEngine.ts`: state + event + time → state), with no database in it. Most tests are there.

**Measure and write in the PR:** the number of requests for a round of 10 questions with 4 players. The target is under 500, which keeps about 2000 rounds a month inside the free plan.

**Stop for the owner's review.**

---

## PR B: The screens

- **Where:** a third segment, «الغرف», in the tab «الحلقة».
- **Locked** (`01`): the first three stars, how many are left, and «تابع الحفظ». Count the hadiths whose status is `learned`.
- **Rooms** (`02`): «أنشئ غرفة» and «ادخل برمز».
- **Code** (`03`): the app's own number keys, digits 0 to 9. It checks by itself at the fifth digit. A pasted code works. Errors are one calm line, and the code is erased.
- **Waiting room** (`04`): the code in large digits, «أرسل الرمز لأصحابك» (the phone's share sheet, with a short text and the code; on the web, copy), the players with «صاحب الغرفة», the two settings for the host, how many hadiths are in common. «ابدأ الجولة» is disabled under 2 players. The host can press a player to remove him, with a confirmation.
- **Countdown:** three lamps light up one after the other. It is also the time for the phones to agree on the clock.
- **Question** (`05`, `06`, `07`): the time as 24 small gold blocks, with no ticking sound and no red. Emblems at the bottom light up when someone has answered, never if he was right. With more than 6 players, write «أجاب 6 من 10».
- **Ordering:** the pieces are placed on a dark board. **Only the right order is ever shown on the illuminated page.** In the same way, a wrong word never enters the page in the missing word question.
- **Result:** the right scroll is lit with the seal, the learner's wrong one is violet, the others roll shut. «+146», or «لم تصب هذه المرة», or «انتهى الوقت». Never show who was wrong.
- **Standings** (`08`): the rows change place in 650 ms.
- **End** (`09`): the three steps, the others below, the passages to review (this learner only), «جولة أخرى» and «اخرج من الغرفة». With 2 players, the third step stays empty.
- Sounds: the existing kinds, and `correct` and `wrong` at the result. No music. Never the hadith audio during a round.
- Keep the screen on during a round (Screen Wake Lock, silent if it does not exist).

## Cases to handle

**Entering**
| Case | What happens |
|---|---|
| Wrong or closed code | «لا توجد غرفة بهذا الرمز. تأكد منه.» |
| Room full (10) | «هذه الغرفة ممتلئة: 10 متسابقين.» |
| A round is being played | He waits inside: «الجولة جارية. تدخل مع بداية التالية.» |
| Removed by the host | He cannot come back to this room. «لا يمكنك دخول هذه الغرفة.» |
| Fewer than 3 learned hadiths | The locked screen, also when he has a code |
| Too many wrong codes | «انتظر قليلًا ثم حاول.» |
| App too old for the server | «حدّث التطبيق لتدخل الغرف.» |
| No network, or no database | One calm line with «أعد المحاولة» |
| Two players with the same name | The server gives the second one another adjective in this room |

**Before the start**
| Case | What happens |
|---|---|
| The host leaves, or is silent for 30 s | The player who came first after him becomes the host, and is told so |
| A player leaves and one is left | «ابدأ الجولة» is disabled again |
| A new player has fewer hadiths | The common hadiths are counted again before the start, and shown |
| Nobody starts | The room closes after 30 minutes |

**During a round**
| Case | What happens |
|---|---|
| The connection is lost | The phone continues with what it has, keeps the answer and sends it again until `closeAt` + 1.5 s. A small line says it. After that, the question counts 0 |
| The app is closed, or a call comes | The round goes on. He comes back to the current question, with his points |
| A phone gets a question late | He has less time, and never more than the others. His speed is still measured from when he saw the scrolls |
| A player has been silent for 10 s | The others no longer wait for him |
| The same answer is sent twice | The first one counts |
| An answer comes after the result | It is refused, and his phone shows the right state |
| Nobody answers 2 questions in a row | The round stops: «توقفت الجولة». The room stays open |
| Everyone leaves except one | (`11`) No victory and no podium. His points, and back to the room |
| The host leaves | The round continues, and the next player becomes the host |
| He presses back or × | A confirmation: «يكمل الآخرون من دونك، ويمكنك العودة بالرمز نفسه» |
| A session reminder arrives | Nothing opens over the round |

**After**
| Case | What happens |
|---|---|
| «جولة أخرى» | Back to the waiting room with whoever stays. The host starts again |
| All the passages have been used | They come back, with other kinds of questions first |
| The server is updated between two rounds | The next round uses the new content. The current one keeps its questions |

## Safety
- No chat, no free text, no list of open rooms, no way to find a person or to invite a stranger. A room is reached only with its code.
- Nobody sees the progress, the learned hadiths or the mistakes of someone else.
- Update `/privacy` in Arabic and English: what a room stores and that it is erased the same day.

## Do not change
- The hadith text, the daily session, and the existing puzzles. If you need a puzzle component with other rules, extend it without changing what the session shows.
- No new dependency. Every existing `data-testid` stays.
- With characters off, no hole. With reduced motion, nothing slides, and the scrolls open at once after the reading time. Nothing depends on colour alone. With a screen reader, the question is read first, the options are buttons, and the time left is announced once, at 5 s.

## Every PR
- `npm run lint`, `npm test`, `npm run build`, `npm run build:vercel` and the Android debug build pass.
- Tests for A: every row of the tables above that the engine decides, with a clock given by the test; two answers at the same moment; the points at 0 s, half time and the last moment; equal points; a round of 15 questions with 3 hadiths; every question of the 42 hadiths has exactly one right answer when its title is shown.
- A test of a complete round with 4 simulated phones, one slow, one that disconnects, and one with a clock 3 minutes wrong.
- Checks for B: 360 × 640 and 390 × 844; 2, 4 and 10 players; the longest passage; without tashkeel.
- Try it with two real phones, one on Wi-Fi and one on mobile data, and once with airplane mode during a question.
- Screenshots beside the matching picture from `screens/`, `docs/APP_CONTEXT.md` updated, and a stop for the owner's review before the next PR.
