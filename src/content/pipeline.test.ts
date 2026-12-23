import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHadithText, checkSourceLine, findHonorifics, hasBlockingFindings, tashkeelCoverage } from './textChecks';
import {
  applyCardBoundaries,
  assertValidBoundaries,
  boundariesFromCards,
  cardIdsFor,
  MAX_CARD_WORDS,
  MIN_CARD_WORDS,
  cutKind,
  proposeCardBoundaries,
} from './cardSplitter';
import { parseSourceFile, serializeSourceFile, SourceFileError } from './sourceFile';
import { renderHadithIndex } from './hadithIndex';
import { serializeHadith, writeHadithFile, writeHadithIndex } from './writeHadithFile';
import { validateHadithDetailed } from './validate';
import { exerciseSeed, resolveHadithCards, splitIntoWordGroups } from './exerciseGenerator';
import { ALL_HADITH_CONTENT, getHadith, JIBRIL_HADITH_ID } from './registry';
import type { HadithContent } from './types';
import { markOptionalHonorifics, normalizeArabicForTyping, splitDisplayWords } from '../logic/arabicText';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DEV = { includeDrafts: true };

/** Clearly FAKE placeholder text for tests (not hadith text). */
export const FAKE_TEXT =
  'هَذَا نَصٌّ تَجْرِيبِيٌّ لِلِاخْتِبَارِ فَقَطْ وَلَيْسَ حَدِيثًا، يُسْتَعْمَلُ لِفَحْصِ أَدَوَاتِ الْمُحْتَوَى فِي التَّطْبِيقِ. ثُمَّ نُكْمِلُ الْجُمْلَةَ الثَّانِيَةَ بِكَلِمَاتٍ أُخْرَى حَتَّى يَطُولَ النَّصُّ قَلِيلًا، وَنَخْتِمُ بِجُمْلَةٍ ثَالِثَةٍ قَصِيرَةٍ لِلتَّجْرِبَةِ.';

// ---------------------------------------------------------------------------
// §2 Text checks
// ---------------------------------------------------------------------------

test('text checks: the three committed hadiths have no blocking errors', () => {
  for (const h of ALL_HADITH_CONTENT) assert.equal(hasBlockingFindings(checkHadithText(h.text)), false, h.id);
});

test('text checks: errors for Latin letters, digits, tatweel, invisible characters and unbalanced brackets', () => {
  const codes = (t: string) => checkHadithText(t).filter((f) => f.severity === 'error').map((f) => f.code);
  assert.deepEqual(codes(`${FAKE_TEXT} abc`), ['latin_or_digit']);
  assert.deepEqual(codes(`${FAKE_TEXT} [رقم:1907]`), ['latin_or_digit']);
  assert.deepEqual(codes(`${FAKE_TEXT} ١٢`), ['latin_or_digit']);
  assert.deepEqual(codes(FAKE_TEXT.replace('نَصٌّ', 'نـــصٌّ')), ['tatweel']);
  assert.deepEqual(codes(FAKE_TEXT.replace('نَصٌّ', 'نَ​صٌّ')), ['invisible_char']);
  assert.deepEqual(codes(`«${FAKE_TEXT}`), ['unbalanced_bracket']);
  assert.deepEqual(codes(`${FAKE_TEXT})`), ['unbalanced_bracket']);
  assert.deepEqual(codes('   '), ['empty_text']);
  assert.equal(hasBlockingFindings(checkHadithText(FAKE_TEXT)), false);
});

test('text checks: findings carry the position of the problem', () => {
  const text = `${FAKE_TEXT} abc`;
  const [f] = checkHadithText(text).filter((x) => x.code === 'latin_or_digit');
  assert.equal(text.slice(f.start, f.end), 'abc');
  assert.match(f.message, /[؀-ۿ]/, 'messages are in Arabic');
});

test('text checks: low tashkeel coverage is a warning, never an error', () => {
  const plain = 'هذا نص تجريبي للاختبار فقط وليس حديثا يستعمل لفحص الادوات';
  assert.ok(tashkeelCoverage(plain) < 0.1);
  const findings = checkHadithText(plain);
  assert.deepEqual(findings.map((f) => `${f.severity}:${f.code}`), ['warning:low_tashkeel']);
  assert.ok(tashkeelCoverage(FAKE_TEXT) > 0.6);
});

