/** What the result page shows for a graded recitation. The scoring itself is in recitationScoring.ts. */
import type { RecitationAssessment, RecitationWordResult } from './recitationScoring';

/** `weak`: to work on (violet, dotted). `close`: nearly right (ink, gold dots). `right`: plain ink. */
export type WordMark = 'right' | 'close' | 'weak';

/** Words that are not scored (salutations, words already shown) are never marked. */
export function wordMark(word: Pick<RecitationWordResult, 'status' | 'optional'>): WordMark {
  if (word.optional || word.status === 'correct' || word.status === 'optional_skipped') return 'right';
  return word.status === 'minor' || word.status === 'self_corrected' ? 'close' : 'weak';
}

/** What happened to a marked word, in one short line. */
export function heardLine(word: Pick<RecitationWordResult, 'status' | 'heard'>): string {
  if (word.status === 'missing') return 'لم نسمعها';
  if (word.status === 'self_corrected') return 'صحّحتها بنفسك';
  if (word.status === 'order') return 'جاءت في غير موضعها';
  return word.heard ? `سمعنا: ${word.heard}` : 'لم نسمعها';
}

/** The word with its neighbours: one word alone is too short to listen to, and may occur twice. */
export function partAround(words: readonly Pick<RecitationWordResult, 'reference'>[], index: number): string {
  const from = Math.max(0, Math.min(index - 1, words.length - 3));
  return words.slice(from, from + 3).map((w) => w.reference).join(' ');
}

export interface ResultView {
  right: number;
  scored: number;
  hasMarks: boolean;
  /** Heard, but not part of the passage: listed under the page, never inside the hadith. */
  extra: string[];
  /** Went on into the next passage. */
  continued: boolean;
  perfect: boolean;
}

export function resultView(a: Pick<RecitationAssessment, 'words' | 'inserted' | 'wordsAfter'>): ResultView {
  const scored = a.words.filter((w) => !w.optional);
  const right = scored.filter((w) => w.status === 'correct').length;
  const extra = a.inserted.filter((w) => !w.optional).map((w) => w.heard);
  return {
    right,
    scored: scored.length,
    hasMarks: a.words.some((w) => wordMark(w) !== 'right'),
    extra,
    continued: (a.wordsAfter ?? 0) >= 2,
    perfect: right === scored.length && extra.length === 0,
  };
}
