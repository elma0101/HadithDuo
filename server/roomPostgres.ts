/** The open rooms in Postgres, beside the circle's tables and on the same connection. */
import type { JSONValue, Sql, TransactionSql } from 'postgres';
import type { Room } from '../src/logic/roomEngine.ts';
import type { RoomOps, RoomStore } from './roomStore.ts';

/** `at`: last activity of an open room, or when it closed. */
export const ROOM_SCHEMA = `
create table if not exists rooms (
  code text primary key,
  state jsonb,
  at bigint not null
);
create table if not exists room_players (
  player text primary key,
  code text not null references rooms (code) on delete cascade
);
create index if not exists room_players_code on room_players (code);
`;

function createOps(sql: TransactionSql): RoomOps {
  return {
    byCode: async (code) => (await sql<{ state: Room | null }[]>`select state from rooms where code = ${code} for update`)[0]?.state ?? null,
    add: async (room, now) => {
      const state = sql.json(room as unknown as JSONValue);
      return (await sql`insert into rooms (code, state, at) values (${room.code}, ${state}, ${now}) on conflict do nothing returning code`).length > 0;
    },
    save: async (room, now) => {
      if (room.closed) {
        await sql`update rooms set state = null, at = ${now} where code = ${room.code}`;
        await sql`delete from room_players where code = ${room.code}`;
        return;
      }
      await sql`update rooms set state = ${sql.json(room as unknown as JSONValue)}, at = ${room.activeAt} where code = ${room.code}`;
    },
    setRoomOf: async (player, code) =>
      void (await sql`insert into room_players (player, code) values (${player}, ${code}) on conflict (player) do update set code = excluded.code`),
    erase: async ({ idleSince, closedBefore }) => {
      await sql`delete from room_players p using rooms r where r.code = p.code and r.state is not null and r.at < ${idleSince}`;
      await sql`update rooms set state = null where state is not null and at < ${idleSince}`;
      await sql`delete from rooms where state is null and at < ${closedBefore}`;
    },
  };
}

export function createPostgresRoomStore(sql: Sql, prepared: () => Promise<unknown>): RoomStore {
  return {
    codeOf: async (player) => {
      await prepared();
      return (await sql<{ code: string }[]>`select code from room_players where player = ${player}`)[0]?.code ?? null;
    },
    roomOf: async (player) => {
      await prepared();
      const rows = await sql<{ state: Room | null }[]>`select r.state from room_players p join rooms r on r.code = p.code where p.player = ${player}`;
      return rows[0]?.state ?? null;
    },
    transaction: async <T>(run: (ops: RoomOps) => Promise<T>) => {
      await prepared();
      return (await sql.begin((tx) => run(createOps(tx)))) as T;
    },
  };
}
