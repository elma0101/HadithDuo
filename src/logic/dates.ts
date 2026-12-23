/**
 * Calendar-date helpers. "Today" is always the learner's LOCAL calendar date
 * (`YYYY-MM-DD`), never the UTC date: a learner in UTC+3 practising at 1 a.m.
 * must be counted on their own day.
 */

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** The device's local calendar date as `YYYY-MM-DD`. */
export function getLocalDateIso(date: Date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Day number of a `YYYY-MM-DD` calendar date (days since 1970-01-01), or null when the
 * string is not a real date. Computed with Date.UTC on the calendar fields, so it never
 * depends on the device time zone or daylight-saving transitions.
 */
export function isoDateToDayNumber(isoDate: string): number | null {
  const match = ISO_DATE_REGEX.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null; // e.g. 2026-02-30
  }
  return Math.round(utcMs / MS_PER_DAY);
}

/** Whole calendar days from `fromIso` to `toIso` (negative if `toIso` is earlier), or null if invalid. */
export function calendarDaysBetween(fromIso: string, toIso: string): number | null {
  const from = isoDateToDayNumber(fromIso);
  const to = isoDateToDayNumber(toIso);
  if (from === null || to === null) return null;
  return to - from;
}

/** The `YYYY-MM-DD` calendar date of a day number (inverse of `isoDateToDayNumber`). */
export function dayNumberToIso(dayNumber: number): string {
  const date = new Date(dayNumber * MS_PER_DAY);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** `isoDate` moved by `days` calendar days (null if the date is invalid). */
export function addDaysIso(isoDate: string, days: number): string | null {
  const dayNumber = isoDateToDayNumber(isoDate);
  return dayNumber === null ? null : dayNumberToIso(dayNumber + days);
}
