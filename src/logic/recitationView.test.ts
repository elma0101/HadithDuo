import test from 'node:test';
import assert from 'node:assert/strict';
import { heardLine, partAround, resultView, wordMark } from './recitationView';
import type { RecitationWordResult } from './recitationScoring';

const word = (reference: string, status: RecitationWordResult['status'], over: Partial<RecitationWordResult> = {}): RecitationWordResult => ({
  index: 0,
  reference,
  status,
  optional: false,
  ...over,
});

test('marks: right words and unscored words are plain, close and weak differ', () => {
  assert.equal(wordMark(word('a', 'correct')), 'right');
  assert.equal(wordMark(word('a', 'optional_skipped', { optional: true })), 'right');
  assert.equal(wordMark(word('a', 'substituted', { optional: true })), 'right');
  for (const s of ['minor', 'self_corrected'] as const) assert.equal(wordMark(word('a', s)), 'close');
  for (const s of ['substituted', 'missing', 'order'] as const) assert.equal(wordMark(word('a', s)), 'weak');
});

test('the card under the page says what was heard', () => {
  assert.equal(heardLine({ status: 'substituted', heard: 'س' }), 'سمعنا: س');
  assert.equal(heardLine({ status: 'missing' }), 'لم نسمعها');
});

test('a part to listen to is the word with its neighbours, inside the passage', () => {
  const words = ['a', 'b', 'c', 'd'].map((reference) => ({ reference }));
  assert.deepEqual([0, 1, 3].map((i) => partAround(words, i)), ['a b c', 'a b c', 'b c d']);
  assert.equal(partAround(words.slice(0, 2), 1), 'a b');
});

test('the result counts scored words, keeps extra words apart and praises going on', () => {
  const words = [word('a', 'correct'), word('b', 'missing'), word('c', 'optional_skipped', { optional: true })];
  const inserted = [
    { afterIndex: 0, heard: 'x', optional: false },
    { afterIndex: 0, heard: 'y', optional: true },
  ];
  assert.deepEqual(resultView({ words, inserted }), { right: 1, scored: 2, hasMarks: true, extra: ['x'], continued: false, perfect: false });
  const good = resultView({ words: [word('a', 'correct')], inserted: [], wordsAfter: 8 });
  assert.deepEqual([good.perfect, good.continued], [true, true]);
  assert.equal(resultView({ words: [word('a', 'correct')], inserted: [], wordsAfter: 1 }).continued, false);
});
