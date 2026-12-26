# Task: Sounds for the buttons

You are working on the سراج الحديث repo. Read `README.md` and `docs/APP_CONTEXT.md` first. This is one small, separate PR.

**Chosen set: wood and paper** (`public/sounds/ui/`). If the owner tells you he prefers the pixel set, use the files of `docs/design/sounds/pixel-set/` instead, with the same names. Ship only one set.

## Today
- On a phone, most buttons are silent: the path, the tabs, the hadith list, the sheets, the settings, back. Only the sessions and the first launch call `playSoundEffect('tap')`.
- On a computer, a sound plays when the mouse passes over a button (`hoverSoundListener.ts`), not when it is pressed.

## Files you are given
- `public/sounds/ui/`: 8 short WAV files, 90 KB in all. Their loudness is already balanced. Do not change it one by one.
- `docs/design/sounds/prototype/`: open `index.html` through a local web server and use the phone. It is the reference for which button plays what, in one sketch file. **Do not copy its structure.**
- `docs/design/sounds/source/make.py`: how the sounds were made, for reference only.

## Which button plays what

| Sound | File | Where |
|---|---|---|
| `main` | `main.wav` | `GoldButton` and `PixelGoldButton` |
| `tab` | `tab.wav` | The three tabs, only when the tab changes |
| `on`, `off` | `on.wav`, `off.wav` | `LanternSwitch`, by its new state |
| `open` | `open.wav` | A star of the path, a row that opens a sheet or a page, the settings button, the display button of the reader |
| `back` | `back.wav` | Back, close, cancel, and a sheet closed by a tap outside |
| `key` | `key.wav` | The letter keys of the typing challenge and the puzzle tiles. Each press changes the speed by up to 4%, so repeats sound natural. If the time wheels exist, one per number, at half volume |
| `tap` | `tap.wav` | Every other button |
| `none` | | See the silent cases below |

## How to build it
1. **Play the files with the existing `AudioContext`** of `src/utils/sound.ts`. Load and decode them once, after the first touch. If a file cannot be loaded, the button is silent and nothing else changes.
2. **One listener for the whole app**, not a call in each button. It listens to `click`, finds the closest `button` or `[role="button"]`, and reads `data-sound`. Without this attribute, the sound is `tap`. Set the attribute once inside the shared components (`GoldButton`, `PixelGoldButton`, `LanternSwitch`, `ListRow`, `PushPage`, `TabBar`, `BottomSheet`), then on the few buttons that are different.
   - `click` and not `pointerdown`, so that scrolling a list with a finger on a row makes no sound. Only `key` uses `pointerdown`.
   - Disabled buttons are silent.
   - The keyboard (Enter, Space) and screen readers also trigger `click`, so they work without extra code.
3. **Never two sounds for one press.** When the press itself plays `correct`, `wrong`, `match`, `complete` or `welcome`, only that one is heard. For example, let the listener wait until the event is finished, and skip its sound if another effect has just started. Then remove the `playSoundEffect('tap')` calls that only accompany a button.
4. **At most one sound of the same kind every 40 ms.**
5. **Remove the hover sounds** (`hoverSoundListener.ts`, `hoverClassifier.ts`, `data-hover-sound`). With the new sounds, each button would be heard twice on a computer.
6. The vibrations stay as they are.

## When it must be silent
- **While a hadith is being read** (`isVoiceActive`), whatever is pressed.
- **The buttons that start or stop a reading**, so that nothing covers the first or last word: the reader, the passages, the listen step, the voice choice in the settings.
- **The microphone:** from the press on «سمّع بصوتك» until the recording has ended, including stop, cancel and record again. The microphone would pick it up. Use the same signal as `setHapticsSuppressed`.
- **When «المؤثرات الصوتية» is off.** Turning it on plays `on` once. Turning it off plays `off` once, then nothing.
- **When the phone is on silent or vibrate.** On Android, sounds from a web page follow the media volume and not the silent mode, so the buttons would be heard in a mosque or in class. Read `AudioManager.getRingerMode()` in a very small local Capacitor plugin, without a new package or permission, when the app starts and each time it comes back to the front. If the mode is not normal, all effects are silent, also `correct` and `complete`. The hadith audio is not affected: the learner asks for it. On iPhone, only check that the silent switch does the same.

## Do not change
- The sounds `correct`, `wrong`, `match`, `complete` and `welcome`, the dawn ambience, and the hadith audio.
- The setting itself: one switch for all effects, with the same saved field.
- No new dependency.

## Checks
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass. The files are in the Android app and work in airplane mode.
- New tests for the rule that chooses the sound: each kind, a disabled button, the setting off, a hadith playing, a recording, silent mode, and a press that already played `correct`.
- On a phone, with a real speaker and with headphones:
  - the sound comes at once, with no delay, also on the first press;
  - the buttons are clearly quieter than the reading voice at the same volume. If not, change one common volume for all the files;
  - music from another app does not stop or pause when a button is pressed;
  - a recitation recorded right after a press contains no button sound;
  - silent mode, then normal mode again, without closing the app;
  - back from the background, the first press is heard.
- Update `docs/APP_CONTEXT.md` (it says «No new sounds» today), and stop for the owner's review.
