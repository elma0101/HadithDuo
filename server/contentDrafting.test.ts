import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildDraftingPrompt,
  checkDraftAnswer,
  createGeminiDraftingProvider,
  draftHadith,
  type DraftingProvider,
  type DraftingRequest,
} from './contentDrafting.ts';
import { contentStatus, draftFromSource, hadithStatus } from './contentPipeline.ts';
import { serializeSourceFile, type HadithSource } from '../src/content/sourceFile.ts';
import { proposeCardBoundaries } from '../src/content/cardSplitter.ts';
import { validateHadithDetailed } from '../src/content/validate.ts';
import { splitDisplayWords } from '../src/logic/arabicText.ts';
import { readHadithFile, writeHadithFile } from '../src/content/writeHadithFile.ts';

/** Clearly FAKE placeholder text (not hadith text), used as the #3 "source" in these tests. */
const FAKE_TEXT =
  'هَذَا نَصٌّ تَجْرِيبِيٌّ لِلِاخْتِبَارِ فَقَطْ وَلَيْسَ حَدِيثًا، يُسْتَعْمَلُ لِفَحْصِ أَدَوَاتِ الْمُحْتَوَى فِي التَّطْبِيقِ. ثُمَّ نُكْمِلُ الْجُمْلَةَ الثَّانِيَةَ بِكَلِمَاتٍ أُخْرَى حَتَّى يَطُولَ النَّصُّ قَلِيلًا، وَنَخْتِمُ بِجُمْلَةٍ ثَالِثَةٍ قَصِيرَةٍ لِلتَّجْرِبَةِ.';
const SOURCE: HadithSource = { id: 'nawawi-3', source: 'تخريج تجريبي', edition: 'طبعة تجريبية، ص ١', text: FAKE_TEXT };
const WORDS = splitDisplayWords(FAKE_TEXT).length;

function cardFields(i: number) {
  return {
    topicCue: `موضوع تجريبي ${i + 1}`,
    meaning: 'شرح تجريبي قصير لهذا المقطع.',
    comprehension: { question: 'سؤال تجريبي؟', correct: `جواب صحيح ${i + 1}`, distractors: [`خيار أول ${i}`, `خيار ثان ${i}`, `خيار ثالث ${i}`] },
  };
}
function goodAnswer(boundaries = proposeCardBoundaries(FAKE_TEXT)) {
  return { boundaries, cards: boundaries.map((_, i) => cardFields(i)) };
}

