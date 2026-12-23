import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { DEV_CONTENT_BASE, isLoopbackAddress, registerDevContentRoutes, type DevContentOptions } from './devContent.ts';
import type { DraftingProvider } from './contentDrafting.ts';
import { proposeCardBoundaries } from '../src/content/cardSplitter.ts';
import { serializeSourceFile } from '../src/content/sourceFile.ts';
import type { HadithContent } from '../src/content/types.ts';
import { readHadithFile } from '../src/content/writeHadithFile.ts';
import { setCardBoundaries, toggleBoundary, replaceText, markReviewed, reopenHadith } from '../src/content/reviewEdits.ts';
import { regenerateCardFields } from './contentDrafting.ts';

/** Clearly FAKE placeholder text (not hadith text). */
const FAKE_TEXT =
  'هَذَا نَصٌّ تَجْرِيبِيٌّ لِلِاخْتِبَارِ فَقَطْ وَلَيْسَ حَدِيثًا، يُسْتَعْمَلُ لِفَحْصِ أَدَوَاتِ الْمُحْتَوَى فِي التَّطْبِيقِ. ثُمَّ نُكْمِلُ الْجُمْلَةَ الثَّانِيَةَ بِكَلِمَاتٍ أُخْرَى حَتَّى يَطُولَ النَّصُّ قَلِيلًا، وَنَخْتِمُ بِجُمْلَةٍ ثَالِثَةٍ قَصِيرَةٍ لِلتَّجْرِبَةِ.';
const SOURCE = { id: 'nawawi-3', source: 'تخريج تجريبي', edition: 'طبعة تجريبية، ص ١', text: FAKE_TEXT };

function fields(i: number, tag = '') {
  return {
    topicCue: `موضوع ${tag}${i + 1}`,
    meaning: `شرح تجريبي ${tag}${i + 1}`,
    comprehension: { question: 'سؤال تجريبي؟', correct: `جواب ${tag}${i}`, distractors: [`أ${i}`, `ب${i}`, `ج${i}`] as [string, string, string] },
  };
}

function mockProvider(): DraftingProvider & { regenerations: number } {
  const provider = {
    name: 'mock',
    regenerations: 0,
    async draft() {
      const boundaries = proposeCardBoundaries(FAKE_TEXT);
      return { boundaries, cards: boundaries.map((_, i) => fields(i)) };
    },
    async regenerate(req: { fields: string[]; cardIndex: number }) {
      provider.regenerations += 1;
      const f = fields(req.cardIndex, 'جديد ');
      return Object.fromEntries(req.fields.map((k) => [k, f[k as keyof typeof f]]));
    },
  };
  return provider;
}

