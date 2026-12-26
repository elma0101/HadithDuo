/**
 * The weeks of the circle: Saturday 00:00 to Friday 24:00 UTC. Days are whole UTC days since
 * 1970-01-01 (a Thursday), so day 2 was the first Saturday.
 */
export const DAY_MS = 86_400_000;
const FIRST_SATURDAY = 2;

export const utcDay = (ms: number) => Math.floor(ms / DAY_MS);
export const weekOfDay = (day: number) => Math.floor((day - FIRST_SATURDAY) / 7);
export const firstDayOfWeek = (week: number) => week * 7 + FIRST_SATURDAY;
/** The first moment after the week. */
export const weekEndMs = (week: number) => firstDayOfWeek(week + 1) * DAY_MS;
