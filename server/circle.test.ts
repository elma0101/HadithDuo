/**
 * The circle through its routes, with a clock given by the test. Runs on the in-memory store, and
 * also on a real Postgres when `TEST_DATABASE_URL` is set (its circle tables are emptied).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { getChainBossLinks, getHadithCards, listHadiths } from '../src/content/registry.ts';
import { CIRCLE_ADJECTIVES, CIRCLE_EMBLEMS, CIRCLE_NOUNS } from '../src/logic/circleNames.ts';
import { DAY_MS, firstDayOfWeek, utcDay, weekEndMs, weekOfDay } from '../src/logic/circleWeek.ts';
import { dayTotal } from '../src/logic/points.ts';
import { createApp } from './app.ts';
import { createPostgresStore, cleanDatabaseUrl } from './circlePostgres.ts';
import { bandOf, CIRCLE_SIZE, rankLearners } from './circleRules.ts';
import { createMemoryStore, type CircleStore, type DayOfLearner } from './circleStore.ts';
import { createReceiptSigner } from './receipts.ts';

const HOUR = 3_600_000;
/** Saturday 2027-01-02, 08:00 UTC: the first morning of a week. */
const SATURDAY = Date.UTC(2027, 0, 2, 8);
const SECRET = 'a test secret that is long enough 1234567890';
const NO_LIMIT = { windowMs: 1000, max: 1e6 };
const CARDS = listHadiths().flatMap((h) => getHadithCards(h.id).map((c) => c.id));
const [A, B, C] = CARDS;

type Json = Record<string, any>;
interface World {
  store: CircleStore;
  clock: { now: number };
  call(method: string, path: string, token?: string | null, body?: unknown): Promise<{ status: number; body: Json }>;
  join(profile?: Json, known?: Json[]): Promise<string>;
  /** Sends events; `at` is on the phone's clock, which can be wrong. */
  send(token: string, events: Json[], phoneClock?: number): Promise<number>;
  mine(token: string): Promise<Json>;
}

const url = process.env.TEST_DATABASE_URL;
// The tests erase the circle: never on a database that is not on this computer.
if (url) assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'TEST_DATABASE_URL must be a local database');
const postgresStore = url ? createPostgresStore(url) : null;
if (postgresStore) test.after(() => postgresStore.close());

