import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { HADITH_JIBRIL_FLASHCARDS, CHAIN_BOSS_LINKS } from '../src/data/hadithFlashcards.ts';
import { ALL_HADITH_CONTENT, getChainBossLinks, getHadithCards } from '../src/content/registry.ts';
import { normalizeArabicForTyping, splitDisplayWords } from '../src/logic/arabicText.ts';
import {
  BLIND_TRANSCRIPTION_PROMPT,
  cleanTranscriptText,
  createGeminiTranscriptionProvider,
  createRateLimiter,
  parseWavDurationMs,
  registerRecitationRoutes,
  resolveRecitationTarget,
  type TranscriptionProvider,
} from './recitation.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Silent 16 kHz mono 16-bit PCM WAV of the given duration. */
function makeWav(durationMs: number, sampleRate = 16000): Buffer {
  const dataBytes = Math.round((durationMs / 1000) * sampleRate) * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

const spoken = (text: string) =>
  text
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[«»،:.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

interface MockProvider extends TranscriptionProvider {
  calls: { bytes: number; mimeType: string }[];
}

function mockProvider(transcript: string | (() => Promise<string>)): MockProvider {
  const calls: { bytes: number; mimeType: string }[] = [];
  return {
    name: 'mock',
    calls,
    async transcribe(audio, mimeType) {
      calls.push({ bytes: audio.length, mimeType });
      return typeof transcript === 'string' ? transcript : transcript();
    },
  };
}

async function withServer(
  options: Parameters<typeof registerRecitationRoutes>[1],
  run: (baseUrl: string) => Promise<void>
) {
  const app = express();
  registerRecitationRoutes(app, options); // same order as server.ts
  app.use(express.json({ limit: '32kb' }));
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const assess = (
  baseUrl: string,
  query: string,
  body: Buffer,
  headers: Record<string, string> = { 'Content-Type': 'audio/wav' }
) =>
  fetch(`${baseUrl}/api/recitation/assess?${query}`, {
    method: 'POST',
    headers,
    body: new Uint8Array(body),
  });

const card4 = HADITH_JIBRIL_FLASHCARDS[3];

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

test('resolveRecitationTarget resolves cards and chain links from server data only', () => {
  const resolvedCard = resolveRecitationTarget('card', 'jibril-c4');
  assert.equal(resolvedCard?.referenceText, card4.text);
  assert.equal(resolvedCard?.anchorWordCount, 2);
  const link = resolveRecitationTarget('chainLink', 'nawawi-2:4');
  assert.equal(link?.referenceText, CHAIN_BOSS_LINKS[3].text);
  assert.equal(link?.anchorWordCount, 6); // «قَالَ: صَدَقْتَ. قَالَ: فَأَخْبِرْنِي عَنِ الْإِحْسَانِ...»
  assert.equal(resolveRecitationTarget('card', 'nope'), null);
  assert.equal(resolveRecitationTarget('chainLink', 'nawawi-2:99'), null);
  assert.equal(resolveRecitationTarget('chainLink', '4'), null, 'bare link orders are no longer accepted');
  assert.equal(resolveRecitationTarget('chainLink', 'nawawi-99:1'), null);
  assert.equal(resolveRecitationTarget('stage', 'stage-1'), null);
});

test('parseWavDurationMs reads the PCM header and rejects non-WAV data', () => {
  assert.equal(parseWavDurationMs(makeWav(1500)), 1500);
  assert.equal(parseWavDurationMs(Buffer.from('not a wav file at all, definitely not')), null);
});

test('the blind transcription prompt never contains hadith text', () => {
  for (const card of HADITH_JIBRIL_FLASHCARDS) {
    for (const word of spoken(card.text).split(' ').filter((w) => w.length > 3)) {
      assert.ok(!BLIND_TRANSCRIPTION_PROMPT.includes(word));
    }
  }
  assert.match(BLIND_TRANSCRIPTION_PROMPT, /verbatim/);
  assert.match(BLIND_TRANSCRIPTION_PROMPT, /empty string/);
});

test('Gemini provider sends only audio + blind prompt, without JSON mode, and returns plain text', async () => {
  const requests: unknown[] = [];
  const provider = createGeminiTranscriptionProvider({
    ai: {
      models: {
        async generateContent(request: unknown) {
          requests.push(request);
          return { text: 'قال صدقت.\n' };
        },
      },
    },
    enqueue: (task) => task(),
  });
  assert.equal(await provider.transcribe(Buffer.from([1, 2, 3]), 'audio/wav'), 'قال صدقت.');
  const serialized = JSON.stringify(requests[0]);
  // gemini-3.5-transcribe answers 400 "JSON mode is not enabled for this model"
  assert.ok(!serialized.includes('responseMimeType'));
  assert.ok(!serialized.includes('responseSchema'));
  assert.ok(serialized.includes(BLIND_TRANSCRIPTION_PROMPT));
  assert.ok(!serialized.includes(spoken(card4.text).split(' ')[5]));
});

test('cleanTranscriptText strips fences, labels and quotes, and accepts a JSON answer', () => {
  assert.equal(cleanTranscriptText('  قال صدقت  '), 'قال صدقت');
  assert.equal(cleanTranscriptText('```\nقال صدقت\n```'), 'قال صدقت');
  assert.equal(cleanTranscriptText('Transcript: قال صدقت'), 'قال صدقت');
  assert.equal(cleanTranscriptText('"قال صدقت"'), 'قال صدقت');
  assert.equal(cleanTranscriptText('{"transcript":"قال صدقت"}'), 'قال صدقت');
  assert.equal(cleanTranscriptText(''), '');
});

test('rate limiter allows max requests per window then answers 429', async () => {
  let t = 0;
  const limiter = createRateLimiter({ windowMs: 1000, max: 2, now: () => t });
  await withServer({ provider: mockProvider(''), rateLimiter: limiter }, async (base) => {
    const wav = makeWav(500);
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c7&mode=full', wav)).status, 200);
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c7&mode=full', wav)).status, 200);
    const limited = await assess(base, 'targetType=card&targetId=jibril-c7&mode=full', wav);
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).fallback, true);
    t = 1500; // next window
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c7&mode=full', wav)).status, 200);
  });
});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

test('POST /api/recitation/assess returns the graded response shape', async () => {
  const provider = mockProvider(spoken(card4.text).replace('وتصوم', 'وتصلي'));
  await withServer({ provider }, async (base) => {
    const res = await assess(base, 'targetType=card&targetId=jibril-c4&mode=full', makeWav(2000));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), [
      'grade',
      'inserted',
      'score',
      'status',
      'transcript',
      'weakPoints',
      'words', 'wordsAfter', 'wordsBefore']);
    assert.equal(body.status, 'graded');
    assert.equal(body.grade, 'excellent');
    assert.equal(body.words.length, card4.text.split(/\s+/).length);
    assert.deepEqual(Object.keys(body.words[0]).sort(), ['index', 'optional', 'reference', 'status']);
    const replaced = body.words.find((w: { status: string }) => w.status === 'substituted');
    assert.equal(replaced.heard, 'وتصلي');
    assert.equal(body.weakPoints.length, 1);
    assert.equal(provider.calls[0].mimeType, 'audio/wav');
  });
});

