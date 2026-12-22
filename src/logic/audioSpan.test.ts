import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAudioSpan, spanTimings, spanWindow, SPAN_LEAD_SEC, SPAN_NEXT_WORD_MARGIN_SEC, SPAN_TAIL_SEC } from './audioSpan';
import { normalizeArabicForTyping, splitDisplayWords } from './arabicText';
import { alignWordTimingsStrict, type WordTiming } from './wordTimestamps';
import { ALL_HADITH_CONTENT, getChainBossLinks, getHadithCards } from '../content/registry';
import { HADITH_STAGES } from '../data/hadithJibril';
import { BUNDLED_VOICES, type AudioManifest, type AudioTimingsFile } from '../content/audioManifest';
import { joinApiUrl } from '../utils/apiBase';
import { effectiveBundledVoice } from '../utils/bundledAudio';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEWED = ALL_HADITH_CONTENT.filter((h) => h.reviewStatus === 'reviewed');
const ALL = ALL_HADITH_CONTENT;
const DEV = { includeDrafts: true };

function spokenWords(hadithText: string, span: { startWord: number; endWord: number }) {
  return splitDisplayWords(hadithText).slice(span.startWord, span.endWord + 1);
}
const norm = (words: string[]) => words.map((w) => normalizeArabicForTyping(w)).filter(Boolean).join(' ');

test('every card, Chain Boss link and Jibril stage passage resolves to the span it speaks', () => {
  for (const hadith of ALL) {
    const texts = [
      hadith.text,
      ...getHadithCards(hadith.id, DEV).map((c) => c.text),
      ...getChainBossLinks(hadith.id, DEV).map((l) => l.text),
    ];
    for (const text of texts) {
      const span = resolveAudioSpan(text, [hadith]);
      assert.ok(span, `${hadith.id}: «${text.slice(0, 40)}…» has no span`);
      assert.equal(norm(spokenWords(hadith.text, span)), norm(splitDisplayWords(text)));
    }
  }
  const jibril = ALL.find((h) => h.id === 'nawawi-2')!;
  for (const stage of HADITH_STAGES) {
    const span = resolveAudioSpan(stage.text, ALL);
    assert.ok(span, `stage ${stage.id} has no span`);
    assert.equal(span.hadithId, 'nawawi-2');
    assert.equal(norm(spokenWords(jibril.text, span)), norm(splitDisplayWords(stage.text)));
  }
});

test('random consecutive word runs (weak points) resolve, with or without tashkeel and punctuation', () => {
  let seed = 7;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (const hadith of ALL) {
    const words = splitDisplayWords(hadith.text);
    for (let n = 0; n < 40; n++) {
      const len = 1 + Math.floor(random() * Math.min(6, words.length));
      const start = Math.floor(random() * (words.length - len + 1));
      const run = words.slice(start, start + len);
      const span = resolveAudioSpan(run.join(' '), [hadith]);
      assert.ok(span, `${hadith.id}: «${run.join(' ')}»`);
      assert.equal(norm(spokenWords(hadith.text, span)), norm(run));
      // the first occurrence wins, never a later one
      assert.ok(span.startWord <= start);
      const plain = normalizeArabicForTyping(run.join(' '));
      assert.deepEqual(resolveAudioSpan(plain, [hadith]), span, 'tashkeel and punctuation are ignored');
    }
  }
});

test('text from no hadith, or no words at all, returns null', () => {
  assert.equal(resolveAudioSpan('هَذَا نَصٌّ تَجْرِيبِيٌّ لَيْسَ مِنْ أَيِّ حَدِيثٍ', ALL), null);
  assert.equal(resolveAudioSpan('...، «»', ALL), null);
  assert.equal(resolveAudioSpan('', ALL), null);
});

const T = (pairs: [number, number][]): WordTiming[] => pairs.map(([s, e], i) => ({ index: i, word: `w${i}`, startSec: s, endSec: e }));

