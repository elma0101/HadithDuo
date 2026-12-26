/** The rules of the circle, on top of any store. The server's clock decides, never the phone's. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { freeCircleName, type CircleProfile } from '../src/logic/circleNames.ts';
import { DAY_MS, firstDayOfWeek, utcDay, weekEndMs, weekOfDay } from '../src/logic/circleWeek.ts';
import { addToDay, dayTotal, passagePoints, precisionPercent, SESSION_POINTS, type DayPoints, type Recall } from '../src/logic/points.ts';
import type { Band, CircleOps, CircleStore, DayOfLearner, Learner, PointsEvent } from './circleStore.ts';
import type { ReceiptSigner } from './receipts.ts';

export const CIRCLE_SIZE = 30;
/** Under this many learners, circles are simply filled, whatever the level. */
export const LEVELS_FROM = 90;
export const MAX_EVENT_AGE_MS = 3 * DAY_MS;
export const KEPT_WEEKS = 8;
const KEPT_DAYS = KEPT_WEEKS * 7;
const INACTIVE_DAYS = 365;
const TOP = 50;

/** What a phone may send: never a number of points. */
export interface SentRecall {
  passage: string;
  rating: 'hard' | 'good' | 'easy';
  forgotten: boolean;
  receipt?: string;
  /** Time since it happened, by the phone's own clock: a wrong clock does not matter. */
  agoMs: number;
}
export interface SentSession {
  session: true;
  agoMs: number;
}
export type SentEvent = SentRecall | SentSession;
export interface KnownPassage {
  passage: string;
  daysAgo: number;
}

