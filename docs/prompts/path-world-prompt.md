# Task: Pixel world behind the path (المسار)

You are working on the HadithDuo repo. Read `docs/APP_CONTEXT.md` first.

## Goal
The path screen has pixel art at the top (the sky) and pixel characters, but its background is a flat dark colour with smooth vector stars. Replace them with one long pixel-art journey, so the whole screen has one style. The four volumes become four places, from night to dawn:

| Volume | Place |
| --- | --- |
| 1 · أصول الدين والعبادات | night sky above the clouds |
| 2 · الأخلاق وتزكية النفس | mountains |
| 3 · الطاعات وحدود الشريعة | dunes at first light |
| 4 · الزهد والمعاملات والرجاء | gardens and a village at dawn |

**The light follows the learner.** Everything beyond the current hadith is covered by night. Each finished hadith brings the light further down.

The owner has approved the prototype and the artwork. **Do not redraw or restyle the art.**

## Before you start
Merge the open mobile interface branches first (`feat/mobile-ui-shell`, `-path`, `-settings`, `-splash`). Then branch from `main`: `feat/path-world`. One pull request.

## Files you are given
| File | Use |
| --- | --- |
| `public/path/volume-1-night.png` … `volume-4-village.png` | The scenery, 240 px wide, one image per volume (about 50 KB together) |
| `public/path/star-<state>-base.png`, `-face.png` | Pixel stars, 44 × 46: `learned`, `current`, `mastered` (with its crown), `locked`, `coming-soon`. The face sits on the base and moves alone when pressed |
| `public/path/star-halo.png` | Ring of the current star, 54 × 54 |
| `public/path/stone-lit.png`, `stone-dark.png` | Road stones, 10 × 7 |
| `public/path/night-edge.png` | 4 × 16 pattern for the edge between light and night |
| `docs/design/path-world/prototype/` | Working prototype. Serve the folder and press "Show" on «The path crosses a pixel world» |
| `docs/design/path-world/screens/` | Approved screens |
| `docs/design/path-world/source/` | The scripts that drew the art, and `layout.json`, the star positions it was drawn for |

**Every image is shown at exactly 2 CSS px per art pixel**, with `image-rendering: pixelated`. Never stretch one to fit the screen.

## 1. Layout (`src/logic/pathView.ts`)
The scenery is drawn around the stars, so the positions must match `layout.json`:
- `STAR_STEP_PX` 124 → **144** and `VOLUME_GAP_PX` 76 → **96**. Two-line titles no longer touch the next star.
- A volume title's `y` = the last star of the volume before it **+ 148**. Today it can overlap that star's title.
- Add a test that `layoutPath([10, 10, 10, 12])` equals `layout.json` (copy it to the test fixtures). If this test ever fails, the art must be drawn again with the scripts.

## 2. Scenery
- A layer behind the road, from 140 px above the road's top to 116 px below its end. It never takes taps and is hidden from screen readers.
- Image tops, measured from the road's top: −140, then each volume title's `y`. Each image is horizontally centred, 480 CSS px wide, and **repeats sideways** (it is seamless), so tablets and the wide layout are covered too.
- The sky header keeps its picture, but its lower part now fades to `#2f3763`, the top colour of volume 1. Give it a 16 px dithered lower edge in that colour using `night-edge.png` as a mask, flipped vertically.

## 3. Night
- A layer over the scenery and under the stones, stars and titles: `#0f122a` at 62%, with `night-edge.png` as its top edge (32 px high).
- It starts 100 px below the lowest star the learner has reached (learning, learned or mastered). Hidden when hadith 42 is learned.
- When a hadith is finished, it slides down to its new place in about 1.1 s, together with the existing road animation.
- The layer is more than 6,000 px tall. Don't keep it promoted to the GPU while idle (no permanent `will-change`), and check memory and scrolling on a cheap Android phone. If it stutters, render only the part near the screen.

## 4. Stars, stones and titles
- `StarIcon` uses the images instead of SVG: 88 × 92 px, face over base. Pressed: the face and the number move down 6 px. The number stays real text.
- **The halo is off-centre today,** because its SVG `transform` attribute is combined with a CSS `transform-origin`. The new halo image is centred on the star's face and pulses gently in size and opacity.
- The road becomes stones, 20 × 14 px, about every 25 px along the existing curves, on even pixels. None within 50 px of a star's centre. Put the placement in a tested pure function.
- Stones are gold up to the current star and dark after it. When a hadith is finished, the new stones light up one after another, about 110 ms apart, with a small hop.
- Titles sit on one rounded dark label (`#14172b` at 90%), at most 148 px wide, with `text-wrap: balance`. One label for both lines, never one per line: today the second line's background cuts the letters of the first.
- Volume titles use a slightly larger label with a thin gold outline.

## 5. Rules
- **Calm:** nothing new moves on its own. Only the current halo and the characters keep moving. No drifting clouds, no parallax, no twinkling.
- **Readable:** titles keep a contrast of at least 4.5:1 over every part of the scenery, and locked stars stay clearly different from learned ones without relying on colour alone (the accessible label already says the state).
- The scenery contains no people, no animals and no writing, and never illustrates a hadith. Keep it that way.
- With characters turned off, the scenery stays.
- Reduced motion: stones and night change at once, without animation.
- Everything works offline. No new dependency. No change to progress data or learning logic.

## Tests
- Layout equals `layout.json`.
- Stones: spacing, none too close to a star, none missing between two neighbouring stars, correct at widths 344, 390 and 640.
- Night position: new learner, middle of a volume, two hadiths in progress, everything learned.
- Star image chosen for every `PathNode` state.
- Existing tests still pass.

## Acceptance
1. At 390 × 844 the screens match `docs/design/path-world/screens/`.
2. Also checked at 360 × 640, 430 × 932 and 1280 × 800: no seams between volumes, no stretched or blurred pixels.
3. Finish a hadith with the dev day offset: stones light up, night moves down, the student walks, once only.
4. Scrolling the full path stays smooth on a cheap Android phone, or with 4× CPU throttling in Chrome. Report what you measured.
5. `npm run lint`, `npm test`, `npm run build`, the smoke test and the Android build pass.

## Deliverable
The pull request link, a short summary, the test count before and after, screenshots of the four volumes beside the approved ones, a short recording of a finished hadith, and any decision this prompt didn't cover. Update `docs/APP_CONTEXT.md` (path layout, art files, how to redraw them).
