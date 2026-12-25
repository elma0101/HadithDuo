/** First launch, «متى نذكّرك؟»: the three ready times, the time in words and the sky behind it. */
import { toArabicDigits } from './manuscriptMap';
import { parseReminderTime, type ReminderSettings } from './reminders';

export const REMINDER_PRESETS = [
  { time: '07:00', name: 'صباحًا', icon: 'i-sunrise' },
  { time: '17:00', name: 'عصرًا', icon: 'i-sun' },
  { time: '20:00', name: 'مساءً', icon: 'i-moon' },
] as const;

/** What «وقت آخر» starts from. */
export const FIRST_OTHER_TIME = '21:30';

/** «٩:٣٠» on a 12-hour clock, without the part of the day. */
export function clockDigits(time: string): string {
  const minutes = parseReminderTime(time) ?? 0;
  const hour = Math.floor(minutes / 60) % 12 || 12;
  return `${toArabicDigits(hour)}:${[...String(minutes % 60).padStart(2, '0')].map((d) => toArabicDigits(Number(d))).join('')}`;
}

/** «٩:٣٠ مساءً». */
export function clockPhrase(time: string): string {
  return `${clockDigits(time)} ${(parseReminderTime(time) ?? 0) < 12 * 60 ? 'صباحًا' : 'مساءً'}`;
}

/** Sky position from 0 (night) to 1 (sunrise): the hour chosen; night without a reminder. */
export function reminderDawn({ enabled, time }: ReminderSettings): number {
  const hour = (parseReminderTime(time) ?? 0) / 60;
  if (!enabled) return 0;
  if (hour >= 4 && hour < 12) return 1;
  return hour >= 12 && hour < 19 ? 4 / 6 : 0;
}
