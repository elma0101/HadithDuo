/**
 * A learner who knows the hadith often starts before the passage or keeps going after it.
 * Those words are right, so they must not count as extra words. This removes them from the
 * transcript BEFORE it is scored, when they follow the neighbouring text of the same hadith.
 * Everything inside the passage is scored exactly as before.
 */
import { normalizeArabicForTyping, normalizedWordSimilarity } from './arabicText.ts';
import {
  alignRecitation,
  INSERTED_WORD_PENALTY,
  MINOR_SIMILARITY_THRESHOLD,
  RECITATION_STATUS_WEIGHTS,
  scoreRecitation,
} from './recitationScoring.ts';

/** One matching word could be chance («قال»); two in order are a continuation. */
export const MIN_CONTINUATION_WORDS = 2;
/** The neighbouring text is not graded, so a few slips in it are fine. */
export const MIN_CONTINUATION_SCORE = 60;

export interface TrimmedRecitation {
  transcriptWords: string[];
  /** Words recited from the text before / after the passage. */
  wordsBefore: number;
  wordsAfter: number;
}

const same = (a: string, b: string) =>
  normalizedWordSimilarity(normalizeArabicForTyping(a), normalizeArabicForTyping(b)) >= MINOR_SIMILARITY_THRESHOLD;
const score = (reference: string[], heard: string[]) => scoreRecitation(alignRecitation(reference, heard));

/** Like the score, but not limited to 0–100: many words around the passage must not hide a better cut. */
function fit(reference: string[], heard: string[], anchorWordCount: number): number {
  const { words, inserted } = alignRecitation(reference, heard, { anchorWordCount });
  const earned = words.reduce(
    (sum, w) => sum + (w.optional || w.status === 'optional_skipped' ? 0 : RECITATION_STATUS_WEIGHTS[w.status]),
    0
  );
  return earned - inserted.filter((w) => !w.optional).length * INSERTED_WORD_PENALTY;
}

function isContinuation(heard: string[], expected: string[]): boolean {
  if (heard.length < MIN_CONTINUATION_WORDS || expected.length < MIN_CONTINUATION_WORDS) return false;
  if (!same(heard[0], expected[0]) || !same(heard[1], expected[1])) return false;
  return score(expected.slice(0, heard.length), heard) >= MIN_CONTINUATION_SCORE;
}

function isLeadIn(heard: string[], expected: string[]): boolean {
  if (heard.length < MIN_CONTINUATION_WORDS || expected.length < MIN_CONTINUATION_WORDS) return false;
  if (!same(heard[heard.length - 1], expected[expected.length - 1])) return false;
  if (!same(heard[heard.length - 2], expected[expected.length - 2])) return false;
  return score(expected.slice(-heard.length), heard) >= MIN_CONTINUATION_SCORE;
}

export function trimNeighbourText(
  referenceWords: string[],
  transcriptWords: string[],
  neighbours: { before?: string[]; after?: string[] },
  anchorWordCount = 0
): TrimmedRecitation {
  const all = transcriptWords;
  const starts = [0];
  const ends = [all.length];
  for (let cut = MIN_CONTINUATION_WORDS; cut < all.length; cut++) {
    if (isLeadIn(all.slice(0, cut), neighbours.before ?? [])) starts.push(cut);
  }
  for (let cut = all.length - MIN_CONTINUATION_WORDS; cut > 0; cut--) {
    if (isContinuation(all.slice(cut), neighbours.after ?? [])) ends.push(cut);
  }

  // Few places qualify, so every pair is tried. The first pair (nothing removed) wins ties.
  let best = Number.NEGATIVE_INFINITY;
  let chosen: [number, number] = [0, all.length];
  for (const start of starts) {
    for (const end of ends) {
      if (start >= end) continue;
      const value = fit(referenceWords, all.slice(start, end), anchorWordCount);
      if (value > best) [best, chosen] = [value, [start, end]];
    }
  }
  const [start, end] = chosen;
  return { transcriptWords: all.slice(start, end), wordsBefore: start, wordsAfter: all.length - end };
}
