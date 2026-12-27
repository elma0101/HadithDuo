/** The rows of the case tables that the engine decides, with a clock given by the test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advance, answerPoints, answerTime, applyEvent, createRoom, questionId, questionTimes, readingTime, ROOM_TIMES, RoomError, viewRoom,
  type Room, type RoomErrorCode, type RoomEvent, type RoomSettings,
} from './roomEngine';

const T0 = 1_800_000_000_000;
const H = ['nawawi-1', 'nawawi-2', 'nawawi-3', 'nawawi-4', 'nawawi-5'];
const FIVE: RoomSettings = { questions: 5, slow: false };
const profile = (n: number) => ({ noun: n, adjective: n, emblem: n });

/** A room and its clock. Players are called a, b, c… */
class Table {
  room: Room;
  now = T0;
  constructor(names = 'ab', settings = FIVE) {
    this.room = createRoom('12345', 'seed', { key: names[0], profile: profile(0), learned: H }, settings, this.now);
    for (const [i, key] of [...names].entries()) if (i > 0) this.enter(key, { profile: profile(i) });
  }
  do(event: RoomEvent) {
    this.room = applyEvent(this.room, event, this.now);
    return this;
  }
  enter(key: string, more: { profile?: ReturnType<typeof profile>; learned?: string[] } = {}) {
    return this.do({ type: 'enter', key, profile: profile(0), learned: H, ...more });
  }
  start() {
    this.do({ type: 'start', key: this.room.players.find((p) => p.seat === this.room.host)!.key });
    return this.seen();
  }
  at(time: number) {
    this.now = time;
    this.room = advance(this.room, time);
    return this;
  }
  wait = (ms: number) => this.at(this.now + ms);
  /** Those phones receive the question (all of them by default). */
  seen(names = this.room.players.map((p) => p.key).join('')) {
    for (const key of names) if (this.room.players.some((p) => p.key === key && !p.game?.left)) this.do({ type: 'seen', key });
    return this;
  }
  get round() {
    return this.room.round!;
  }
  get times() {
    return questionTimes(this.round);
  }
  get question() {
    return this.round.questions[this.round.index];
  }
  /** Answers at `usedMs` after the opening, received at once. */
  answer(key: string, usedMs: number, right = true) {
    this.at(Math.max(this.now, this.times.openAt + usedMs));
    const { options, right: good, kind } = this.question;
    const wrong = kind === 'order' ? [...good].reverse() : [options.find((o) => !good.includes(o.id))!.id];
    return this.do({ type: 'answer', key, question: questionId(this.round), choice: right ? good : wrong, usedMs });
  }
  view = (key: string) => viewRoom(this.room, key, this.now);
  player = (key: string) => this.room.players.find((p) => p.key === key)!;
}
const refuses = (run: () => unknown, code: RoomErrorCode) => assert.throws(run, (err) => err instanceof RoomError && err.code === code);

test('points at 0 s, half time and the last moment; none for a wrong answer', () => {
  assert.equal(answerPoints(true, 0, 15_000), 150);
  assert.equal(answerPoints(true, 7_500, 15_000), 125);
  assert.equal(answerPoints(true, 15_000, 15_000), 100);
  assert.equal(answerPoints(false, 0, 15_000), 0);
});

test('time to read: 1.2 s + 0.25 s a word, between 2 and 5 s, twice as long in «أطول»', () => {
  const prompt = (words: number) => ({ kind: 'next' as const, hadithOrder: 1, title: 't', text: Array(words).fill('كلمة').join(' ') });
  assert.equal(readingTime(prompt(0), false), 2_000);
  assert.equal(readingTime(prompt(8), false), 3_200);
  assert.equal(readingTime(prompt(40), false), 5_000);
  assert.equal(readingTime(prompt(40), true), 10_000);
  assert.deepEqual([answerTime('next', false), answerTime('gap', false), answerTime('order', false), answerTime('order', true)], [15_000, 15_000, 30_000, 60_000]);
});

// --- Entering ---------------------------------------------------------------

test('ten players at most; a removed one cannot come back; three learned hadiths are needed', () => {
  const t = new Table('abcdefghij');
  refuses(() => t.enter('k'), 'full');
  t.do({ type: 'remove', key: 'a', seat: 2 });
  refuses(() => t.enter('b'), 'removed');
  refuses(() => t.enter('k', { learned: H.slice(0, 2) }), 'locked');
  t.enter('k');
  assert.equal(t.room.players.length, 10);
});

