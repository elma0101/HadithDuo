/**
 * Arabic counted nouns: one and two have their own form, 3–10 take the plural, and from 11 on
 * the noun is singular again (the last two digits decide: ١٠٣ مقاطع، ١١١ مقطعًا).
 */
import { toArabicDigits } from './manuscriptMap';

interface NounForms {
  one: string;
  two: string;
  few: string;
  many: string;
}

export function countedNoun(n: number, forms: NounForms): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  return `${toArabicDigits(n)} ${nounAfter(n, forms)}`;
}

/** The noun alone, after a number written elsewhere («١٣ من ١٣ كلمة»). */
export function nounAfter(n: number, forms: Pick<NounForms, 'few' | 'many'>): string {
  const last = n % 100;
  return last >= 3 && last <= 10 ? forms.few : forms.many;
}

export const passagesPhrase = (n: number) => countedNoun(n, { one: 'مقطع واحد', two: 'مقطعان', few: 'مقاطع', many: 'مقطعًا' });
export const pointsNoun = (n: number) => nounAfter(n, { few: 'نقاط', many: 'نقطة' });
export const wordsNoun = (n: number) => nounAfter(n, { few: 'كلمات', many: 'كلمة' });

/**
 * A streak in words, with the number apart so it can be drawn large. From 3 on, the last two
 * digits decide: ٤ أيام متتالية، ١٢ يومًا متتاليًا، ١٠٠ يوم متتالٍ، ١٠٣ أيام متتالية.
 */
export function streakDays(n: number): { number: string | null; words: string } {
  if (n <= 0) return { number: null, words: 'ابدأ سلسلتك اليوم' };
  const number = toArabicDigits(n);
  if (n === 1) return { number, words: 'يوم واحد' };
  if (n === 2) return { number, words: 'يومان متتاليان' };
  const adjective = { أيام: 'متتالية', يومًا: 'متتاليًا', يوم: 'متتالٍ' } as const;
  const noun = dayNoun(n);
  return { number, words: `${noun} ${adjective[noun]}` };
}

/** The same as one phrase; one and two are words alone («يوم واحد», «يومان متتاليان»). */
export function streakDaysPhrase(n: number): string {
  const { number, words } = streakDays(n);
  return n >= 3 ? `${number} ${words}` : words;
}

/** «أيام», «يومًا» or, after a round hundred (and 101, 102), «يوم»: for numbers from 3 on. */
export function dayNoun(n: number): 'أيام' | 'يومًا' | 'يوم' {
  const last = n % 100;
  return last >= 3 && last <= 10 ? 'أيام' : last >= 11 ? 'يومًا' : 'يوم';
}

/** Passages forgotten once in the session, then recalled. */
export function repeatedPassagesLine(n: number): string {
  if (n === 1) return 'راجعتَ مقطعًا مرة أخرى حتى ثبت';
  if (n === 2) return 'راجعتَ مقطعين مرة أخرى حتى ثبتا';
  return `راجعتَ ${passagesPhrase(n)} مرة أخرى حتى ثبتت`;
}

/** What is left before the next hadith opens, for a hadith without the linked recitation. */
export function reviewsLeftLine(n: number): string {
  if (n === 1) return 'بقيت مراجعة ناجحة واحدة لينفتح الحديث التالي';
  if (n === 2) return 'بقيت مراجعتان ناجحتان لينفتح الحديث التالي';
  return `بقيت ${toArabicDigits(n)} ${nounAfter(n, { few: 'مراجعات ناجحة', many: 'مراجعة ناجحة' })} لينفتح الحديث التالي`;
}

/** «حفظتَ ٤ من ٩ مقاطع», «حفظتَ مقطعًا واحدًا من أصل ٩», «حفظتَ مقطعين من أصل ١٢». */
export function memorizedPassagesLine(n: number, total: number): string {
  if (n === 2 && total === 2) return 'حفظتَ المقطعين';
  if (n === 1) return `حفظتَ مقطعًا واحدًا من أصل ${toArabicDigits(total)}`;
  if (n === 2) return `حفظتَ مقطعين من أصل ${toArabicDigits(total)}`;
  return `حفظتَ ${toArabicDigits(n)} من ${toArabicDigits(total)} ${nounAfter(total, { few: 'مقاطع', many: 'مقطعًا' })}`;
}

/** The board under «سماء الأربعين»: how many stars are lit, then the mastered ones and the points. */
export function fortySkyLines(learned: number, mastered: number, points: number, total = 42): { lit: string; totals: string } {
  const of = toArabicDigits(total);
  const lit =
    learned === 0
      ? 'المس نجمة لترى حديثها'
      : learned === 1
      ? `أضأتَ نجمة واحدة من ${of}`
      : learned === 2
      ? `أضأتَ نجمتين من ${of}`
      : `أضأتَ ${toArabicDigits(learned)} ${nounAfter(learned, { few: 'نجوم', many: 'نجمة' })} من ${of}`;
  const inPoints =
    points === 0 ? 'لا نقاط بعد' : `لك ${countedNoun(points, { one: 'نقطة واحدة', two: 'نقطتان', few: 'نقاط', many: 'نقطة' })}`;
  if (mastered === 0) return { lit, totals: inPoints };
  const gold = mastered === 1 ? 'أتقنتَ واحدة' : mastered === 2 ? 'أتقنتَ اثنتين' : `أتقنتَ ${toArabicDigits(mastered)}`;
  return { lit, totals: `${gold} منها، و${inPoints}` };
}
