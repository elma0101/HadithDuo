/**
 * A private room (الغرف), as one pure state: state + event + time → state. No database, no network,
 * and no clock of its own: the server gives its own time (ms) with every call.
 *
 * Nothing runs in the background. `advance` brings a room to the present, with the times at which
 * things should have happened, so any request can move it, and moving it twice changes nothing.
 */
import { createSeededRandom } from '../content/exerciseGenerator';
import { freeCircleName, type CircleProfile } from './circleNames';
import { isRightChoice, makeRound, wordsToRead, type RoomKind, type RoomOption, type RoomPrompt, type RoomQuestion, type UsedPassages } from './roomQuestions';

export const ROOM_SIZE = 10;
export const MIN_PLAYERS = 2;
export const MIN_HADITHS = 3;
export const QUESTION_COUNTS = [5, 10, 15] as const;

export const ROOM_TIMES = {
  /** The phones ask every 2 s in the waiting room; the rest is the three lamps. */
  countdown: 5_000,
  result: 3_000,
  standings: 3_000,
  /** An answer may still arrive this long after the end of its question. */
  grace: 1_500,
  /** Tolerance between the time measured by a phone and the time passed here. */
  tolerance: 1_500,
  fastestAnswer: 300,
  /** A phone that did not come for the question is no longer waited for. */
  absent: 10_000,
  hostSilent: 30_000,
  idleRoom: 30 * 60_000,
} as const;

const ANSWER_MS: Record<RoomKind, number> = { next: 15_000, gap: 15_000, order: 30_000 };
/** The time a player was last seen is only an indication: it is not written at every request. */
const SEEN_STEP_MS = 5_000;

export interface RoomSettings {
  questions: (typeof QUESTION_COUNTS)[number];
  /** «أطول»: twice the time to read and to answer. */
  slow: boolean;
}

export interface RoomPlayer {
  /** Who it is, for the server only (the hash of the phone's token). */
  key: string;
  /** Who it is, for the others: 1, 2, 3… in the order they came. */
  seat: number;
  profile: CircleProfile;
  learned: string[];
  seenAt: number;
  /** In the waiting room; false on the end screen, until «جولة أخرى». */
  ready: boolean;
  /** Playing this round. Those who came during it wait for the next one. */
  game: null | { points: number; ms: number; missed: number[]; /** Last question received. */ got: number; left: boolean };
}

interface Answer {
  right: boolean;
  usedMs: number;
  at: number;
}
export interface Standing {
  seat: number;
  profile: CircleProfile;
  points: number;
  place: number;
}
interface Result {
  index: number;
  at: number;
  /** By seat; no entry: no answer. Each phone receives its own only. */
  marks: Record<number, { right: boolean; points: number }>;
  standings: Standing[];
}
interface Round {
  number: number;
  questions: RoomQuestion[];
  slow: boolean;
  /** The question being asked. */
  index: number;
  madeAt: number;
  answers: Record<number, Answer>;
  /** Questions in a row without any answer. */
  unanswered: number;
  /** Someone left: the wait is counted again from here. */
  changedAt: number;
  previous: Result | null;
}
export type EndReason = 'done' | 'stalled' | 'alone';

export interface Room {
  code: string;
  /** For the draws of this room; never sent. */
  seed: string;
  host: number;
  nextSeat: number;
  settings: RoomSettings;
  players: RoomPlayer[];
  removed: string[];
  used: UsedPassages;
  rounds: number;
  round: Round | null;
  /** The last round, for the end screen. */
  last: null | { reason: EndReason; result: Result | null; question: RoomQuestion | null; standings: Standing[]; missed: Record<number, { title: string; text: string }[]> };
  activeAt: number;
  closed: boolean;
}

export type RoomErrorCode = 'full' | 'removed' | 'locked' | 'not_here' | 'not_host' | 'cannot_start' | 'late' | 'invalid';
export class RoomError extends Error {
  readonly code: RoomErrorCode;
  constructor(code: RoomErrorCode) {
    super(code);
    this.code = code;
  }
}

