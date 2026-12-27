/** Rooms on top of any store: the engine decides, one request at a time per room. */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { advance, applyEvent, createRoom, ROOM_TIMES, RoomError, viewRoom, type Entrant, type Room, type RoomErrorCode, type RoomEvent, type RoomSettings, type RoomView } from '../src/logic/roomEngine.ts';
import type { RoomOps, RoomStore } from './roomStore.ts';

const DAY_MS = 86_400_000;
const CODE_TRIES = 30;

export type ServiceErrorCode = RoomErrorCode | 'no_room' | 'too_many_codes';
export class RoomServiceError extends Error {
  readonly code: ServiceErrorCode;
  constructor(code: ServiceErrorCode) {
    super(code);
    this.code = code;
  }
}

/** The server never keeps a phone's token, only its hash. */
export const playerKey = (token: string) => createHash('sha256').update(token).digest('hex');

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type PlayerEvent = DistributiveOmit<Exclude<RoomEvent, { type: 'enter' | 'seen' | 'erase' }>, 'key'>;

/** Wrong codes, in memory only: 10 in 10 minutes for a learner, and for an address. */
export function createCodeGuard({ max, windowMs, now }: { max: number; windowMs: number; now: () => number }) {
  const wrong = new Map<string, number[]>();
  const recent = (who: string) => (wrong.get(who) ?? []).filter((at) => now() - at < windowMs);
  return {
    isBlocked: (who: string[]) => who.some((w) => recent(w).length >= max),
    count(who: string[]) {
      if (wrong.size > 10_000) for (const w of wrong.keys()) if (recent(w).length === 0) wrong.delete(w);
      for (const w of who) wrong.set(w, [...recent(w), now()]);
    },
  };
}

export type RoomService = ReturnType<typeof createRoomService>;

export function createRoomService({
  store,
  now = Date.now,
  wrongCodes = { max: 10, windowMs: 600_000 },
  randomCode = () => String(randomInt(10_000, 100_000)),
}: {
  store: RoomStore;
  now?: () => number;
  wrongCodes?: { max: number; windowMs: number };
  randomCode?: () => string;
}) {
  const guard = createCodeGuard({ ...wrongCodes, now });

  const eraseDue = (ops: RoomOps) => ops.erase({ idleSince: now() - ROOM_TIMES.idleRoom, closedBefore: now() - DAY_MS - ROOM_TIMES.idleRoom });

  /** Applies an event to the player's room. The room is saved even when the event is refused: time went on. */
  async function change(code: string, key: string, event: RoomEvent): Promise<Room> {
    const done = await store.transaction(async (ops) => {
      const room = await ops.byCode(code);
      if (!room) throw new RoomServiceError('no_room');
      let next: Room;
      let refused: unknown = null;
      try {
        next = applyEvent(room, event, now());
      } catch (err) {
        if (!(err instanceof RoomError)) throw err;
        refused = err;
        next = advance(room, now());
      }
      if (next !== room) await ops.save(next, now());
      if (!refused && event.type === 'enter' && !next.closed) await ops.setRoomOf(key, code);
      return { next, refused };
    });
    if (done.next.closed && event.type !== 'leave' && event.type !== 'erase') throw new RoomServiceError('no_room');
    if (done.refused) throw done.refused;
    return done.next;
  }

  async function leave(key: string, type: 'leave' | 'erase', except?: string): Promise<void> {
    const code = await store.codeOf(key);
    if (code && code !== except) await leaveRoom(code, key, type);
  }
  async function leaveRoom(code: string, key: string, type: 'leave' | 'erase'): Promise<void> {
    try {
      await change(code, key, { type, key });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== 'not_here' && code !== 'no_room') throw err;
    }
  }

  return {
    async create(token: string, entrant: Omit<Entrant, 'key'>, settings: RoomSettings): Promise<RoomView> {
      const key = playerKey(token);
      const previous = await store.codeOf(key);
      const room = await store.transaction(async (ops) => {
        await eraseDue(ops);
        for (let i = 0; i < CODE_TRIES; i++) {
          const made = createRoom(randomCode(), randomBytes(12).toString('hex'), { key, ...entrant }, settings, now());
          if (!(await ops.add(made, now()))) continue;
          await ops.setRoomOf(key, made.code);
          return made;
        }
        throw new Error('no free code');
      });
      if (previous) await leaveRoom(previous, key, 'leave');
      return viewRoom(room, key, now());
    },

    /** Entering another room leaves the first, but only once the new one is entered. */
    async enter(token: string, code: string, entrant: Omit<Entrant, 'key'>, address: string): Promise<RoomView> {
      const key = playerKey(token);
      const who = [`learner:${key}`, `address:${address}`];
      if (guard.isBlocked(who)) throw new RoomServiceError('too_many_codes');
      const previous = await store.codeOf(key);
      let room: Room;
      try {
        room = await change(code, key, { type: 'enter', key, ...entrant });
      } catch (err) {
        if (err instanceof RoomServiceError && err.code === 'no_room') guard.count(who);
        throw err;
      }
      if (previous && previous !== code) await leaveRoom(previous, key, 'leave');
      return viewRoom(room, key, now());
    },

    /** Most requests change nothing, and then nobody waits and nothing is written. */
    async state(token: string): Promise<RoomView> {
      const key = playerKey(token);
      const room = await store.roomOf(key);
      if (!room) throw new RoomServiceError('not_here');
      const seen = { type: 'seen', key } as const;
      if (applyEvent(room, seen, now()) === room) return viewRoom(room, key, now());
      return viewRoom(await change(room.code, key, seen), key, now());
    },

    async act(token: string, event: PlayerEvent): Promise<RoomView | null> {
      const key = playerKey(token);
      const code = await store.codeOf(key);
      if (!code) throw new RoomServiceError('not_here');
      const room = await change(code, key, { ...event, key });
      return event.type === 'leave' ? null : viewRoom(room, key, now());
    },

    /** «اخرج من الحلقة واحذف بياناتي» also erases the learner from the room, round included. */
    erase: (token: string) => leave(playerKey(token), 'erase'),

    cleanUp: () => store.transaction(eraseDue),
  };
}