export type CircleErrorCode = 'unknown_learner' | 'too_soon' | 'name_taken';
export class CircleError extends Error {
  readonly code: CircleErrorCode;
  constructor(code: CircleErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface RankedLearner extends CircleProfile {
  learnerId: string;
  place: number;
  points: number;
}

/** Points first, then the better average precision, then who reached them first. */
export function rankLearners(days: readonly DayOfLearner[]): RankedLearner[] {
  const totals = new Map<string, DayOfLearner>();
  for (const d of days) {
    const t = totals.get(d.learnerId);
    totals.set(d.learnerId, {
      ...d,
      points: (t?.points ?? 0) + dayTotal(d.points),
      precisionSum: (t?.precisionSum ?? 0) + d.precisionSum,
      recalls: (t?.recalls ?? 0) + d.recalls,
      lastAt: Math.max(t?.lastAt ?? 0, d.lastAt),
    });
  }
  const precision = (t: DayOfLearner) => (t.recalls === 0 ? 0 : t.precisionSum / t.recalls);
  return [...totals.values()]
    .filter((t) => t.points > 0)
    .sort((a, b) => b.points - a.points || precision(b) - precision(a) || a.lastAt - b.lastAt || (a.learnerId < b.learnerId ? -1 : 1))
    .map(({ learnerId, noun, adjective, emblem, points }, i) => ({ learnerId, noun, adjective, emblem, points, place: i + 1 }));
}

export function bandOf(previousPoints: number | null): Exclude<Band, null> {
  if (previousPoints === null) return 0;
  return previousPoints < 300 ? 1 : previousPoints <= 700 ? 2 : 3;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** The week's points in three parts that add up to the total, limit of each day included. */
function partsOfWeek(events: readonly PointsEvent[], week: number) {
  const parts = { new: 0, review: 0, session: 0 };
  const days = new Map<number, DayPoints>();
  for (const e of [...events].sort((a, b) => a.receivedAt - b.receivedAt)) {
    if (e.kind === 'known' || weekOfDay(e.day) !== week) continue;
    const { day, added } = addToDay(days.get(e.day) ?? null, e.day, e.points);
    days.set(e.day, day);
    parts[e.kind] += added;
  }
  return { ...parts, total: parts.new + parts.review + parts.session };
}

export type CircleService = ReturnType<typeof createCircleService>;

export function createCircleService({
  store,
  receipts,
  cardsOf,
  now = Date.now,
}: {
  store: CircleStore;
  receipts: ReceiptSigner | null;
  /** The passages of a card or a chain link; none when it does not exist. */
  cardsOf: (targetType: 'card' | 'chainLink', id: string) => readonly string[];
  now?: () => number;
}) {
  const exists = (passage: string) => cardsOf('card', passage).length > 0;

  async function learnerOf(ops: CircleOps, token: string): Promise<Learner> {
    const learner = await ops.learnerByToken(hashToken(token));
    if (!learner) throw new CircleError('unknown_learner');
    return learner;
  }

  /** One request at a time per learner, on fresh data. */
  function alone<T>(token: string, run: (ops: CircleOps, learner: Learner) => Promise<T>): Promise<T> {
    return store.transaction(async (ops) => {
      await ops.lock(`learner:${hashToken(token)}`);
      return run(ops, await learnerOf(ops, token));
    });
  }

  /** With the first points of the week. Must run inside a transaction. */
  async function enterCircle(ops: CircleOps, learner: Learner, week: number): Promise<void> {
    if ((await ops.circlesOf(learner.id)).some((c) => c.week === week)) return;
    await ops.lock(`week:${week}`);
    const previous = (await ops.circlesOf(learner.id)).some((c) => c.week === week - 1);
    const level = bandOf(previous ? partsOfWeek(await ops.eventsOf(learner.id), week - 1).total : null);
    const band = (await ops.activeLearners(week, week - 1)) < LEVELS_FROM ? null : level;

    const circles = await ops.circles(week);
    const open = circles.filter((c) => c.size < CIRCLE_SIZE);
    // The same level, else a circle begun when levels did not count, else a new one.
    const chosen = band === null ? open[0] : open.find((c) => c.band === band) ?? open.find((c) => c.band === null);
    const circle = chosen?.circle ?? Math.max(0, ...circles.map((c) => c.circle)) + 1;

    // Two learners of one circle never share a name: the later one gets another adjective.
    const name = freeCircleName(learner, chosen ? await ops.membersOf(week, circle) : []);
    await ops.updateLearner(learner.id, name);
    await ops.addMember(week, learner.id, circle, chosen ? chosen.band : band);
  }

  return {
    async join(profile: CircleProfile, known: readonly KnownPassage[]): Promise<{ id: string; token: string }> {
      const today = utcDay(now());
      const token = randomBytes(32).toString('base64url');
      const id = randomUUID();
      const days = new Map<string, number>();
      for (const { passage, daysAgo } of known) {
        // Older than what is kept: worth the same as a new passage (10 × 1.5 = 15).
        if (daysAgo < KEPT_DAYS && exists(passage)) days.set(passage, today - daysAgo);
      }
      await store.transaction(async (ops) => {
        await ops.addLearner({ id, tokenHash: hashToken(token), ...profile, renamedWeek: null, activeDay: today });
        await ops.addEvents(
          [...days].map(([passage, day]) => ({ learnerId: id, day, passage, kind: 'known', precision: 0, points: 0, receipt: null, receivedAt: now() }))
        );
      });
      return { id, token };
    },

    addEvents(token: string, sent: readonly SentEvent[]): Promise<void> {
      return alone(token, async (ops, learner) => {
        const received = now();
        const today = utcDay(received);
        const week = weekOfDay(today);

        // A receipt counts for its own passages, for 3 days, once. Its time is the server's own.
        const signed = sent.map((e) => {
          const receipt = 'session' in e ? null : receipts?.read(e.receipt) ?? null;
          const valid =
            receipt && !('session' in e) && received - receipt.at < MAX_EVENT_AGE_MS && cardsOf(receipt.targetType, receipt.targetId).includes(e.passage);
          return valid ? { ...receipt, pair: `${receipt.nonce}|${e.passage}` } : null;
        });
        const used = await ops.usedReceipts(signed.flatMap((r) => (r ? [r.pair] : [])));
        const read = sent
          .map((e, i) => {
            const recall = 'session' in e ? null : e;
            const receipt = signed[i] && !used.has(signed[i].pair) ? signed[i] : null;
            if (receipt) used.add(receipt.pair);
            return { at: receipt?.at ?? received - e.agoMs, recall, receipt };
          })
          .sort((a, b) => a.at - b.at);

        const daysOfPassage = new Map<string, Set<number>>();
        for (const e of await ops.eventsOf(learner.id)) {
          daysOfPassage.set(e.passage, (daysOfPassage.get(e.passage) ?? new Set()).add(e.day));
        }

        const added: PointsEvent[] = [];
        for (const { at, recall, receipt } of read) {
          const day = utcDay(at);
          const passage = recall?.passage ?? '';
          const seen = daysOfPassage.get(passage) ?? new Set<number>();
          if (seen.has(day) || day <= today - KEPT_DAYS || (recall && !exists(passage))) continue;
          const counts = received - at <= MAX_EVENT_AGE_MS && weekOfDay(day) === week;
          const event = { learnerId: learner.id, day, passage, receivedAt: received };

          if (!recall) {
            if (!counts) continue;
            added.push({ ...event, kind: 'session', precision: 0, points: SESSION_POINTS, receipt: null });
          } else if (!counts) {
            // Too late for points, but the passage was recalled that day.
            added.push({ ...event, kind: 'known', precision: 0, points: 0, receipt: null });
          } else {
            const graded: Recall = { rating: recall.rating, forgotten: recall.forgotten, voiceScore: receipt?.score };
            const earlier = [...seen].filter((d) => d < day);
            const last = earlier.length > 0 ? Math.max(...earlier) : null;
            const points = passagePoints(graded, day, last);
            if (points === 0) continue;
            added.push({
              ...event,
              kind: last === null ? 'new' : 'review',
              precision: precisionPercent(graded),
              points,
              receipt: receipt?.nonce ?? null,
            });
          }
          daysOfPassage.set(passage, seen.add(day));
        }
        if (added.length === 0) return;

        await ops.addEvents(added);
        await ops.updateLearner(learner.id, { activeDay: today });
        if (added.some((e) => e.points > 0)) await enterCircle(ops, learner, week);
      });
    },

    async mine(token: string) {
      const learner = await learnerOf(store, token);
      const time = now();
      const week = weekOfDay(utcDay(time));
      const [events, circles] = await Promise.all([store.eventsOf(learner.id), store.circlesOf(learner.id)]);
      const rowsOf = async (w: number, circle: number) => rankLearners(await store.weekDays(w, circle));

      const current = circles.find((c) => c.week === week);
      const rows = current ? await rowsOf(week, current.circle) : [];
      const voice = events.filter((e) => e.receipt !== null && weekOfDay(e.day) === week);

      const last = circles.find((c) => c.week < week);
      let previous = null;
      if (last) {
        const ranking = await rowsOf(last.week, last.circle);
        const me = ranking.find((r) => r.learnerId === learner.id);
        const others = circles.filter((c) => c.week < last.week).map((c) => partsOfWeek(events, c.week).total);
        if (me) {
          previous = {
            week: last.week,
            place: me.place,
            size: ranking.length,
            points: me.points,
            best: others.length > 0 && others.every((points) => me.points > points),
          };
        }
      }
      return {
        now: time,
        week,
        endsAt: weekEndMs(week),
        me: { noun: learner.noun, adjective: learner.adjective, emblem: learner.emblem, canRename: learner.renamedWeek !== week },
        rows: rows.map((r) => publicRow(r, learner.id)),
        points: partsOfWeek(events, week),
        voicePrecision: voice.length > 0 ? Math.round(voice.reduce((sum, e) => sum + e.precision, 0) / voice.length) : null,
        previous,
      };
    },

    async all(token: string) {
      const learner = await learnerOf(store, token);
      const time = now();
      const week = weekOfDay(utcDay(time));
      const ranking = rankLearners(await store.weekDays(week, null));
      const place = ranking.findIndex((r) => r.learnerId === learner.id);
      return {
        now: time,
        week,
        endsAt: weekEndMs(week),
        size: ranking.length,
        top: ranking.slice(0, TOP).map((r) => publicRow(r, learner.id)),
        /** The learner between the two people around, when not among the first 50. */
        around: place >= TOP ? ranking.slice(place - 1, place + 2).filter((r) => r.place > TOP).map((r) => publicRow(r, learner.id)) : [],
      };
    },

    rename(token: string, profile: CircleProfile): Promise<void> {
      return alone(token, async (ops, learner) => {
        const { noun, adjective, emblem } = learner;
        if (noun === profile.noun && adjective === profile.adjective && emblem === profile.emblem) return;
        const week = weekOfDay(utcDay(now()));
        if (learner.renamedWeek === week) throw new CircleError('too_soon');
        await ops.lock(`week:${week}`);
        const circle = (await ops.circlesOf(learner.id)).find((c) => c.week === week);
        const others = circle ? (await ops.membersOf(week, circle.circle)).filter((m) => m.id !== learner.id) : [];
        if (others.some((m) => m.noun === profile.noun && m.adjective === profile.adjective)) throw new CircleError('name_taken');
        await ops.updateLearner(learner.id, { ...profile, renamedWeek: week });
      });
    },

    /** Erases the learner, the events and the circles, at once. */
    leave: (token: string) => alone(token, (ops, learner) => ops.deleteLearner(learner.id)),

    /** Once a day: events older than 8 weeks, learners inactive for 12 months. */
    cleanUp(): Promise<void> {
      const today = utcDay(now());
      const week = weekOfDay(today) - KEPT_WEEKS;
      return store.erase({ eventDay: firstDayOfWeek(week), week, activeDay: today - INACTIVE_DAYS });
    },
  };
}

/** What everyone may see: never an id. */
function publicRow({ learnerId, ...row }: RankedLearner, mine: string) {
  return learnerId === mine ? { ...row, me: true as const } : row;
}

export type CircleRow = ReturnType<typeof publicRow>;
