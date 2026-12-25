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
