import test from 'node:test';
import assert from 'node:assert/strict';
import { passagesPhrase, pointsNoun, repeatedPassagesLine, reviewsLeftLine, wordsNoun } from './countedNouns';

test('counted nouns follow the number', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103].map(passagesPhrase), ['مقطع واحد', 'مقطعان', '٣ مقاطع', '١٠ مقاطع', '١١ مقطعًا', '١٠٠ مقطعًا', '١٠٣ مقاطع']);
  assert.deepEqual([8, 18, 120, 105].map(pointsNoun), ['نقاط', 'نقطة', 'نقطة', 'نقاط']);
  assert.deepEqual([5, 13].map(wordsNoun), ['كلمات', 'كلمة']);
});

test('the lines of the session end agree with one, two and more', () => {
  assert.equal(repeatedPassagesLine(1), 'راجعتَ مقطعًا مرة أخرى حتى ثبت');
  assert.equal(repeatedPassagesLine(2), 'راجعتَ مقطعين مرة أخرى حتى ثبتا');
  assert.equal(repeatedPassagesLine(4), 'راجعتَ ٤ مقاطع مرة أخرى حتى ثبتت');
  assert.equal(reviewsLeftLine(1), 'بقيت مراجعة ناجحة واحدة لينفتح الحديث التالي');
  assert.equal(reviewsLeftLine(2), 'بقيت مراجعتان ناجحتان لينفتح الحديث التالي');
  assert.equal(reviewsLeftLine(3), 'بقيت ٣ مراجعات ناجحة لينفتح الحديث التالي');
});
