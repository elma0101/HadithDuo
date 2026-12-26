import test from 'node:test';
import assert from 'node:assert/strict';
import { fortySkyLines, memorizedPassagesLine, passagesPhrase, pointsNoun, repeatedPassagesLine, reviewsLeftLine, streakDays, streakDaysPhrase, wordsNoun } from './countedNouns';

test('counted nouns follow the number', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103].map(passagesPhrase), ['مقطع واحد', 'مقطعان', '3 مقاطع', '10 مقاطع', '11 مقطعًا', '100 مقطعًا', '103 مقاطع']);
  assert.deepEqual([8, 18, 120, 105].map(pointsNoun), ['نقاط', 'نقطة', 'نقطة', 'نقاط']);
  assert.deepEqual([5, 13].map(wordsNoun), ['كلمات', 'كلمة']);
});

test('the lines of the session end agree with one, two and more', () => {
  assert.equal(repeatedPassagesLine(1), 'راجعتَ مقطعًا مرة أخرى حتى ثبت');
  assert.equal(repeatedPassagesLine(2), 'راجعتَ مقطعين مرة أخرى حتى ثبتا');
  assert.equal(repeatedPassagesLine(4), 'راجعتَ 4 مقاطع مرة أخرى حتى ثبتت');
  assert.equal(reviewsLeftLine(1), 'بقيت مراجعة ناجحة واحدة لينفتح الحديث التالي');
  assert.equal(reviewsLeftLine(2), 'بقيت مراجعتان ناجحتان لينفتح الحديث التالي');
  assert.equal(reviewsLeftLine(3), 'بقيت 3 مراجعات ناجحة لينفتح الحديث التالي');
});

test('the number of days in a row, from none to beyond a hundred', () => {
  const expected: Record<number, string> = {
    0: 'ابدأ سلسلتك اليوم',
    1: 'يوم واحد',
    2: 'يومان متتاليان',
    3: '3 أيام متتالية',
    4: '4 أيام متتالية',
    10: '10 أيام متتالية',
    11: '11 يومًا متتاليًا',
    12: '12 يومًا متتاليًا',
    99: '99 يومًا متتاليًا',
    100: '100 يوم متتالٍ',
    101: '101 يوم متتالٍ',
    103: '103 أيام متتالية',
    111: '111 يومًا متتاليًا',
    200: '200 يوم متتالٍ',
  };
  for (const [n, phrase] of Object.entries(expected)) assert.equal(streakDaysPhrase(Number(n)), phrase);
  assert.equal(streakDays(0).number, null);
  assert.deepEqual(streakDays(4), { number: '4', words: 'أيام متتالية' });
});

test('memorized passages of the current hadith: one, two, a few, eleven and more', () => {
  assert.equal(memorizedPassagesLine(1, 9), 'حفظتَ مقطعًا واحدًا من أصل 9');
  assert.equal(memorizedPassagesLine(2, 12), 'حفظتَ مقطعين من أصل 12');
  assert.equal(memorizedPassagesLine(2, 2), 'حفظتَ المقطعين');
  assert.equal(memorizedPassagesLine(4, 9), 'حفظتَ 4 من 9 مقاطع');
  assert.equal(memorizedPassagesLine(11, 12), 'حفظتَ 11 من 12 مقطعًا');
});

test('the board of the forty stars gives learned, mastered and points', () => {
  assert.deepEqual(fortySkyLines(0, 0, 0), { lit: 'المس نجمة لترى حديثها', totals: 'لا نقاط بعد' });
  assert.deepEqual(fortySkyLines(1, 1, 540), { lit: 'أضأتَ نجمة واحدة من 42', totals: 'أتقنتَ واحدة منها، ولك 540 نقطة' });
  assert.deepEqual(fortySkyLines(2, 0, 2), { lit: 'أضأتَ نجمتين من 42', totals: 'لك نقطتان' });
  assert.deepEqual(fortySkyLines(5, 3, 105), { lit: 'أضأتَ 5 نجوم من 42', totals: 'أتقنتَ 3 منها، ولك 105 نقاط' });
  assert.deepEqual(fortySkyLines(42, 2, 11), { lit: 'أضأتَ 42 نجمة من 42', totals: 'أتقنتَ اثنتين منها، ولك 11 نقطة' });
});