export interface Entrant {
  key: string;
  profile: CircleProfile;
  learned: string[];
}
export type RoomEvent =
  | ({ type: 'enter' } & Entrant)
  | { type: 'seen'; key: string }
  | { type: 'settings'; key: string; settings: RoomSettings }
  | { type: 'start'; key: string }
  | { type: 'answer'; key: string; question: string; choice: string[]; usedMs: number }
  | { type: 'again'; key: string }
  | { type: 'leave'; key: string }
  /** The learner erases everything: no trace stays, not even in the round being played. */
  | { type: 'erase'; key: string }
  | { type: 'remove'; key: string; seat: number };

// ---------------------------------------------------------------------------
// Times and points
// ---------------------------------------------------------------------------

export const questionId = (round: Pick<Round, 'number' | 'index'>) => `${round.number}.${round.index}`;

export function answerTime(kind: RoomKind, slow: boolean): number {
  return ANSWER_MS[kind] * (slow ? 2 : 1);
}

export function readingTime(prompt: RoomPrompt, slow: boolean): number {
  return Math.min(5_000, Math.max(2_000, 1_200 + 250 * wordsToRead(prompt))) * (slow ? 2 : 1);
}

export function answerPoints(right: boolean, usedMs: number, allowedMs: number): number {
  return right ? 100 + Math.round(50 * (1 - Math.min(usedMs, allowedMs) / allowedMs)) : 0;
}

/** When the question is shown, when the scrolls open, and when they close. */
export function questionTimes(round: Pick<Round, 'madeAt' | 'index' | 'questions' | 'slow'>) {
  const question = round.questions[round.index];
  const showAt = round.madeAt + (round.index === 0 ? ROOM_TIMES.countdown : ROOM_TIMES.result + ROOM_TIMES.standings);
  const openAt = showAt + readingTime(question, round.slow);
  return { showAt, openAt, closeAt: openAt + answerTime(question.kind, round.slow) };
}

/** Points, then the smaller total time; still equal: the same place. */
export function standingsOf(players: readonly RoomPlayer[]): Standing[] {
  const playing = players.filter((p) => p.game);
  const better = (a: RoomPlayer, b: RoomPlayer) => b.game!.points - a.game!.points || a.game!.ms - b.game!.ms;
  return [...playing]
    .sort((a, b) => better(a, b) || a.seat - b.seat)
    .map((p) => ({ seat: p.seat, profile: p.profile, points: p.game!.points, place: 1 + playing.filter((o) => better(o, p) < 0).length }));
}

// ---------------------------------------------------------------------------
// Who is here
// ---------------------------------------------------------------------------

/**
 * How long a phone has been silent when it should have asked. A phone never asks while its
 * question is open, so someone who thinks for a long time is not silent.
 */
function silence(room: Room, player: RoomPlayer, now: number): number {
  const { round } = room;
  if (!round || !player.game) return now - player.seenAt;
  if (player.game.left) return Infinity;
  const since = player.game.got === round.index ? questionTimes(round).closeAt : Math.max(round.madeAt, player.seenAt);
  return now - since;
}

const isHere = (room: Room, player: RoomPlayer, now: number) => silence(room, player, now) < ROOM_TIMES.hostSilent;
/** Those who would play if the round started now. */
const startersOf = (room: Room, now: number) => room.players.filter((p) => p.ready && isHere(room, p, now));

export function commonHadiths(players: readonly RoomPlayer[]): string[] {
  const [first, ...others] = players;
  return first ? first.learned.filter((id) => others.every((p) => p.learned.includes(id))) : [];
}

// ---------------------------------------------------------------------------
// Moving a room to the present
// ---------------------------------------------------------------------------

/** When the result of the question comes, as things are now. */
function resultTime(round: Round, players: readonly RoomPlayer[]): number {
  const last = questionTimes(round).closeAt + ROOM_TIMES.grace;
  if (Object.keys(round.answers).length === 0) return last;
  const waits = players
    .filter((p) => p.game && !p.game.left)
    .map((p) => round.answers[p.seat]?.at ?? (p.game!.got === round.index ? last : round.madeAt + ROOM_TIMES.absent));
  return Math.min(last, Math.max(round.changedAt, ...waits));
}