/** A provider that returns the queued answers in order and records the requests. */
function mockProvider(answers: unknown[]): DraftingProvider & { requests: DraftingRequest[] } {
  const requests: DraftingRequest[] = [];
  return {
    name: 'mock',
    requests,
    async draft(request) {
      requests.push(request);
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

// ---------------------------------------------------------------------------
// The model never returns hadith text
// ---------------------------------------------------------------------------

test('the prompt numbers every word, includes the rules and the suggested boundaries', () => {
  const prompt = buildDraftingPrompt({
    hadithId: 'nawawi-3',
    title: 'عنوان',
    narrator: 'راوٍ',
    words: splitDisplayWords(FAKE_TEXT),
    suggestedBoundaries: [0, 12],
  });
  assert.ok(prompt.includes('0:هَذَا'));
  assert.ok(prompt.includes(`${WORDS - 1}:`));
  assert.ok(prompt.includes('[0,12]'));
  assert.match(prompt, /NEVER write or quote hadith or Quran text/);
  assert.match(prompt, /Ibn Daqīq al-ʿĪd/);
});

test('a good AI answer: cards are slices of the owner text, explanations from the AI', async () => {
  const provider = mockProvider([goodAnswer([0, 12, 23])]);
  const result = await draftHadith(SOURCE, provider);
  assert.equal(result.usedAi, true);
  assert.equal(result.attempts, 1);
  assert.equal(result.hadith.text, FAKE_TEXT, 'text unchanged');
  assert.equal(result.hadith.cards.map((c) => c.text).join(' '), FAKE_TEXT);
  assert.deepEqual(result.hadith.cards.map((c) => c.id), ['nawawi-3-c1', 'nawawi-3-c2', 'nawawi-3-c3']);
  assert.equal(result.hadith.cards[0].topicCue, 'موضوع تجريبي 1');
  assert.equal(result.hadith.reviewStatus, 'draft');
  assert.equal(result.hadith.edition, SOURCE.edition);
  assert.equal(result.hadith.title, 'بني الإسلام على خمس', 'title from nawawiForty.ts');
  assert.deepEqual(validateHadithDetailed(result.hadith).errors, []);
});

test('AI drafting never sets describesPerson, even if the model sends it (the owner decides)', async () => {
  const answer = goodAnswer([0, 12, 23]) as unknown as { cards: Record<string, unknown>[] };
  answer.cards.forEach((c) => (c.describesPerson = false));
  const result = await draftHadith(SOURCE, mockProvider([answer]));
  assert.equal(result.usedAi, true);
  assert.ok(result.hadith.cards.every((c) => !('describesPerson' in c)));
});

test('invalid boundaries are rejected and the exact errors are sent back on retry', async () => {
  const provider = mockProvider([goodAnswer([1, 12]), goodAnswer([0, 12, 10]), goodAnswer([0, 2])]);
  const result = await draftHadith(SOURCE, provider);
  assert.equal(result.usedAi, false, 'falls back after 1 + 2 attempts');
  assert.equal(provider.requests.length, 3);
  assert.ok(provider.requests[1].feedback!.some((f) => f.includes('must start at 0')));
  assert.ok(provider.requests[2].feedback!.some((f) => f.includes('strictly increasing')));
  assert.ok(result.rejectedBecause.some((f) => f.includes('each card needs')));
});

test('a wrong card count is rejected', () => {
  const bad = { boundaries: [0, 12, 23], cards: [cardFields(0), cardFields(1)] };
  const checked = checkDraftAnswer(bad, WORDS);
  assert.equal(checked.ok, false);
  assert.ok(!checked.ok && checked.errors.some((e) => e.includes('3 boundaries but 2 cards')));
});

test('retry then success', async () => {
  const provider = mockProvider([{ boundaries: [0, 99], cards: [] }, goodAnswer()]);
  const result = await draftHadith(SOURCE, provider);
  assert.equal(result.usedAi, true);
  assert.equal(result.attempts, 2);
  assert.ok(provider.requests[1].feedback!.length > 0);
});

test('fallback: no provider, or a provider that keeps failing → rule-based split, empty explanations', async () => {
  for (const provider of [null, mockProvider([new Error('quota'), new Error('quota'), new Error('quota')])]) {
    const result = await draftHadith(SOURCE, provider);
    assert.equal(result.usedAi, false);
    assert.deepEqual(result.hadith.cards.map((c) => c.text).join(' '), FAKE_TEXT);
    assert.ok(result.hadith.cards.every((c) => c.topicCue === '' && c.meaning === '' && c.comprehension.question === ''));
    const v = validateHadithDetailed(result.hadith);
    assert.deepEqual(v.errors, [], 'a valid (incomplete) draft');
    assert.ok(v.warnings.some((w) => w.includes('incomplete draft')));
  }
});

test('answers or distractors that quote or attribute sayings are rejected (rule 2)', () => {
  const quoting = goodAnswer([0, 12, 23]);
  quoting.cards[1].comprehension.distractors[0] = 'قال رسول الله كذا';
  const checked = checkDraftAnswer(quoting, WORDS);
  assert.equal(checked.ok, false);
  const quotes = goodAnswer([0, 12, 23]);
  quotes.cards[0].comprehension.correct = '«عبارة»';
  assert.equal(checkDraftAnswer(quotes, WORDS).ok, false);
});

test('over-long cues and meanings are rejected', () => {
  const long = goodAnswer([0, 12, 23]);
  long.cards[0].topicCue = 'كلمة '.repeat(7).trim();
  long.cards[1].meaning = 'كلمة '.repeat(21).trim();
  const checked = checkDraftAnswer(long, WORDS);
  assert.ok(!checked.ok && checked.errors.length === 2);
});

test('the Gemini provider uses the drafting model, JSON mode and the shared queue', async () => {
  const calls: unknown[] = [];
  let queued = 0;
  const provider = createGeminiDraftingProvider({
    ai: { models: { generateContent: async (req: unknown) => (calls.push(req), { text: JSON.stringify(goodAnswer()) }) } },
    enqueue: (task) => (queued++, task()),
    model: 'test-model',
  });
  const answer = await provider.draft({ hadithId: 'nawawi-3', title: 't', narrator: 'n', words: ['a'], suggestedBoundaries: [0] });
  assert.deepEqual(answer, goodAnswer());
  assert.equal(queued, 1);
  const req = calls[0] as { model: string; config: { responseMimeType: string } };
  assert.equal(req.model, 'test-model');
  assert.equal(req.config.responseMimeType, 'application/json');
});

// ---------------------------------------------------------------------------
// content:draft / content:status on temporary folders
// ---------------------------------------------------------------------------

function tempContent() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hadithduo-pipeline-'));
  const paths = {
    sourcesDir: path.join(dir, 'content-sources'),
    contentDir: path.join(dir, 'hadiths'),
    indexPath: path.join(dir, 'hadithFiles.generated.ts'),
  };
  fs.mkdirSync(paths.sourcesDir);
  fs.mkdirSync(paths.contentDir);
  fs.writeFileSync(path.join(paths.sourcesDir, 'nawawi-3.md'), serializeSourceFile(SOURCE));
  return { dir, paths, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('content:draft writes a valid draft from a source file, with and without (mocked) AI', async () => {
  for (const provider of [mockProvider([goodAnswer()]), null]) {
    const { paths, cleanup } = tempContent();
    const outcome = await draftFromSource('nawawi-3', { ...paths, provider });
    assert.equal(outcome.written, true);
    const draft = readHadithFile('nawawi-3', paths.contentDir)!;
    assert.equal(draft.text, FAKE_TEXT);
    assert.deepEqual(validateHadithDetailed(draft).errors, []);
    assert.match(fs.readFileSync(paths.indexPath, 'utf8'), /nawawi-3\.json/, 'index refreshed for the new file');
    const row = hadithStatus('nawawi-3', paths);
    assert.equal(row.status, 'draft');
    assert.equal(row.cardCount, draft.cards.length);
    assert.equal(row.errors.length, 0);
    cleanup();
  }
});

test('content:draft refuses to overwrite a draft without --overwrite, and never a reviewed file', async () => {
  const { paths, cleanup } = tempContent();
  await draftFromSource('nawawi-3', { ...paths, provider: null });
  const again = await draftFromSource('nawawi-3', { ...paths, provider: null });
  assert.equal(again.written, false);
  assert.match(!again.written ? again.reason : '', /--overwrite/);
  assert.equal((await draftFromSource('nawawi-3', { ...paths, provider: null, overwrite: true })).written, true);

  const reviewed = { ...readHadithFile('nawawi-3', paths.contentDir)!, reviewStatus: 'reviewed' as const, reviewedAt: '2026-12-22' };
  writeHadithFile(reviewed, paths);
  const before = fs.readFileSync(path.join(paths.contentDir, 'nawawi-3.json'), 'utf8');
  const refused = await draftFromSource('nawawi-3', { ...paths, provider: null, overwrite: true });
  assert.equal(refused.written, false);
  assert.match(!refused.written ? refused.reason : '', /never overwritten/);
  assert.equal(fs.readFileSync(path.join(paths.contentDir, 'nawawi-3.json'), 'utf8'), before);
  cleanup();
});

test('content:draft refuses a source text with blocking errors, and a missing source', async () => {
  const { paths, cleanup } = tempContent();
  fs.writeFileSync(path.join(paths.sourcesDir, 'nawawi-3.md'), serializeSourceFile({ ...SOURCE, text: `${FAKE_TEXT} [1907]` }));
  const outcome = await draftFromSource('nawawi-3', { ...paths, provider: null });
  assert.equal(outcome.written, false);
  assert.ok(outcome.findings.some((f) => f.code === 'latin_or_digit'));
  assert.equal(readHadithFile('nawawi-3', paths.contentDir), null);
  assert.equal((await draftFromSource('nawawi-4', { ...paths, provider: null })).written, false);
  cleanup();
});

test('content:status lists all 42 with their status', async () => {
  const { paths, cleanup } = tempContent();
  let rows = contentStatus(paths);
  assert.equal(rows.length, 42);
  assert.equal(rows[2].status, 'source_only');
  assert.equal(rows[0].status, 'no_source');
  await draftFromSource('nawawi-3', { ...paths, provider: null });
  rows = contentStatus(paths);
  assert.equal(rows[2].status, 'draft');
  assert.ok(rows[2].warnings.some((w) => w.includes('incomplete draft')));
  cleanup();
});

test('a 429 rate limit waits for the delay the API asks (capped), then retries', async () => {
  const limited = Object.assign(new Error('Quota exceeded. Please retry in 21.79s.'), { status: 429 });
  const provider = mockProvider([limited, goodAnswer()]);
  const waits: number[] = [];
  const result = await draftHadith(SOURCE, provider, async (ms) => {
    waits.push(ms);
  });
  assert.equal(result.usedAi, true);
  assert.equal(result.attempts, 2);
  assert.deepEqual(waits, [22_790]);
  const huge = Object.assign(new Error('Please retry in 500s.'), { status: 429 });
  const waits2: number[] = [];
  await draftHadith(SOURCE, mockProvider([huge, goodAnswer()]), async (ms) => {
    waits2.push(ms);
  });
  assert.deepEqual(waits2, [60_000]);
});

test('cues, meanings and questions that quote text are rejected too (rule 2)', () => {
  for (const mutate of [
    (a: ReturnType<typeof goodAnswer>) => (a.cards[0].topicCue = '«عبارة»'),
    (a: ReturnType<typeof goodAnswer>) => (a.cards[0].meaning = 'قال النبي كذا'),
    (a: ReturnType<typeof goodAnswer>) => (a.cards[0].comprehension.question = 'ما معنى «كذا»؟'),
  ]) {
    const answer = goodAnswer([0, 12, 23]);
    mutate(answer);
    assert.equal(checkDraftAnswer(answer, WORDS).ok, false);
  }
});
