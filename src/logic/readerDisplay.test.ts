import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_READER_DISPLAY, litBlocks, parseReaderDisplay, sectionOfWord } from './readerDisplay';
import { readerSections } from './readerSections';
import { splitArabicWords } from './wordTimestamps';
import { formatHadithText, INITIAL_USER_PROGRESS } from './lessonEngine';
import { NAWAWI_FORTY_HADITHS } from '../data/nawawiForty';

test('display choices: saved ones are read back, damaged ones fall back field by field', () => {
  assert.deepEqual(parseReaderDisplay('{"fontSize":28,"mark":false}'), { fontSize: 28, mark: false });
  assert.deepEqual(parseReaderDisplay('{"fontSize":99,"mark":false}'), { fontSize: 24, mark: false });
  for (const raw of [null, '', '{', 'null', '[]', '5']) assert.deepEqual(parseReaderDisplay(raw), DEFAULT_READER_DISPLAY);
});

test('the passage of a word, and the blocks of the listening board', () => {
  const sections = [{ firstWord: 0 }, { firstWord: 5 }, { firstWord: 9 }];
  assert.deepEqual([-1, 0, 4, 5, 8, 9, 40].map((w) => sectionOfWord(sections, w)), [0, 0, 0, 1, 1, 2, 2]);
  assert.deepEqual([-1, 0, 11, 23].map((w) => litBlocks(w, 24, 24)), [0, 1, 12, 24]);
  assert.equal(litBlocks(0, 184, 24), 1);
  assert.equal(litBlocks(183, 184, 24), 24);
  assert.equal(litBlocks(3, 0, 24), 0);
});

test('every hadith has the same words with and without tashkeel, so the reading position holds', () => {
  for (const h of NAWAWI_FORTY_HADITHS) {
    for (const s of readerSections(h.id, INITIAL_USER_PROGRESS)) {
      assert.equal(splitArabicWords(formatHadithText(s.text, false)).length, splitArabicWords(s.text).length, `${s.id}`);
    }
  }
});
