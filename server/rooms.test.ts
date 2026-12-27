/**
 * The rooms through their routes, with simulated phones that use the app's own client. Time is
 * simulated too: a whole round takes a second. Runs on the in-memory store, and also on a real
 * Postgres when `TEST_DATABASE_URL` is set (its rooms are erased; with circle.test.ts, run the
 * files one after the other: `--test-concurrency=1`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { listHadiths } from '../src/content/registry.ts';
import { createRoomClient, type RoomReply } from '../src/logic/roomClient.ts';
import type { RoomView } from '../src/logic/roomEngine.ts';
import { ROOM_PROTOCOL } from '../src/logic/roomTypes.ts';
import { createApp } from './app.ts';
import { createPostgresStore } from './circlePostgres.ts';
import { createMemoryStore, type CircleStore } from './circleStore.ts';
import { createCodeGuard, createRoomService } from './roomService.ts';
import { createMemoryRoomStore, type RoomStore } from './roomStore.ts';

const START = Date.UTC(2027, 0, 2, 8);
const NO_LIMIT = { windowMs: 1000, max: 1e6 };
const NO_LIMITS = { create: NO_LIMIT, join: NO_LIMIT, state: NO_LIMIT, act: NO_LIMIT };
const LEARNED = listHadiths().slice(0, 5).map((h) => h.id);
const SETTINGS = { questions: 10, slow: false };
const newToken = () => randomBytes(32).toString('base64url');

const url = process.env.TEST_DATABASE_URL;
if (url) assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'TEST_DATABASE_URL must be a local database');
const postgresStore = url ? createPostgresStore(url) : null;
if (postgresStore) test.after(() => postgresStore.close());

type Json = Record<string, any>;
/** Runs what is planned in the order of its time, without waiting. */
class Clock {
  now = START;
  private tasks: { at: number; n: number; run: () => unknown }[] = [];
  private n = 0;
  private busy = 0;
  /** Real work (a request, the database) takes no simulated time, but the clock waits for it. */
  async real<T>(work: Promise<T>): Promise<T> {
    this.busy++;
    try {
      return await work;
    } finally {
      this.busy--;
    }
  }
  later(run: () => unknown, ms: number): () => void {
    const task = { at: this.now + Math.max(0, ms), n: this.n++, run };
    this.tasks.push(task);
    return () => void (this.tasks = this.tasks.filter((t) => t !== task));
  }
  sleep = (ms: number) => new Promise<void>((done) => this.later(done, ms));
  async runUntil(done: () => boolean, limitMs: number): Promise<void> {
    const end = this.now + limitMs;
    while (!done()) {
      this.tasks.sort((a, b) => a.at - b.at || a.n - b.n);
      const task = this.tasks.shift();
      assert.ok(task && task.at <= end, 'the simulated time ran out');
      this.now = task.at;
      await task.run();
      do await new Promise((r) => setImmediate(r));
      while (this.busy > 0);
      await new Promise((r) => setImmediate(r));
    }
  }
}

interface World {
  clock: Clock;
  rooms: RoomStore;
  call(method: string, path: string, token?: string | null, body?: unknown): Promise<{ status: number; body: Json }>;
  create(token: string, more?: Json): Promise<Json>;
  join(token: string, code: string, more?: Json): Promise<{ status: number; body: Json }>;
}

