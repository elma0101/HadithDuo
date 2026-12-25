/**
 * The time sheet while it is open: a 12-hour clock and the place of the sky behind it.
 * Nothing here is saved; `draftTime` gives the `HH:MM` that «حفظ الوقت» saves.
 */
import { parseReminderTime } from './reminders';

export interface TimeDraft {
  /** 1 to 12. */
  hour: number;
  minute: number;
  evening: boolean;
  /** Hours the sky has turned, not cut at midnight, so it always slides the shortest way. */
  sky: number;
}

export const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Every 5 minutes, and the saved minute when it is another one. */
export function minuteChoices(saved: number): number[] {
  const fives = Array.from({ length: 12 }, (_, i) => i * 5);
  return [...new Set([...fives, saved])].sort((a, b) => a - b);
}

export function openDraft(time: string): TimeDraft {
  const minutes = parseReminderTime(time) ?? 0;
  const hour = Math.floor(minutes / 60);
  return { hour: hour % 12 || 12, minute: minutes % 60, evening: hour >= 12, sky: minutes / 60 };
}

const hour24 = (draft: Pick<TimeDraft, 'hour' | 'evening'>) => (draft.hour % 12) + (draft.evening ? 12 : 0);

export function changeDraft(draft: TimeDraft, change: Partial<Pick<TimeDraft, 'hour' | 'minute' | 'evening'>>): TimeDraft {
  const next = { ...draft, ...change };
  const turn = hour24(next) + next.minute / 60 - draft.sky;
  return { ...next, sky: draft.sky + turn - 24 * Math.round(turn / 24) };
}

/** `HH:MM` on 24 hours. */
export function draftTime(draft: TimeDraft): string {
  return `${String(hour24(draft)).padStart(2, '0')}:${String(draft.minute).padStart(2, '0')}`;
}

/** The sun from 6:00 to 18:00, else the moon; `rise` goes 0 → 1 → 0 while it crosses the sky. */
export function skyLight(draft: TimeDraft): { sun: boolean; rise: number } {
  const hour = hour24(draft) + draft.minute / 60;
  const sun = hour >= 6 && hour < 18;
  return { sun, rise: Math.sin((((hour + (sun ? 18 : 6)) % 24) / 12) * Math.PI) };
}