async function startApi(overrides: Partial<DevContentOptions> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hadithduo-devapi-'));
  const paths = {
    sourcesDir: path.join(dir, 'content-sources'),
    contentDir: path.join(dir, 'hadiths'),
    indexPath: path.join(dir, 'hadithFiles.generated.ts'),
  };
  fs.mkdirSync(paths.sourcesDir);
  fs.mkdirSync(paths.contentDir);
  const app = express();
  const registered = registerDevContentRoutes(app, { ...paths, provider: mockProvider(), today: () => '2026-12-22', ...overrides });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${DEV_CONTENT_BASE}`;
  const call = async (method: string, route: string, body?: unknown) => {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> & { hadith: HadithContent } };
  };
  const close = async () => {
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { registered, paths, call, close };
}

const writeSource = (sourcesDir: string, text = FAKE_TEXT) =>
  fs.writeFileSync(path.join(sourcesDir, 'nawawi-3.md'), serializeSourceFile({ ...SOURCE, text }));

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

test('production guard: no dev routes are registered', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const api = await startApi();
    assert.equal(api.registered, false);
    assert.equal((await api.call('GET', '/')).status, 404);
    await api.close();
  } finally {
    process.env.NODE_ENV = previous;
  }
});

test('loopback guard: other addresses get 403', async () => {
  assert.equal(isLoopbackAddress('127.0.0.1'), true);
  assert.equal(isLoopbackAddress('::1'), true);
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true);
  assert.equal(isLoopbackAddress('192.168.1.20'), false);
  assert.equal(isLoopbackAddress(undefined), false);
  const api = await startApi({ remoteAddress: () => '192.168.1.20' });
  assert.equal((await api.call('GET', '/')).status, 403);
  assert.equal((await api.call('POST', '/nawawi-3/draft', { text: FAKE_TEXT, source: 'x' })).status, 403);
  assert.equal(fs.existsSync(path.join(api.paths.sourcesDir, 'nawawi-3.md')), false);
  await api.close();
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

test('GET / lists the 42; GET /:id describes one; unknown ids are 404', async () => {
  const api = await startApi();
  const list = await api.call('GET', '/');
  assert.equal(list.status, 200);
  assert.equal((list.json.rows as unknown[]).length, 42);
  assert.equal(list.json.aiAvailable, true);
  writeSource(api.paths.sourcesDir);
  const one = await api.call('GET', '/nawawi-3');
  assert.equal(one.json.hadith, null);
  assert.equal((one.json.source as { text: string }).text, FAKE_TEXT);
  assert.equal((one.json.status as { status: string }).status, 'source_only');
  assert.equal((await api.call('GET', '/nawawi-99')).status, 404);
  await api.close();
});

test('POST /:id/draft from the body writes the source first, then a draft with the exact text', async () => {
  const api = await startApi();
  const res = await api.call('POST', '/nawawi-3/draft', { text: `  ${FAKE_TEXT}\n`, source: SOURCE.source, edition: SOURCE.edition });
  assert.equal(res.status, 200);
  assert.equal(res.json.usedAi, true);
  assert.equal(res.json.hadith.text, FAKE_TEXT, 'whitespace normalization only');
  assert.match(fs.readFileSync(path.join(api.paths.sourcesDir, 'nawawi-3.md'), 'utf8'), /edition: طبعة تجريبية/);
  assert.equal(readHadithFile('nawawi-3', api.paths.contentDir)!.reviewStatus, 'draft');
  // same overwrite rules as the script
  assert.equal((await api.call('POST', '/nawawi-3/draft', {})).status, 409);
  assert.equal((await api.call('POST', '/nawawi-3/draft', { overwrite: true })).status, 200);
  await api.close();
});

test('POST /:id/draft refuses blocking text errors (422) and a missing source', async () => {
  const api = await startApi();
  const bad = await api.call('POST', '/nawawi-3/draft', { text: `${FAKE_TEXT} abc`, source: 'x' });
  assert.equal(bad.status, 422);
  assert.ok((bad.json.findings as { code: string }[]).some((f) => f.code === 'latin_or_digit'));
  assert.equal(readHadithFile('nawawi-3', api.paths.contentDir), null);
  assert.equal((await api.call('POST', '/nawawi-4/draft', {})).status, 409);
  await api.close();
});

test('PUT /:id saves drafts even with errors, refuses reviewed files with errors or status changes', async () => {
  const api = await startApi();
  writeSource(api.paths.sourcesDir);
  const { json } = await api.call('POST', '/nawawi-3/draft', {});
  const draft = json.hadith;
  draft.cards[0].topicCue = 'موضوع معدل';
  const saved = await api.call('PUT', '/nawawi-3', draft);
  assert.equal(saved.status, 200);
  assert.equal(readHadithFile('nawawi-3', api.paths.contentDir)!.cards[0].topicCue, 'موضوع معدل');

  const broken = structuredClone(draft);
  broken.cards[0].text = 'نص مختلف';
  const savedBroken = await api.call('PUT', '/nawawi-3', broken);
  assert.equal(savedBroken.status, 200, 'work is never lost');
  assert.ok((savedBroken.json.validation as { errors: string[] }).errors.length > 0);
  await api.call('PUT', '/nawawi-3', draft);

  assert.equal((await api.call('PUT', '/nawawi-3', { ...draft, reviewStatus: 'reviewed', reviewedAt: '2026-12-22' })).status, 409);
  assert.equal((await api.call('PUT', '/nawawi-3', { ...draft, id: 'nawawi-4' })).status, 400);
  assert.equal((await api.call('PUT', '/nawawi-3', { nope: true })).status, 400);
  await api.close();
});

test('POST /:id/regenerate changes only the requested fields of one card, never a text', async () => {
  const api = await startApi();
  writeSource(api.paths.sourcesDir);
  const before = (await api.call('POST', '/nawawi-3/draft', {})).json.hadith;
  const res = await api.call('POST', '/nawawi-3/regenerate', { cardIndex: 1, fields: ['meaning'] });
  assert.equal(res.status, 200);
  const after = res.json.hadith;
  assert.equal(after.text, before.text);
  assert.deepEqual(after.cards.map((c) => c.text), before.cards.map((c) => c.text));
  assert.equal(after.cards[1].meaning, 'شرح تجريبي جديد 2');
  assert.equal(after.cards[1].topicCue, before.cards[1].topicCue);
  assert.deepEqual(after.cards[0], before.cards[0]);
  assert.equal((await api.call('POST', '/nawawi-3/regenerate', { cardIndex: 0, fields: ['text'] })).status, 400);
  assert.equal((await api.call('POST', '/nawawi-3/regenerate', { cardIndex: '0', fields: ['meaning'] })).status, 400);
  await api.close();

  const noAi = await startApi({ provider: null });
  writeSource(noAi.paths.sourcesDir);
  await noAi.call('POST', '/nawawi-3/draft', {});
  assert.equal((await noAi.call('POST', '/nawawi-3/regenerate', { cardIndex: 0, fields: ['meaning'] })).status, 503);
  await noAi.close();
});

test('POST /:id/review needs every card approved and no errors; then reopen', async () => {
  const api = await startApi();
  writeSource(api.paths.sourcesDir);
  const draft = (await api.call('POST', '/nawawi-3/draft', {})).json.hadith;
  const notYet = await api.call('POST', '/nawawi-3/review');
  assert.equal(notYet.status, 422);
  assert.ok((notYet.json.reasons as string[]).some((r) => r.includes('not approved')));

  const approved = { ...draft, cards: draft.cards.map((c) => ({ ...c, approved: true })) };
  approved.cards[0].meaning = '';
  await api.call('PUT', '/nawawi-3', approved);
  const incomplete = await api.call('POST', '/nawawi-3/review');
  assert.equal(incomplete.status, 422, 'empty meaning is an error once reviewed');

  approved.cards[0].meaning = 'شرح';
  await api.call('PUT', '/nawawi-3', approved);
  const reviewed = await api.call('POST', '/nawawi-3/review');
  assert.equal(reviewed.status, 200);
  const file = readHadithFile('nawawi-3', api.paths.contentDir)!;
  assert.equal(file.reviewStatus, 'reviewed');
  assert.equal(file.reviewedAt, '2026-12-22');
  assert.equal(file.text, FAKE_TEXT, 'text unchanged by review');
  assert.ok(file.cards.every((c) => !('approved' in c)));

  // reviewed: metadata edits only; boundaries need reopen; never overwritten by draft
  assert.equal((await api.call('PUT', '/nawawi-3', { ...file, title: 'عنوان آخر' })).status, 200);
  const recut = setCardBoundaries(reopenHadith(file), [0, 5]);
  assert.equal((await api.call('PUT', '/nawawi-3', { ...recut, reviewStatus: 'reviewed', reviewedAt: '2026-12-22' })).status, 409);
  assert.equal((await api.call('POST', '/nawawi-3/draft', { overwrite: true })).status, 409);
  assert.equal((await api.call('POST', '/nawawi-3/regenerate', { cardIndex: 0, fields: ['meaning'] })).status, 409);

  const reopened = await api.call('POST', '/nawawi-3/reopen');
  assert.equal(reopened.status, 200);
  assert.equal(reopened.json.hadith.reviewStatus, 'draft');
  assert.ok(reopened.json.hadith.cards.every((c) => c.approved === false));
  assert.equal((await api.call('POST', '/nawawi-3/reopen')).status, 409);
  await api.close();
});

test('the 1 MB body limit applies to these routes', async () => {
  const api = await startApi();
  const big = await api.call('PUT', '/nawawi-3', { id: 'nawawi-3', pad: 'x'.repeat(1_100_000) });
  assert.equal(big.status, 413);
  await api.close();
});

// ---------------------------------------------------------------------------
// Pure review edits
// ---------------------------------------------------------------------------

function fakeDraft(): HadithContent {
  const boundaries = proposeCardBoundaries(FAKE_TEXT);
  return setCardBoundaries(
    {
      id: 'nawawi-3', order: 3, volume: 1, title: 't', narrator: 'n', source: 's', text: FAKE_TEXT,
      reviewStatus: 'draft', reviewedAt: null, cards: [], chainBossOverride: null,
    } as HadithContent,
    boundaries
  );
}

test('toggling a gap adds or removes a boundary; untouched cards keep their fields and approval', () => {
  const draft = fakeDraft();
  draft.cards = draft.cards.map((c, i) => ({ ...c, ...fields(i), approved: true }));
  const starts = draft.cards.map((_, i) => draft.cards.slice(0, i).reduce((n, c) => n + c.text.split(' ').length, 0));
  const lastStart = starts[starts.length - 1];
  const added = toggleBoundary(draft, lastStart + 2);
  assert.equal(added.cards.length, draft.cards.length + 1);
  assert.equal(added.cards.map((c) => c.text).join(' '), FAKE_TEXT);
  assert.deepEqual(added.cards[0], draft.cards[0], 'first card untouched');
  assert.equal(added.cards.at(-2)!.approved, false, 'shortened card needs approval again');
  assert.equal(added.cards.at(-2)!.topicCue, draft.cards.at(-1)!.topicCue, 'but keeps its explanations');
  assert.equal(added.cards.at(-1)!.topicCue, '', 'new card starts empty');
  assert.deepEqual(added.cards.map((c) => c.id), added.cards.map((_, i) => `nawawi-3-c${i + 1}`));
  const removed = toggleBoundary(added, lastStart + 2);
  assert.equal(removed.cards.map((c) => c.text).join('|'), draft.cards.map((c) => c.text).join('|'));
  assert.throws(() => toggleBoundary({ ...draft, reviewStatus: 'reviewed' }, 3), /reopen/);
  assert.equal(toggleBoundary(draft, 0), draft);
});

test('replaceText is the only edit that changes the text; it unapproves every card', () => {
  const draft = fakeDraft();
  draft.cards = draft.cards.map((c) => ({ ...c, approved: true }));
  const sameCount = replaceText(draft, FAKE_TEXT.replace('نَصٌّ', 'نَصٌ'));
  assert.equal(sameCount.cards.length, draft.cards.length);
  assert.ok(sameCount.cards.every((c) => c.approved === false));
  const longer = replaceText(draft, `${FAKE_TEXT}   كَلِمَةٌ  أُخْرَى.`);
  assert.equal(longer.cards.map((c) => c.text).join(' '), `${FAKE_TEXT} كَلِمَةٌ أُخْرَى.`);
});

test('markReviewed removes approval flags; reopen unapproves every card; text unchanged', () => {
  const draft = fakeDraft();
  draft.cards = draft.cards.map((c) => ({ ...c, approved: true }));
  const reviewed = markReviewed(draft, '2026-12-22');
  assert.equal(reviewed.text, draft.text);
  assert.ok(reviewed.cards.every((c) => !('approved' in c)));
  assert.ok(reopenHadith(reviewed).cards.every((c) => c.approved === false));
});

test('regenerateCardFields retries a rejected answer and keeps every text', async () => {
  const draft = fakeDraft();
  draft.cards = draft.cards.map((c, i) => ({ ...c, ...fields(i), approved: true }));
  const answers: unknown[] = [{ meaning: 'قال رسول الله كذا' }, { meaning: 'شرح جديد' }];
  const provider: DraftingProvider = { name: 'mock', draft: async () => ({}), regenerate: async () => answers.shift() };
  const result = await regenerateCardFields(draft, 0, ['meaning'], provider);
  assert.ok(!('error' in result));
  if ('error' in result) return;
  assert.equal(result.attempts, 2);
  assert.equal(result.hadith.cards[0].meaning, 'شرح جديد');
  assert.equal(result.hadith.cards[0].approved, false, 'a regenerated card needs approval again');
  assert.deepEqual(result.hadith.cards.map((c) => c.text), draft.cards.map((c) => c.text));
});

test('findings are mapped onto the words they touch', async () => {
  const { findingsByWord, wordSpans } = await import('../src/content/reviewEdits.ts');
  const { checkHadithText } = await import('../src/content/textChecks.ts');
  const text = `${FAKE_TEXT} abc`;
  const marks = findingsByWord(text, checkHadithText(text));
  assert.equal(marks.length, wordSpans(text).length);
  assert.equal(marks.at(-1), 'error');
  assert.equal(marks.filter(Boolean).length, 1);
  assert.ok(wordSpans(FAKE_TEXT).every((w) => FAKE_TEXT.slice(w.start, w.end) === w.word));
});

test('an unexpected failure answers 500 and the server keeps running', async () => {
  const api = await startApi();
  // sources folder replaced by a plain file: writing the source fails
  fs.rmSync(api.paths.sourcesDir, { recursive: true });
  fs.writeFileSync(api.paths.sourcesDir, 'not a folder');
  const failed = await api.call('POST', '/nawawi-3/draft', { text: FAKE_TEXT, source: 'x' });
  assert.equal(failed.status, 500);
  assert.equal((await api.call('GET', '/nawawi-1')).status, 200, 'still answering');
  await api.close();
});
