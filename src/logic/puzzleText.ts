/** How the exercise text is laid out on the page (pure). The hadith's words never change. */
import type { FlashcardFillBlankWarmup } from '../content/types';
import { splitDisplayWords } from './arabicText';

const ONLY_MARKS = /^[«»"'“”()[\]،,:؛;.!؟?…-]+$/;

/** The content keeps the marks around the gap apart («، ثُمَّ»); on the page they touch the word, as in the hadith. */
export function gapParts(warmup: Pick<FlashcardFillBlankWarmup, 'beforeBlank' | 'afterBlank'>) {
  const before = splitDisplayWords(warmup.beforeBlank);
  const after = splitDisplayWords(warmup.afterBlank);
  const lead = before.length > 0 && ONLY_MARKS.test(before[before.length - 1]) ? before.pop()! : '';
  const trail = after.length > 0 && ONLY_MARKS.test(after[0]) ? after.shift()! : '';
  return { before, lead, trail, after };
}

/** The start of the string of lights: the content marks the cut with dots, which are not the hadith's. */
export function threadStart(anchorClause: string): string {
  return anchorClause.replace(/^[.…]+\s*|\s*[.…]{2,}$/g, '');
}