test('the same name as someone else: another adjective', () => {
  const t = new Table('a');
  t.enter('b', { profile: profile(0) });
  const [a, b] = t.room.players.map((p) => p.profile);
  assert.equal(a.noun, b.noun);
  assert.notEqual(a.adjective, b.adjective);
});

test('entering during a round: waits inside, and plays the next one', () => {
  const t = new Table('ab').start();
  t.wait(8_000).enter('c');
  assert.equal(t.view('c').round!.playing, false);
  assert.equal(t.view('c').round!.question, null);
  t.answer('a', 1_000).answer('b', 1_000);
  assert.equal(t.round.index, 1, 'nobody waits for c');
  assert.deepEqual(t.view('a').round!.previous!.standings.map((s) => s.seat), [1, 2]);
});

test('entering twice is the same seat', () => {
  const t = new Table('ab').enter('b');
  assert.equal(t.room.players.length, 2);
});

// --- Before the start -------------------------------------------------------

test('the round cannot start alone, nor with fewer than 3 hadiths in common', () => {
  const t = new Table('a');
  assert.equal(t.view('a').canStart, false);
  refuses(() => t.start(), 'cannot_start');
  t.enter('b', { learned: ['nawawi-1', 'nawawi-2', 'nawawi-9'] });
  assert.equal(t.view('a').common, 2);
  refuses(() => t.start(), 'cannot_start');
  t.do({ type: 'leave', key: 'b' }).enter('c');
  assert.equal(t.view('a').canStart, true);
});

test('questions come only from hadiths that every player learned', () => {
  const t = new Table('a');
  t.enter('b', { learned: ['nawawi-3', 'nawawi-4', 'nawawi-5', 'nawawi-9'] }).start();
  for (const q of t.round.questions) assert.ok([3, 4, 5].includes(q.hadithOrder));
});

test('only the host changes the settings, starts and removes', () => {
  const t = new Table('ab');
  refuses(() => t.do({ type: 'settings', key: 'b', settings: FIVE }), 'not_host');
  refuses(() => t.do({ type: 'start', key: 'b' }), 'not_host');
  refuses(() => t.do({ type: 'remove', key: 'b', seat: 1 }), 'not_host');
  refuses(() => t.do({ type: 'remove', key: 'a', seat: 1 }), 'invalid');
  refuses(() => t.do({ type: 'start', key: 'x' }), 'not_here');
});

test('the host leaves, or is silent for 30 s: the next player is the host', () => {
  const left = new Table('abc').do({ type: 'leave', key: 'a' });
  assert.equal(left.room.host, 2);
  const silent = new Table('abc');
  silent.wait(20_000).seen('bc').wait(9_999);
  assert.equal(silent.room.host, 1);
  silent.wait(1);
  assert.equal(silent.room.host, 2);
  silent.seen('a');
  assert.equal(silent.room.host, 2, 'coming back does not take the place again');
});

test('a silent player does not stop the others from starting', () => {
  const t = new Table('abc');
  t.wait(29_000).seen('ab').wait(2_000);
  assert.equal(t.view('a').players[2].away, true);
  t.start();
  assert.equal(t.player('c').game, null);
});

test('30 minutes without activity close the room; asking for news is not activity', () => {
  const t = new Table('ab');
  t.wait(29 * 60_000).seen().wait(59_999);
  assert.equal(t.room.closed, false);
  assert.equal(t.wait(1).room.closed, true);
});

// --- During the round -------------------------------------------------------

test('the timetable: lamps, reading, scrolls; the result as soon as everyone has answered', () => {
  const t = new Table('ab').start();
  const { showAt, openAt, closeAt } = t.times;
  assert.equal(showAt, T0 + ROOM_TIMES.countdown);
  assert.equal(openAt, showAt + readingTime(t.question, false));
  assert.equal(closeAt, openAt + answerTime(t.question.kind, false));
  t.answer('a', 1_000);
  assert.deepEqual(t.view('b').round!.answered, [1]);
  assert.equal(t.view('b').round!.previous, null, 'b still sees no result');
  t.answer('b', 2_000, false);
  assert.equal(t.round.index, 1);
  const [a, b] = [t.view('a').round!.previous!, t.view('b').round!.previous!];
  assert.deepEqual([a.mark, b.mark, b.points], ['right', 'wrong', 0]);
  assert.equal(t.times.showAt, t.now + ROOM_TIMES.result + ROOM_TIMES.standings);
});

