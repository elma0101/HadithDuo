import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TypingPage } from '../components/typing/TypingPage';
import { HADITH_STAGES } from '../data/hadithJibril';
import { buildTierMnemonicTokens, isTypedWordMatch, type MnemonicTier } from './mnemonicEngine';
import {
  evaluateRun, givenCount, givenLetters, hiddenWords, isLastLetter, LETTER_ROWS, levelEndLines, runLine,
  showLetter, startRun, typeText, typingPages, wordsLeftLine, type HiddenWord, type TypingRun,
} from './typingRun';

const TIERS: MnemonicTier[] = [1, 2, 3, 4];
/** One hidden word with its first letter given. */
const one = (word: string): HiddenWord[] => [{ section: 'main', token: { ...buildTierMnemonicTokens(word, 3)[0], cueType: 'first_letter' } }];
const given = (word: string) => givenLetters(word, givenCount(one(word)[0].token));
const typeAll = (words: HiddenWord[], run: TypingRun, letters: string) => [...letters].reduce((r, k) => typeText(r, words, r.typed + k).run, run);

test('given letters: the article brings one letter more, except in a short word', () => {
  assert.equal(given('الْخَطَّابِ'), 'الْخَـ');
  assert.equal(given('اللَّهِ'), 'ا');
  assert.equal(given('وَلَا'), 'وَ');
  assert.equal(given('«شَدِيدُ'), 'شَـ');
  assert.equal(givenLetters('الْخَطَّابِ', 3, false), 'الخـ');
  assert.equal(givenLetters('اللَّهِ', 4), 'اللَّهِ');
  assert.equal(givenLetters('اللَّهِ', 0), '');
});

test('every hidden word of the 7 passages can be written with the 33 keys, and shown letter by letter', () => {
  const keys = LETTER_ROWS.flat();
  assert.equal(new Set(keys).size, 33);
  let count = 0;
  for (const stage of HADITH_STAGES) {
    for (const tier of TIERS) {
      const words = hiddenWords(typingPages(stage, tier, HADITH_STAGES));
      let run = startRun(words);
      for (const { token } of words) {
        for (const letter of token.normalizedExpected) assert.ok(keys.includes(letter), `${letter} in ${token.displayWord}`);
        assert.ok(isTypedWordMatch(givenLetters(token.displayWord, token.normalizedExpected.length), token.displayWord), token.displayWord);
        run = typeAll(words, run, token.normalizedExpected);
        count += 1;
      }
      assert.equal(run.at, words.length);
      assert.equal(evaluateRun(tier, words, run).accuracyPct, 100);
    }
  }
  assert.ok(count > 500);
});

test('a wrong try never changes the page, and the page does not hold the hidden words', () => {
  for (const stage of HADITH_STAGES) {
    for (const tier of TIERS) {
      const pages = typingPages(stage, tier, HADITH_STAGES);
      const words = hiddenWords(pages);
      const page = pages[0];
      const draw = (run: TypingRun) =>
        renderToStaticMarkup(createElement(TypingPage, { page, solved: run.at, shown: run.shown, active: true, tashkeel: true, growing: tier === 4, widths: [] }));
      const start = startRun(words);
      const before = draw(start);
      const wrong = typeText(start, words, 'ظظظظظظظظظظظظ');
      assert.equal(wrong.result, 'wrong');
      assert.equal(draw(wrong.run), before);
      const slots = [...before.matchAll(/mnemonic-token-\w+-(\d+)" data-token-state="(?:active|pending)"[^>]*>([^<]*)</g)];
      assert.equal(slots.length, tier === 4 ? 1 : page.tokens.filter((t) => t.isBlank).length);
      for (const [, index, text] of slots) {
        const token = page.tokens[Number(index)];
        assert.equal(text, givenLetters(token.displayWord, givenCount(token)) || '\u200b');
      }
    }
  }
});

test('a try is checked at the last letter, with a space or with Enter, and its right beginning stays', () => {
  const words = one('الْخَطَّابِ');
  const start = startRun(words);
  assert.equal(typeText(start, words, 'الخطا').result, 'typing');
  assert.equal(isLastLetter(typeText(start, words, 'الخطا').run, words), true);
  const full = typeText(start, words, 'الخطيب');
  assert.deepEqual([full.result, full.keep, full.run.line, full.run.mistakes.main], ['wrong', 'الخط', 'begun', 1]);
  assert.deepEqual([typeText(start, words, 'رس ').result, typeText(start, words, 'رس ').run.line], ['wrong', 'other']);
  assert.equal(typeText(start, words, 'الخ', true).result, 'wrong');
  assert.equal(typeText(start, words, ' ').result, 'typing');
  assert.equal(typeText(start, words, 'الْخَطَّابِ').result, 'right');
});

test('letters of another alphabet are left out and are not a mistake', () => {
  const words = one('وَلَا');
  const step = typeText(startRun(words), words, 'bonjour');
  assert.deepEqual([step.result, step.run.typed, step.run.line, step.run.mistakes.main], ['typing', '', 'latin', 0]);
});

test('«أظهر حرفًا» counts one letter at a time, says its cost once, and stops with the word', () => {
  const words = one('اللَّهِ');
  let run = showLetter(startRun(words), words);
  assert.deepEqual([run.shown, run.hints.main, run.line], [2, 1, 'cost']);
  run = showLetter(run, words);
  assert.deepEqual([run.shown, run.line], [3, 'left']);
  run = showLetter(showLetter(showLetter(run, words), words), words);
  assert.deepEqual([run.shown, run.hints.main], [4, 3]);
});

test('level 4 counts the earlier passage apart', () => {
  const pages = typingPages(HADITH_STAGES[3], 4, HADITH_STAGES);
  assert.deepEqual(pages.map((p) => p.section), ['cold', 'main']);
  assert.equal(pages[0].title, 'من المقطع السابق: أركان الإيمان');
  const words = hiddenWords(pages);
  const run = showLetter(typeText(startRun(words), words, 'ظ ').run, words);
  assert.deepEqual([run.mistakes, run.hints], [{ cold: 1, main: 0 }, { cold: 1, main: 0 }]);
  assert.ok(evaluateRun(4, words, run).coldRecallAccuracyPct! < 100);
  assert.equal(typingPages(HADITH_STAGES[0], 4, HADITH_STAGES).length, 1);
});

test('the lines have the right word forms', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 17].map(wordsLeftLine), ['بقيت كلمة واحدة', 'بقيت كلمتان', 'بقيت 3 كلمات', 'بقيت 10 كلمات', 'بقيت 11 كلمة', 'بقيت 17 كلمة']);
  assert.equal(runLine('left', 2), 'بقيت كلمتان');
  assert.deepEqual(levelEndLines({ tier: 1, tier4CleanPassed: false }, 19, 0), { title: 'أتممتَ المستوى 1', line: 'كتبتَ 19 كلمة · التالي: الحرف الأول' });
  assert.equal(levelEndLines({ tier: 4, tier4CleanPassed: true }, 9, 0).title, 'كتبتَ المقطع من ذاكرتك!');
  assert.equal(levelEndLines({ tier: 4, tier4CleanPassed: false }, 9, 3).line, 'أعده بتلميحين على الأكثر ليكتمل ضوؤه');
  assert.equal(levelEndLines({ tier: 4, tier4CleanPassed: false }, 9, 2).line, 'أعده بأخطاء أقل ليكتمل ضوؤه');
});
