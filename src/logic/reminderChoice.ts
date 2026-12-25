/** First launch, «متى نذكّرك؟»: the ready times, the time in words and the sky behind it. */
import { parseReminderTime, type ReminderSettings } from './reminders';
import { formatNumber } from './numbers';

export const REMINDER_PRESETS = [
  { time: '07:00', name: 'صباحًا', icon: 'i-sunrise' },
  { time: '17:00', name: 'عصرًا', icon: 'i-sun' },
  { time: '20:00', name: 'مساءً', icon: 'i-moon' },
] as const;

/** «9:30» on a 12-hour clock, without the part of the day. */
export function clockDigits(time: string): string {
  const minutes = parseReminderTime(time) ?? 0;
  const hour = Math.floor(minutes / 60) % 12 || 12;
  return `${formatNumber(hour)}:${[...String(minutes % 60).padStart(2, '0')].map((d) => formatNumber(Number(d))).join('')}`;
}

/** The word for an hour of the day, 0 to 23. */
export function hourWord(hour: number): string {
  if (hour < 4) return 'ليلًا';
  if (hour < 12) return 'صباحًا';
  if (hour < 15) return 'ظهرًا';
  return hour < 18 ? 'عصرًا' : 'مساءً';
}

/** `20:30` → «8:30 مساءً». */
export function clockPhrase(time: string): string {
  return `${clockDigits(time)} ${hourWord(Math.floor((parseReminderTime(time) ?? 0) / 60))}`;
}

/** Sky position from 0 (night) to 1 (sunrise): the hour chosen; night without a reminder. */
export function reminderDawn({ enabled, time }: ReminderSettings): number {
  const hour = (parseReminderTime(time) ?? 0) / 60;
  if (!enabled) return 0;
  if (hour >= 4 && hour < 12) return 1;
  return hour >= 12 && hour < 19 ? 4 / 6 : 0;
}
