/**
 * What the circle stores, and nothing else, behind a small interface: Postgres in production
 * (circlePostgres.ts), and the in-memory version below for the tests, which never use the network.
 */
import type { CircleProfile } from '../src/logic/circleNames.ts';
import { weekOfDay } from '../src/logic/circleWeek.ts';

export interface Learner extends CircleProfile {
  /** Random. */
  id: string;
  /** SHA-256 of the secret token; the token itself is never stored. */
  tokenHash: string;
  /** Week of the last change of name or emblem. */
  renamedWeek: number | null;
  /** UTC day of the last recall sent. Learners inactive for 12 months are erased. */
  activeDay: number;
}

/**
 * `known`: gives no points, and only says when a passage was last recalled (copied once when the
 * learner joins, or recalled too long ago to count).
 */
export type EventKind = 'new' | 'review' | 'session' | 'known';

export interface PointsEvent {
  learnerId: string;
  /** UTC day. */
  day: number;
  /** Passage id; empty for the session of the day. One event per learner, day and passage. */
  passage: string;
  kind: EventKind;
  /** Percent. */
  precision: number;
  /** Before the limit of the day. */
  points: number;
  /** Random number of the voice receipt; null for self-rating. */
  receipt: string | null;
  /** Server clock, in ms: between equal results, who reached them first. */
  receivedAt: number;
}

/** 0: no previous week, 1: under 300, 2: 300 to 700, 3: over 700, null: any level. */
export type Band = 0 | 1 | 2 | 3 | null;

export interface CircleInfo {
  circle: number;
  band: Band;
  size: number;
}

/** One learner's day in a week. */
export interface DayOfLearner extends CircleProfile {
  learnerId: string;
  day: number;
  points: number;
  precisionSum: number;
  recalls: number;
  lastAt: number;
}

export interface CircleOps {
  /** Inside `transaction`: waits until no other transaction holds the same key. */
  lock(key: string): Promise<void>;

  addLearner(learner: Learner): Promise<void>;
  learnerByToken(tokenHash: string): Promise<Learner | null>;
  updateLearner(id: string, patch: Partial<Omit<Learner, 'id' | 'tokenHash'>>): Promise<void>;
  /** With all the learner's events and circles. */
  deleteLearner(id: string): Promise<void>;

  eventsOf(learnerId: string): Promise<PointsEvent[]>;
  /** Skips an event that already exists, and a receipt already used for its passage. */
  addEvents(events: PointsEvent[]): Promise<void>;
  /** Which of these `receipt|passage` pairs were already used, by anyone. */
  usedReceipts(receipts: string[]): Promise<Set<string>>;

  circles(week: number): Promise<CircleInfo[]>;
  membersOf(week: number, circle: number): Promise<Learner[]>;
  addMember(week: number, learnerId: string, circle: number, band: Band): Promise<void>;
  /** The learner's circles, latest week first. */
  circlesOf(learnerId: string): Promise<{ week: number; circle: number }[]>;
  /** Learners in a circle of either week. */
  activeLearners(week: number, otherWeek: number): Promise<number>;
  /** Points of the members of one circle, or of all, day by day. */
  weekDays(week: number, circle: number | null): Promise<DayOfLearner[]>;

  erase(before: { eventDay: number; week: number; activeDay: number }): Promise<void>;
}

export interface CircleStore extends CircleOps {
  transaction<T>(run: (ops: CircleOps) => Promise<T>): Promise<T>;
}

export function createMemoryStore(): CircleStore {
  let learners: Learner[] = [];
  let events: PointsEvent[] = [];
  let members: { week: number; learnerId: string; circle: number; band: Band }[] = [];
  const pair = (e: PointsEvent) => `${e.receipt}|${e.passage}`;

  const ops: CircleOps = {
    lock: async () => {}, // transactions already run one after the other
    addLearner: async (l) => void learners.push({ ...l }),
    learnerByToken: async (hash) => {
      const found = learners.find((l) => l.tokenHash === hash);
      return found ? { ...found } : null;
    },
    updateLearner: async (id, patch) => void Object.assign(learners.find((l) => l.id === id) ?? {}, patch),
    deleteLearner: async (id) => {
      learners = learners.filter((l) => l.id !== id);
      events = events.filter((e) => e.learnerId !== id);
      members = members.filter((m) => m.learnerId !== id);
    },
    eventsOf: async (id) => events.filter((e) => e.learnerId === id),
    addEvents: async (added) => {
      for (const e of added) {
        const exists = events.some(
          (x) => (x.learnerId === e.learnerId && x.day === e.day && x.passage === e.passage) || (e.receipt !== null && pair(x) === pair(e))
        );
        if (!exists) events.push({ ...e });
      }
    },
    usedReceipts: async (receipts) => new Set(events.filter((e) => e.receipt !== null).map(pair).filter((p) => receipts.includes(p))),
    circles: async (week) => {
      const found = new Map<number, CircleInfo>();
      for (const m of members.filter((x) => x.week === week)) {
        const size = found.get(m.circle)?.size ?? 0;
        found.set(m.circle, { circle: m.circle, band: m.band, size: size + 1 });
      }
      return [...found.values()].sort((a, b) => a.circle - b.circle);
    },
    membersOf: async (week, circle) => {
      const ids = members.filter((m) => m.week === week && m.circle === circle).map((m) => m.learnerId);
      return learners.filter((l) => ids.includes(l.id));
    },
    addMember: async (week, learnerId, circle, band) => void members.push({ week, learnerId, circle, band }),
    circlesOf: async (id) =>
      members.filter((m) => m.learnerId === id).map(({ week, circle }) => ({ week, circle })).sort((a, b) => b.week - a.week),
    activeLearners: async (a, b) => new Set(members.filter((m) => m.week === a || m.week === b).map((m) => m.learnerId)).size,
    weekDays: async (week, circle) => {
      const days = new Map<string, DayOfLearner>();
      for (const m of members.filter((x) => x.week === week && (circle === null || x.circle === circle))) {
        const { noun, adjective, emblem } = learners.find((l) => l.id === m.learnerId)!;
        for (const e of events) {
          if (e.learnerId !== m.learnerId || e.kind === 'known' || weekOfDay(e.day) !== week) continue;
          const key = `${m.learnerId}|${e.day}`;
          const d = days.get(key) ?? { learnerId: m.learnerId, noun, adjective, emblem, day: e.day, points: 0, precisionSum: 0, recalls: 0, lastAt: 0 };
          d.points += e.points;
          if (e.kind !== 'session') {
            d.precisionSum += e.precision;
            d.recalls++;
          }
          d.lastAt = Math.max(d.lastAt, e.receivedAt);
          days.set(key, d);
        }
      }
      return [...days.values()];
    },
    erase: async ({ eventDay, week, activeDay }) => {
      for (const l of learners.filter((x) => x.activeDay < activeDay)) await ops.deleteLearner(l.id);
      events = events.filter((e) => e.day >= eventDay);
      members = members.filter((m) => m.week >= week);
    },
  };

  let last: Promise<unknown> = Promise.resolve();
  return {
    ...ops,
    transaction: (run) => {
      const mine = last.then(() => run(ops));
      last = mine.catch(() => {});
      return mine;
    },
  };
}