function endRound(room: Room, reason: EndReason, at: number): void {
  const { round } = room;
  if (!round) return;
  const missed: Record<number, { title: string; text: string }[]> = {};
  for (const p of room.players) {
    if (p.game) missed[p.seat] = p.game.missed.map((i) => ({ title: round.questions[i].title, text: round.questions[i].passageText }));
  }
  room.last = {
    reason,
    result: round.previous,
    question: round.previous ? round.questions[round.previous.index] : null,
    standings: standingsOf(room.players),
    missed,
  };
  room.players = room.players
    .filter((p) => !p.game?.left)
    .map((p) => (p.game ? { ...p, game: null, ready: false, seenAt: Math.max(p.seenAt, at) } : p));
  room.round = null;
}

/** The result, then the next question or the end. */
function publishResult(room: Room, at: number): void {
  const round = room.round!;
  const question = round.questions[round.index];
  const allowed = answerTime(question.kind, round.slow);
  const marks: Result['marks'] = {};
  for (const p of room.players) {
    if (!p.game) continue;
    const answer = round.answers[p.seat];
    const points = answer ? answerPoints(answer.right, answer.usedMs, allowed) : 0;
    if (answer) marks[p.seat] = { right: answer.right, points };
    p.game.points += points;
    p.game.ms += answer?.usedMs ?? allowed;
    if (!answer?.right) p.game.missed.push(round.index);
  }
  round.previous = { index: round.index, at, marks, standings: standingsOf(room.players) };
  round.unanswered = Object.keys(round.answers).length === 0 ? round.unanswered + 1 : 0;
  if (round.index === round.questions.length - 1) return endRound(room, 'done', at);
  if (round.unanswered >= 2) return endRound(room, 'stalled', at);
  round.index += 1;
  round.madeAt = at;
  round.answers = {};
}

/** The first who came, among those who are here. */
function passHost(room: Room, now: number): boolean {
  const next = room.players.find((p) => p.seat !== room.host && !p.game?.left && isHere(room, p, now));
  if (next) room.host = next.seat;
  return Boolean(next);
}

