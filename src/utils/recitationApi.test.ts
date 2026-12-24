import assert from 'node:assert/strict';
import test from 'node:test';
import { getContentVersion } from '../content/contentVersion';
import { fetchRecitationStatus, RecitationApiError, recitationProblem } from './recitationApi';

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