test('text checks: mixed honorific styles in one hadith are warned; the convention only once chosen', () => {
  const vocalized = 'صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ';
  const mixed = `${FAKE_TEXT} ${vocalized} ثُمَّ صلى الله عليه وسلم ثُمَّ ﷺ.`;
  assert.deepEqual(findHonorifics(mixed).map((h) => h.style), ['vocalized', 'plain', 'ligature']);
  assert.equal(checkHadithText(mixed).filter((f) => f.code === 'mixed_honorific').length, 3);
  const single = `${FAKE_TEXT} صلى الله عليه وسلم.`;
  assert.equal(checkHadithText(single).filter((f) => f.code.includes('honorific')).length, 0, 'no convention chosen yet');
  const convention = checkHadithText(single, { honorificStyle: 'vocalized' }).filter((f) => f.code === 'honorific_convention');
  assert.equal(convention.length, 1);
  assert.equal(convention[0].severity, 'warning');
});

test('text checks: long source lines and words repeated twice in a row are warnings', () => {
  assert.deepEqual(checkSourceLine('رواه البخاري ومسلم'), []);
  assert.equal(checkSourceLine('ر'.repeat(61))[0].code, 'long_source');
  const repeated = FAKE_TEXT.replace('نَصٌّ', 'نَصٌّ نَصٌّ');
  const f = checkHadithText(repeated).filter((x) => x.code === 'repeated_word');
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, 'warning');
});

test('the project honorific convention is not chosen yet (style.json)', () => {
  const style = JSON.parse(fs.readFileSync(path.join(HERE, 'style.json'), 'utf8'));
  assert.deepEqual(style, { honorificStyle: null });
});

// ---------------------------------------------------------------------------
// §3 Card splitter
// ---------------------------------------------------------------------------

function fakeTextOfWords(n: number): string {
  const pool = splitDisplayWords(FAKE_TEXT);
  return Array.from({ length: n }, (_, i) => pool[i % pool.length]).join(' ');
}

test('splitter: boundaries start at 0, increase, and cards stay within 4–25 words', () => {
  const texts = [...ALL_HADITH_CONTENT.map((h) => h.text), FAKE_TEXT, ...[5, 9, 17, 23, 40, 61, 97].map(fakeTextOfWords)];
  for (const text of texts) {
    const n = splitDisplayWords(text).length;
    const b = proposeCardBoundaries(text);
    assert.doesNotThrow(() => assertValidBoundaries(b, n));
    b.forEach((start, i) => {
      const size = (b[i + 1] ?? n) - start;
      assert.ok(size <= MAX_CARD_WORDS, `${n} words: card of ${size}`);
      assert.ok(size >= MIN_CARD_WORDS || b.length === 1, `${n} words: card of ${size}`);
    });
  }
});

test('splitter: joining the card texts with spaces always gives back the text', () => {
  const texts = [...ALL_HADITH_CONTENT.map((h) => h.text), FAKE_TEXT, ...[4, 13, 31, 77].map(fakeTextOfWords)];
  for (const text of texts) {
    assert.equal(applyCardBoundaries(text, proposeCardBoundaries(text)).join(' '), text);
  }
});

test('splitter: never cuts inside an honorific phrase', () => {
  for (const h of ALL_HADITH_CONTENT) {
    const words = splitDisplayWords(h.text);
    const honorific = markOptionalHonorifics(words.map((w) => normalizeArabicForTyping(w)));
    for (const start of proposeCardBoundaries(h.text).slice(1)) {
      assert.ok(!(honorific[start - 1] && honorific[start]), `${h.id}: cut inside an honorific at word ${start}`);
    }
  }
});

