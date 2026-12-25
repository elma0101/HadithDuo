import test from 'node:test';
import assert from 'node:assert/strict';
import { getHadithCards, JIBRIL_HADITH_ID, listHadiths } from '../content/registry';
import { formatHadithText, INITIAL_USER_PROGRESS, recordFlashcardRating } from './lessonEngine';
import { readerSections } from './readerSections';
import { splitArabicWords } from './wordTimestamps';

test('for all 42 hadiths the passages rebuild exactly the full text, with and without tashkeel', () => {
  const hadiths = listHadiths();
  assert.equal(hadiths.length, 42);
  for (const hadith of hadiths) {
    const sections = readerSections(hadith.id, INITIAL_USER_PROGRESS);
    assert.equal(sections.map((s) => s.text).join(' '), hadith.text, hadith.id);
    for (const tashkeel of [true, false]) {
      // Word positions drive the highlight: the whole text and the passages must agree.
      const whole = splitArabicWords(formatHadithText(hadith.text, tashkeel));
      for (const s of sections) {
        const words = splitArabicWords(formatHadithText(s.text, tashkeel));
        assert.deepEqual(whole.slice(s.firstWord, s.firstWord + words.length), words, `${s.id} tashkeel=${tashkeel}`);
      }
    }
  }
});

test('Hadith Jibril: its 9 passages, marked from the daily session and not from the old stages', () => {
  const old = { ...INITIAL_USER_PROGRESS, completedStageIds: ['stage-1', 'stage-2'] };
  assert.deepEqual(readerSections(JIBRIL_HADITH_ID, old).map((s) => s.done), Array(9).fill(false));
  const [first, second] = getHadithCards(JIBRIL_HADITH_ID);
  let p = recordFlashcardRating(old, first.id, 'good', '2026-12-25');
  p = recordFlashcardRating(p, second.id, 'again', '2026-12-25');
  const sections = readerSections(JIBRIL_HADITH_ID, p);
  assert.equal(sections[0].done, true);
  assert.equal(sections[1].done, p.flashcardStates[second.id].reps > 0);
  assert.ok(sections.slice(2).every((s) => !s.done));
});