test('span boundaries map to the right seconds: lead, tail, and the next word never bleeds in', () => {
  const timings = T([[0.1, 0.5], [0.6, 1.0], [1.05, 1.4], [2.5, 3.0]]);
  // middle span, next word close: stop just before it
  assert.deepEqual(spanWindow(timings, 1, 1, 3.4), { startSec: 0.55, endSec: 1.05 - SPAN_NEXT_WORD_MARGIN_SEC });
  // next word far: the tail is added
  const w = spanWindow(timings, 1, 2, 3.4);
  assert.equal(w.startSec, 0.55); // 0.6 - SPAN_LEAD_SEC
  assert.equal(w.endSec, +(1.4 + SPAN_TAIL_SEC).toFixed(3));
  // the lead never reaches back into the previous word
  assert.equal(spanWindow(T([[0, 0.58], [0.6, 1]]), 1, 1, 1.2).startSec, 0.58);
  // first word: never before 0; last word: never past the duration
  assert.equal(spanWindow(timings, 0, 0, 3.4).startSec, 0.05);
  assert.equal(spanWindow(timings, 3, 3, 3.1).endSec, 3.1);
  assert.throws(() => spanWindow(timings, 2, 9, 3.4));
  const rel = spanTimings(timings, 1, 2, 0.55);
  assert.deepEqual(rel.map((t) => [t.index, +t.startSec.toFixed(2), +t.endSec.toFixed(2)]), [[0, 0.05, 0.45], [1, 0.5, 0.85]]);
});

test('strict alignment: every word timed and increasing, or a refusal (never partial timings)', () => {
  const words = ['قَالَ:', 'يَا', 'مُحَمَّدُ،', 'أَخْبِرْنِي', 'عَنِ', 'الْإِسْلَامِ؟'];
  const raw = words.map((w, i) => ({ word: w.replace(/[:،؟]/g, ''), startSec: i * 0.5, endSec: i * 0.5 + 0.4 }));
  const ok = alignWordTimingsStrict(words, raw, 3);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.timings.length, words.length);
    ok.timings.forEach((t, i) => i > 0 && assert.ok(t.startSec > ok.timings[i - 1].startSec && t.startSec >= ok.timings[i - 1].endSec));
  }
  // one missing boundary is interpolated
  const gap = alignWordTimingsStrict([...words, ...words], [...raw, ...raw.map((r) => ({ ...r, startSec: r.startSec + 3, endSec: r.endSec + 3 }))].filter((_, i) => i !== 8), 6);
  assert.ok(gap.ok);
  // too few boundaries → refused
  const bad = alignWordTimingsStrict(words, raw.slice(0, 2), 3);
  assert.equal(bad.ok, false);
  assert.equal(alignWordTimingsStrict(words, [], 3).ok, false);
});

test('bundled audio is up to date: every reviewed hadith has a file per bundled voice for its current text', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/audio/manifest.json'), 'utf8')) as AudioManifest;
  for (const hadith of REVIEWED) {
    for (const voice of BUNDLED_VOICES) {
      const entry = manifest.entries.find((e) => e.hadithId === hadith.id && e.voice === voice);
      assert.ok(entry, `${hadith.id} ${voice}: no audio, run npm run audio:render`);
      const sha = crypto.createHash('sha256').update(hadith.text, 'utf8').digest('hex');
      assert.equal(entry.textSha256, sha, `${hadith.id}: text changed since rendering, run npm run audio:render`);
      const timings = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/audio', entry.timings), 'utf8')) as AudioTimingsFile;
      assert.equal(timings.textSha256, sha);
      assert.equal(timings.words.length, splitDisplayWords(hadith.text).length);
      timings.words.forEach((t, i) => i > 0 && assert.ok(t.startSec > timings.words[i - 1].startSec));
      assert.ok(fs.existsSync(path.join(ROOT, 'public/audio', entry.audio)));
    }
  }
  assert.ok(manifest.entries.every((e) => REVIEWED.some((h) => h.id === e.hadithId)), 'drafts are never rendered');
});

test('voice and API helpers', () => {
  const manifest = { version: 1 as const, format: 'x', entries: [{ voice: 'Charon' }] } as AudioManifest;
  assert.equal(effectiveBundledVoice('Fenrir', manifest, false), 'Charon', 'production falls back to the bundled voice');
  assert.equal(effectiveBundledVoice('Fenrir', manifest, true), 'Fenrir', 'dev keeps the choice (network path)');
  assert.equal(effectiveBundledVoice('Charon', manifest, false), 'Charon');
  assert.equal(joinApiUrl('', '/api/health'), '/api/health');
  assert.equal(joinApiUrl(undefined, '/api/health'), '/api/health');
  assert.equal(joinApiUrl('https://api.example.test/', '/api/health'), 'https://api.example.test/api/health');
  assert.equal(joinApiUrl(' https://api.example.test ', 'api/x'), 'https://api.example.test/api/x');
});
