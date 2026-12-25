# Task: The app's logo, the lantern

You are working on the HadithDuo repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
The app still has a placeholder icon (the word «حديث» in a ring). Replace it everywhere with the logo the owner chose: the smiling lantern (السراج). **The drawing is approved. Do not redraw, recolour, smooth or crop it.** This is one small PR.

Look at `docs/design/logo/overview.png` first: it shows every version.

## Where to start
Branch from `main` once `feat/path-world` is merged. If it is not merged yet, branch from `feat/path-world`, because it also changes `index.html`. Name the branch `feat/logo`.

## Files in the kit
The kit follows the repo's folders. Copy it over the repo root.

| Files | What they are |
| --- | --- |
| `scripts/app-icons.py` | Draws the lantern and makes every icon below. It needs only Pillow and reads no other picture. |
| `resources/icon.png` | The main icon, 1024 px |
| `android/…/mipmap-*/` | The launcher icon: background, foreground and **monochrome** layers, plus the plain pictures |
| `android/…/mipmap-anydpi-v26/*.xml` | The adaptive icon, now with the monochrome layer and **without** the 16.7% inset (the new layers already fill 108 dp) |
| `android/…/drawable-*/ic_stat_hadithduo.png` | The notification icon: a simpler lantern drawn for 24 px. It keeps the same name, so no code changes |
| `ios/…/AppIcon.appiconset/` | Normal, dark and tinted icons, and `Contents.json` |
| `public/icons/` | `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`, `og-image.png` |
| `store/` | Google Play icon (512 px) and banner (1024 × 500), uploaded by hand by the owner |
| `docs/design/logo/` | The overview, and the letter ن, a second idea the owner also liked. It is **not used** in the app |

## Two traps
1. **Do not run `capacitor-assets generate`.** It would overwrite the launch pictures made by `scripts/splash-images.py` and put the inset back.
2. **Delete `scripts/notification-icon.py`.** It cuts the word «حديث» out of `resources/icon.png`, so with the new icon it would produce garbage. `scripts/app-icons.py` replaces it.

## Steps
1. Copy the files. Run `python3 scripts/app-icons.py` and check that `git status` shows no difference from the kit. If your Pillow version changes a few reduced sizes, keep the kit's files.
2. **`index.html`:** replace the inline SVG `<link rel="icon">` with:
   ```html
   <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
   <link rel="icon" type="image/png" sizes="16x16" href="/icons/favicon-16.png" />
   <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
   ```
   Add `og:image` and `twitter:image` only if the web app has a public address, because sharing previews need the full `https://…/icons/og-image.png`. If there is none, say so in the PR.
3. **Android 12+ launch screen:** in `styles.xml`, add to `AppTheme.NoActionBarLaunch`:
   ```xml
   <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>
   ```
   The lantern then appears directly on the navy background, without a purple disc, just before the cloud picture. Change nothing else about the launch.
4. **Clean up:** delete `scripts/notification-icon.py`. Delete the template files `drawable/ic_launcher_background.xml`, `drawable-v24/ic_launcher_foreground.xml` and `values/ic_launcher_background.xml` if nothing refers to them. Correct the comment above `smallIcon` in `capacitor.config.ts`.
5. **Docs:** in `docs/RELEASE.md` §0, replace the "Replace the placeholder art" step and its command with `python3 scripts/app-icons.py` (icons) and `python3 scripts/splash-images.py` (launch pictures), and add the warning about `capacitor-assets`. In §5, point to `store/` for the Play icon and banner. In `docs/APP_CONTEXT.md`, add a short "Logo" section.

## Rules
- Same name everywhere: do not change `APP_ID`, `APP_NAME` or any text of the app.
- The logo never appears beside hadith text inside the app. This task changes the icons only, not the lantern character.
- No new dependency.

## Check before the PR
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass.
- On an Android device or emulator: the launcher icon in round and rounded-square shapes, the themed icon (Android 13+, wallpaper colours on), a cold start on Android 12+, and a test reminder that shows the lantern in the status bar.
- In a browser: the tab icon. Browsers keep the old one, so use a private window.
- On iPhone, if a Mac is available: the normal, dark and tinted icons. If not, say in the PR that this was not checked.
- Put screenshots of these in the PR and stop for the owner's review.
