/** The circle's data in Postgres (Neon, through Vercel's `DATABASE_URL`). */
import postgres, { type Sql, type TransactionSql } from 'postgres';
import { firstDayOfWeek } from '../src/logic/circleWeek.ts';
import { createPostgresRoomStore, ROOM_SCHEMA } from './roomPostgres.ts';
import type { RoomStore } from './roomStore.ts';
import type { Band, CircleInfo, CircleOps, CircleStore, DayOfLearner, Learner, PointsEvent } from './circleStore.ts';

/** Made at the first request, so that the owner has nothing to run by hand. Only ever add to it. */
const SCHEMA = `
create table if not exists circle_learners (
  id uuid primary key,
  token_hash text not null unique,
  noun smallint not null,
  adjective smallint not null,
  emblem smallint not null,
  renamed_week integer,
  active_day integer not null
);
create table if not exists circle_events (
  learner_id uuid not null references circle_learners (id) on delete cascade,
  day integer not null,
  passage text not null,
  kind text not null,
  precision_percent smallint not null,
  points smallint not null,
  receipt text,
  received_at bigint not null,
  primary key (learner_id, day, passage),
  unique (receipt, passage)
);
create index if not exists circle_events_day on circle_events (day);
create table if not exists circle_members (
  week integer not null,
  learner_id uuid not null references circle_learners (id) on delete cascade,
  circle integer not null,
  band smallint,
  primary key (week, learner_id)
);
create index if not exists circle_members_learner on circle_members (learner_id);
`;

/** Neon adds options for `psql` that this driver would send to the server as settings. */
export function cleanDatabaseUrl(raw: string): string {
  const url = new URL(raw.trim());
  url.searchParams.delete('channel_binding');
  return url.toString();
}

function createOps(sql: Sql | TransactionSql): CircleOps {
  const learnerColumns = sql`l.id, l.token_hash as "tokenHash", l.noun, l.adjective, l.emblem, l.renamed_week as "renamedWeek", l.active_day as "activeDay"`;
  return {
    lock: async (key) => void (await sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`),
    addLearner: async (l) =>
      void (await sql`insert into circle_learners (id, token_hash, noun, adjective, emblem, renamed_week, active_day)
        values (${l.id}, ${l.tokenHash}, ${l.noun}, ${l.adjective}, ${l.emblem}, ${l.renamedWeek}, ${l.activeDay})`),
    learnerByToken: async (hash) => (await sql<Learner[]>`select ${learnerColumns} from circle_learners l where l.token_hash = ${hash}`)[0] ?? null,
    updateLearner: async (id, patch) => {
      const columns = { noun: patch.noun, adjective: patch.adjective, emblem: patch.emblem, renamed_week: patch.renamedWeek, active_day: patch.activeDay };
      const changed = Object.fromEntries(Object.entries(columns).filter(([, value]) => value !== undefined));
      await sql`update circle_learners set ${sql(changed)} where id = ${id}`;
    },
    deleteLearner: async (id) => void (await sql`delete from circle_learners where id = ${id}`),
    eventsOf: async (id) => [
      ...(await sql<PointsEvent[]>`select learner_id as "learnerId", day, passage, kind, precision_percent as "precision", points, receipt,
        received_at::float8 as "receivedAt" from circle_events where learner_id = ${id}`),
    ],
    addEvents: async (events) => {
      if (events.length === 0) return;
      const rows = events.map((e) => ({
        learner_id: e.learnerId,
        day: e.day,
        passage: e.passage,
        kind: e.kind,
        precision_percent: e.precision,
        points: e.points,
        receipt: e.receipt,
        received_at: e.receivedAt,
      }));
      await sql`insert into circle_events ${sql(rows)} on conflict do nothing`;
    },
    usedReceipts: async (receipts) => {
      if (receipts.length === 0) return new Set();
      const nonces = [...new Set(receipts.map((r) => r.split('|')[0]))];
      const rows = await sql<{ used: string }[]>`select receipt || '|' || passage as used from circle_events where receipt in ${sql(nonces)}`;
      return new Set(rows.map((r) => r.used).filter((used) => receipts.includes(used)));
    },
    circles: async (week) => [
      ...(await sql<CircleInfo[]>`select circle, band, count(*)::int as size from circle_members where week = ${week} group by circle, band order by circle`),
    ],
    membersOf: async (week, circle) => [
      ...(await sql<Learner[]>`select ${learnerColumns} from circle_learners l join circle_members m on m.learner_id = l.id
        where m.week = ${week} and m.circle = ${circle}`),
    ],
    addMember: async (week, learnerId, circle, band: Band) =>
      void (await sql`insert into circle_members (week, learner_id, circle, band) values (${week}, ${learnerId}, ${circle}, ${band})`),
    circlesOf: async (id) => [
      ...(await sql<{ week: number; circle: number }[]>`select week, circle from circle_members where learner_id = ${id} order by week desc`),
    ],
    activeLearners: async (a, b) =>
      (await sql<{ n: number }[]>`select count(distinct learner_id)::int as n from circle_members where week in (${a}, ${b})`)[0].n,
    weekDays: async (week, circle) => {
      const first = firstDayOfWeek(week);
      return [
        ...(await sql<DayOfLearner[]>`
          select l.id as "learnerId", l.noun, l.adjective, l.emblem, e.day,
            sum(e.points)::int as points,
            coalesce(sum(e.precision_percent) filter (where e.kind <> 'session'), 0)::int as "precisionSum",
            (count(*) filter (where e.kind <> 'session'))::int as recalls,
            max(e.received_at)::float8 as "lastAt"
          from circle_members m
          join circle_learners l on l.id = m.learner_id
          join circle_events e on e.learner_id = m.learner_id and e.day between ${first} and ${first + 6} and e.kind <> 'known'
          where m.week = ${week} ${circle === null ? sql`` : sql`and m.circle = ${circle}`}
          group by l.id, e.day`),
      ];
    },
    erase: async ({ eventDay, week, activeDay }) => {
      await sql`delete from circle_learners where active_day < ${activeDay}`;
      await sql`delete from circle_events where day < ${eventDay}`;
      await sql`delete from circle_members where week < ${week}`;
    },
  };
}

export function createPostgresStore(databaseUrl: string): CircleStore & { rooms: RoomStore; close(): Promise<void> } {
  const local = ['localhost', '127.0.0.1'].includes(new URL(databaseUrl.trim()).hostname);
  const sql = postgres(cleanDatabaseUrl(databaseUrl), {
    ssl: local ? false : 'verify-full', // encrypted, and really the database's own server
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // Neon's pooled address shares connections between requests
    onnotice: () => {},
  });

  let ready: Promise<unknown> | null = null;
  const prepared = () => {
    ready ??= sql
      .begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(7461)`; // two new servers must not create the tables together
        await tx.unsafe(SCHEMA + ROOM_SCHEMA);
      })
      .catch((err) => {
        ready = null; // try again at the next request
        throw err;
      });
    return ready;
  };

  const ops = createOps(sql);
  const afterReady = Object.fromEntries(
    Object.entries(ops).map(([name, run]) => [
      name,
      async (...args: unknown[]) => {
        await prepared();
        return (run as (...a: unknown[]) => Promise<unknown>)(...args);
      },
    ])
  ) as unknown as CircleOps;

  return {
    ...afterReady,
    transaction: async <T>(run: (tx: CircleOps) => Promise<T>) => {
      await prepared();
      return (await sql.begin((tx) => run(createOps(tx)))) as T;
    },
    rooms: createPostgresRoomStore(sql, prepared),
    close: () => sql.end(),
  };
}
