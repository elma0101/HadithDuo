# Task: The circle (الحلقة), a weekly ranking

You are working on the سراج الحديث repo. Read `README.md` and `docs/APP_CONTEXT.md` first. Start from the current `main`.

## Goal
Learners are ranked every week in small circles of up to 30 people, by points that reward real memorization. Joining is a choice. Until someone joins, nothing about their progress leaves the phone, exactly as today.

Private rooms will come later, in the same tab. Do not build them now, and do not show «قريبًا».

## Files you are given
- `docs/design/circle/prototype/`: open `index.html` through a local web server. It is the reference for look, sizes, words and motion, in one sketch file. **Do not copy its structure.** Its people and points are examples.
- `docs/design/circle/screens/`: every state.
- `public/circle/`: 12 emblems (`em-*`, 16 × 16), their medallions (`av`, `av-me`, `av-gold`, 26 × 26), the three steps (`podium-1` to `-3`). `public/ui/tab-circle.png` and `-on`. 1 art pixel = 2 CSS pixels.
- `docs/design/circle/source/`: how the art was drawn, and `simulate-points.ts`, which tests the points with the app's own planner.

Reuse the boards, the sheets, the lit paper, the cast on the rug, the counted nouns and the digit rule (0 1 2 3) that exist.

---

## PR A: Points that mean something (no server)

**Today:** `recordRepeatRating` gives points each time a learned passage is repeated, without limit. Even «again» gives 2. A ranking on these points would be won by tapping. `progress.xp` is also never tied to precision or to time.

Write one pure module, `src/logic/points.ts`, used by the app and later by the server:

| What | Points |
|---|---|
| A new passage, at its first right recall | 15 |
| A review that was due | 10 |
| × precision | by voice: score / 100, and 0 under 60. By self-rating: 0.7 for good or easy, 0.5 for hard, 0.4 when it was forgotten first and recalled later in the session |
| × firmness, by days since this passage last gave points | 0 to 2: 1 · 3 to 6: 1.15 · 7 to 13: 1.3 · 14 to 29: 1.4 · 30 and more: 1.5 |
| The session of the day finished | 20, once a day |

- Round each result. **A passage gives points once a day at most.** «again» gives 0.
- Repeating («كرّر الحديث»), extra practice and the typing challenge give 0. They still count for the streak. Say it once, calmly, at the end of a repeat: «التكرار يثبّت الحفظ، ولا يزيد النقاط».
- A whole hadith recited in one go counts as each of its passages, with the score of each one.
- **After 150 points in a day, further points count for a quarter.** This keeps large daily goals from winning by volume.
- `progress.xp` stays the total, with the old points kept. Only what is added changes. Remove `PUZZLE_XP` and `XP_BY_RATING`.
- The end of the session shows the points earned with the new rule.

The numbers were checked with the simulation: in week 12, a goal of 3 passages a day gives about 980 points a week and a goal of 5 about 1100. Someone who comes one day in two gets about 460, less than a careful beginner in the first week (about 630). Run it again after your change, with your module in place of its formula. If the picture is very different, tell the owner.

**Stop for the owner's review.**

---

## PR B: The server

**Storage:** Postgres on Neon (free plan), connected through Vercel, reached only from our server. The one new dependency allowed is a Postgres driver. Put the queries behind a small interface with an in-memory version, so that `npm test` still never uses the network. Without `DATABASE_URL`, the app and recitation work as today and the circle says it is not available.

**What is stored, and nothing else:** a random id, the hash of a secret token, two indices for the name, one for the emblem, the points events (passage id, day, kind, precision, points) and the circle of each week. No real name, email, address, phone, audio, transcript or advertising id. Do not store or log IP addresses.

**Routes**, all under `/api/circle`, with rate limits:
- `POST /join`: name and emblem indices, and for each known passage the day of its last review, taken once so that firmness is right from the first week. Returns the id and the token. The token stays in the app's storage and is never exported in the backup file.
- `POST /events`: the finished recalls. **The server computes the points** with `points.ts`. It never accepts a number of points.
- `GET /mine`, `GET /all`: the circle; the best 50, with the learner's place and the two people around.
- `PATCH /me`: name and emblem, once a week. `DELETE /me`: erases everything at once.

**Honest results**
- `POST /api/recitation/assess` also returns a receipt: passage, mode, score, time and a random number, signed with `POINTS_SECRET`. The voice precision counts only with a valid receipt, used once, less than 3 days old. Everything else counts as self-rating.
- The server checks that the passage exists, that it gives points once a day, and the days since it last did, from its own record. It uses its own clock.
- Events made offline are kept on the phone and sent later. They count for the week if they are at most 3 days old and the week is still open.
- Sending the same event twice changes nothing.