test('after_anchor mode uses the server-side anchor and accepts params via headers', async () => {
  const link = CHAIN_BOSS_LINKS[3];
  const withoutAnchor = spoken(link.text).split(' ').slice(6).join(' ');
  await withServer({ provider: mockProvider(withoutAnchor) }, async (base) => {
    const res = await fetch(`${base}/api/recitation/assess`, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/webm;codecs=opus',
        'X-Target-Type': 'chainLink',
        'X-Target-Id': 'nawawi-2:4',
        'X-Mode': 'after_anchor',
        'X-Recording-Duration-Ms': '4000',
      },
      body: new Uint8Array(Buffer.from('fake-webm-bytes')),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.score, 100);
    assert.equal(body.words[0].status, 'optional_skipped');
  });
});

test('no_speech and wrong_passage are returned as special statuses', async () => {
  await withServer({ provider: mockProvider('') }, async (base) => {
    const body = await (await assess(base, 'targetType=card&targetId=jibril-c4&mode=full', makeWav(800))).json();
    assert.equal(body.status, 'no_speech');
    assert.equal(body.grade, null);
  });
  await withServer({ provider: mockProvider(spoken(HADITH_JIBRIL_FLASHCARDS[7].text)) }, async (base) => {
    const body = await (await assess(base, 'targetType=card&targetId=jibril-c4&mode=full', makeWav(800))).json();
    assert.equal(body.status, 'wrong_passage');
  });
});