test('splitter: cuts at clause boundaries (punctuation, after an honorific, before an opener); short texts stay one card', () => {
  for (const h of ALL_HADITH_CONTENT) {
    const words = splitDisplayWords(h.text);
    const honorific = markOptionalHonorifics(words.map((w) => normalizeArabicForTyping(w)));
    for (const start of proposeCardBoundaries(h.text).slice(1)) {
      const kind = cutKind(words, honorific, start);
      assert.match(kind, /^(punctuation|after-honorific|opener)$/, `${h.id}: ${kind} cut «${words[start - 1]} | ${words[start]}»`);
    }
  }
  // never right before an honorific: «رَسُولِ اللَّهِ | صلى الله عليه وسلم»
  const nearHonorific = ['قَالَ', 'رَسُولُ', 'اللَّهِ', 'صلى', 'الله', 'عليه', 'وسلم', 'كَلَامًا'];
  assert.equal(cutKind(nearHonorific, markOptionalHonorifics(nearHonorific.map((w) => normalizeArabicForTyping(w))), 3), 'forbidden');
  assert.deepEqual(proposeCardBoundaries(fakeTextOfWords(3)), [0]);
  assert.deepEqual(proposeCardBoundaries(fakeTextOfWords(12)), [0]);
  // #16 is split exactly as authored by hand
  assert.deepEqual(proposeCardBoundaries(getHadith('nawawi-16', DEV)!.text), [0, 15]);
});

test('splitter helpers: ids, boundaries from cards, invalid boundaries', () => {
  assert.deepEqual(cardIdsFor('nawawi-3', 3), ['nawawi-3-c1', 'nawawi-3-c2', 'nawawi-3-c3']);
  const jibril = getHadith(JIBRIL_HADITH_ID)!;
  assert.deepEqual(applyCardBoundaries(jibril.text, boundariesFromCards(jibril.cards)), jibril.cards.map((c) => c.text));
  assert.throws(() => applyCardBoundaries(FAKE_TEXT, [1, 5]), /start at 0/);
  assert.throws(() => applyCardBoundaries(FAKE_TEXT, [0, 5, 5]), /strictly increasing/);
  assert.throws(() => applyCardBoundaries(FAKE_TEXT, [0, 999]), /past the last word/);
});

// ---------------------------------------------------------------------------
// §1 Source files
// ---------------------------------------------------------------------------

test('source files: parse, whitespace normalization only, round trip', () => {
  const file = `---\nid: nawawi-3\nsource: مثال تخريج\nedition: طبعة تجريبية، ص ١\n---\n  ${FAKE_TEXT.replace(' ', '\n\n  ')}  \n`;
  const parsed = parseSourceFile(file, 'nawawi-3');
  assert.equal(parsed.text, FAKE_TEXT, 'only whitespace changes');
  assert.equal(parsed.edition, 'طبعة تجريبية، ص ١');
  assert.deepEqual(parseSourceFile(serializeSourceFile(parsed)), parsed);
  assert.throws(() => parseSourceFile(FAKE_TEXT), SourceFileError);
  assert.throws(() => parseSourceFile(file, 'nawawi-4'), /does not match/);
  assert.throws(() => parseSourceFile(file.replace('id: nawawi-3', 'id: hadith-3')), /invalid id/);
  assert.throws(() => parseSourceFile(file.replace('source: مثال تخريج', 'source:')), /source/);
});

// ---------------------------------------------------------------------------
// §5 Generated index and the file writer
// ---------------------------------------------------------------------------

test('the generated import list is up to date with src/content/hadiths', () => {
  const expected = renderHadithIndex(fs.readdirSync(path.join(HERE, 'hadiths')));
  const actual = fs.readFileSync(path.join(HERE, 'hadithFiles.generated.ts'), 'utf8');
  assert.equal(actual, expected, 'run `npm run content:index`');
});

test('the writer reproduces the committed files byte for byte (no content change)', () => {
  for (const name of ['nawawi-1.json', 'nawawi-2.json', 'nawawi-16.json']) {
    const raw = fs.readFileSync(path.join(HERE, 'hadiths', name), 'utf8');
    assert.equal(serializeHadith(JSON.parse(raw) as HadithContent), raw, name);
  }
});

