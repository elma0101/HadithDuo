# Task: Living splash screen

You are working on the HadithDuo repo. Read `docs/APP_CONTEXT.md` first.

## Goal
The splash (`IntroHadithSplash.tsx`, `PixelSplashScene.tsx`, `splashAnimation.ts`) already has twinkling stars, a shooting star, fireflies and a glowing lantern, but the teacher and the student are frozen and the button is plain. Bring the scene to life:

1. the **student sways** back and forth over his book, like someone memorizing, and now and then turns a page;
2. the **teacher nods** along;
3. the **rug floats** over two layers of drifting clouds;
4. a **pixel button** replaces «ادخل»;
5. **pressing it lights the lantern** and lifts the view to the night sky, where the path begins;
6. **touching** the student, teacher, lantern or sky gets a small answer.

The owner approved the prototype. The characters are cut from the original art. **Do not redraw them.**

## Files you are given
| File | Use |
| --- | --- |
| `public/splash/splash-back.png` | Portrait picture (216 × 468) without the rug and the people |
| `public/splash/splash-back-wide.png` | The same for the wide picture (344 × 192) |
| `public/splash/splash-mat.png` | Rug, teacher's body, lantern, student's lower half. Scene position (22, 76) |
| `public/splash/splash-student.png` | The student above the hips, with the book. Position (126, 75) |
| `public/splash/splash-teacher-head.png` | The teacher's hood and face. Position (59, 50) |
| `public/splash/splash-cloud-far.png`, `-near.png` | Front clouds, 432 px wide, seamless sideways |
| `public/splash/button-gold.png`, `-down.png` | The button as a 9-slice image |
| `public/splash/title.svg` | The title «الْأَرْبَعُونَ النَّوَوِيَّةُ» as mushaf-style calligraphy: one path for the letters (`.ink`), one per vowel mark (`.marks path`), from right to left |
| `public/splash/splash-still.png` | The first frame, for the native launch images |
| `docs/design/splash/prototype/` | The working prototype. Serve the folder, press every "Show" button and touch the characters. `splash.js` holds all timings and movements |
| `docs/design/splash/screens/` | Key moments |
| `docs/design/splash/source/` | The scripts that made the layers and the title, and two other hands for the title: `title-naskh.svg`, `title-maghribi.svg` |

Positions are in the coordinates of `cloud-scene.png`. In the portrait picture, add (−6, +172), as `PORTRAIT_LAYOUT` already does.

## 1. Drawing
- Port `splash.js` to typed, pure functions in `src/logic/splashAnimation.ts` (lean, nod, rug height, camera, light radius) and one canvas component. Keep the existing seeded stars instead of the prototype's.
- **Whole pixels only.** The student leans by sliding each of his rows by a whole number of art pixels: none at the hips, up to 6 forward and 2 back at the head. Never rotate or scale the art.
- Layer order: sky picture, stars, rug, teacher's head, student, page, lantern light, front clouds, fireflies.
- The front clouds replace the drifting wisps, and they hide the mirrored clouds at the bottom of the portrait picture.
- **Wide screens:** the same movements over `splash-back-wide.png`, without the front clouds. The ending is a simple fade.

## 2. Rhythm
- Student: one sway takes 2.5 s; five sways, then a 1.5 s rest. A page turns about every 14 s, during a rest.
- Teacher: a nod of 1 to 2 px about every 7 s.
- Rug: up and down by 2 px, about every 4.7 s.
- Everything starts from rest, so the first frame is the still picture.

## 3. Button
- `button-gold.png` as `border-image` (slice 8 8 10 8, filled), at **2 CSS px per art pixel**, `image-rendering: pixelated`. About 236 × 66 px, with a real text label.
- Label: «هيّا نبدأ», in one constant so the owner can change it. [OWNER: change the words here if you chose others]
- It rises into place after about 1 s, and a thin gleam crosses it every 5 s. Pressed: `button-gold-down.png`, label down 6 px, light vibration.
- **It works from the first moment**, even before its entrance ends. Enter, Space and screen readers work as today.

