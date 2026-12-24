/**
 * Where a hadith may be cut into pieces for an exercise (pure). It only answers with WORD
 * INDICES; the pieces are always slices of the owner's text.
 *
 * A cut at `i` falls between word `i - 1` and word `i`.
 */
import { markOptionalHonorifics, normalizeArabicForTyping } from '../logic/arabicText';

/** A piece longer than this is shortened to the previous allowed place instead. */
export const MAX_PIECE_WORDS = 9;
/** Shortening never leaves a single word («سَمِعْت»). */
const MIN_SHORTENED_WORDS = 2;

const normalizeAll = (words: readonly string[]) => words.map((w) => normalizeArabicForTyping(w));

/** Phrases that stay whole, besides the honorifics (normalized; the first word may carry a prefix). */
const FIXED_PHRASES: readonly (readonly string[])[] = [
  ['لا', 'اله', 'الا', 'الله'],
  ['يا', 'رسول', 'الله'],
  ['رسول', 'الله'],
  ['تبارك', 'وتعالي'],
  ['عز', 'وجل'],
  ['الله', 'تعالي'],
];

/** Words that need the next one: negations, prepositions, conjunctions, «قال» and its speaker, parts of a name. */
const NEEDS_NEXT_BASE = [
  'لا', 'لم', 'لن', 'ما',
  'في', 'من', 'علي', 'الي', 'عن', 'ان', 'يا',
  'الا', 'ثم', 'او', 'قد', 'حتي', 'اذا', 'الذي', 'التي',
  'لو', 'هل', 'كل', 'لكل', 'غير', 'عند',
  'قال', 'قالت', // not «قَالَ:», which ends with a pause
  'ابي', 'ابو', 'ابا', 'ابن', 'بن', 'بنت', 'ام', 'عبد',
];
/** Written as one word with a prefix. («كان» is a verb, not «كـ + أن», so it is not here.) */
const NEEDS_NEXT_JOINED = ['انما', 'بما', 'لما', 'كما', 'مما', 'ممن', 'عما', 'فيما', 'بان', 'لان', 'الم', 'افلا'];
const NEEDS_NEXT: ReadonlySet<string> = new Set(
  [...NEEDS_NEXT_BASE, ...NEEDS_NEXT_JOINED].flatMap((w) => [w, `و${w}`, `ف${w}`])
);

/** «وَلَا», «ثُمَّ», «أَبِي»...: words that mean little without the next one. */
export function needsNextWord(word: string): boolean {
  return NEEDS_NEXT.has(normalizeArabicForTyping(word));
}

const ENDS_WITH_PAUSE = /[،,:؛;.!؟?»]$/;

const matchesFirst = (word: string, first: string) =>
  word === first || (word.length === first.length + 1 && 'وفلب'.includes(word[0]) && word.endsWith(first));

/** Marks the words that belong to a phrase that stays whole, with the phrase's first index (-1: none). */
function phraseStarts(norms: readonly string[]): number[] {
  const starts = norms.map(() => -1);
  const honorific = markOptionalHonorifics(norms);
  honorific.forEach((marked, i) => {
    if (!marked) return;
    // Two honorifics in a row are two phrases; each begins with «صلى», «رضي» or «عليه السلام».
    const begins = !honorific[i - 1] || norms[i] === 'صلي' || norms[i] === 'رضي';
    starts[i] = begins ? i : starts[i - 1];
  });
  for (let i = 0; i < norms.length; i++) {
    for (const phrase of FIXED_PHRASES) {
      if (starts[i] !== -1 || !matchesFirst(norms[i], phrase[0])) continue;
      if (!phrase.every((w, k) => k === 0 || norms[i + k] === w)) continue;
      phrase.forEach((_, k) => (starts[i + k] = i));
    }
  }
  return starts;
}

/** Words inside a phrase that stays whole (the salutations, «رسول الله», «لا إله إلا الله»...). */
export function wordsInFixedPhrases(words: readonly string[]): boolean[] {
  return phraseStarts(normalizeAll(words)).map((s) => s !== -1);
}

/**
 * For every index 0..n: may the text be cut before that word? The two ends always may.
 * A salutation normally stays with the name before it; `salutationApart` lets it be a (whole)
 * piece of its own, for short cards that could not be ordered otherwise.
 */
export function allowedCuts(words: readonly string[], salutationApart = false): boolean[] {
  const norms = normalizeAll(words);
  const starts = phraseStarts(norms);
  const honorific = markOptionalHonorifics(norms);
  return Array.from({ length: words.length + 1 }, (_, i) => {
    if (i === 0 || i === words.length) return true;
    if (starts[i] !== -1 && starts[i] === starts[i - 1]) return false; // inside a phrase
    if (honorific[i]) return salutationApart;
    return !NEEDS_NEXT.has(norms[i - 1]) || ENDS_WITH_PAUSE.test(words[i - 1]);
  });
}

export function isCutAllowed(words: readonly string[], i: number): boolean {
  return allowedCuts(words)[i] ?? false;
}

/** End (exclusive) of a piece that starts at word 0 and should have about `count` words. */
export function openingEnd(words: readonly string[], count: number): number {
  const allowed = allowedCuts(words);
  const wanted = Math.min(count, words.length);
  let end = wanted;
  while (!allowed[end]) end++;
  if (end <= MAX_PIECE_WORDS) return end;
  for (let shorter = wanted - 1; shorter >= MIN_SHORTENED_WORDS; shorter--) if (allowed[shorter]) return shorter;
  return end; // nothing shorter is whole
}

/** Start of a piece that runs to the last word and should have about `count` words. */
export function closingStart(words: readonly string[], count: number): number {
  const allowed = allowedCuts(words);
  const wanted = Math.max(0, words.length - count);
  let start = wanted;
  while (!allowed[start]) start--;
  if (words.length - start <= MAX_PIECE_WORDS) return start;
  for (let later = wanted + 1; later <= words.length - MIN_SHORTENED_WORDS; later++) if (allowed[later]) return later;
  return start;
}
