import test from 'node:test';
import { getContentVersion } from '../src/content/contentVersion.ts';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { createApp, type AppOptions } from './app.ts';
import { CAPACITOR_ORIGINS, parseAllowedOrigins } from './cors.ts';
import { DEFAULT_RECITATION_DAILY_LIMIT, parseDailyLimit, type TranscriptionProvider } from './recitation.ts';
import { createMemoryStore } from './circleStore.ts';
import { createReceiptSigner } from './receipts.ts';
import { PRIVACY_CONTACT } from './privacy.ts';
import { getOrCreateDeviceId, randomUuid, DEVICE_ID_KEY } from '../src/utils/deviceId.ts';
import { HADITH_JIBRIL_FLASHCARDS } from '../src/data/hadithFlashcards.ts';

/** Silent 16 kHz mono WAV. */
function makeWav(durationMs: number): Buffer {
  const dataBytes = Math.round((durationMs / 1000) * 16000) * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

const card = HADITH_JIBRIL_FLASHCARDS[0];
const provider: TranscriptionProvider = { name: 'mock', transcribe: async () => card.text };
const DEVICE = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b';

async function withApp(overrides: Partial<AppOptions>, run: (base: string, app: Express) => Promise<void>) {
  const app = await createApp({
    production: true,
    apiOnly: true,
    transcriptionProvider: provider,
    allowedOrigins: parseAllowedOrigins(undefined),
    recitationDailyLimit: DEFAULT_RECITATION_DAILY_LIMIT,
    recitationIpLimit: { windowMs: 60_000, max: 1000 },
    ...overrides,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, app);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const assess = (base: string, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/recitation/assess?targetType=card&targetId=${card.id}&mode=full`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav', ...headers },
    body: new Uint8Array(makeWav(1500)),
  });

test('production mode: health, recitation and /privacy only; no TTS or dev routes', async () => {
  const devTts = (app: Express) => {
    app.post('/api/tts', (_req, res) => res.json({ tts: true }));
    app.post('/api/tts/timestamps', (_req, res) => res.json({ tts: true }));
  };
  await withApp({ dev: { afterJson: devTts } }, async (base) => {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.deepEqual(health, { ok: true, recitationAvailable: true, circleAvailable: false, contentVersion: getContentVersion() });
    for (const route of ['/api/tts', '/api/tts/timestamps', '/api/dev/content']) {
      assert.equal((await fetch(`${base}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404, route);
    }
    assert.equal((await assess(base)).status, 200);
    assert.equal((await fetch(`${base}/`)).status, 404, 'API_ONLY: no web app');
  });
  // the same setup in development does register them
  await withApp({ production: false, dev: { afterJson: devTts } }, async (base) => {
    assert.equal((await fetch(`${base}/api/tts`, { method: 'POST' })).status, 200);
  });
});

