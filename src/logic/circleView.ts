/** The circle on the screen (pure): its words, the time left, the climb, and what the phone remembers. */
import type { CircleRow, Everyone, MyCircle } from './circleTypes';
import { readCircleProfile } from './circleNames';
import { countedNoun, dayNoun, nounAfter, pointsNoun } from './countedNouns';
import { formatNumber } from './numbers';

/** `offline`: no answer. `unavailable`: the server has no circle now. `gone`: erased on the server. */
export type CircleProblem = 'offline' | 'unavailable' | 'gone' | 'busy' | 'too_soon' | 'name_taken' | 'invalid';

export const CIRCLE_PROBLEM_TEXT: Record<CircleProblem, string> = {
  offline: 'لا اتصال الآن.',
  unavailable: 'الحلقة غير متاحة الآن.',
  invalid: 'الحلقة غير متاحة الآن.',
  gone: 'لم تعد في الحلقة.',
  busy: 'طلبات كثيرة الآن. انتظر قليلًا.',
  too_soon: 'غيّرتَ اسمك هذا الأسبوع. يمكنك تغييره بعد يوم السبت.',
  name_taken: 'هذا الاسم مأخوذ في حلقتك. اختر اسمًا آخر.',
};

export const circlePointsPhrase = (n: number) =>
  countedNoun(n, { one: 'نقطة واحدة', two: 'نقطتان', few: 'نقاط', many: 'نقطة' });

const HOUR = 3_600_000;

/** «بقي 3 أيام», then hours on the last day. */
export function timeLeftText(ms: number): string {
  const days = Math.floor(ms / (24 * HOUR));
  if (days >= 3) return `بقي ${formatNumber(days)} ${dayNoun(days)}`;
  if (days === 2) return 'بقي يومان';
  if (days === 1) return 'بقي يوم واحد';
  const hours = Math.floor(ms / HOUR);
  if (hours >= 3) return `بقيت ${formatNumber(hours)} ${nounAfter(hours, { few: 'ساعات', many: 'ساعة' })}`;
  if (hours === 2) return 'بقيت ساعتان';
  return hours === 1 ? 'بقيت ساعة واحدة' : 'بقي أقل من ساعة';
}

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const two = (n: number) => String(n).padStart(2, '0');
const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

/** When the week ends, in the learner's own time (it ends everywhere at the same moment). */
export function weekEndLine(endsAt: number): string {
  const end = new Date(endsAt);
  return `تنتهي الحلقة يوم ${WEEKDAYS[end.getDay()]} الساعة ${clock(end)} بتوقيتك، ثم تبدأ أخرى.`;
}

/** The age of the last ranking received, when a new one can't be. */
export function lastKnownText(at: number, now: number): string {
  const [then, today] = [new Date(at), new Date(now)];
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(today) - midnight(then)) / (24 * HOUR));
  if (days === 0) return `هذا ترتيب الساعة ${clock(then)}`;
  if (days === 1) return `هذا ترتيب أمس الساعة ${clock(then)}`;
  return days > 1 && days < 7 ? `هذا ترتيب يوم ${WEEKDAYS[then.getDay()]}` : 'هذا آخر ترتيب وصل';
}

/** The same circle with the learner's points of the last visit: where the climb starts. */
export function beforeClimb(rows: readonly CircleRow[], oldPoints: number): CircleRow[] {
  const me = rows.find((r) => r.me);
  if (!me) return [...rows];
  const others = rows.filter((r) => !r.me);
  const above = others.filter((r) => r.place < me.place || r.points >= oldPoints).length;
  const old = { ...me, points: oldPoints };
  return [...others.slice(0, above), old, ...others.slice(above)].map((r, i) => ({ ...r, place: i + 1 }));
}

/** The end of the week. The place is large in the first half; otherwise the points are. */
export function weekResult(previous: NonNullable<MyCircle['previous']>, week: number) {
  const { place, size, points, best } = previous;
  const placeFirst = size > 1 && place <= Math.ceil(size / 2);
  const of = `من ${formatNumber(size)}`;
  const gathered = countedNoun(points, { one: 'نقطة واحدة', two: 'نقطتين', few: 'نقاط', many: 'نقطة' });
  const lines = placeFirst
    ? [`جمعتَ ${gathered}${best ? '، وهو أفضل أسابيعك' : ''}.`]
    : [...(best ? ['هذا أفضل أسابيعك.'] : []), ...(size > 1 ? [`كنتَ في المركز ${formatNumber(place)} ${of}.`] : [])];
  return {
    title: previous.week === week - 1 ? 'انتهت حلقة الأسبوع الماضي' : 'نتيجة آخر حلقة لك',
    big: formatNumber(placeFirst ? place : points),
    small: placeFirst ? of : pointsNoun(points),
    lines: [...lines, 'حلقة جديدة بدأت، والجميع من الصفر.'],
  };
}

/** What the phone remembers of the circle, apart from the progress. Times are on the phone's clock. */
export interface CircleMemory {
  mine?: { data: MyCircle; at: number };
  everyone?: { data: Everyone; at: number };
  /** The learner's points the last time the ranking was on screen. */
  seen?: { week: number; points: number };
  /** The last week whose result was shown. */
  resultSeen?: number;
}

const areRows = (rows: unknown): boolean =>
  Array.isArray(rows) && rows.every((r) => readCircleProfile(r) && Number.isFinite(r.place) && Number.isFinite(r.points));

/** A damaged part is forgotten; the next answer of the server replaces it. */
export function readCircleMemory(text: string | null): CircleMemory {
  try {
    const raw = (JSON.parse(text ?? '{}') ?? {}) as CircleMemory;
    const isKept = (kept?: { data: { now: number; endsAt: number }; at: number }) =>
      Boolean(kept?.data) && [kept!.at, kept!.data.now, kept!.data.endsAt].every(Number.isFinite);
    const memory: CircleMemory = {};
    if (isKept(raw.mine) && areRows(raw.mine!.data.rows) && raw.mine!.data.points && readCircleProfile(raw.mine!.data.me)) memory.mine = raw.mine;
    if (isKept(raw.everyone) && areRows(raw.everyone!.data.top) && areRows(raw.everyone!.data.around)) memory.everyone = raw.everyone;
    if (Number.isFinite(raw.seen?.week) && Number.isFinite(raw.seen?.points)) memory.seen = raw.seen;
    if (Number.isFinite(raw.resultSeen)) memory.resultSeen = raw.resultSeen;
    return memory;
  } catch {
    return {};
  }
}
