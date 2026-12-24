/**
 * The path home screen and تقدّمي (mobile UI §4–§5). Pure functions: what the screens show
 * is derived from progress; nothing new is stored.
 */
import type { UserProgress } from './lessonEngine';
import type { PathNode } from './manuscriptMap';
import { toArabicDigits } from './manuscriptMap';
import { addDaysIso, calendarDaysBetween } from './dates';
import { getStreakTodayIso } from './streak';
import { hadithRowStatus, type HadithRowStatus } from './hadithList';
import type { HadithRequirement } from './hadithProgress';

// ---------------------------------------------------------------------------
// Stars
// ---------------------------------------------------------------------------

/**
 * A star's look. Only the current hadith is `current` (halo and student); other hadiths
 * still in progress (learners from older versions) are `learning`: the current look, no halo.
 */
export type StarState = HadithRowStatus;
export const starState = (node: Pick<PathNode, 'state' | 'isCurrent'>): StarState => hadithRowStatus(node);

/** The theme of a volume title: «المجلد الأول · أصول الدين والعبادات» → «أصول الدين والعبادات». */
export function volumeTheme(title: string): string {
  const parts = title.split('·');
  return (parts[parts.length - 1] ?? title).trim();
}

// ---------------------------------------------------------------------------
// The gold button
// ---------------------------------------------------------------------------

export interface SessionButtonText {
  label: string;
  /** Today's real content, e.g. «٣ جديدة · ٥ مراجعات» (null for extra practice). */
  detail: string | null;
  extraPractice: boolean;
}

/** Arabic counted noun: 3–10 take the plural, other numbers the singular. */
/** «مراجعة واحدة», «مراجعتان», «٥ مراجعات», «١٢ مراجعة». */
function reviews(n: number): string {
  if (n === 1) return 'مراجعة واحدة';
  if (n === 2) return 'مراجعتان';
  return `${toArabicDigits(n)} ${n <= 10 ? 'مراجعات' : 'مراجعة'}`;
}

/** «جديدة واحدة», «جديدتان», «٣ جديدة». */
function newCards(n: number): string {
  if (n === 1) return 'جديدة واحدة';
  if (n === 2) return 'جديدتان';
  return `${toArabicDigits(n)} جديدة`;
}

export function sessionButtonText(summary: { newCount: number; dueCount: number }): SessionButtonText {
  const parts: string[] = [];
  if (summary.newCount > 0) parts.push(newCards(summary.newCount));
  if (summary.dueCount > 0) parts.push(reviews(summary.dueCount));
  if (parts.length === 0) return { label: 'مراجعة إضافية سريعة', detail: null, extraPractice: true };
  // Arabic comma, not «·»: next to an Arabic digit a middle dot reads as a zero («٢٠»).
  return { label: 'ابدأ جلسة اليوم', detail: parts.join('، '), extraPractice: false };
}

// ---------------------------------------------------------------------------
// Finishing a hadith
// ---------------------------------------------------------------------------

export interface HadithMilestone {
  kind: 'learned' | 'mastered';
  hadithId: string;
  /** The new current hadith the road leads to (null after #42 or when it isn't available yet). */
  nextHadithId: string | null;
}

/**
 * Compares the hadith states before and after a session or Chain Boss. A hadith that became
 * `learned` wins over a mastered badge; with several, the first in Nawawi order.
 */
export function detectHadithMilestone(
  before: Pick<UserProgress, 'hadithStates'>,
  after: Pick<UserProgress, 'hadithStates'>,
  nodesAfter: readonly Pick<PathNode, 'hadith' | 'isCurrent' | 'state'>[]
): HadithMilestone | null {
  const ordered = [...nodesAfter].sort((a, b) => a.hadith.order - b.hadith.order);
  const was = (id: string) => before.hadithStates?.[id];
  const now = (id: string) => after.hadithStates?.[id];
  const learned = ordered.find((n) => now(n.hadith.id)?.status === 'learned' && was(n.hadith.id)?.status !== 'learned');
  if (learned) {
    const next = ordered.find((n) => n.isCurrent && n.state === 'learning' && n.hadith.order > learned.hadith.order);
    return { kind: 'learned', hadithId: learned.hadith.id, nextHadithId: next?.hadith.id ?? null };
  }
  const mastered = ordered.find((n) => now(n.hadith.id)?.masteredAt && !was(n.hadith.id)?.masteredAt);
  return mastered ? { kind: 'mastered', hadithId: mastered.hadith.id, nextHadithId: null } : null;
}

// ---------------------------------------------------------------------------
// The last 7 days (تقدّمي)
// ---------------------------------------------------------------------------

export type WeekSquare = 'practised' | 'protected' | 'empty';

export interface WeekDay {
  iso: string;
  /** Weekday initial: س ح ن ث ر خ ج (Saturday … Friday). */
  initial: string;
  square: WeekSquare;
}