test('validation: bad params, unknown target, unsupported type, missing body', async () => {
  const provider = mockProvider('x');
  await withServer({ provider }, async (base) => {
    const wav = makeWav(500);
    assert.equal((await assess(base, 'targetType=stage&targetId=stage-1', wav)).status, 400);
    assert.equal((await assess(base, 'targetType=card&targetId=../../etc', wav)).status, 400);
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c4&mode=loud', wav)).status, 400);
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c99', wav)).status, 404);
    assert.equal(
      (await assess(base, 'targetType=card&targetId=jibril-c4', wav, { 'Content-Type': 'application/json' })).status,
      415
    );
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c4', Buffer.alloc(0))).status, 400);
    // non-WAV audio requires a declared duration
    assert.equal(
      (await assess(base, 'targetType=card&targetId=jibril-c4', wav, { 'Content-Type': 'audio/webm' })).status,
      400
    );
    // a broken WAV header is rejected
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c4', Buffer.alloc(100, 1))).status, 400);
  });
  assert.equal(provider.calls.length, 0, 'invalid requests never reach the transcription provider');
});

test('limits: recordings over 120 s or 8 MB are rejected before transcription', async () => {
  const provider = mockProvider('x');
  await withServer({ provider }, async (base) => {
    // measured from the WAV header
    assert.equal((await assess(base, 'targetType=card&targetId=jibril-c4', makeWav(121_000))).status, 413);
    // declared by the client for compressed formats
    const declared = await assess(base, 'targetType=card&targetId=jibril-c4', Buffer.from('x'), {
      'Content-Type': 'audio/webm',
      'X-Recording-Duration-Ms': '130000',
    });
    assert.equal(declared.status, 413);
    const tooBig = await assess(base, 'targetType=card&targetId=jibril-c4', Buffer.alloc(8 * 1024 * 1024 + 10), {
      'Content-Type': 'audio/webm',
      'X-Recording-Duration-Ms': '1000',
    });
    assert.equal(tooBig.status, 413);
  });
  assert.equal(provider.calls.length, 0);
});

test('fallback: no API key → 503 with fallback flag', async () => {
  await withServer({ provider: null }, async (base) => {
    const res = await assess(base, 'targetType=card&targetId=jibril-c4&mode=full', makeWav(500));
    assert.equal(res.status, 503);
    assert.equal((await res.json()).fallback, true);
  });
});

test('fallback: provider failure → 502, timeout → 504, both flagged', async () => {
  await withServer(
    {
      provider: mockProvider(async () => {
        throw Object.assign(new Error('boom'), { status: 500 });
      }),
    },
    async (base) => {
      const res = await assess(base, 'targetType=card&targetId=jibril-c4', makeWav(500));
      assert.equal(res.status, 502);
      assert.equal((await res.json()).fallback, true);
    }
  );
  await withServer(
    { provider: mockProvider(() => new Promise<string>(() => {})), timeoutMs: 50 },
    async (base) => {
      const res = await assess(base, 'targetType=card&targetId=jibril-c4', makeWav(500));
      assert.equal(res.status, 504);
      assert.equal((await res.json()).fallback, true);
    }
  );
});

test('recitation targets: reviewed hadiths resolve everywhere, drafts in dev only', () => {
  const dev = { includeDrafts: true };
  // #1 and #16 are reviewed: their cards and Chain Boss links resolve in production.
  assert.ok(resolveRecitationTarget('card', 'nawawi-16-c2')?.referenceText.includes('تَغْضَبْ'));
  assert.equal(resolveRecitationTarget('card', 'nawawi-1-c1')?.anchorWordCount, 2);
  const link = resolveRecitationTarget('chainLink', 'nawawi-1:2');
  assert.ok(link?.referenceText.startsWith('«إنَّمَا'));
  assert.equal(link?.anchorWordCount, 3); // «إنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ...»
  assert.equal(resolveRecitationTarget('chainLink', 'nawawi-16:1', dev), null, '#16 has no Chain Boss');
  for (const draft of ALL_HADITH_CONTENT.filter((h) => h.reviewStatus === 'draft')) {
    const cardId = draft.cards[0].id;
    assert.ok(resolveRecitationTarget('card', cardId, dev), `${cardId} resolves in dev`);
    assert.equal(resolveRecitationTarget('card', cardId), null, `${cardId}: drafts hidden in production`);
  }
});

