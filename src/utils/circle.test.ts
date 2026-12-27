/** The phone's side of the circle, against the real server rules in memory (no network). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../server/app.ts';
import { createMemoryStore } from '../../server/circleStore.ts';
import type { AddressInfo } from 'node:net';
import { getHadithCards } from '../content/registry';
import { createBackup } from '../logic/backup';
import { eventsBetween, knownPassages, readCircleMember, type RatedRecall } from '../logic/circleOutbox';
import { getLocalDateIso } from '../logic/dates';
import { recordDailySessionFinished, recordFlashcardRating, recordRepeatRating, getScheduleDay, type UserProgress } from '../logic/lessonEngine';
import { createProgressionContext } from '../logic/manuscriptMap';
import { createFreshProgress } from '../logic/progressStorage';
import { createMemoryAdapter } from '../logic/storageAdapter';
import { changeCircleProfile, CIRCLE_KEY, CIRCLE_VIEW_KEY, circleProfile, fetchEveryone, fetchMyCircle, flushCircle, initCircle, joinCircle, leaveCircle, sendToCircle } from './circle';

const TODAY = getLocalDateIso();
const [A, B] = getHadithCards('nawawi-1').map((c) => c.id);
const ME = { noun: 0, adjective: 0, emblem: 0 };
const fresh = () => createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext({ todayIso: TODAY }) });
const rate = (p: UserProgress, id: string, rating: 'again' | 'hard' | 'good', givesPoints = true) => recordFlashcardRating(p, id, rating, TODAY, undefined, undefined, { givesPoints });
const diff = (before: UserProgress, after: UserProgress, recalls: RatedRecall[]) => eventsBetween(before, after, recalls, 1000);

test('only recalls that gave points are sent: no repeat, extra practice, forgotten or second recall', () => {
  const start = fresh();
  const forgot = rate(start, A, 'again');
  assert.deepEqual(diff(start, forgot, [{ cardId: A, rating: 'again' }]), []);
  const right = rate(forgot, A, 'good');
  assert.deepEqual(diff(forgot, right, [{ cardId: A, rating: 'good', receipt: 'r' }]), [{ passage: A, rating: 'good', forgotten: true, receipt: 'r', at: 1000 }]);
  assert.deepEqual(diff(right, rate(right, A, 'good'), [{ cardId: A, rating: 'good' }]), []);
  assert.deepEqual(diff(right, rate(right, B, 'good', false), [{ cardId: B, rating: 'good' }]), []);
  assert.deepEqual(diff(right, recordRepeatRating(right, TODAY), [{ cardId: A, rating: 'good' }]), []);
  const done = recordDailySessionFinished(right, TODAY);
  assert.deepEqual(diff(right, done, []), [{ session: true, at: 1000 }]);
  assert.deepEqual(diff(done, recordDailySessionFinished(done, TODAY), []), []);
});

test('joining tells when each known passage was last recalled, and nothing else', () => {
  const p = rate(rate(fresh(), A, 'good'), B, 'again');
  assert.deepEqual(knownPassages(p, getScheduleDay(p, TODAY) + 4), [{ passage: A, daysAgo: 4 }]);
});

test('a damaged saved state is no state', () => {
  const token = 'x'.repeat(43);
  for (const bad of [null, '', '{', '5', '{}', JSON.stringify({ token: 'short', profile: ME }), JSON.stringify({ token, profile: { ...ME, noun: 999 } })]) {
    assert.equal(readCircleMember(bad), null);
  }
  assert.deepEqual(readCircleMember(JSON.stringify({ token, profile: ME, waiting: [5, { at: 1, session: true }] })), { token, profile: ME, waiting: [{ at: 1, session: true }] });
});

test('from joining to leaving, with the network gone in between', async (t) => {
  const app = await createApp({ production: true, apiOnly: true, transcriptionProvider: null, allowedOrigins: [], recitationDailyLimit: 60, circleStore: createMemoryStore() });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const realFetch = globalThis.fetch;
  let mode: 'online' | 'offline' | 'captive' = 'online';
  let requests = 0;
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    requests++;
    if (mode === 'offline') throw new TypeError('no network');
    if (mode === 'captive') return new Response('<html>Sign in</html>', { status: 401 });
    return realFetch(base + path, init);
  }) as typeof fetch;
  t.after(async () => {
    globalThis.fetch = realFetch;
    await new Promise((r) => server.close(r));
  });

  const storage = createMemoryAdapter();
  await initCircle(storage);
  await sendToCircle([{ passage: A, rating: 'good', forgotten: false, at: Date.now() }]);
  await flushCircle();
  assert.equal(requests, 0, 'nothing leaves the phone before joining');
  assert.equal(storage.data.size, 0);

  mode = 'offline';
  assert.deepEqual(await joinCircle(ME, []), { ok: false, problem: 'offline' });
  assert.equal(circleProfile(), null);
  mode = 'online';
  assert.equal((await joinCircle(ME, [])).ok, true);
  const token = JSON.parse(storage.data.get(CIRCLE_KEY)!).token as string;
  assert.ok(!createBackup(fresh(), new Date()).includes(token), 'never in a backup file');

  mode = 'offline';
  await sendToCircle([{ passage: A, rating: 'good', forgotten: false, at: Date.now() }]);
  await sendToCircle([{ session: true, at: Date.now() }]);
  mode = 'captive';
  assert.deepEqual(await fetchMyCircle(), { ok: false, problem: 'unavailable' });
  assert.deepEqual(circleProfile(), ME, 'a sign-in page of the network erases nothing');

  await initCircle(storage); // the app was closed
  mode = 'online';
  const mine = await fetchMyCircle();
  assert.ok(mine.ok && mine.value.points.total === 31 && mine.value.rows[0].me);
  assert.deepEqual(JSON.parse(storage.data.get(CIRCLE_KEY)!).waiting, []);
  const everyone = await fetchEveryone();
  assert.ok(everyone.ok && everyone.value.size === 1);

  assert.equal((await changeCircleProfile({ ...ME, emblem: 5 })).ok, true);
  assert.deepEqual(await changeCircleProfile({ ...ME, emblem: 6 }), { ok: false, problem: 'too_soon' });
  assert.equal(circleProfile()?.emblem, 5);

  assert.ok(storage.data.get(CIRCLE_VIEW_KEY), 'the last ranking is kept for when there is no network');
  mode = 'offline';
  assert.deepEqual(await leaveCircle(), { ok: false, problem: 'offline' });
  assert.ok(circleProfile(), 'not done, and not said to be done');
  mode = 'online';
  assert.equal((await leaveCircle()).ok, true);
  assert.equal(storage.data.size, 0);
  assert.equal((await realFetch(`${base}/api/circle/mine`, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
});
