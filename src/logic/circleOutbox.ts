/**
 * What the phone keeps for the circle, once the learner has joined: the secret token and the
 * recalls not yet sent. Kept apart from the progress, so that a backup file never holds it.
 * Pure: `src/utils/circle.ts` stores and sends.
 */
import { readCircleProfile, type CircleProfile } from './circleNames';
import { lastPointsDayOf, type UserProgress } from './lessonEngine';
import type { Recall } from './points';

/** One finished recall, or the session of the day; `at` is on the phone's clock. */
export type CircleEvent =
  | { passage: string; rating: 'hard' | 'good' | 'easy'; forgotten: boolean; receipt?: string; at: number }
  | { session: true; at: number };

export interface CircleMember {
  token: string;
  profile: CircleProfile;
  waiting: CircleEvent[];
}

/** Older recalls are worth nothing to the server. Also the most that is kept without a network. */
const KEPT_MS = 56 * 86_400_000;
const MAX_WAITING = 2000;
/** Per request; the server takes at most 100. */
export const EVENTS_PER_REQUEST = 50;

const TOKEN = /^[\w-]{43}$/;

const isEvent = (e: unknown): e is CircleEvent => {
  if (!e || typeof e !== 'object') return false;
  const { at, session, passage, rating } = e as Record<string, unknown>;
  return Number.isFinite(at) && (session === true || (typeof passage === 'string' && ['hard', 'good', 'easy'].includes(rating as string)));
};

export function readCircleMember(text: string | null): CircleMember | null {
  try {
    const raw = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
    const profile = readCircleProfile(raw?.profile);
    if (!raw || !profile || typeof raw.token !== 'string' || !TOKEN.test(raw.token)) return null;
    return { token: raw.token, profile, waiting: Array.isArray(raw.waiting) ? raw.waiting.filter(isEvent) : [] };
  } catch {
    return null;
  }
}

export function keepEvents(member: CircleMember, events: readonly CircleEvent[], now: number): CircleMember {
  const waiting = [...member.waiting, ...events].filter((e) => now - e.at < KEPT_MS).slice(-MAX_WAITING);
  return { ...member, waiting };
}

/** Everything but the events just sent (others may have been added meanwhile). */
export function dropEvents(member: CircleMember, sent: readonly CircleEvent[]): CircleMember {
  return { ...member, waiting: member.waiting.filter((e) => !sent.includes(e)) };
}

export type RatedRecall = Recall & { cardId: string; receipt?: string };

/**
 * The recalls that gave points on the phone, between two states of the progress: repeats, extra
 * practice, forgotten passages and second recalls of a day are not among them.
 */
export function eventsBetween(before: UserProgress, after: UserProgress, recalls: readonly RatedRecall[], now: number): CircleEvent[] {
  const events: CircleEvent[] = [];
  for (const { cardId, rating, receipt, ...recall } of recalls) {
    const [was, is] = [before.flashcardStates[cardId], after.flashcardStates[cardId]];
    if (rating === 'again' || is?.lastPointsDay == null || is.lastPointsDay === was?.lastPointsDay) continue;
    const forgotten = recall.forgotten === true || (was?.lastRating === 'again' && was.lastRatedDay === is.lastPointsDay);
    events.push({ passage: cardId, rating, forgotten, ...(receipt ? { receipt } : {}), at: now });
  }
  const [was, is] = [before.pointsToday, after.pointsToday];
  if (is?.sessionDone && !(was?.sessionDone && was.day === is.day)) events.push({ session: true, at: now });
  return events;
}

/** For joining: how many days ago each known passage was last recalled. */
export function knownPassages(progress: UserProgress, today: number): { passage: string; daysAgo: number }[] {
  return Object.values(progress.flashcardStates).flatMap((card) => {
    const last = lastPointsDayOf(card);
    return last === null ? [] : [{ passage: card.cardId, daysAgo: Math.max(0, today - last) }];
  });
}
