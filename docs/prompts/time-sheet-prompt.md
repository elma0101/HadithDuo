# Task: The time sheet for the daily reminder

You are working on the سراج الحديث repo. Read `README.md` and `docs/APP_CONTEXT.md` first.

## Goal
Today, choosing the reminder time opens the phone's own clock. It is grey, it follows the phone's language (French on the owner's phone), and it does not belong to the app. Replace it with a sheet in the app's own look, always in Arabic.

This is one separate PR.

## How it fits with `typing-prompt.md`
The owner has already given you `typing-prompt.md`. Its PR A redraws the first launch, and there «وقت آخر» opens the phone's own time picker. **For the time picker, this prompt replaces that one.** Everything else in it stays.
- **If its PR A is not finished:** build it as written, but do not spend time on the look of the phone's picker or of `TimeInput`. Then do this task on top of it.
- **If its PR A is finished or merged:** do this task on top of it.
- **If it was never started:** do this task on `main`. Open the sheet from today's two `TimeInput` places. The first launch keeps its current layout.

Do not mix this with the typing challenge (PR B) or the clean-up (PR C).

## Files you are given
- `docs/design/time-sheet/prototype/`: open `index.html` through a local web server. It opens directly on the sheet. It is the reference for look, sizes and timing, in one sketch file. **Do not copy its structure.** The other screens in it belong to `typing-prompt.md`.
- `docs/design/time-sheet/screens/`: evening, morning, noon, and the reminder screen after saving.
- `public/ui/day-strip.png`: the sky of 24 hours. The other images in `public/ui/` are the same as in the typing kit. If they are already there, keep them.
- `docs/design/time-sheet/source/day-strip.py`: how the sky was drawn, for reference only.

1 art pixel = 2 CSS pixels, always `image-rendering: pixelated`. The keys are 9-slice: 3 px at the top and sides, 5 px at the bottom.

---

## The sheet
Build one component, for example `src/components/ui/TimeSheet.tsx`, inside the existing `BottomSheet`. From top to bottom:

1. **The sky window**, 80 px high with a gold line. `day-strip.png` is 24 CSS px per hour and drawn twice, so it can repeat. It slides until the chosen hour is in the middle, always by the shortest way, also past midnight. The sun (6:00 to 18:00) or the moon stands in the middle, higher or lower with the hour, behind the clouds (`splash-cloud-near.png`). This window is decorative and hidden from screen readers.
2. **One line:** «كل يوم، ٨:٠٠ مساءً», updated as the wheels turn.
3. **Two wheels**, the hour (1 to 12) on the left and the minutes on the right, as a time is read. Three rows of 48 px are visible. The middle row is lit paper with dark ink. The minutes go by 5. If the saved time has another minute, such as 20:07, add it to the wheel. Both wheels go round without an end.
4. **Two buttons** beside the wheels, «صباحًا» and «مساءً». The chosen one is lit paper. 12 with «صباحًا» is midnight, and 12 with «مساءً» is noon.
5. **«حفظ الوقت»**, the gold button, and **«إلغاء»** beside it.

### The words for the hour
| Hour | Word |
|---|---|
| 0 to 3 | ليلًا |
| 4 to 11 | صباحًا |
| 12 to 14 | ظهرًا |
| 15 to 17 | عصرًا |
| 18 to 23 | مساءً |

Write one tested helper that turns `20:30` into «٨:٣٠ مساءً». Use it in the sheet, on the first launch and in the settings.

### Behaviour
- The sheet opens on the current time. If the reminder was off, it opens on `DEFAULT_REMINDER_TIME`.
- Only «حفظ الوقت» changes the time. «إلغاء», a tap outside, a drag down, Escape and the Android back button change nothing.
- **Turning a wheel must not move the sheet.** `BottomSheet` starts a drag when its content is at the top and the finger goes down, which is exactly how a wheel is turned. Give it a way to ignore touches that start in the wheels, and check the other sheets still close with a drag.
- A tap on the number above or below also works, so nobody has to swipe.
- Each wheel is a `spinbutton` with a name («الساعة», «الدقيقة») and its value in words. The up and down arrows change it. Focus goes to the hour on opening and returns to the opener on closing.
- With reduced motion, the wheels, the sky and the sun jump to their place.
- A light vibration on each number, only if the app already uses vibration for this kind of control and the setting allows it. No new sound.

## Where it opens
- **First launch:** the row «وقت آخر» (`typing-prompt.md`). After saving, the row shows the time. If the time is one of the three ready choices (07:00, 17:00, 20:00), that choice is selected instead. In the old layout, it opens from the time button.
- **Settings:** the row «وقت التذكير» shows the time in Arabic and opens the sheet. The row is a `label` around an input today, so it becomes a button.
- Put `onboarding-reminder-time` and `reminder-time` on the buttons that open the sheet. Then remove `TimeInput`. No `<input type="time">` stays in the app.

## Do not change
- The saved format, `HH:MM` on 24 hours, and everything in `logic/reminders.ts` about when a reminder comes.
- The moment the app asks for the notification permission.
- The other sheets. No new dependency, no red and no green.

## Checks
- `npm run lint`, `npm test`, `npm run build` and the Android debug build pass.
- New tests: the word for all 24 hours, 12 صباحًا saves `00:00`, 12 مساءً saves `12:00`, a saved `20:07` opens and saves unchanged, and «إلغاء» changes nothing.
- Check at 360 × 640 and 390 × 844, and on one wide screen, where the sheet is a centred dialog.
- On a phone: with the phone in French and on 24 hours, from the first launch and from the settings, with fast swipes in both directions, and one real reminder at the chosen time.
- Put screenshots beside the matching picture from `screens/`, update `docs/APP_CONTEXT.md`, and stop for the owner's review.