**Weeks and circles**
- A week goes from Saturday 00:00 to Friday 24:00 UTC. The app shows the time left in the learner's own time.
- A learner enters a circle with the first points of the week, never before. Fill an open circle of up to 30 people with a similar previous week: new, under 300, 300 to 700, over 700. While fewer than 90 learners are active in all, ignore the level and simply fill the circles, so that none is almost empty.
- Equal points: the better average precision first, then who reached them first.
- No job at the end of the week: results are read from the events. One daily Vercel cron erases events older than 8 weeks, and learners inactive for 12 months.

**Names:** a noun and an adjective from two fixed lists in the repo («نجم ساطع»), unique inside a circle. **No free text and no photo.** This is a safety choice, because children use the app and free names would need reporting, blocking and moderation. The two lists agree in gender and number, and contain no religious title or name of a person. **The owner approves both lists.**

**Privacy, in the same PR**
- Rewrite `/privacy` in Arabic and English: what the circle stores, only after joining, how long, and how to erase it. The page now says that progress never reaches a server and that there are no accounts. Both must become true again.
- Add `/delete`: how to leave the circle in the app, and what to write to the contact address when the phone is lost. Google Play asks for a web page as well as the button in the app.
- Update `docs/RELEASE.md`: data safety answers, the store text («لا حساب»), and the steps for the database.

**Stop for the owner's review. Write for him, step by step, what he must do himself: create the database in Vercel, add `POINTS_SECRET`, and give the contact address, which is still missing from `/privacy`.**

---

## PR C: The screens

- **A fourth tab, «الحلقة»**, between الأحاديث and تقدّمي, with `tab-circle`. Route `#/circle`. The other tabs keep their order.
- **Invitation** (`1-invitation`): what the circle is, what others see and do not see, and one button. No pop-up elsewhere in the app pushes people to join.
- **Name and emblem** (`2-…`): the name on the paper strip with «اسم آخر», the 12 emblems as radio buttons. Later it opens from the emblem at the top of the tab.
- **My circle** (`3-…`):
  - The first three on their steps. With fewer than three people, the empty steps stay without an emblem. Alone: «أنت أول الواصلين هذا الأسبوع».
  - The others on a board. The learner's row is lit paper and opens «نقاطك هذا الأسبوع». When it scrolls out of view, a copy stays above the tab bar.
  - **No red zone, no arrow down, no «X overtook you», and no notification about places.**
- **After a session** (`4-…`): when the tab is opened after new points, the number counts up and the row climbs to its place (700 ms), once.
- **My points** (`5-…`): the total, the three parts, the average precision by voice (only if there is one), then «كيف تُحسب النقاط؟». Its numbers come from `points.ts`.
- **Everyone** (`6-…`): the best 50 of the week, then the learner's place.
- **End of the week** (`7-…`): shown once, at the next opening of the tab. The place, the points, and «وهو أفضل أسابيعك» only when it is true. Outside the first half, show the points large and the place small.
- **New week** (`8-…`), **offline** (`9-…`): the last ranking with its time. An error is one calm line with «أعد المحاولة».
- **Settings:** a row «الحلقة» with the name, and «اخرج من الحلقة واحذف بياناتي» with one confirmation. If the phone is offline, say so and do not pretend that it is done.
- Sounds: the existing kinds (`tab`, `open`, `back`, `main`, `tap`). No new one. A light vibration when the row climbs.
- The ranking is a real list for screen readers: place, name, points, and «أنت». With reduced motion, nothing slides or counts.

## Do not change
- The hadith text, the review dates, the streak, the unlock rules and the mastery badge. The circle never locks or unlocks a hadith.
- Everything else works without the circle, without a network and without an account.
- No chat, no profile page, no contact list, no advertising or analytics package.
- Every existing `data-testid`.

## Every PR
- `npm run lint`, `npm test`, `npm run build`, `npm run build:vercel` and the Android debug build pass.
- Tests for A: the table line by line, the limit of the day, a repeat, a passage twice in a day, a whole hadith.
- Tests for B: a false score without a receipt, a receipt used twice or changed, an event sent twice, an old event, the change of week, circles of 30, equal points, and that `DELETE /me` leaves nothing.
- Checks for C: 360 × 640 and 390 × 844, circles of 1, 2, 3 and 30 people, the longest name, no network, and a phone whose clock is wrong.
- Screenshots beside the matching picture from `screens/`, `docs/APP_CONTEXT.md` updated, and a stop for the owner's review before the next PR.