test('/privacy renders the policy in Arabic first, then English, with the contact address', async () => {
  await withApp({}, async (base) => {
    const res = await fetch(`${base}/privacy`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const html = await res.text();
    assert.ok(html.indexOf('سياسة الخصوصية') < html.indexOf('privacy policy'), 'Arabic first');
    for (const phrase of ['لا يُحفظ أبدًا', 'ولا يُحتفظ بالنص', 'على جهازك فقط', 'لا يعرض إعلانات', 'معرّفًا عشوائيًا مجهولًا']) {
      assert.ok(html.includes(phrase), phrase);
    }
    assert.ok(html.includes('never stored') && html.includes('no tracking'));
    assert.equal(html.split(`mailto:${PRIVACY_CONTACT}`).length - 1, 2, 'in both languages');
  });
});

test('/delete says how to erase the circle data, in Arabic then English; /privacy links to it', async () => {
  await withApp({}, async (base) => {
    const html = await (await fetch(`${base}/delete`)).text();
    assert.ok(html.indexOf('اخرج من الحلقة واحذف بياناتي') < html.indexOf('Delete your data'));
    assert.equal(html.split(`mailto:${PRIVACY_CONTACT}`).length - 1, 2);
    assert.equal((await (await fetch(`${base}/privacy`)).text()).split('href="/delete"').length - 1, 2);
  });
});

test('a graded recitation carries a receipt only when the circle and the secret exist', async () => {
  const pointsSecret = 'a test secret that is long enough 1234567890';
  const receiptWith = async (overrides: Partial<AppOptions>) => {
    let receipt: unknown;
    await withApp(overrides, async (base) => {
      receipt = ((await (await assess(base)).json()) as { receipt?: string }).receipt;
    });
    return receipt;
  };
  const read = createReceiptSigner(pointsSecret)!.read(await receiptWith({ circleStore: createMemoryStore(), pointsSecret }));
  assert.deepEqual([read?.targetId, read?.mode, read?.score], [card.id, 'full', 100]);
  assert.equal(await receiptWith({ circleStore: createMemoryStore() }), undefined);
  assert.equal(await receiptWith({ pointsSecret }), undefined);
  const silence: TranscriptionProvider = { name: 'mock', transcribe: async () => '' };
  assert.equal(await receiptWith({ circleStore: createMemoryStore(), pointsSecret, transcriptionProvider: silence }), undefined);
});

test('CORS: Capacitor origins and ALLOWED_ORIGINS are allowed, anything else is refused', async () => {
  assert.deepEqual(parseAllowedOrigins(' https://app.example.test/ , ,https://b.example.test'), [
    ...CAPACITOR_ORIGINS,
    'https://app.example.test',
    'https://b.example.test',
  ]);
  await withApp({ allowedOrigins: parseAllowedOrigins('https://app.example.test') }, async (base) => {
    for (const origin of [...CAPACITOR_ORIGINS, 'https://app.example.test']) {
      const pre = await fetch(`${base}/api/recitation/assess`, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-device-id' },
      });
      assert.equal(pre.status, 204, origin);
      assert.equal(pre.headers.get('access-control-allow-origin'), origin);
      assert.match(pre.headers.get('access-control-allow-headers') ?? '', /Authorization.*X-Device-Id/);
      assert.match(pre.headers.get('access-control-allow-methods') ?? '', /PATCH, DELETE/);
    }
    const ok = await assess(base, { Origin: 'capacitor://localhost' });
    assert.equal(ok.status, 200, 'a recitation from capacitor://localhost succeeds');
    assert.equal(ok.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    for (const origin of ['https://evil.example.test', 'http://localhost:5173', 'capacitor://evil']) {
      assert.equal((await fetch(`${base}/api/health`, { headers: { Origin: origin } })).status, 403, origin);
      assert.equal((await assess(base, { Origin: origin })).status, 403, origin);
    }
    // same-origin (the web app served by this server) and non-browser clients pass
    const host = new URL(base).host;
    assert.equal((await fetch(`${base}/api/health`, { headers: { Origin: `http://${host}` } })).status, 200);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
  });
});

test('the device limit returns 429 on the 61st recitation of the day; it resets the next day', async () => {
  let now = new Date('2026-12-22T10:00:00Z');
  await withApp({ now: () => now }, async (base) => {
    for (let i = 1; i <= 60; i++) assert.equal((await assess(base, { 'X-Device-Id': DEVICE })).status, 200, `call ${i}`);
    const over = await assess(base, { 'X-Device-Id': DEVICE });
    assert.equal(over.status, 429);
    const body = (await over.json()) as { error: string; fallback: boolean };
    assert.match(body.error, /الحدّ اليومي/);
    assert.equal(body.fallback, true);
    // another device is not affected
    assert.equal((await assess(base, { 'X-Device-Id': '00000000-0000-4000-8000-000000000000' })).status, 200);
    now = new Date('2026-12-23T00:00:01Z');
    assert.equal((await assess(base, { 'X-Device-Id': DEVICE })).status, 200, 'a new day');
  });
});

test('without a device id (or with an invalid one), only the per-IP limit applies', async () => {
  await withApp({}, async (base) => {
    for (let i = 1; i <= 61; i++) assert.equal((await assess(base)).status, 200, `call ${i}`);
    for (let i = 1; i <= 3; i++) assert.equal((await assess(base, { 'X-Device-Id': 'not-a-uuid' })).status, 200);
  });
  await withApp({ recitationIpLimit: { windowMs: 60_000, max: 2 } }, async (base) => {
    assert.equal((await assess(base)).status, 200);
    assert.equal((await assess(base)).status, 200);
    assert.equal((await assess(base)).status, 429, 'per-IP limit still applies');
  });
});

test('refused requests do not use the daily quota', async () => {
  await withApp({ recitationDailyLimit: 1 }, async (base) => {
    const bad = await fetch(`${base}/api/recitation/assess?targetType=card&targetId=nope&mode=full`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav', 'X-Device-Id': DEVICE },
      body: new Uint8Array(makeWav(1000)),
    });
    assert.equal(bad.status, 404);
    assert.equal((await assess(base, { 'X-Device-Id': DEVICE })).status, 200);
    assert.equal((await assess(base, { 'X-Device-Id': DEVICE })).status, 429);
  });
});

test('RECITATION_DAILY_LIMIT parsing and the anonymous device id', () => {
  assert.equal(parseDailyLimit(undefined), 60);
  assert.equal(parseDailyLimit('25'), 25);
  assert.equal(parseDailyLimit('-3'), 60);
  assert.equal(parseDailyLimit('abc'), 60);
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const id = getOrCreateDeviceId(storage);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(store.get(DEVICE_ID_KEY), id);
  assert.equal(getOrCreateDeviceId(storage), id, 'stable across launches');
  store.set(DEVICE_ID_KEY, 'garbage');
  assert.notEqual(getOrCreateDeviceId(storage), 'garbage');
  assert.match(getOrCreateDeviceId(null), /^[0-9a-f-]{36}$/);
  assert.notEqual(randomUuid(), randomUuid());
});