test('the writer orders keys by schema, writes atomically and refreshes the index for new files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hadithduo-writer-'));
  const contentDir = path.join(dir, 'hadiths');
  fs.mkdirSync(contentDir);
  const indexPath = path.join(dir, 'index.ts');
  const draft = clone(getHadith('nawawi-16', DEV)!);
  const shuffled = Object.fromEntries(Object.entries(draft).reverse()) as unknown as HadithContent;
  const first = writeHadithFile(shuffled, { contentDir, indexPath });
  assert.equal(first.created, true);
  const written = fs.readFileSync(first.path, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(written)).slice(0, 3), ['id', 'order', 'volume']);
  assert.ok(written.endsWith('}\n'));
  assert.match(fs.readFileSync(indexPath, 'utf8'), /nawawi-16\.json/);
  assert.deepEqual(fs.readdirSync(contentDir), ['nawawi-16.json'], 'no temp file left behind');
  const second = writeHadithFile(draft, { contentDir, indexPath });
  assert.equal(second.created, false);
  assert.equal(writeHadithIndex({ contentDir, indexPath }).changed, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// §4 Validator: drafts may be incomplete, reviewed files may not
// ---------------------------------------------------------------------------

function emptyFieldsDraft(): HadithContent {
  const h = { ...clone(getHadith('nawawi-16', DEV)!), reviewStatus: 'draft' as const, reviewedAt: null };
  h.cards[0].topicCue = '';
  h.cards[0].meaning = '';
  h.cards[1].comprehension = { question: '', correct: '', distractors: ['', '', ''] };
  return h;
}

test('validator: empty explanation fields are warnings in a draft, errors once reviewed', () => {
  const draft = emptyFieldsDraft();
  const d = validateHadithDetailed(draft);
  assert.deepEqual(d.errors, []);
  assert.equal(d.warnings.filter((w) => w.includes('incomplete draft')).length, 3);
  const reviewed = { ...draft, reviewStatus: 'reviewed' as const, reviewedAt: '2026-12-22', edition: 'طبعة' };
  assert.equal(validateHadithDetailed(reviewed).errors.length, 3);
});

test('validator: approval flags are rejected in a reviewed file; generatorSalt must be a non-negative integer', () => {
  const draft = { ...clone(getHadith('nawawi-16', DEV)!), reviewStatus: 'draft' as const, reviewedAt: null };
  draft.cards[0].approved = true;
  draft.cards[1].generatorSalt = 2;
  assert.deepEqual(validateHadithDetailed(draft).errors, []);
  const reviewed = { ...draft, reviewStatus: 'reviewed' as const, reviewedAt: '2026-12-22', edition: 'طبعة' };
  assert.ok(validateHadithDetailed(reviewed).errors.some((e) => e.includes('approved')));
  draft.cards[1].generatorSalt = -1;
  assert.ok(validateHadithDetailed(draft).errors.some((e) => e.includes('generatorSalt')));
});

test('validator: a reviewed hadith without edition gets a warning, never an error', () => {
  const jibril = getHadith(JIBRIL_HADITH_ID)!;
  const result = validateHadithDetailed(jibril);
  assert.deepEqual(result.errors, []);
  assert.ok(result.warnings.some((w) => w.includes('edition')));
  assert.equal(validateHadithDetailed({ ...jibril, edition: 'طبعة، ص ١' }).warnings.filter((w) => w.includes('edition')).length, 0);
});

// ---------------------------------------------------------------------------
// §4 generatorSalt
// ---------------------------------------------------------------------------

test('generatorSalt: absent = the original exercises; a salt gives another stable variant', () => {
  assert.equal(exerciseSeed({ id: 'nawawi-1-c2' }, 'fill-blank'), 'nawawi-1-c2:fill-blank');
  const h = clone(getHadith('nawawi-1', DEV)!);
  const original = resolveHadithCards(h);
  h.cards[2].generatorSalt = 1;
  const salted = resolveHadithCards(h);
  assert.notEqual(salted[2].fillBlank!.correctAnswer, original[2].fillBlank!.correctAnswer, 'another word is blanked');
  assert.deepEqual(resolveHadithCards(clone(h)), salted, 'still deterministic');
  assert.deepEqual(salted[1], original[1], 'other cards untouched');
  const words = getHadith(JIBRIL_HADITH_ID)!.cards[0].text;
  assert.notDeepEqual(splitIntoWordGroups(words, 1), splitIntoWordGroups(words), 'another word-order grouping');
});
