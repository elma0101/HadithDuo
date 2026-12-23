/**
 * Daily reminder schedule (Phase 4 §3): pure logic, tested before any native code.
 *
 * `buildReminderSchedule` returns the next 7 days of local notifications. The native layer
 * (PR B) cancels and re-creates the whole schedule from it whenever something changes, so
 * each day has a stable notification id and rescheduling never duplicates.
 */
import type { UserProgress } from './lessonEngine';
import { buildDailyFlashcardQueue } from './flashcardEngine';
import { getCurrentHadithId, getReviewHadithIds } from './hadithProgress';
import { getPathHadithIds, toArabicDigits, type SessionContext } from './manuscriptMap';
import { getHadith, getHadithCards } from '../content/registry';
import { getLocalDateIso, isoDateToDayNumber } from './dates';
import { getDisplayedStreak, getStreakTodayIso } from './streak';

export const REMINDER_DAYS = 7;
export const DEFAULT_REMINDER_TIME = '20:00';

export interface ReminderSettings {
  enabled: boolean;
  /** Local time, `HH:MM` (24 h). */
  time: string;
}

export interface DuePrediction {
  /** Reviews due on that day if the learner does not practise before then. */
  dueCount: number;
  /** New cards of the current hadith available that day. */
  newAvailable: boolean;
  currentHadithId: string | null;
}

export interface ReminderEntry {
  /** Stable per calendar day (the day number), so rescheduling replaces, never duplicates. */
  id: number;
  /** Local calendar date, `YYYY-MM-DD`. */
  dateIso: string;
  /** Local date and time the notification fires. */
  at: Date;
  title: string;
  body: string;
  dueCount: number;
}

/** Stored reminder settings, sanitized: off and 20:00 unless valid values were saved. */
export function sanitizeReminderSettings(value: unknown): ReminderSettings {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const time = typeof raw.time === 'string' && parseReminderTime(raw.time) !== null ? raw.time : DEFAULT_REMINDER_TIME;
  return { enabled: raw.enabled === true, time };
}

/** `HH:MM` → minutes after midnight, or null if invalid. */
export function parseReminderTime(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Schedule day (local day number + dev offset) of a local calendar date. */
function scheduleDayOf(progress: Pick<UserProgress, 'dayOffset'>, dateIso: string): number {
  return (isoDateToDayNumber(dateIso) ?? 0) + (Number.isFinite(progress.dayOffset) ? progress.dayOffset : 0);
}

/**
 * Reviews due on schedule day `dayNumber` if the learner does not practise before then,
 * and whether the current hadith still has new cards for that day.
 */
export function predictDueCount(progress: UserProgress, dayNumber: number, ctx: SessionContext = {}): DuePrediction {
  const contentOptions = ctx.contentOptions ?? {};
  const pathIds = getPathHadithIds(contentOptions);
  const currentHadithId = getCurrentHadithId(progress, pathIds);
  const summary = buildDailyFlashcardQueue({
    flashcardStates: progress.flashcardStates ?? {},
    today: dayNumber,
    newCardsIntroducedDay: progress.newCardsIntroducedDay ?? 0,
    newCardsIntroducedCount: progress.newCardsIntroducedCount ?? 0,
    dailyNewCards: progress.dailyNewCards,
    reviewHadithIds: getReviewHadithIds(progress, pathIds),
    currentHadithId,
    getCards: (hadithId) => getHadithCards(hadithId, contentOptions),
  });
  return { dueCount: summary.dueCount, newAvailable: summary.newCount > 0, currentHadithId };
}

// ---------------------------------------------------------------------------
// Arabic wording
// ---------------------------------------------------------------------------

/** «مراجعة واحدة», «مراجعتان», «٣ مراجعات», «١١ مراجعة». */
export function reviewsPhrase(count: number): string {
  if (count === 1) return 'مراجعة واحدة';
  if (count === 2) return 'مراجعتان';
  const n = toArabicDigits(count);
  return count <= 10 ? `${n} مراجعات` : `${n} مراجعة`;
}

/** «سلسلة ٣ أيام», «سلسلة ١١ يومًا». */
export function streakPhrase(days: number): string {
  const n = toArabicDigits(days);
  return days <= 10 ? `سلسلة ${n} أيام` : `سلسلة ${n} يومًا`;
}

const TITLES = ['وقت الحفظ', 'وِردك من الحديث', 'دقائق مع الحديث'];

function pick<T>(options: readonly T[], dayNumber: number): T {
  return options[((dayNumber % options.length) + options.length) % options.length];
}

export function reminderBody(params: {
  dayNumber: number;
  dueCount: number;
  newAvailable: boolean;
  hadithTitle: string | null;
  streakDays: number;
}): string | null {
  const { dayNumber, dueCount, newAvailable, hadithTitle, streakDays } = params;
  let body: string;
  if (dueCount > 0) {
    const reviews = reviewsPhrase(dueCount);
    body = pick(
      [
        `لديك ${reviews} اليوم — دقائق قليلة تحفظ ما تعلّمت`,
        `لديك ${reviews} اليوم — راجِعها ليثبت حفظك`,
        `${reviews} بانتظارك اليوم — دقائق قليلة تكفي`,
      ],
      dayNumber
    );
  } else if (newAvailable) {
    const title = hadithTitle ? `«${hadithTitle}»` : 'الحديث';
    body = pick([`مقطع جديد من ${title} بانتظارك`, `حان وقت مقطع جديد من ${title}`], dayNumber);
  } else {
    return null;
  }
  return streakDays >= 3 ? `${body} · ${streakPhrase(streakDays)}` : body;
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

/**
 * The next 7 days of reminders, in local time. Today is skipped if the learner already
 * practised today or the reminder time has passed; a day with nothing due and no new card
 * is skipped. Empty when reminders are off or the time is invalid.
 */
export function buildReminderSchedule(
  progress: UserProgress,
  settings: ReminderSettings,
  now: Date = new Date(),
  ctx: SessionContext = {}
): ReminderEntry[] {
  const minutes = parseReminderTime(settings.time);
  if (!settings.enabled || minutes === null) return [];

  const todayIso = getLocalDateIso(now);
  const practisedToday = progress.lastPracticedDate === getStreakTodayIso(progress, todayIso);
  const entries: ReminderEntry[] = [];

  for (let offset = 0; offset < REMINDER_DAYS; offset++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, Math.floor(minutes / 60), minutes % 60);
    const dateIso = getLocalDateIso(at);
    if (offset === 0 && (practisedToday || at.getTime() <= now.getTime())) continue;

    const dayNumber = isoDateToDayNumber(dateIso) as number;
    const prediction = predictDueCount(progress, scheduleDayOf(progress, dateIso), ctx);
    const streak = getDisplayedStreak(progress, dateIso);
    const hadithTitle = prediction.currentHadithId
      ? getHadith(prediction.currentHadithId, ctx.contentOptions ?? {})?.title ?? null
      : null;
    const body = reminderBody({
      dayNumber,
      dueCount: prediction.dueCount,
      newAvailable: prediction.newAvailable,
      hadithTitle,
      streakDays: streak.status === 'broken' ? 0 : streak.days,
    });
    if (!body) continue;
    entries.push({ id: dayNumber, dateIso, at, title: pick(TITLES, dayNumber), body, dueCount: prediction.dueCount });
  }
  return entries;
}
