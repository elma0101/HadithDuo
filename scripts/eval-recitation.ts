/**
 * End-to-end recitation evaluation (opt-in, NOT run in CI).
 *
 * Generates test audio with the app's own neural TTS (`/api/tts`) from deliberately
 * ALTERED passages, sends each clip through `/api/recitation/assess`, and prints
 * expected vs detected errors. Its purpose is to prove that the blind transcription
 * does not "autocorrect" towards the hadith: the unaltered passage must grade
 * excellent and every injected error must surface as a weak point.
 *
 * Usage (server running with GEMINI_API_KEY set):
 *   npm run dev                                  # in another terminal
 *   npm run eval:recitation                      # default cards jibril-c4, jibril-c8
 *   npm run eval:recitation -- --base http://localhost:3000 --cards jibril-c4,jibril-c6
 *   npm run eval:recitation -- --dry-run         # no server/key: scores the altered text
 *                                                # directly (checks the scoring side only)
 *   npm run eval:recitation -- --delay 0         # paid tier: no spacing between requests
 *
 * The Gemini free tier allows 3 transcription requests per minute, so live requests
 * are spaced by --delay ms (default 21000).
 */
import { getCard, getHadithCards, listHadiths } from '../src/content/registry.ts';
import type { HadithFlashcard } from '../src/content/types.ts';