test('the right answer never leaves before the result, nor the marks of others at any time', () => {
  const t = new Table('ab').start();
  t.answer('a', 1_000);
  for (const key of ['a', 'b']) {
    const sent = JSON.stringify(t.view(key));
    for (const secret of ['"right"', 'passageText', 'learned', 'missed', '"key"', 'seed', t.question.passage]) {
      assert.ok(!sent.includes(secret), `${key} received ${secret}`);
    }
  }
  t.answer('b', 1_000, false);
  assert.ok(!JSON.stringify(t.view('a')).includes('"wrong"'), 'a does not learn that b was wrong');
});

test('an answer may arrive until closeAt + 1.5 s, and then no more', () => {
  const t = new Table('ab').start();
  t.answer('a', 1_000);
  const { closeAt } = t.times;
  const id = questionId(t.round);
  const choice = t.question.right;
  const usedMs = answerTime(t.question.kind, false);
  t.at(closeAt + 1_499);
  const late = structuredClone(t.room);
  t.do({ type: 'answer', key: 'b', question: id, choice, usedMs });
  assert.equal(t.player('b').game!.points, 100);
  refuses(() => applyEvent(late, { type: 'answer', key: 'b', question: id, choice, usedMs }, closeAt + 1_500), 'late');
});

test('the same answer twice, or a second one: the first counts', () => {
  const t = new Table('abc').start();
  t.answer('a', 1_000, false).answer('a', 2_000, true);
  assert.equal(t.round.answers[1].right, false);
  assert.equal(t.round.answers[1].usedMs, 1_000);
});

test('two last answers at the same moment move the room once', () => {
  const t = new Table('ab').start();
  t.at(t.times.openAt + 2_000);
  const answer = (key: string): RoomEvent => ({ type: 'answer', key, question: questionId(t.round), choice: t.question.right, usedMs: 2_000 });
  const [first, second] = [answer('a'), answer('b')];
  t.do(first).do(second);
  assert.equal(t.round.index, 1);
  assert.equal(advance(t.room, t.now), t.room, 'moving it again changes nothing');
  const { standings } = t.view('a').round!.previous!;
  assert.deepEqual(standings.map((s) => s.place), [1, 1]);
});

test('impossible times and choices are refused', () => {
  const t = new Table('ab').start();
  t.at(t.times.openAt + 1_000);
  const send = (more: object) => () => t.do({ type: 'answer', key: 'a', question: questionId(t.round), choice: t.question.right, usedMs: 900, ...more } as RoomEvent);
  refuses(send({ usedMs: 299 }), 'invalid');
  refuses(send({ usedMs: 2_501 }), 'invalid'); // more than what passed here, tolerance included
  refuses(send({ usedMs: NaN }), 'invalid');
  refuses(send({ choice: [] }), 'invalid');
  refuses(send({ choice: ['z'] }), 'invalid');
  refuses(send({ choice: [t.question.options[0].id, t.question.options[0].id] }), 'invalid');
  t.at(t.times.closeAt + 1_000);
  refuses(send({ usedMs: answerTime(t.question.kind, false) + 1 }), 'invalid');
  send({ usedMs: 900 })();
});

test('equal points: the smaller total time; equal time too: the same place', () => {
  const t = new Table('abc').start();
  t.answer('a', 1_000, false).answer('b', 2_000, false).answer('c', 2_000, false);
  assert.deepEqual(t.view('a').round!.previous!.standings.map((s) => [s.seat, s.place]), [[1, 1], [2, 2], [3, 2]]);
});

test('a phone that did not come for the question is waited for 10 s only', () => {
  const t = new Table('abc').start();
  t.answer('c', 1_000).answer('a', 1_000).answer('b', 1_000).seen('ab');
  const shown = t.round.madeAt;
  t.answer('a', 300).answer('b', 300);
  const both = t.now;
  const expected = Math.max(both, shown + ROOM_TIMES.absent);
  if (expected > both) assert.equal(t.at(expected - 1).round.index, 1);
  assert.equal(t.at(expected).round.index, 2);
});

test('the last to answer has the next question with the reply, and is waited for', () => {
  const t = new Table('ab').start();
  t.answer('a', 1_000).answer('b', 2_000).seen('a').answer('a', 1_000);
  t.at(t.times.closeAt);
  assert.equal(t.round.index, 1);
});

test('someone who thinks for long is still waited for', () => {
  const t = new Table('ab').start();
  t.answer('a', 1_000);
  t.at(t.times.closeAt + ROOM_TIMES.grace - 1);
  assert.equal(t.round.index, 0);
  t.wait(1);
  assert.equal(t.round.index, 1);
  assert.equal(t.view('b').round!.previous!.mark, 'none');
});