## 3b. Title
- `title.svg`, inline, replaces the text title. It is drawn outlines, so it looks the same on every phone and needs no font. At most 324 px wide on a 390 px screen, with 16 px margins on small ones, and at most 480 px on wide screens.
- **Never change, move or drop a letter or a vowel mark.** Cream letters `#fbeecb`, gold marks `#f6c15c`, a hard 3 px shadow.
- It stays an `<h1>`, read as «الأربعون النووية».
- Entrance: the letters are revealed from right to left in 1.1 s, then the gold marks land one after another, 70 ms apart, right to left. Reduced motion: shown at once.
- **No star, firefly or shooting star may be drawn behind or beside the title:** next to Arabic letters, a small light reads as a dot. `splash-back.png` is already cleared there. Filter the animated stars the same way, using the title's real position on each screen size.
- The font it was drawn from, Amiri Quran, is under the SIL Open Font License. Mention it with the other font licences.

## 4. Pressing the button
About 2 seconds in total:
1. the lantern's light spreads over the scene, the rug lifts a few pixels, the student stops and looks up;
2. the view climbs into the night sky, the clouds fall away faster than the scene, and the fireflies rise among the stars;
3. the path fades in.

- A tap anywhere during this skips straight to the path.
- **The path must be ready underneath**, so the animation never adds loading time.
- **Welcome hadith:** when it is due, show it at step 2, over the empty starry sky, for as long as today. The people are out of view by then: **no character may be visible beside a hadith.**
- The spreading light is the most expensive part. Measure it on a cheap Android phone, or with 4× CPU throttling. If a frame takes more than 16 ms, prepare the light in advance or draw it at fewer frames.

## 5. Touch
- Student: looks up, turns a page. Teacher: nods twice. Lantern: a brief flare. Sky: a shooting star from the finger. Each with a few sparks.
- No text or hint announces them. They are for curious users, and never needed. They are not keyboard stops and are hidden from screen readers.

## 6. Rules
- **No voice, and no mouth movement.** The student moves like someone reciting, but no hadith is shown or heard with him.
- No new sound. The existing welcome sound stays on the button, if sounds are on.
- **Reduced motion:** the still picture, a working button, and a plain fade to the path.
- The animation stops when the app is in the background and once the path is open. Free the images afterwards.
- Everything works offline. No new dependency.

## 7. Native launch images
The phone shows its own still image before the app starts. Update `scripts/splash-images.py` to use `splash-still.png` for the portrait images, and run it. The change from the still image to the living scene must not be visible: no jump, no flash, no different clouds. Check this on a real phone, or by comparing the first frame with the launch image pixel by pixel.

Then delete what is no longer used (`splash-portrait.png` if nothing else needs it, the wisps).

## Tests
- Lean: 0 at the start, never beyond 6 forward or 3 back, back to 0 during each rest.
- Hips row never moves. Rows next to each other never differ by more than 1 px.
- First frame equals `splash-still.png` apart from stars, light and fireflies.
- Camera and light: right values at the start, middle and end. Skipping goes to the final state.
- No animated star falls inside the title's box, at each tested screen size.
- What is touched at given points, in portrait and wide.
- Existing splash tests still pass or are updated with a reason.

## Acceptance
1. It matches the prototype at 390 × 844, and works at 360 × 640, 430 × 932 and 1280 × 800.
2. On a phone: smooth, and no visible change between the launch image and the first frame.
3. Pressing the button at once, or twice, or during its entrance, opens the path once.
4. Lint, tests, build, smoke test and Android build pass.

## Deliverable
One pull request (`feat/living-splash`), a short summary, the test count before and after, the time per frame idle and during the press, a screen recording from launch to the path, and any decision this prompt didn't cover. Update `docs/APP_CONTEXT.md`.