const WEEKDAY_INITIALS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س']; // Sunday = 0

function weekdayInitial(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return WEEKDAY_INITIALS[d.getUTCDay()] ?? '';
}

/**
 * The last 7 days ending today. Progress stores no history, so the squares are derived:
 * the stored streak ended on `lastPracticedDate` and every day of it was practised, except
 * the day a protection day covered (`streakFreezeUsedFor`). Anything else is left empty.
 */
export function streakWeek(
  progress: Pick<UserProgress, 'streakDays' | 'lastPracticedDate' | 'streakFreezeUsedFor' | 'dayOffset'>,
  todayIso: string
): WeekDay[] {
  const today = getStreakTodayIso(progress, todayIso);
  const days: WeekDay[] = [];
  for (let back = 6; back >= 0; back--) {
    const iso = addDaysIso(today, -back) ?? today;
    days.push({ iso, initial: weekdayInitial(iso), square: 'empty' });
  }
  const last = progress.lastPracticedDate;
  if (!last || !(progress.streakDays > 0)) return days;
  const sinceLast = calendarDaysBetween(last, today);
  if (sinceLast === null || sinceLast < 0) return days;

  const byIso = new Map(days.map((d) => [d.iso, d]));
  const oldest = days[0].iso;
  let remaining = progress.streakDays;
  let day: string | null = last;
  while (day && remaining > 0) {
    const square = byIso.get(day);
    if (day === progress.streakFreezeUsedFor) {
      if (square) square.square = 'protected';
    } else {
      if (square) square.square = 'practised';
      remaining--;
    }
    if ((calendarDaysBetween(oldest, day) ?? 0) <= 0) break; // reached the window's first day
    day = addDaysIso(day, -1);
  }
  return days;
}

// ---------------------------------------------------------------------------
// Path layout
// ---------------------------------------------------------------------------

/** Horizontal star positions (% of the width), repeated along the road (from the prototype). */
export const STAR_X = [50, 73, 62, 32, 24, 46, 73, 66, 36, 50] as const;
export const STAR_STEP_PX = 124;
export const FIRST_STAR_Y = 70;
export const VOLUME_GAP_PX = 76;

export interface PathLayout {
  stars: { x: number; y: number }[];
  volumes: { y: number }[];
  height: number;
}

/** Star centres and volume title positions for volumes of the given sizes. */
export function layoutPath(volumeSizes: readonly number[]): PathLayout {
  const stars: PathLayout['stars'] = [];
  const volumes: PathLayout['volumes'] = [];
  let y = FIRST_STAR_Y;
  volumeSizes.forEach((size, v) => {
    if (v > 0) {
      volumes.push({ y: y - STAR_STEP_PX / 2 + VOLUME_GAP_PX / 2 - 12 });
      y += VOLUME_GAP_PX;
    } else {
      volumes.push({ y: -1 });
    }
    for (let i = 0; i < size; i++) {
      stars.push({ x: STAR_X[stars.length % STAR_X.length], y });
      y += STAR_STEP_PX;
    }
  });
  return { stars, volumes, height: y - STAR_STEP_PX + 110 };
}

/** The student sits beside the current star, on the side away from the road's turn. */
export function studentX(starX: number): number {
  return starX > 50 ? starX - 29 : starX + 29;
}

// ---------------------------------------------------------------------------
// Hadith sheet
// ---------------------------------------------------------------------------

/** What a hadith in progress still needs before the next one opens (wording from the old focus card). */
export function hadithRequirementLine(
  requirement: Pick<HadithRequirement, 'missing' | 'unseenCardCount' | 'hasChainBoss' | 'reviewsRemaining'> | null
): string | null {
  if (!requirement || requirement.missing === null) return null;
  if (requirement.missing === 'new_cards') {
    return `للانتقال إلى الحديث التالي: تعرّف على ${toArabicDigits(requirement.unseenCardCount)} من المقاطع الجديدة${
      requirement.hasChainBoss ? ' ثم التسميع المتصل' : ''
    }.`;
  }
  if (requirement.missing === 'chain_boss') return 'للانتقال إلى الحديث التالي: أتمّ التسميع المتصل للحديث كاملًا.';
  return `للانتقال إلى الحديث التالي: راجع ${toArabicDigits(requirement.reviewsRemaining)} من المقاطع بنجاح بالمفاتيح أو غيبًا.`;
}

/** Accuracy, retention and mastery as one line. */
export function metricsLine(m: { accuracyPct: number; retentionPct: number; masteryPct: number }): string {
  return `الدقة ${toArabicDigits(m.accuracyPct)}٪ · الرسوخ ${toArabicDigits(m.retentionPct)}٪ · الإتقان ${toArabicDigits(m.masteryPct)}٪`;
}
