/**
 * Where open rooms are kept: Postgres in production (roomPostgres.ts), and the in-memory version
 * below for the tests. A room is one document. When it closes, its players and answers are erased
 * at once; only its code stays for a day, so that it is not given again.
 */
import type { Room } from '../src/logic/roomEngine.ts';

export interface RoomOps {
  /** Inside `transaction`: nobody else reads or changes the room until the end. */
  byCode(code: string): Promise<Room | null>;
  /** False when the code is in use, or was in the last 24 hours. */
  add(room: Room, now: number): Promise<boolean>;
  /** Saves the room, or erases it when it is closed. */
  save(room: Room, now: number): Promise<void>;
  /** The learner's room is now this one: a learner is in one room at a time. */
  setRoomOf(player: string, code: string): Promise<void>;
  /** Codes whose room had no activity since `idleSince`, or closed before `closedBefore`. */
  erase(before: { idleSince: number; closedBefore: number }): Promise<void>;
}

export interface RoomStore {
  /** Without waiting for anyone: to answer when nothing has to change. */
  codeOf(player: string): Promise<string | null>;
  roomOf(player: string): Promise<Room | null>;
  transaction<T>(run: (ops: RoomOps) => Promise<T>): Promise<T>;
}

export function createMemoryRoomStore(): RoomStore & { size(): number } {
  const rooms = new Map<string, { room: Room | null; at: number }>();
  const places = new Map<string, string>();
  const empty = (code: string) => {
    for (const [player, place] of places) if (place === code) places.delete(player);
  };
  const ops: RoomOps = {
    byCode: async (code) => structuredClone(rooms.get(code)?.room ?? null),
    add: async (room, now) => {
      if (rooms.has(room.code)) return false;
      rooms.set(room.code, { room: structuredClone(room), at: now });
      return true;
    },
    save: async (room, now) => {
      rooms.set(room.code, { room: room.closed ? null : structuredClone(room), at: room.closed ? now : room.activeAt });
      if (room.closed) empty(room.code);
      for (const [player, place] of places) {
        if (place === room.code && !room.players.some((p) => p.key === player)) places.delete(player);
      }
    },
    setRoomOf: async (player, code) => void places.set(player, code),
    erase: async ({ idleSince, closedBefore }) => {
      for (const [code, { room, at }] of rooms) {
        if (room && at < idleSince) {
          rooms.set(code, { room: null, at });
          empty(code);
        }
        if (rooms.get(code)!.room === null && at < closedBefore) rooms.delete(code);
      }
    },
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    codeOf: async (player) => places.get(player) ?? null,
    roomOf: async (player) => structuredClone(rooms.get(places.get(player) ?? '')?.room ?? null),
    transaction: (run) => {
      const mine = last.then(() => run(ops));
      last = mine.catch(() => {});
      return mine;
    },
    size: () => [...rooms.values()].filter((r) => r.room).length,
  };
}
