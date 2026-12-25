import assert from 'node:assert/strict';
import test from 'node:test';
import { getContentVersion } from '../content/contentVersion';
import { fetchRecitationStatus, probeRecitationServer, RecitationApiError, recitationProblem } from './recitationApi';

test('server and network problems show one calm message, never the server\'s words', () => {
  const calm = { title: 'تعذّر التقييم الآن', text: 'ليس الخطأ منك. حاول بعد قليل، أو أظهر النص وقيّم نفسك.' };
  for (const kind of ['rejected', 'unavailable', 'network', 'timeout'] as const) {
    assert.deepEqual(recitationProblem(new RecitationApiError(kind, 'المقطع المطلوب غير موجود.')), calm, kind);
  }
  assert.deepEqual(recitationProblem(new TypeError('x')), calm);
  assert.match(recitationProblem(new RecitationApiError('rate_limited', 'بلغتَ الحدّ اليومي.')).title, /^بلغتَ الحدّ اليومي/);
});

test('a server with other content is logged once and still used', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ ok: true, recitationAvailable: true, contentVersion: 'old' })));
  assert.equal(await fetchRecitationStatus(), 'available');
  assert.equal(await fetchRecitationStatus(), 'available');
  assert.equal(warn.mock.callCount(), 1);
  assert.ok(String(warn.mock.calls[0].arguments[0]).includes(getContentVersion()));
});

/** Time passes only while waiting; each answer may take a while of its own. */
function fakeClock() {
  let now = 0;
  return { now: () => now, sleep: async (ms: number) => void (now += ms), pass: (ms: number) => void (now += ms) };
}
const healthy = () => new Response(JSON.stringify({ ok: true, recitationAvailable: true, contentVersion: getContentVersion() }));

test('a sleeping server is waited for: held requests, gateway errors and loading pages', async (t) => {
  const clock = fakeClock();
  const answers = [() => new Response('', { status: 502 }), () => new Response('<html>loading</html>'), () => new Response('{}'), healthy];
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    clock.pass(10_000);
    return answers[mock.mock.callCount()]();
  });
  assert.equal(await probeRecitationServer(clock), 'available');
  assert.equal(mock.mock.callCount(), 4);
});

test('no server at all is reported within seconds, one failure is forgiven', async (t) => {
  let clock = fakeClock();
  const mock = t.mock.method(globalThis, 'fetch', async () => Promise.reject(new TypeError('Failed to fetch')));
  assert.equal(await probeRecitationServer(clock), 'offline');
  assert.ok(clock.now() < 10_000);
  clock = fakeClock();
  let calls = 0;
  mock.mock.mockImplementation(async () => (++calls === 1 ? Promise.reject(new TypeError('x')) : healthy()));
  assert.equal(await probeRecitationServer(clock), 'available');
});

test('a server that never wakes ends as offline, after a minute and a half', async (t) => {
  const clock = fakeClock();
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  assert.equal(await probeRecitationServer(clock), 'offline');
  assert.equal(clock.now(), 90_000);
});
