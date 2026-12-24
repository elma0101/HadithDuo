import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_HADITH_CONTENT } from '../content/registry';
import { tokenizeNormalizedWords } from '../logic/arabicText';
import { ALL_CHARACTER_LINES, CHARACTER_LINES } from './lines';

/** Normalized words, letters only (punctuation such as «!» or «…» removed). */
const words = (text: string) =>
  tokenizeNormalizedWords(text)
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean);

const trigrams = (tokens: string[]) => tokens.slice(0, -2).map((_, i) => tokens.slice(i, i + 3).join(' '));

test('no character line shares 3 or more consecutive words with a hadith text', () => {
  const hadithTrigrams = new Set<string>();
  for (const hadith of ALL_HADITH_CONTENT) {
    for (const tri of trigrams(words(hadith.text))) hadithTrigrams.add(tri);
  }
  assert.ok(hadithTrigrams.size > 100, 'the registry texts were read');
  for (const line of ALL_CHARACTER_LINES) {
    for (const tri of trigrams(words(line))) {
      assert.ok(!hadithTrigrams.has(tri), `«${line}» shares «${tri}» with a hadith text`);
    }
  }
});

test('the check would catch a quoted line', () => {
  const hadith = ALL_HADITH_CONTENT[0];
  const quoted = words(hadith.text).slice(3, 7).join(' ');
  const hadithTrigrams = new Set(trigrams(words(hadith.text)));
  assert.ok(trigrams(words(quoted)).some((tri) => hadithTrigrams.has(tri)));
});

test('every line kind has at least one non-empty line, with no duplicates', () => {
  for (const [kind, lines] of Object.entries(CHARACTER_LINES)) {
    assert.ok(lines.length > 0, kind);
    assert.ok(lines.every((l) => l.trim().length > 0), kind);
  }
  assert.equal(new Set(ALL_CHARACTER_LINES).size, ALL_CHARACTER_LINES.length);
});

test('no line names the characters or uses honorifics reserved for people of the hadith', () => {
  for (const line of ALL_CHARACTER_LINES) {
    assert.doesNotMatch(line, /ﷺ|صلى الله عليه|عليه السلام|رضي الله|جبريل|رسول/);
  }
});
