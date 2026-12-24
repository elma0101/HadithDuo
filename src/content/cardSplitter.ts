/**
 * Rule-based card splitter (pure). It only proposes WORD INDICES; card texts are always
 * slices of the owner's text, so the hadith wording can never change.
 */
import { markOptionalHonorifics, normalizeArabicForTyping, splitDisplayWords } from '../logic/arabicText';

export const TARGET_MIN_WORDS = 8;
export const TARGET_MAX_WORDS = 20;
/** Hard limits for any card (also enforced on AI-proposed boundaries). */
export const MIN_CARD_WORDS = 4;
export const MAX_CARD_WORDS = 25;

const ENDS_CLAUSE = /[.،,؛;:؟?!»]$/;
const CLAUSE_OPENERS = new Set(['قال', 'فقال', 'ثم', 'فان', 'ومن', 'واذا', 'حتى'].map((w) => normalizeArabicForTyping(w)));

export type CutKind = 'forbidden' | 'punctuation' | 'after-honorific' | 'opener' | 'fallback';

/**
 * What kind of cut starting a card at word `i` would be. An honorific phrase is never split
 * nor separated from the words before it («رَسُولُ اللَّهِ | صلى الله عليه وسلم»).
 */
export function cutKind(words: readonly string[], honorific: readonly boolean[], i: number): CutKind {
  if (honorific[i]) return 'forbidden';
  if (ENDS_CLAUSE.test(words[i - 1])) return 'punctuation';
  if (honorific[i - 1]) return 'after-honorific';
  if (CLAUSE_OPENERS.has(normalizeArabicForTyping(words[i]))) return 'opener';
  return 'fallback';
}

const CUT_COST: Record<CutKind, number> = {
  forbidden: Infinity,
  punctuation: 0,
  'after-honorific': 1,
  opener: 1,
  fallback: 3, // even-size fallback
};

/** Cost of starting a card at word `i` (lower is better); Infinity = forbidden. */
function cutCost(words: string[], honorific: boolean[], i: number): number {
  return CUT_COST[cutKind(words, honorific, i)];
}

/** Cost of a card of `length` words: none inside 8–20, rising outside, forbidden past the hard limits. */
function lengthCost(length: number, total: number): number {
  if (length < MIN_CARD_WORDS && length !== total) return Infinity;
  if (length > MAX_CARD_WORDS) return Infinity;
  const under = Math.max(0, TARGET_MIN_WORDS - length);
  const over = Math.max(0, length - TARGET_MAX_WORDS);
  return 2 * under + 2 * over + 0.02 * Math.abs(length - 14);
}

/**
 * Word indices where a new card starts (always begins with 0). Aims for 8–20 words per
 * card, cutting after punctuation first, then before clause openers, then evenly.
 */
export function proposeCardBoundaries(text: string): number[] {
  const words = splitDisplayWords(text);
  const n = words.length;
  if (n <= TARGET_MAX_WORDS && n < 2 * TARGET_MIN_WORDS) return [0];
  const honorific = markOptionalHonorifics(words.map((w) => normalizeArabicForTyping(w)));

  // best[i] = minimal cost to split words[0..i) into cards; prev[i] = start of the last card.
  const best = new Array<number>(n + 1).fill(Infinity);
  const prev = new Array<number>(n + 1).fill(-1);
  best[0] = 0;
  for (let end = 1; end <= n; end++) {
    for (let start = Math.max(0, end - MAX_CARD_WORDS); start < end; start++) {
      if (!Number.isFinite(best[start])) continue;
      const cut = start === 0 ? 0 : cutCost(words, honorific, start);
      const cost = best[start] + cut + lengthCost(end - start, n);
      if (cost < best[end]) {
        best[end] = cost;
        prev[end] = start;
      }
    }
  }
  if (!Number.isFinite(best[n])) return [0];
  const starts: number[] = [];
  for (let end = n; end > 0; end = prev[end]) starts.push(prev[end]);
  return starts.reverse();
}

/** Throws unless `boundaries` start at 0, strictly increase and stay inside the text. */
export function assertValidBoundaries(boundaries: number[], wordCount: number): void {
  if (boundaries.length === 0 || boundaries[0] !== 0) throw new Error('boundaries must start at 0');
  for (let i = 1; i < boundaries.length; i++) {
    if (!Number.isInteger(boundaries[i]) || boundaries[i] <= boundaries[i - 1]) {
      throw new Error(`boundaries must be strictly increasing integers (at position ${i})`);
    }
  }
  if (boundaries[boundaries.length - 1] >= wordCount) throw new Error('a boundary is past the last word');
}

/** Card texts for the given boundaries: exact slices of the (whitespace-normalized) text. */
export function applyCardBoundaries(text: string, boundaries: number[]): string[] {
  const words = splitDisplayWords(text);
  assertValidBoundaries(boundaries, words.length);
  return boundaries.map((start, i) => words.slice(start, boundaries[i + 1] ?? words.length).join(' '));
}

/** Boundaries of existing cards (word index where each card starts). */
export function boundariesFromCards(cards: { text: string }[]): number[] {
  const starts: number[] = [];
  let offset = 0;
  for (const card of cards) {
    starts.push(offset);
    offset += splitDisplayWords(card.text).length;
  }
  return starts;
}

/** Card ids of a hadith in order: `<hadithId>-c1 … -cN`. */
export function cardIdsFor(hadithId: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${hadithId}-c${i + 1}`);
}