/** The room at this moment; the same object when nothing happened since. */
export function advance(room: Room, now: number): Room {
  let next = room;
  const change = () => (next === room ? (next = structuredClone(room)) : next);
  if (!room.closed && now - room.activeAt >= ROOM_TIMES.idleRoom) {
    change().closed = true;
    return next;
  }
  while (next.round) {
    const at = resultTime(next.round, next.players);
    if (now < at) break;
    publishResult(change(), at);
  }
  const host = next.players.find((p) => p.seat === next.host);
  if (!next.closed && (!host || host.game?.left || !isHere(next, host, now)) && next.players.length > 1) {
    const moved = structuredClone(next);
    if (passHost(moved, now)) next = moved;
  }
  return next;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export function createRoom(code: string, seed: string, host: Entrant, settings: RoomSettings, now: number): Room {
  const room: Room = {
    code,
    seed,
    host: 1,
    nextSeat: 1,
    settings,
    players: [],
    removed: [],
    used: {},
    rounds: 0,
    round: null,
    last: null,
    activeAt: now,
    closed: false,
  };
  return applyEvent(room, { type: 'enter', ...host }, now);
}

/** Applies an event to the room at this moment. Throws a `RoomError`; the room given is never changed. */
export function applyEvent(before: Room, event: RoomEvent, now: number): Room {
  const present = advance(before, now);
  if (present.closed) return present;

  const room = structuredClone(present);
  const player = room.players.find((p) => p.key === event.key);
  const { round } = room;

  if (event.type === 'enter') {
    if (room.removed.includes(event.key)) throw new RoomError('removed');
    if (new Set(event.learned).size < MIN_HADITHS) throw new RoomError('locked');
    room.activeAt = now;
    if (player) {
      // Back in: the same seat, and the same points when the round is still on.
      player.learned = [...new Set(event.learned)];
      player.seenAt = now;
      if (!player.game) player.ready = true;
      else {
        player.game.left = false;
        if (round) player.game.got = round.index;
      }
      return room;
    }
    if (room.players.length >= ROOM_SIZE) throw new RoomError('full');
    const name = freeCircleName(event.profile, room.players.map((p) => p.profile));
    room.players.push({
      key: event.key,
      seat: room.nextSeat++,
      profile: { ...name, emblem: event.profile.emblem },
      learned: [...new Set(event.learned)],
      seenAt: now,
      ready: true,
      game: null,
    });
    return room;
  }

  if (!player || (player.game?.left && event.type !== 'erase')) throw new RoomError('not_here');

  if (event.type === 'seen') {
    const fresh = player.game && round ? player.game.got === round.index : now - player.seenAt < SEEN_STEP_MS;
    if (fresh) return present;
    player.seenAt = now;
    if (player.game && round) player.game.got = round.index;
    return room;
  }

  room.activeAt = now;
  player.seenAt = now;
  const asHost = () => {
    if (player.seat !== room.host) throw new RoomError('not_host');
    if (round) throw new RoomError('cannot_start');
  };

  switch (event.type) {
    case 'settings':
      asHost();
      room.settings = event.settings;
      return room;

    case 'start': {
      asHost();
      player.ready = true;
      const starters = startersOf(room, now);
      const common = commonHadiths(starters);
      if (starters.length < MIN_PLAYERS || common.length < MIN_HADITHS) throw new RoomError('cannot_start');
      room.rounds += 1;
      const questions = makeRound(common, room.settings.questions, room.used, `${room.seed}:${room.rounds}`);
      for (const q of questions) (room.used[q.passage] ??= []).push(q.kind);
      for (const p of starters) p.game = { points: 0, ms: 0, missed: [], got: p === player ? 0 : -1, left: false };
      room.last = null;
      room.round = {
        number: room.rounds,
        questions,
        slow: room.settings.slow,
        index: 0,
        madeAt: now,
        answers: {},
        unanswered: 0,
        changedAt: now,
        previous: null,
      };
      return room;
    }

    case 'answer': {
      if (!round || !player.game || event.question !== questionId(round)) {
        // The first answer counts; the same one sent again after its result is only late.
        throw new RoomError('late');
      }
      player.game.got = round.index;
      if (round.answers[player.seat]) return room;
      const question = round.questions[round.index];
      const { openAt } = questionTimes(round);
      const known = new Set(question.options.map((o) => o.id));
      const wanted = question.kind === 'order' ? question.options.length : 1;
      if (event.choice.length !== wanted || new Set(event.choice).size !== wanted || !event.choice.every((id) => known.has(id))) {
        throw new RoomError('invalid');
      }
      if (
        !Number.isFinite(event.usedMs) ||
        event.usedMs < ROOM_TIMES.fastestAnswer ||
        event.usedMs > answerTime(question.kind, round.slow) ||
        event.usedMs > now - openAt + ROOM_TIMES.tolerance
      ) {
        throw new RoomError('invalid');
      }
      round.answers[player.seat] = { right: isRightChoice(question, event.choice), usedMs: event.usedMs, at: now };
      const next = advance(room, now);
      // The last to answer receives the next question with this very reply.
      const me = next.players.find((p) => p.key === event.key);
      if (next.round && me?.game) me.game.got = next.round.index;
      return next;
    }

    case 'again':
      if (!player.game) player.ready = true;
      return room;

    case 'remove': {
      asHost();
      const target = room.players.find((p) => p.seat === event.seat);
      if (!target || target === player) throw new RoomError('invalid');
      room.removed.push(target.key);
      room.players = room.players.filter((p) => p !== target);
      return room;
    }

    case 'leave':
    case 'erase': {
      const stays = event.type === 'leave' && round && player.game;
      if (stays) player.game!.left = true; // may come back to this round with the same code
      else room.players = room.players.filter((p) => p !== player);
      if (event.type === 'erase') {
        const { seat } = player;
        const without = (list: Standing[]) => list.filter((s) => s.seat !== seat);
        if (round) delete round.answers[seat];
        for (const result of [round?.previous, room.last?.result]) {
          if (!result) continue;
          delete result.marks[seat];
          result.standings = without(result.standings);
        }
        if (room.last) {
          room.last.standings = without(room.last.standings);
          delete room.last.missed[seat];
        }
      }
      if (round) {
        round.changedAt = now;
        if (room.players.filter((p) => p.game && !p.game.left).length < MIN_PLAYERS) endRound(room, 'alone', now);
      }
      if (room.players.length === 0) room.closed = true;
      return advance(room, now);
    }
  }
}

// ---------------------------------------------------------------------------
// What one phone may see
// ---------------------------------------------------------------------------

export interface ResultView {
  question: string;
  at: number;
  mark: 'right' | 'wrong' | 'none';
  points: number;
  right: string[];
  passageText: string;
  standings: Standing[];
}
export interface QuestionView extends RoomPrompt {
  id: string;
  /** 1, 2, 3… */
  number: number;
  options: RoomOption[];
  showAt: number;
  openAt: number;
  closeAt: number;
}
export interface RoomView {
  /** The server's clock. */
  now: number;
  code: string;
  me: number;
  host: number;
  players: { seat: number; profile: CircleProfile; ready: boolean; playing: boolean; away: boolean }[];
  settings: RoomSettings;
  /** Hadiths that all those who would play have learned. */
  common: number;
  canStart: boolean;
  round: null | {
    total: number;
    /** False: came during the round, and enters with the next one. */
    playing: boolean;
    points: number;
    question: QuestionView | null;
    /** Seats that answered: never whether they were right. */
    answered: number[];
    previous: ResultView | null;
  };
  last: null | {
    reason: EndReason;
    points: number;
    result: ResultView | null;
    standings: Standing[];
    /** This learner's own only. */
    missed: { title: string; text: string }[];
  };
}

/** Another order for every phone. Pieces to put in order never arrive already in order. */
function optionsFor(room: Room, round: Round, seat: number): RoomOption[] {
  const question = round.questions[round.index];
  const random = createSeededRandom(`${room.seed}:${questionId(round)}:${seat}`);
  for (;;) {
    const options = question.options
      .map((option) => ({ option, at: random() }))
      .sort((a, b) => a.at - b.at)
      .map((x) => x.option);
    if (question.kind !== 'order' || !isRightChoice(question, options.map((o) => o.id))) return options;
  }
}

function resultFor(result: Result | null, question: RoomQuestion | null, roundNumber: number, seat: number): ResultView | null {
  if (!result || !question) return null;
  const mark = result.marks[seat];
  return {
    question: `${roundNumber}.${result.index}`,
    at: result.at,
    mark: mark ? (mark.right ? 'right' : 'wrong') : 'none',
    points: mark?.points ?? 0,
    right: question.right,
    passageText: question.passageText,
    standings: result.standings,
  };
}

export function viewRoom(room: Room, key: string, now: number): RoomView {
  const me = room.players.find((p) => p.key === key);
  if (!me || me.game?.left) throw new RoomError('not_here');
  const { round, last } = room;
  const starters = startersOf(room, now);
  const common = commonHadiths(starters).length;

  let question: QuestionView | null = null;
  if (round && me.game) {
    const { kind, hadithOrder, title, text, gap } = round.questions[round.index];
    question = {
      id: questionId(round),
      number: round.index + 1,
      kind,
      hadithOrder,
      title,
      ...(text === undefined ? {} : { text }),
      ...(gap === undefined ? {} : { gap }),
      options: optionsFor(room, round, me.seat),
      ...questionTimes(round),
    };
  }
  return {
    now,
    code: room.code,
    me: me.seat,
    host: room.host,
    players: room.players
      .filter((p) => !p.game?.left)
      .map((p) => ({ seat: p.seat, profile: p.profile, ready: p.ready, playing: Boolean(p.game), away: !isHere(room, p, now) })),
    settings: room.settings,
    common,
    canStart: !round && starters.length >= MIN_PLAYERS && common >= MIN_HADITHS,
    round: round && {
      total: round.questions.length,
      playing: Boolean(me.game),
      points: me.game?.points ?? 0,
      question,
      answered: me.game ? Object.keys(round.answers).map(Number) : [],
      previous: me.game ? resultFor(round.previous, round.previous && round.questions[round.previous.index], round.number, me.seat) : null,
    },
    last:
      last && last.standings.some((s) => s.seat === me.seat)
        ? {
            reason: last.reason,
            points: last.standings.find((s) => s.seat === me.seat)!.points,
            result: resultFor(last.result, last.question, room.rounds, me.seat),
            standings: last.standings,
            missed: last.missed[me.seat] ?? [],
          }
        : null,
  };
}
