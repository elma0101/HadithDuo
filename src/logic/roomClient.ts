/**
 * The phone's side of a room (no screen, no network of its own): when to ask for news, the
 * difference with the server's clock, and an answer sent again until it can no longer count.
 * `src/utils/rooms.ts` gives it the real network and clock; the tests give simulated ones.
 */
import { ROOM_TIMES, type RoomView } from './roomEngine';

export type RoomProblem =
  | 'offline' | 'unavailable' | 'busy' | 'update' | 'no_room' | 'too_many_codes'
  | 'full' | 'removed' | 'locked' | 'not_here' | 'not_host' | 'cannot_start' | 'late' | 'invalid';
export type RoomReply = { ok: true; view: RoomView | null } | { ok: false; problem: RoomProblem };

export const WAITING_POLL_MS = 2_000;
export const PLAYING_POLL_MS = 1_000;

export interface RoomClientState {
  view: RoomView | null;
  /** The last request got no answer: the phone goes on with what it has. */
  lost: boolean;
  /** Why the phone is no longer in the room. */
  out: RoomProblem | null;
  /** The question answered on this phone, sent or not. */
  answered: string | null;
}

const isLost = (problem: RoomProblem) => problem === 'offline' || problem === 'unavailable' || problem === 'busy';

export function createRoomClient(io: {
  call: (action: 'state' | 'answer', body?: unknown) => Promise<RoomReply>;
  /** The phone's clock (ms). It may be wrong, but must not jump. */
  now: () => number;
  later: (run: () => void, ms: number) => () => void;
  onChange: (state: RoomClientState) => void;
}) {
  let state: RoomClientState = { view: null, lost: false, out: null, answered: null };
  /** Server's clock minus the phone's, from the shortest round trip so far. */
  let clock = { offset: 0, roundTrip: Infinity };
  let cancel: (() => void) | null = null;
  let hidden = false;
  let turn = 0;
  let waiting: { question: string; choice: string[]; usedMs: number; closeAt: number } | null = null;

  const serverNow = () => io.now() + clock.offset;
  const set = (part: Partial<RoomClientState>) => {
    state = { ...state, ...part };
    io.onChange(state);
  };

  /** Time before the next request; null: nothing to ask. */
  function nextAsk(): number | null {
    const { view } = state;
    if (!view || state.out || hidden) return null;
    const question = view.round?.playing ? view.round.question : null;
    if (!question) return WAITING_POLL_MS;
    if (state.answered === question.id) return PLAYING_POLL_MS;
    // Never while the question is open and unanswered.
    const over = question.closeAt + ROOM_TIMES.grace - serverNow();
    return over > 0 ? over + 50 : PLAYING_POLL_MS;
  }
  function plan(): void {
    cancel?.();
    const wait = nextAsk();
    cancel = wait === null ? null : io.later(() => void ask(), wait);
  }

  async function request(action: 'state' | 'answer', body?: unknown): Promise<RoomReply> {
    const mine = ++turn;
    const sentAt = io.now();
    const reply = await io.call(action, body);
    if (reply.ok && reply.view) measure(reply.view.now, sentAt);
    // An older reply that arrives after a newer one says nothing new.
    if (mine === turn) receive(reply);
    return reply;
  }
  function measure(serverTime: number, sentAt: number): void {
    const receivedAt = io.now();
    const roundTrip = receivedAt - sentAt;
    if (roundTrip < clock.roundTrip) clock = { offset: serverTime - (sentAt + receivedAt) / 2, roundTrip };
  }
  function receive(reply: RoomReply): void {
    if (reply.ok) {
      if (reply.view) set({ view: reply.view, lost: false });
    } else if ('problem' in reply) {
      if (isLost(reply.problem)) set({ lost: true });
      else if (reply.problem !== 'late' && reply.problem !== 'invalid') set({ out: reply.problem, lost: false });
    }
    plan();
  }

  async function ask(): Promise<void> {
    if (waiting) return sendAnswer();
    await request('state');
  }

  async function sendAnswer(): Promise<void> {
    const answer = waiting;
    if (!answer) return;
    const { question, choice, usedMs, closeAt } = answer;
    const reply = await request('answer', { question, choice, usedMs });
    if (waiting !== answer) return;
    const lost = 'problem' in reply && isLost(reply.problem);
    if (lost && serverNow() < closeAt + ROOM_TIMES.grace) return; // `plan` tries again in a second
    waiting = null;
    // Refused: the phone shows the right state.
    if (!reply.ok && !lost) await request('state');
  }

  return {
    state: () => state,
    serverNow,
    /** A room was made or entered: its first view, and when the request left. */
    enter(view: RoomView, sentAt: number): void {
      measure(view.now, sentAt);
      waiting = null;
      set({ view, lost: false, out: null, answered: null });
      plan();
    },
    /** The view given by another action (settings, start, again…). */
    update(view: RoomView): void {
      turn++;
      set({ view, lost: false });
      plan();
    },
    /** `usedMs`: from the moment the scrolls were open on this phone to the press. */
    answer(choice: string[], usedMs: number): void {
      const question = state.view?.round?.question;
      if (!question || state.answered === question.id) return;
      waiting = { question: question.id, choice, usedMs, closeAt: question.closeAt };
      set({ answered: question.id });
      cancel?.();
      void sendAnswer();
    },
    /** In the background nothing is asked; on coming back, at once. */
    setHidden(value: boolean): void {
      if (hidden === value) return;
      hidden = value;
      if (hidden) cancel?.();
      else if (state.view && !state.out) void ask();
    },
    stop(): void {
      turn++;
      cancel?.();
      waiting = null;
      state = { view: null, lost: false, out: null, answered: null };
    },
  };
}