test('nobody answers two questions in a row: the round stops, the room stays open', () => {
  const t = new Table('ab').start();
  t.wait(3 * 60_000);
  assert.equal(t.room.round, null);
  assert.equal(t.room.last!.reason, 'stalled');
  assert.equal(t.room.closed, false);
  const again = new Table('ab').start();
  again.at(again.times.closeAt + ROOM_TIMES.grace).seen().answer('a', 1_000);
  again.at(again.times.closeAt + ROOM_TIMES.grace).seen();
  again.at(again.times.closeAt + ROOM_TIMES.grace);
  assert.ok(again.room.round, 'an answer in between starts the count again');
});

test('leaving: the others go on; the last one alone gets no victory', () => {
  const t = new Table('abc').start();
  t.answer('a', 1_000).answer('b', 1_000).do({ type: 'leave', key: 'c' });
  assert.equal(t.round.index, 1, 'nobody waits for c any more');
  refuses(() => t.view('c'), 'not_here');
  t.do({ type: 'leave', key: 'b' });
  assert.equal(t.room.round, null);
  assert.equal(t.room.last!.reason, 'alone');
  assert.deepEqual(t.room.players.map((p) => p.key), ['a']);
});

test('the host leaves during the round: it goes on with another host', () => {
  const t = new Table('abc').start();
  t.answer('a', 1_000).do({ type: 'leave', key: 'a' });
  assert.equal(t.room.host, 2);
  assert.ok(t.room.round);
});

test('coming back during the round with the same points', () => {
  const t = new Table('abc').start();
  t.answer('c', 1_000).answer('a', 1_000).answer('b', 1_000);
  const { points } = t.player('c').game!;
  t.do({ type: 'leave', key: 'c' }).enter('c');
  assert.equal(t.view('c').round!.points, points);
  assert.equal(t.view('c').round!.playing, true);
});

test('erasing a learner leaves no trace in the round', () => {
  const t = new Table('abc').start();
  t.answer('a', 1_000).answer('b', 1_000).answer('c', 1_000).answer('c', 1_000);
  t.do({ type: 'erase', key: 'c' });
  assert.ok(!t.room.players.some((p) => p.key === 'c'));
  assert.ok(!JSON.stringify([t.round.previous, t.round.answers]).includes('"seat":3'));
  assert.equal(t.round.answers[3], undefined);
  assert.equal(t.round.previous!.marks[3], undefined);
});

// --- After the round --------------------------------------------------------

test('a whole round, its end screen, and another one with unused passages', () => {
  const t = new Table('ab').start();
  const first = t.round.questions.map((q) => q.passage);
  for (let i = 0; i < 5; i++) t.seen().answer('a', 1_000).answer('b', 1_000, i !== 2);
  assert.equal(t.room.round, null);
  const [a, b] = [t.view('a').last!, t.view('b').last!];
  assert.equal(a.reason, 'done');
  assert.deepEqual(a.standings.map((s) => s.seat), [1, 2]);
  assert.deepEqual([a.missed.length, b.missed.length], [0, 1], 'only one’s own missed passages');
  assert.equal(b.result!.mark, 'right');
  assert.equal(t.view('a').canStart, false, 'nobody pressed «جولة أخرى» yet');

  t.do({ type: 'again', key: 'b' }).start();
  assert.equal(t.round.questions.filter((q) => first.includes(q.passage)).length, 0);
  assert.equal(t.view('a').last, null);
});

test('a room asleep during a round wakes up in the right state', () => {
  const step = new Table('ab').start();
  const jump = new Table('ab').start();
  for (let i = 0; i < 300; i++) step.wait(500);
  jump.wait(150_000);
  assert.deepEqual(step.room, jump.room);
});

test('the options come in another order on each phone, and pieces never in the right order', () => {
  const t = new Table('abcdefghij', { questions: 15, slow: false }).start();
  const seen = new Set<string>();
  for (const key of 'abcdefghij') seen.add(t.view(key).round!.question!.options.map((o) => o.id).join(''));
  assert.ok(seen.size > 3);
  for (let i = 0; i < 15; i++) {
    t.round.index = i;
    if (t.question.kind !== 'order') continue;
    for (const key of 'abcdefghij') {
      assert.notDeepEqual(t.view(key).round!.question!.options.map((o) => o.id), t.question.right);
    }
  }
});