test('the route assesses a draft card in dev builds only', async (t) => {
  const draft = ALL_HADITH_CONTENT.find((h) => h.reviewStatus === 'draft');
  if (!draft) return t.skip('every hadith is reviewed');
  const card = draft.cards[0];
  const provider = mockProvider(normalizeArabicForTyping(card.text));
  await withServer({ provider, includeDrafts: true }, async (base) => {
    const res = await assess(base, `targetType=card&targetId=${card.id}&mode=full`, makeWav(1500));
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.grade, 'excellent');
  });
  await withServer({ provider, includeDrafts: false }, async (base) => {
    const res = await assess(base, `targetType=card&targetId=${card.id}&mode=full`, makeWav(1500));
    assert.equal(res.status, 404);
  });
});

// ---------------------------------------------------------------------------
// Going on into the next part, or starting before the passage
// ---------------------------------------------------------------------------

const grade = async (query: string, transcript: string) => {
  let body: Record<string, unknown> = {};
  await withServer({ provider: mockProvider(transcript) }, async (base) => {
    const res = await assess(base, query, makeWav(1500));
    assert.equal(res.status, 200);
    body = await res.json();
  });
  return body;
};
const [n1, n2, n3] = getHadithCards('nawawi-1');
const words = (text: string) => splitDisplayWords(text).length;

test('continuing into the next card, or starting from the one before, keeps the full grade', async () => {
  const on = await grade(`targetType=card&targetId=${n1.id}&mode=full`, `${n1.text} ${n2.text}`);
  assert.deepEqual([on.score, on.grade, on.wordsBefore, on.wordsAfter], [100, 'excellent', 0, words(n2.text)]);
  assert.deepEqual(on.inserted, []);
  const before = await grade(`targetType=card&targetId=${n2.id}&mode=full`, `${n1.text} ${n2.text} ${n3.text}`);
  assert.deepEqual([before.score, before.wordsBefore, before.wordsAfter], [100, words(n1.text), words(n3.text)]);
  const alone = await grade(`targetType=card&targetId=${n1.id}&mode=full`, n1.text);
  assert.deepEqual([alone.score, alone.wordsBefore, alone.wordsAfter], [100, 0, 0]);
});

test('chain links know their neighbouring links', async () => {
  const [first, second, third] = getChainBossLinks('nawawi-2');
  const body = await grade(`targetType=chainLink&targetId=nawawi-2:${second.passageOrder}&mode=full`, `${first.text} ${second.text} ${third.text}`);
  assert.deepEqual([body.score, body.wordsBefore, body.wordsAfter], [100, words(first.text), words(third.text)]);
  // With the opening words on screen, what comes before them was already free.
  const anchored = await grade(`targetType=chainLink&targetId=nawawi-2:${second.passageOrder}&mode=after_anchor`, `${first.text} ${second.text} ${third.text}`);
  assert.deepEqual([anchored.score, anchored.wordsAfter], [100, words(third.text)]);
});

test('mistakes inside the passage still cost the same when the learner goes on', async () => {
  const missing = splitDisplayWords(n1.text).filter((_, i) => i !== 4).join(' ');
  const q = `targetType=card&targetId=${n1.id}&mode=full`;
  const [alone, on] = [await grade(q, missing), await grade(q, `${missing} ${n2.text}`)];
  assert.ok((alone.score as number) < 100);
  assert.equal(on.score, alone.score);
});

test('reciting another passage is still another passage, not silence', async () => {
  const q = `targetType=card&targetId=${n1.id}&mode=full`;
  assert.equal((await grade(q, n3.text)).status, 'wrong_passage');
  assert.equal((await grade(q, `نعم ${n2.text}`)).status, 'wrong_passage', 'one stray word, then the next part');
});

test('an unknown card answers 404 with calm words and a code', async () => {
  await withServer({ provider: mockProvider('') }, async (base) => {
    const res = await assess(base, 'targetType=card&targetId=nope&mode=full', makeWav(500));
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.code, 'unknown_target');
    assert.doesNotMatch(body.error, /غير موجود/);
  });
});
