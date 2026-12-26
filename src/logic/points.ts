/**
 * What a recall is worth (pure, no imports: the app and the server use the same file).
 *
 * Points reward memorization, not tapping: a passage gives points once a day at most, a precise
 * recall gives more, and so does a passage that held for a long time. Repeating, extra practice
 * and the typing challenge give none.
 */
export const NEW_PASSAGE_POINTS = 15;
export const REVIEW_POINTS = 10;
/** The session of the day finished, once a day. */
export const SESSION_POINTS = 20;

/** Under this score a recitation gives nothing. */
export const VOICE_MIN_SCORE = 60;
/** Precision, in percent, when the learner rates the recall without reciting to the app. */
export const SELF_PRECISION = { sure: 70, hard: 50, forgotten: 40 } as const;

/** Firmness, in percent, by days since the passage last gave points. The longest first. */
export const FIRMNESS: readonly { fromDays: number; percent: number }[] = [
  { fromDays: 30, percent: 150 },
  { fromDays: 14, percent: 140 },
  { fromDays: 7, percent: 130 },
  { fromDays: 3, percent: 115 },
  { fromDays: 0, percent: 100 },
];

/** After this many points in a day, the next ones count for a quarter. */
export const DAY_LIMIT = 150;
export const OVER_LIMIT_DIVISOR = 4;

export interface Recall {
  rating: 'again' | 'hard' | 'good' | 'easy';
  /** Score of the voice recitation (0–100); without one, the rating gives the precision. */
  voiceScore?: number;
  /** Forgotten first, then recalled later in the session. */
  forgotten?: boolean;
}

/** Precision of a recall, in percent (whole numbers keep the rounding exact). */
export function precisionPercent({ rating, voiceScore, forgotten }: Recall): number {
  if (rating === 'again') return 0;
  if (voiceScore !== undefined) {
    const score = Number.isFinite(voiceScore) ? Math.min(100, Math.round(voiceScore)) : 0;
    return score < VOICE_MIN_SCORE ? 0 : score;
  }
  if (forgotten) return SELF_PRECISION.forgotten;
  return rating === 'hard' ? SELF_PRECISION.hard : SELF_PRECISION.sure;
}

export function firmnessPercent(daysSinceLastPoints: number): number {
  return FIRMNESS.find((step) => daysSinceLastPoints >= step.fromDays)?.percent ?? 100;
}

/**
 * Points of one recalled passage on day `today`. `lastPointsDay` is the day it last gave points;
 * null when it never did, which makes this its first right recall.
 */
export function passagePoints(recall: Recall, today: number, lastPointsDay: number | null): number {
  if (lastPointsDay === today) return 0;
  const base = lastPointsDay === null ? NEW_PASSAGE_POINTS : REVIEW_POINTS;
  const firmness = lastPointsDay === null ? 100 : firmnessPercent(today - lastPointsDay);
  return Math.round((base * precisionPercent(recall) * firmness) / 10_000);
}

/** What a day counts for, once its limit is applied to everything earned that day. */
export function dayTotal(earned: number): number {
  return earned <= DAY_LIMIT ? earned : DAY_LIMIT + Math.round((earned - DAY_LIMIT) / OVER_LIMIT_DIVISOR);
}

/** Points of one day, before its limit. */
export interface DayPoints {
  day: number;
  earned: number;
  /** The points of the finished session were given. */
  sessionDone: boolean;
}

/** Adds points to a day; `added` is what they count for after the limit. */
export function addToDay(previous: DayPoints | null, today: number, points: number): { day: DayPoints; added: number } {
  const day = previous?.day === today ? previous : { day: today, earned: 0, sessionDone: false };
  const earned = day.earned + points;
  return { day: { ...day, earned }, added: dayTotal(earned) - dayTotal(day.earned) };
}

/** The session of the day is finished: its points, once a day. */
export function finishSessionOfDay(previous: DayPoints | null, today: number): { day: DayPoints; added: number } {
  if (previous?.day === today && previous.sessionDone) return { day: previous, added: 0 };
  const { day, added } = addToDay(previous, today, SESSION_POINTS);
  return { day: { ...day, sessionDone: true }, added };
}