function onEachStore(name: string, run: (w: World) => Promise<void>, options: { limits?: boolean } = {}) {
  for (const kind of postgresStore ? ['memory', 'postgres'] : ['memory']) {
    test(`${name} [${kind}]`, async () => {
      const clock = new Clock();
      let circleStore: CircleStore = createMemoryStore();
      let rooms: RoomStore = createMemoryRoomStore();
      if (kind === 'postgres') {
        circleStore = postgresStore!;
        rooms = postgresStore!.rooms;
        await rooms.transaction((ops) => ops.erase({ idleSince: 1e15, closedBefore: 1e15 }));
      }
      const app = await createApp({
        production: true,
        apiOnly: true,
        transcriptionProvider: null,
        allowedOrigins: [],
        recitationDailyLimit: 60,
        circleStore,
        roomStore: rooms,
        roomLimits: options.limits ? undefined : NO_LIMITS,
        now: () => new Date(clock.now),
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise((r) => server.once('listening', r));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
      const call: World['call'] = async (method, path, token, body) => {
        const res = await fetch(base + path, {
          method,
          headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        return { status: res.status, body: text ? JSON.parse(text) : {} };
      };
      const entrant = { protocol: ROOM_PROTOCOL, noun: 1, adjective: 1, emblem: 1, learned: LEARNED };
      try {
        await run({
          clock,
          rooms,
          call,
          create: async (token, more = {}) => {
            const res = await call('POST', '/rooms/create', token, { ...entrant, ...SETTINGS, ...more });
            assert.equal(res.status, 201);
            return res.body;
          },
          join: (token, code, more = {}) => call('POST', '/rooms/join', token, { ...entrant, code, ...more }),
        });
      } finally {
        await new Promise((r) => server.close(r));
      }
    });
  }
}

/** A phone: the app's client, a network with its own delay, a clock that may be wrong, and someone who answers. */
function createPhone(w: World, options: { delay?: number; clockError?: number; think?: number; cut?: () => boolean; right?: boolean } = {}) {
  const { delay = 80, clockError = 0, think = 3_000, cut = () => false, right = true } = options;
  const token = newToken();
  const phoneNow = () => w.clock.now + clockError;
  const phone = {
    token,
    requests: 0,
    asked: [] as { action: string; at: number; open: boolean }[],
    views: [] as RoomView[],
    answers: [] as { question: string; choice: string[]; usedMs: number }[],
    offsets: [] as number[],
    client: null as unknown as ReturnType<typeof createRoomClient>,
    async send(method: string, path: string, body?: unknown): Promise<RoomReply> {
      phone.requests++;
      await w.clock.sleep(delay / 2);
      if (cut()) {
        await w.clock.sleep(delay / 2);
        return { ok: false, problem: 'offline' };
      }
      const res = await w.clock.real(w.call(method, `/rooms/${path}`, token, body));
      await w.clock.sleep(delay / 2);
      if (cut()) return { ok: false, problem: 'offline' };
      return res.status < 300 ? { ok: true, view: res.body as RoomView } : { ok: false, problem: res.body.code };
    },
    async enter(path: 'create' | 'join', more: Json) {
      const sentAt = phoneNow();
      const reply = await phone.send('POST', path, { protocol: ROOM_PROTOCOL, noun: 1, adjective: 1, emblem: 1, learned: LEARNED, ...more });
      assert.ok(reply.ok && reply.view);
      phone.client.enter(reply.view, sentAt);
      return reply.view;
    },
  };
  let planned = '';
  phone.client = createRoomClient({
    now: phoneNow,
    later: (run, ms) => w.clock.later(run, ms),
    call: (action, body) => {
      const { view, answered } = phone.client.state();
      const q = view?.round?.question;
      const time = w.clock.now;
      const open = Boolean(q && view!.round!.playing && answered !== q.id && time >= q.openAt && time < q.closeAt);
      phone.asked.push({ action, at: time, open });
      return phone.send(action === 'answer' ? 'POST' : 'GET', action, body);
    },
    onChange: ({ view }) => {
      if (!view) return;
      phone.views.push(view);
      phone.offsets.push(phone.client.serverNow() - w.clock.now);
      const q = view.round?.question;
      if (!q || planned === q.id) return;
      planned = q.id;
      // The scrolls open at `openAt` by the server's clock, as this phone knows it.
      const opens = Math.max(0, q.openAt - phone.client.serverNow());
      w.clock.later(async () => {
        const choice = await solve(w, view, right);
        if (phone.client.state().view?.round?.question?.id !== q.id) return;
        phone.answers.push({ question: q.id, choice, usedMs: think });
        phone.client.answer(choice, think);
      }, opens + think);
    },
  });
  return phone;
}
/** What a player who knows the hadith would press. */
async function solve(w: World, view: RoomView, right: boolean): Promise<string[]> {
  const room = await w.clock.real(w.rooms.transaction((ops) => ops.byCode(view.code)));
  const q = view.round!.question!;
  const index = Number(q.id.split('.')[1]);
  const answer = room?.round?.questions[index]?.right ?? [];
  if (right || q.kind === 'order') return answer;
  return [q.options.find((o) => !answer.includes(o.id))!.id];
}

onEachStore('a round of 10 questions with 4 phones: slow network, lost connection, clock 3 minutes wrong', async (w) => {
  let lost = false;
  const host = createPhone(w, { think: 3_000 });
  const slow = createPhone(w, { think: 5_000, delay: 2_400 });
  const dropped = createPhone(w, { think: 4_000, cut: () => lost });
  const wrongClock = createPhone(w, { think: 2_000, clockError: 3 * 60_000, delay: 200 });
  const phones = [host, slow, dropped, wrongClock];

  let ready = false;
  void (async () => {
    const { code } = await host.enter('create', SETTINGS);
    for (const p of phones.slice(1)) await p.enter('join', { code });
    await w.clock.sleep(4_000); // the friends arrive, the host looks at the list
    ready = true;
  })();
  await w.clock.runUntil(() => ready, 60_000);
  const waitingRequests = phones.reduce((sum, p) => sum + p.requests, 0);

  let started = false;
  void host.send('POST', 'start').then((reply) => {
    assert.ok(reply.ok && reply.view);
    host.client.update(reply.view);
    started = true;
  });
  await w.clock.runUntil(() => started, 5_000);

  const latest = (p: typeof host) => p.client.state().view!;
  // The connection of one phone is lost during question 4, and comes back during question 7.
  await w.clock.runUntil(() => (latest(host).round?.question?.number ?? 0) >= 4, 200_000);
  lost = true;
  await w.clock.runUntil(() => (latest(host).round?.question?.number ?? 0) >= 7, 200_000);
  assert.equal(dropped.client.state().lost, true, 'the phone knows that it is alone');
  lost = false;
  await w.clock.runUntil(() => phones.every((p) => latest(p).last), 400_000);
  const requests = phones.reduce((sum, p) => sum + p.requests, 0);

  // Everyone sees the same end.
  const ends = phones.map((p) => latest(p).last!);
  for (const end of ends) {
    assert.equal(end.reason, 'done');
    assert.deepEqual(end.standings, ends[0].standings);
  }
  // A slow network costs nothing, and a wrong clock neither.
  const answered = (p: typeof host) => p.views.map((v) => v.round?.previous ?? v.last?.result).filter((r) => r);
  for (const p of [host, slow, wrongClock]) {
    assert.equal(ends[phones.indexOf(p)].missed.length, 0);
    assert.ok(answered(p).every((r) => r!.mark === 'right' && r!.points >= 100));
  }
  assert.deepEqual(ends[0].standings.map((s) => s.seat), [4, 1, 2, 3]);
  // The lost phone missed some questions, kept its points and answered again afterwards.
  const missed = ends[2].missed.length;
  assert.ok(missed >= 2 && missed <= 4, `${missed} missed`);
  assert.ok(ends[2].points >= (10 - missed) * 100);
  // The clock difference is right to a tenth of a second.
  assert.ok(phones.every((p) => Math.abs(p.offsets.at(-1)!) < 100));
  // Never a question while the scrolls are open and unanswered (an answer is not a question).
  assert.deepEqual(phones.flatMap((p) => p.asked.filter((a) => a.open && a.action === 'state')), []);

  console.log(`    requests: ${requests - waitingRequests} for the round, ${waitingRequests} before it`);
  assert.ok(requests < 500, `${requests} requests`);
  for (const p of phones) p.client.stop();
});

onEachStore('two requests at the same moment move the room once', async (w) => {
  const [a, b] = [newToken(), newToken()];
  const { code } = await w.create(a);
  await w.join(b, code);
  await w.call('POST', '/rooms/start', a, {});
  const view = (await w.call('GET', '/rooms/state', b)).body as RoomView;
  const { id, openAt } = view.round!.question!;
  const choice = await solve(w, view, true);
  w.clock.now = openAt + 2_000;
  const answer = (token: string) => w.call('POST', '/rooms/answer', token, { question: id, choice, usedMs: 2_000 });
  const replies = await Promise.all([answer(a), answer(b), answer(a), answer(b)]);
  // Those that arrive after the result get «late», and the room has moved by one question.
  assert.ok(replies.every((r) => r.status === 200 || r.body.code === 'late'));
  const after = (await w.call('GET', '/rooms/state', a)).body as RoomView;
  assert.equal(after.round!.question!.number, 2);
  assert.deepEqual(after.round!.previous!.standings.map((s) => s.place), [1, 1]);
  assert.equal(after.round!.points, after.round!.previous!.points);
  const both = await Promise.all(Array.from({ length: 8 }, (_, i) => w.call('GET', '/rooms/state', i % 2 ? a : b)));
  assert.ok(both.every((r) => r.body.round.question.number === 2));
});

onEachStore('codes: 5 digits, wrong ones refused, 10 in 10 minutes', async (w) => {
  const [a, b] = [newToken(), newToken()];
  const { code } = await w.create(a);
  assert.match(code, /^[1-9]\d{4}$/);
  const wrong = code === '55555' ? '55556' : '55555';
  for (const bad of ['01234', '1234', 12345, 'abcde']) assert.equal((await w.join(b, bad as string)).status, 400);
  for (let i = 0; i < 10; i++) {
    const res = await w.join(b, wrong);
    assert.deepEqual([res.status, res.body.code], [404, 'no_room']);
  }
  assert.equal((await w.join(b, code)).body.code, 'too_many_codes');
  w.clock.now += 10 * 60_000;
  assert.equal((await w.join(b, code)).status, 200);
});

test('wrong codes are counted for the learner and for the address', () => {
  let now = 0;
  const guard = createCodeGuard({ max: 2, windowMs: 100, now: () => now });
  guard.count(['learner:a', 'address:1']);
  guard.count(['learner:b', 'address:1']);
  assert.equal(guard.isBlocked(['learner:c', 'address:1']), true);
  assert.equal(guard.isBlocked(['learner:a', 'address:2']), false);
  now = 100;
  assert.equal(guard.isBlocked(['learner:c', 'address:1']), false);
});

onEachStore('a code is not given again for 24 hours', async (w) => {
  const codes = ['11111', '11111', '22222', '11111'];
  const service = createRoomService({ store: w.rooms, now: () => w.clock.now, randomCode: () => codes.shift() ?? '33333' });
  const entrant = { profile: { noun: 1, adjective: 1, emblem: 1 }, learned: LEARNED };
  const settings = { questions: 5, slow: false } as const;
  const token = newToken();
  assert.equal((await service.create(token, entrant, settings)).code, '11111');
  await service.act(token, { type: 'leave' });
  assert.equal((await service.create(token, entrant, settings)).code, '22222');
  w.clock.now += 25 * 3_600_000;
  assert.equal((await service.create(token, entrant, settings)).code, '11111');
});

onEachStore('one room at a time: a new one leaves the first, a wrong code does not', async (w) => {
  const [a, b, c] = [newToken(), newToken(), newToken()];
  const first = await w.create(a);
  await w.join(b, first.code);
  const second = await w.create(c);
  await w.join(b, second.code === '55555' ? '55556' : '55555');
  assert.equal((await w.call('GET', '/rooms/state', b)).body.code, first.code);
  await w.join(b, second.code);
  assert.equal((await w.call('GET', '/rooms/state', b)).body.code, second.code);
  assert.equal((await w.call('GET', '/rooms/state', a)).body.players.length, 1);
});

onEachStore('nobody can do what is not theirs', async (w) => {
  const [a, b] = [newToken(), newToken()];
  const { code } = await w.create(a);
  await w.join(b, code);
  const status = async (path: string, token: string | null, body: Json = {}) => {
    const res = await w.call('POST', `/rooms/${path}`, token, body);
    return [res.status, res.body.code];
  };
  for (const [path, body] of [['start', {}], ['settings', SETTINGS], ['remove', { seat: 1 }]] as const) {
    assert.deepEqual(await status(path, b, body), [403, 'not_host']);
    assert.deepEqual(await status(path, newToken(), body), [404, 'not_here']);
    assert.deepEqual(await status(path, null, body), [404, 'not_here']);
  }
  assert.deepEqual(await status('settings', a, { questions: 7, slow: false }), [400, 'invalid']);
  assert.deepEqual(await status('answer', a, { question: '1.0', choice: ['<b>'], usedMs: 1000 }), [400, 'invalid']);
  assert.deepEqual(await status('remove', a, { seat: 2 }), [200, code]);
  assert.equal((await w.call('GET', '/rooms/state', b)).body.code, 'not_here');
  assert.equal((await w.join(b, code)).body.code, 'removed');
});

onEachStore('an old app is told to update; a room is not entered with fewer than 3 hadiths', async (w) => {
  const { code } = await w.create(newToken());
  const old = await w.join(newToken(), code, { protocol: 0 });
  assert.deepEqual([old.status, old.body.code], [426, 'update']);
  assert.equal((await w.join(newToken(), code, { learned: LEARNED.slice(0, 2) })).body.code, 'locked');
  assert.equal((await w.join(newToken(), code, { learned: [...LEARNED.slice(0, 2), 'nawawi-99', 'x'] })).body.code, 'locked');
});

onEachStore('a closed room is erased, and nothing of its players stays', async (w) => {
  const [a, b] = [newToken(), newToken()];
  const { code } = await w.create(a);
  await w.join(b, code);
  w.clock.now += 30 * 60_000;
  assert.equal((await w.join(newToken(), code)).body.code, 'no_room');
  assert.equal((await w.call('GET', '/rooms/state', a)).status, 404);
  // Another one that nobody asks about any more: the daily clean-up erases it.
  await w.create(a);
  w.clock.now += 30 * 60_000 + 1;
  assert.equal((await w.call('GET', '/circle/clean-up')).status, 204);
  assert.equal((await w.call('GET', '/rooms/state', a)).status, 404);
  await w.rooms.transaction(async (ops) => assert.equal(await ops.byCode(code), null));
});

onEachStore('erasing one’s data also erases one from the room', async (w) => {
  const joined = await w.call('POST', '/circle/join', null, { noun: 2, adjective: 2, emblem: 2, known: [] });
  const { token } = joined.body;
  const other = newToken();
  const { code } = await w.create(other);
  await w.join(token, code, { noun: 2, adjective: 2, emblem: 2 });
  assert.equal((await w.call('DELETE', '/circle/me', token)).status, 204);
  assert.equal((await w.call('GET', '/rooms/state', other)).body.players.length, 1);
  assert.equal((await w.call('GET', '/rooms/state', token)).status, 404);
});

onEachStore('the limits let a whole round of ten friends behind one address pass, and stop a flood', async (w) => {
  const token = newToken();
  await w.create(token);
  const all = await Promise.all(Array.from({ length: 600 }, () => w.call('GET', '/rooms/state', token)));
  assert.ok(all.every((r) => r.status === 200));
  let refused = 0;
  for (let i = 0; i < 40; i++) if ((await w.call('POST', '/rooms/create', newToken(), {})).status === 429) refused++;
  assert.equal(refused, 11);
}, { limits: true });

test('without a database the rooms say that they are not available', async () => {
  const app = await createApp({ production: true, apiOnly: true, transcriptionProvider: null, allowedOrigins: [], recitationDailyLimit: 60 });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/rooms/state`);
  assert.deepEqual([res.status, await res.json()], [503, { code: 'unavailable' }]);
  await new Promise((r) => server.close(r));
});