/** The eval targets a dev server, so draft hadiths are included. */
const CONTENT = { includeDrafts: true };
const ALL_CARDS: HadithFlashcard[] = listHadiths(CONTENT).flatMap((h) => getHadithCards(h.id, CONTENT));
import {
  markOptionalHonorifics,
  normalizeArabicForTyping,
  normalizedWordSimilarity,
  splitDisplayWords,
} from '../src/logic/arabicText.ts';
import {
  assessRecitation,
  type RecitationAssessment,
  type RecitationWordStatus,
} from '../src/logic/recitationScoring.ts';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const argValue = (name: string): string | undefined => {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
};
const BASE_URL = (argValue('--base') ?? process.env.EVAL_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const DRY_RUN = args.includes('--dry-run');
const CARD_IDS = (argValue('--cards') ?? 'jibril-c4,jibril-c8').split(',').map((s) => s.trim());
const VOICE = argValue('--voice') ?? 'Charon';
const MP3_BITRATE_BPS = 96_000; // matches the server's Edge TTS output format
const REQUEST_DELAY_MS = Math.max(0, Number(argValue('--delay') ?? 21_000));

// ---------------------------------------------------------------------------
// Test case generation (deliberate alterations of real passages)
// ---------------------------------------------------------------------------

type ExpectedKind = 'none' | 'missing' | 'order' | 'substituted' | 'early_stop' | 'wrong_passage';

interface EvalCase {
  cardId: string;
  name: string;
  spokenText: string;
  expected: ExpectedKind;
  /** Reference indices where the injected error must be detected. */
  indices: number[];
}

const STATUS_FOR_KIND: Partial<Record<ExpectedKind, RecitationWordStatus>> = {
  missing: 'missing',
  order: 'order',
  substituted: 'substituted',
  early_stop: 'missing',
};

function scorableIndices(words: string[]): number[] {
  const normalized = words.map((w) => normalizeArabicForTyping(w));
  const optional = markOptionalHonorifics(normalized);
  return words.map((_, i) => i).filter((i) => !optional[i] && normalized[i].length >= 3);
}

function pickReplacementWord(card: HadithFlashcard, target: string): string {
  const targetNorm = normalizeArabicForTyping(target);
  const passageNorms = new Set(splitDisplayWords(card.text).map((w) => normalizeArabicForTyping(w)));
  for (const other of ALL_CARDS) {
    if (other.id === card.id) continue;
    for (const word of splitDisplayWords(other.text)) {
      const norm = normalizeArabicForTyping(word);
      if (norm.length >= 4 && !passageNorms.has(norm) && normalizedWordSimilarity(norm, targetNorm) < 0.4) {
        return word.replace(/[«»،:.؟!]/g, '');
      }
    }
  }
  return 'الْبُنْيَانِ';
}

function buildCases(card: HadithFlashcard): EvalCase[] {
  const words = splitDisplayWords(card.text);
  const candidates = scorableIndices(words);
  const at = (ratio: number) => candidates[Math.min(candidates.length - 1, Math.floor(candidates.length * ratio))];

  const skipIdx = at(0.6);
  const replaceIdx = at(0.75);
  let swapIdx = at(0.4);
  while (
    swapIdx + 1 < words.length &&
    (!candidates.includes(swapIdx + 1) ||
      normalizeArabicForTyping(words[swapIdx]) === normalizeArabicForTyping(words[swapIdx + 1]))
  ) {
    swapIdx += 1;
  }
  const half = Math.floor(words.length / 2);
  // A clearly different passage: the card (another hadith first) sharing the fewest words.
  // Passages can overlap a lot (e.g. #1 and Jibril both open with ʿUmar's isnad).
  const ownWords = new Set(splitDisplayWords(card.text).map((w) => normalizeArabicForTyping(w)));
  const overlap = (c: HadithFlashcard) => {
    const words = splitDisplayWords(c.text).map((w) => normalizeArabicForTyping(w));
    return words.filter((w) => ownWords.has(w)).length / Math.max(1, words.length);
  };
  const otherCards = ALL_CARDS.filter((c) => c.id !== card.id && splitDisplayWords(c.text).length >= 6);
  const pool = otherCards.some((c) => c.hadithId !== card.hadithId)
    ? otherCards.filter((c) => c.hadithId !== card.hadithId)
    : otherCards;
  const otherCard = [...pool].sort((a, b) => overlap(a) - overlap(b) || a.id.localeCompare(b.id))[0];

  const skipped = words.filter((_, i) => i !== skipIdx);
  const swapped = [...words];
  [swapped[swapIdx], swapped[swapIdx + 1]] = [swapped[swapIdx + 1], swapped[swapIdx]];
  const replaced = words.map((w, i) => (i === replaceIdx ? pickReplacementWord(card, w) : w));

  return [
    { cardId: card.id, name: 'unaltered', spokenText: card.text, expected: 'none', indices: [] },
    { cardId: card.id, name: `skip #${skipIdx}`, spokenText: skipped.join(' '), expected: 'missing', indices: [skipIdx] },
    {
      cardId: card.id,
      name: `swap #${swapIdx}/#${swapIdx + 1}`,
      spokenText: swapped.join(' '),
      expected: 'order',
      indices: [swapIdx, swapIdx + 1],
    },
    {
      cardId: card.id,
      name: `replace #${replaceIdx}`,
      spokenText: replaced.join(' '),
      expected: 'substituted',
      indices: [replaceIdx],
    },
    {
      cardId: card.id,
      name: `stop after #${half - 1}`,
      spokenText: words.slice(0, half).join(' '),
      expected: 'early_stop',
      indices: words.map((_, i) => i).filter((i) => i >= half && candidates.includes(i)),
    },
    {
      cardId: card.id,
      name: `other passage (${otherCard.id})`,
      spokenText: otherCard.text,
      expected: 'wrong_passage',
      indices: [],
    },
  ];
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

/** What a blind transcriber would ideally return for a perfectly spoken clip (dry-run only). */
const idealTranscript = (text: string) =>
  text
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[«»،:.؟!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

async function synthesize(text: string): Promise<Buffer> {
  const res = await fetch(`${BASE_URL}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voiceName: VOICE, styleMode: 'hadith', voiceSource: 'neural' }),
  });
  if (!res.ok) throw new Error(`TTS failed (${res.status}): ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

async function assessRemote(cardId: string, audio: Buffer): Promise<RecitationAssessment> {
  const durationMs = Math.round(((audio.length * 8) / MP3_BITRATE_BPS) * 1000);
  const res = await fetch(
    `${BASE_URL}/api/recitation/assess?targetType=card&targetId=${encodeURIComponent(cardId)}&mode=full`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'audio/mpeg', 'X-Recording-Duration-Ms': String(durationMs) },
      body: new Uint8Array(audio),
    }
  );
  if (!res.ok) throw new Error(`assess failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as RecitationAssessment;
}

interface EvalRow {
  evalCase: EvalCase;
  result: RecitationAssessment | null;
  error?: string;
  pass: boolean;
  detail: string;
}

function judge(evalCase: EvalCase, result: RecitationAssessment): { pass: boolean; detail: string } {
  if (evalCase.expected === 'none') {
    const pass = result.status === 'graded' && result.grade === 'excellent';
    return { pass, detail: pass ? 'no false errors' : `weak points: ${result.weakPoints.length}` };
  }
  if (evalCase.expected === 'wrong_passage') {
    return { pass: result.status === 'wrong_passage', detail: `status=${result.status}` };
  }
  const wanted = STATUS_FOR_KIND[evalCase.expected]!;
  const detectedAtIndex = evalCase.indices.filter((i) => result.words[i]?.status === wanted);
  const coveredByWeakPoint = evalCase.indices.filter((i) =>
    result.weakPoints.some((wp) => i >= wp.startIndex && i <= wp.endIndex)
  );
  if (evalCase.expected === 'early_stop') {
    const share = evalCase.indices.length === 0 ? 1 : detectedAtIndex.length / evalCase.indices.length;
    const pass = result.status === 'graded' && share >= 0.9 && coveredByWeakPoint.length > 0;
    return { pass, detail: `${Math.round(share * 100)}% of trailing words missing` };
  }
  const pass =
    result.status === 'graded' &&
    detectedAtIndex.length === evalCase.indices.length &&
    coveredByWeakPoint.length === evalCase.indices.length;
  const seen = evalCase.indices.map((i) => `#${i}=${result.words[i]?.status ?? '?'}`).join(' ');
  return { pass, detail: `${seen}${coveredByWeakPoint.length ? ' (weak point ✓)' : ' (no weak point)'}` };
}

function pad(text: string, width: number): string {
  const len = Array.from(text).length;
  return len >= width ? text : text + ' '.repeat(width - len);
}

async function main() {
  const cards = CARD_IDS.map((id) => {
    const card = getCard(id, CONTENT);
    if (!card) throw new Error(`Unknown card id: ${id}`);
    return card;
  });

  if (!DRY_RUN) {
    const health = await fetch(`${BASE_URL}/api/health`)
      .then((r) => r.json() as Promise<{ recitationAvailable?: boolean }>)
      .catch(() => null);
    if (!health) {
      console.error(`Server not reachable at ${BASE_URL}. Start it with "npm run dev" or use --dry-run.`);
      process.exit(2);
    }
    if (!health.recitationAvailable) {
      console.error('recitationAvailable=false: set GEMINI_API_KEY for the server, or use --dry-run.');
      process.exit(2);
    }
  }

  console.log(`Recitation eval · ${DRY_RUN ? 'DRY RUN (scoring only, ideal transcripts)' : `live · ${BASE_URL} · voice ${VOICE}`}\n`);
  const rows: EvalRow[] = [];
  let liveRequests = 0;
  for (const card of cards) {
    for (const evalCase of buildCases(card)) {
      try {
        if (!DRY_RUN && liveRequests++ > 0 && REQUEST_DELAY_MS > 0) {
          process.stdout.write(`  waiting ${Math.round(REQUEST_DELAY_MS / 1000)} s (free-tier rate limit)…\r`);
          await new Promise((r) => setTimeout(r, REQUEST_DELAY_MS));
        }
        const result = DRY_RUN
          ? assessRecitation({ referenceText: card.text, transcript: idealTranscript(evalCase.spokenText) })
          : await assessRemote(card.id, await synthesize(evalCase.spokenText));
        rows.push({ evalCase, result, ...judge(evalCase, result) });
      } catch (err) {
        rows.push({ evalCase, result: null, error: (err as Error).message, pass: false, detail: '' });
      }
    }
  }

  const header = `${pad('card', 10)} ${pad('case', 26)} ${pad('expected', 14)} ${pad('status', 14)} ${pad('grade', 10)} ${pad('score', 6)} ${pad('result', 6)} detail`;
  console.log(header);
  console.log('-'.repeat(header.length + 20));
  for (const row of rows) {
    const r = row.result;
    console.log(
      `${pad(row.evalCase.cardId, 10)} ${pad(row.evalCase.name, 26)} ${pad(row.evalCase.expected, 14)} ${pad(
        r?.status ?? 'error',
        14
      )} ${pad(r?.grade ?? '-', 10)} ${pad(r ? String(r.score) : '-', 6)} ${pad(row.pass ? 'PASS' : 'FAIL', 6)} ${
        row.error ?? row.detail
      }`
    );
  }

  console.log('\nTranscripts (synthetic TTS audio, safe to print):');
  for (const row of rows) {
    if (row.result) console.log(`  [${row.evalCase.cardId} · ${row.evalCase.name}] ${row.result.transcript || '∅'}`);
  }

  const passed = rows.filter((r) => r.pass).length;
  console.log(`\n${passed}/${rows.length} cases passed.`);
  process.exit(passed === rows.length ? 0 : 1);
}

void main();