function onEachStore(name: string, run: (w: World) => Promise<void>) {
  for (const kind of postgresStore ? ['memory', 'postgres'] : ['memory']) {
    test(`${name} [${kind}]`, async () => {
      if (kind === 'postgres') await postgresStore!.erase({ eventDay: 1e6, week: 1e6, activeDay: 1e6 });
      const store = kind === 'postgres' ? postgresStore! : createMemoryStore();
      const clock = { now: SATURDAY };
      const app = await createApp({
        production: true,
        apiOnly: true,
        transcriptionProvider: { name: 'mock', transcribe: async () => getHadithCards('nawawi-1')[0].text },
        allowedOrigins: [],
        recitationDailyLimit: 60,
        circleStore: store,
        pointsSecret: SECRET,
        circleLimits: { join: NO_LIMIT, use: NO_LIMIT, cleanUp: NO_LIMIT },
        now: () => new Date(clock.now),
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise((r) => server.once('listening', r));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/circle`;
      const call: World['call'] = async (method, path, token, body) => {
        const res = await fetch(base + path, {
          method,
          headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const text = await res.text();
        return { status: res.status, body: text ? JSON.parse(text) : {} };
      };
      let joined = 0;
      const world: World = {
        store,
        clock,
        call,
        join: async (profile = {}, known = []) => {
          const n = joined++;
          const name = { noun: n % CIRCLE_NOUNS.length, adjective: Math.floor(n / CIRCLE_NOUNS.length) % CIRCLE_ADJECTIVES.length, emblem: n % 12 };
          const res = await call('POST', '/join', null, { ...name, ...profile, known });
          assert.equal(res.status, 201);
          return res.body.token;
        },
        send: async (token, events, phoneClock = clock.now) =>
          (await call('POST', '/events', token, { sentAt: phoneClock, events: events.map((e) => ({ at: phoneClock, ...e })) })).status,
        mine: async (token) => (await call('GET', '/mine', token)).body,
      };
      try {
        await run(world);
      } finally {
        await new Promise((r) => server.close(r));
      }
    });
  }
}

const good = (passage: string, more: Json = {}) => ({ passage, rating: 'good', ...more });
const receipt = (at: number, targetId: string, score: number, targetType: 'card' | 'chainLink' = 'card') =>
  createReceiptSigner(SECRET, () => at)!.sign({ targetType, targetId, mode: 'full', score });

test('weeks go from Saturday 00:00 to Friday 24:00 UTC', () => {
  const week = weekOfDay(utcDay(SATURDAY));
  assert.equal(new Date(firstDayOfWeek(week) * DAY_MS).toISOString(), '2027-01-02T00:00:00.000Z');
  assert.equal(new Date(weekEndMs(week)).toISOString(), '2027-01-09T00:00:00.000Z');
  assert.equal(weekOfDay(utcDay(Date.UTC(2027, 0, 8, 23, 59, 59))), week);
  assert.equal(weekOfDay(utcDay(Date.UTC(2027, 0, 9))), week + 1);
});

test('equal points: the better precision, then who reached them first', () => {
  const row = (learnerId: string, points: number, precisionSum: number, recalls: number, lastAt: number, day = 1): DayOfLearner => ({
    learnerId, points, precisionSum, recalls, lastAt, day, noun: 0, adjective: 0, emblem: 0,
  });
  const order = rankLearners([row('late', 50, 140, 2, 9), row('early', 50, 140, 2, 5), row('precise', 50, 180, 2, 9), row('none', 0, 0, 0, 1), row('first', 40, 70, 1, 1), row('first', 11, 70, 1, 2, 2)]);
  assert.deepEqual(order.map((r) => [r.learnerId, r.place, r.points]), [['first', 1, 51], ['precise', 2, 50], ['early', 3, 50], ['late', 4, 50]]);
  assert.equal(rankLearners([row('a', 250, 0, 0, 1)])[0].points, dayTotal(250), 'the limit of each day');
});

test('levels: no previous week, under 300, 300 to 700, over 700', () => {
  assert.deepEqual([null, 0, 299, 300, 700, 701].map(bandOf), [0, 1, 1, 2, 2, 3]);
});

test('without a database the circle says so, and the rest works', async () => {
  const app = await createApp({ production: true, apiOnly: true, transcriptionProvider: null, allowedOrigins: [], recitationDailyLimit: 60 });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await fetch(`${base}/api/circle/mine`);
  assert.deepEqual([res.status, await res.json()], [503, { code: 'unavailable' }]);
  assert.equal((await (await fetch(`${base}/api/health`)).json()).circleAvailable, false);
  assert.equal((await fetch(`${base}/delete`)).status, 200);
  await new Promise((r) => server.close(r));
});

test('a database that fails answers «unavailable», without details', async () => {
  const store = { ...createMemoryStore(), learnerByToken: async () => Promise.reject(new Error('password=secret host')) };
  const app = await createApp({ production: true, apiOnly: true, transcriptionProvider: null, allowedOrigins: [], recitationDailyLimit: 60, circleStore: store });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const logged: unknown[] = [];
  const original = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/circle/mine`, { headers: { Authorization: `Bearer ${'x'.repeat(43)}` } });
    assert.deepEqual([res.status, await res.text()], [503, '{"code":"unavailable"}']);
    assert.ok(!String(logged).includes('secret'));
  } finally {
    console.error = original;
    await new Promise((r) => server.close(r));
  }
});

test('the database address loses only the option the driver does not know', () => {
  assert.equal(cleanDatabaseUrl('postgresql://u:p%40ss@h.neon.tech/db?sslmode=require&channel_binding=require'), 'postgresql://u:p%40ss@h.neon.tech/db?sslmode=require');
});

test('a receipt is read back, and any change makes it worthless', () => {
  const signer = createReceiptSigner(SECRET, () => SATURDAY)!;
  const text = signer.sign({ targetType: 'card', targetId: A, mode: 'full', score: 62 });
  const read = signer.read(text)!;
  assert.deepEqual([read.targetId, read.score, read.at], [A, 62, SATURDAY]);
  const [body, signature] = text.split('.');
  const better = Buffer.from(JSON.stringify({ ...read, score: 100 })).toString('base64url');
  const otherKey = createHmac('sha256', 'x'.repeat(40)).update(better).digest('base64url');
  for (const bad of [`${better}.${signature}`, `${better}.${otherKey}`, body, `${body}.`, `${text}.x`, '', null, 5, 'x'.repeat(2000)]) {
    assert.equal(signer.read(bad), null, String(bad).slice(0, 40));
  }
  assert.equal(createReceiptSigner('short'), null);
  assert.equal(createReceiptSigner(undefined), null);
});

onEachStore('the server counts the points itself: new, review, firmness, session', async (w) => {
  const me = await w.join({}, [{ passage: B, daysAgo: 7 }, { passage: C, daysAgo: 400 }, { passage: 'not-a-passage', daysAgo: 1 }]);
  assert.deepEqual((await w.mine(me)).rows, [], 'no circle before the first points');
  assert.equal(await w.send(me, [good(A, { points: 9999 }), good(B), { session: true }]), 204);
  const mine = await w.mine(me);
  assert.deepEqual(mine.points, { new: 11, review: 9, session: 20, total: 40 }, '15 × 0.7, 10 × 0.7 × 1.3, 20');
  assert.deepEqual(mine.rows, [{ place: 1, points: 40, noun: 0, adjective: 0, emblem: 0, me: true }]);
  assert.equal(mine.voicePrecision, null);
  assert.equal(mine.endsAt, weekEndMs(mine.week));
  await w.send(me, [good(C, { rating: 'hard', forgotten: true })]);
  assert.equal((await w.mine(me)).points.new, 11 + 6, 'last recalled long ago: like a new one, 15 × 0.4');
});

onEachStore('the same events twice, and a passage twice in a day, change nothing', async (w) => {
  const me = await w.join();
  const batch = [good(A), good(B), { session: true }];
  await w.send(me, [...batch, good(A, { rating: 'easy' })]);
  const once = await w.mine(me);
  await w.send(me, batch);
  await Promise.all([w.send(me, batch), w.send(me, batch), w.send(me, batch)]);
  assert.deepEqual(await w.mine(me), once);
});

onEachStore('a voice score counts only with a valid receipt, once, for its own passage', async (w) => {
  const me = await w.join();
  const mine = async () => (await w.mine(me)).points.total;
  const first = receipt(w.clock.now, A, 96);
  await w.send(me, [good(A, { receipt: first, voiceScore: 100, score: 100 })]);
  assert.equal(await mine(), 14, '15 × 0.96');
  assert.equal((await w.mine(me)).voicePrecision, 96);
  await w.send(me, [good(B, { receipt: first })]);
  assert.equal(await mine(), 14 + 11, 'a receipt for another passage: self-rating');
  await w.send(me, [good(C, { receipt: `${receipt(w.clock.now, C, 100)}x`, score: 100 })]);
  assert.equal(await mine(), 14 + 11 + 11, 'a changed receipt: self-rating');

  w.clock.now += DAY_MS;
  await w.send(me, [good(A, { receipt: first })]);
  assert.equal(await mine(), 36 + 7, 'used twice: self-rating');

  const friend = await w.join();
  await w.send(friend, [good(A, { receipt: receipt(w.clock.now - 3 * DAY_MS, A, 100) })]);
  assert.equal((await w.mine(friend)).points.total, 11, '3 days old: self-rating');
  await w.send(friend, [good(B, { receipt: receipt(w.clock.now, B, 59) })]);
  assert.equal((await w.mine(friend)).points.total, 11, 'under 60: nothing');
});

onEachStore('a receipt shared with a friend counts for one of them', async (w) => {
  const [me, friend] = [await w.join(), await w.join()];
  const shared = receipt(w.clock.now, A, 100);
  await w.send(me, [good(A, { receipt: shared })]);
  await w.send(friend, [good(A, { receipt: shared })]);
  assert.deepEqual([(await w.mine(me)).points.total, (await w.mine(friend)).points.total], [15, 11]);
});

onEachStore('a whole hadith: one receipt per link, for each of its passages', async (w) => {
  const link = getChainBossLinks('nawawi-2').find((l) => l.cardIds.length > 1)!;
  const me = await w.join();
  const one = receipt(w.clock.now, `nawawi-2:${link.passageOrder}`, 80, 'chainLink');
  await w.send(me, link.cardIds.map((id) => good(id, { receipt: one })));
  assert.equal((await w.mine(me)).points.total, 12 * link.cardIds.length);
  assert.equal((await w.mine(me)).voicePrecision, 80);
});

onEachStore('old events: at most 3 days, and only while the week is open', async (w) => {
  w.clock.now = SATURDAY + 4 * DAY_MS;
  const me = await w.join();
  const ago = (ms: number) => ({ at: w.clock.now - ms });
  await w.send(me, [good(A, ago(3 * DAY_MS + HOUR)), good(B, ago(3 * DAY_MS - HOUR)), { session: true, ...ago(4 * DAY_MS) }]);
  assert.equal((await w.mine(me)).points.total, 11, 'only the second one');
  await w.send(me, [good(A)]);
  assert.equal((await w.mine(me)).points.total, 11 + 8, 'the late one still tells when it was recalled: 10 × 0.7 × 1.15');

  w.clock.now = SATURDAY + 7 * DAY_MS;
  await w.send(me, [good(C, ago(12 * HOUR)), { session: true, ...ago(12 * HOUR) }]);
  const mine = await w.mine(me);
  assert.equal(mine.points.total, 0, 'last week is closed');
  assert.equal(mine.previous.points, 19);
});

onEachStore('a phone whose clock is wrong is counted on the server’s day', async (w) => {
  const me = await w.join();
  const wrong = w.clock.now + 400 * DAY_MS;
  await w.send(me, [good(A, { at: wrong - HOUR }), good(B, { at: wrong + 9 * DAY_MS })], wrong);
  assert.equal((await w.mine(me)).points.total, 22);
  await w.send(me, [good(A)], 0);
  assert.equal((await w.mine(me)).points.total, 22, 'the same day for the server');
});

onEachStore('the change of week: a new circle, last week’s result, and the best week only when true', async (w) => {
  const [me, other] = [await w.join(), await w.join()];
  await w.send(me, [good(A)]);
  await w.send(other, [good(A), good(B)]);
  const week = (await w.mine(me)).week;
  assert.equal((await w.mine(me)).previous, null);

  w.clock.now = SATURDAY + 7 * DAY_MS;
  let mine = await w.mine(me);
  assert.deepEqual([mine.week, mine.rows, mine.points.total], [week + 1, [], 0]);
  assert.deepEqual(mine.previous, { week, place: 2, size: 2, points: 11, best: false }, 'a first week is not a best week');
  await w.send(me, [good(A), good(B), good(C)]);

  w.clock.now += 7 * DAY_MS;
  mine = await w.mine(me);
  assert.deepEqual([mine.previous.week, mine.previous.place, mine.previous.best], [week + 1, 1, true]);
});

onEachStore('circles of 30, filled before another one begins, also when everyone arrives together', async (w) => {
  const tokens: string[] = [];
  for (let i = 0; i < 64; i++) tokens.push(await w.join());
  await Promise.all(tokens.map((t) => w.send(t, [good(A)])));
  const week = weekOfDay(utcDay(w.clock.now));
  assert.deepEqual((await w.store.circles(week)).map((c) => c.size), [CIRCLE_SIZE, CIRCLE_SIZE, 4]);
  const mine = await w.mine(tokens[0]);
  assert.equal(new Set(mine.rows.map((r: Json) => `${r.noun} ${r.adjective}`)).size, mine.rows.length);
  assert.equal(mine.rows.filter((r: Json) => r.me).length, 1);
  assert.ok(!JSON.stringify(mine).match(/[0-9a-f]{8}-[0-9a-f]{4}/), 'no id leaves the server');
});

onEachStore('from 90 learners on, circles are made by level', async (w) => {
  const tokens: string[] = [];
  for (let i = 0; i < 92; i++) tokens.push(await w.join());
  // Last week: the first ten earned over 300, the others a little.
  for (let d = 0; d < 7; d++) {
    w.clock.now = SATURDAY + d * DAY_MS;
    await Promise.all(tokens.slice(0, 10).map((t) => w.send(t, [...CARDS.slice(d * 5, d * 5 + 5).map((c) => good(c)), { session: true }])));
  }
  await Promise.all(tokens.slice(10).map((t) => w.send(t, [good(A)])));
  w.clock.now = SATURDAY + 7 * DAY_MS;
  await Promise.all(tokens.map((t) => w.send(t, [good(A)])));
  const fresh = await w.join();
  await w.send(fresh, [good(A)]);
  const circles = await w.store.circles(weekOfDay(utcDay(w.clock.now)));
  const sizeOf = (band: number) => circles.filter((c) => c.band === band).map((c) => c.size).sort((a, b) => b - a);
  assert.deepEqual([sizeOf(0), sizeOf(1), sizeOf(2)], [[1], [30, 30, 22], [10]]);
});

onEachStore('two learners of one circle never share a name', async (w) => {
  const same = { noun: 1, adjective: 1, emblem: 1 };
  const tokens = [await w.join(same), await w.join(same), await w.join(same)];
  await Promise.all(tokens.map((t) => w.send(t, [good(A)])));
  const names = (await w.mine(tokens[0])).rows.map((r: Json) => `${r.noun} ${r.adjective}`);
  assert.equal(new Set(names).size, 3);
  for (const t of tokens) {
    const mine = await w.mine(t);
    const row = mine.rows.find((r: Json) => r.me);
    assert.deepEqual([row.noun, row.adjective], [mine.me.noun, mine.me.adjective], 'the learner sees the same name as the others');
  }
});

onEachStore('name and emblem change once a week, and never to a name of the circle', async (w) => {
  const [me, other] = [await w.join({ noun: 3, adjective: 3, emblem: 3 }), await w.join({ noun: 4, adjective: 4, emblem: 4 })];
  await w.send(me, [good(A)]);
  await w.send(other, [good(A)]);
  const patch = async (profile: Json) => {
    const res = await w.call('PATCH', '/me', me, profile);
    return [res.status, res.body.code];
  };
  assert.deepEqual(await patch({ noun: 4, adjective: 4, emblem: 1 }), [409, 'name_taken']);
  assert.deepEqual(await patch({ noun: 3, adjective: 3, emblem: 3 }), [204, undefined], 'no change does not use up the week');
  assert.deepEqual(await patch({ noun: 5, adjective: 5, emblem: 5 }), [204, undefined]);
  assert.deepEqual(await patch({ noun: 6, adjective: 6, emblem: 6 }), [409, 'too_soon']);
  assert.equal((await w.mine(me)).me.canRename, false);
  w.clock.now += 7 * DAY_MS;
  assert.deepEqual(await patch({ noun: 6, adjective: 6, emblem: 6 }), [204, undefined]);
});

onEachStore('everyone: the best 50, then the learner between two others', async (w) => {
  const tokens: string[] = [];
  for (let i = 0; i < 55; i++) tokens.push(await w.join());
  await Promise.all(tokens.map((t, i) => w.send(t, i < 52 ? [good(A), good(B)] : i === 52 ? [good(A)] : [{ passage: A, rating: 'hard' }])));
  const all = (await w.call('GET', '/all', tokens[52])).body;
  assert.equal(all.size, 55);
  assert.equal(all.top.length, 50);
  assert.deepEqual(all.around.map((r: Json) => [r.place, r.me ?? false]), [[52, false], [53, true], [54, false]]);
  assert.deepEqual((await w.call('GET', '/all', tokens[0])).body.around.filter((r: Json) => r.place <= 50), []);
});

onEachStore('DELETE /me leaves nothing', async (w) => {
  const [me, other] = [await w.join({}, [{ passage: C, daysAgo: 3 }]), await w.join()];
  await w.send(me, [good(A, { receipt: receipt(w.clock.now, A, 90) }), { session: true }]);
  await w.send(other, [good(A)]);
  const week = weekOfDay(utcDay(w.clock.now));
  const id = (await w.store.weekDays(week, null)).find((d) => d.points > 20)!.learnerId;
  assert.equal((await w.call('DELETE', '/me', me)).status, 204);
  assert.deepEqual([await w.store.eventsOf(id), await w.store.circlesOf(id)], [[], []]);
  assert.equal((await w.store.membersOf(week, 1)).length, 1);
  for (const [method, path, body] of [['GET', '/mine'], ['GET', '/all'], ['DELETE', '/me'], ['POST', '/events', { sentAt: 1, events: [] }]] as const) {
    assert.deepEqual(await w.call(method, path, me, body), { status: 401, body: { code: 'unknown_learner' } }, `${method} ${path}`);
  }
  assert.equal((await w.mine(other)).rows.length, 1);
});

onEachStore('once a day: events of 8 weeks and learners away for 12 months are erased', async (w) => {
  const [me, away] = [await w.join(), await w.join()];
  await w.send(me, [good(A)]);
  await w.send(away, [good(A)]);
  const week = weekOfDay(utcDay(w.clock.now));
  w.clock.now += 8 * 7 * DAY_MS;
  await w.send(me, [good(B)]);
  assert.equal((await w.call('GET', '/clean-up')).status, 204);
  assert.equal((await w.store.circles(week)).length, 1, 'exactly 8 weeks: kept');
  w.clock.now += 7 * DAY_MS;
  await w.call('GET', '/clean-up');
  assert.equal((await w.store.circles(week)).length, 0);
  assert.equal((await w.mine(away)).points.total, 0, 'the learner is still known');
  w.clock.now = SATURDAY + 366 * DAY_MS;
  await w.call('GET', '/clean-up');
  assert.equal((await w.call('GET', '/mine', away)).status, 401);
  assert.equal((await w.call('GET', '/mine', me)).status, 200);
});

onEachStore('wrong requests are refused', async (w) => {
  const me = await w.join();
  const join = (body: Json) => w.call('POST', '/join', null, body).then((r) => r.status);
  assert.equal(await join({ noun: CIRCLE_NOUNS.length, adjective: 0, emblem: 0 }), 400);
  assert.equal(await join({ noun: 0, adjective: 0, emblem: CIRCLE_EMBLEMS.length }), 400);
  assert.equal(await join({ noun: 'نجم', adjective: 0, emblem: 0 }), 400, 'no free text');
  assert.equal(await join({ noun: 0, adjective: 0, emblem: 0, known: [{ passage: A, daysAgo: -1 }] }), 400);
  const events = (body: unknown) => w.call('POST', '/events', me, body).then((r) => r.status);
  assert.equal(await events({ sentAt: 1, events: Array(101).fill(good(A, { at: 1 })) }), 400);
  assert.equal(await events({ sentAt: 1, events: [good(A, { at: 1, rating: 'again' })] }), 400);
  assert.equal(await events({ sentAt: 'x', events: [] }), 400);
  assert.equal((await w.call('GET', '/mine', 'x'.repeat(43))).status, 401);
  assert.equal((await w.call('GET', '/mine')).status, 401);
  assert.equal((await w.call('GET', '/nothing', me)).status, 404);
});
