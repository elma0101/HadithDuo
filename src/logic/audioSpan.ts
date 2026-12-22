/**
 * Every text the app speaks is a consecutive run of words of one hadith's `text`
 * (a card, a Chain Boss link, a weak point, a Jibril stage passage, the reader).
 * These pure helpers find that run and the seconds to play in the hadith's recording.
 */
import { normalizeArabicForTyping, splitDisplayWords } from './arabicText';
import type { WordTiming } from './wordTimestamps';

export interface AudioSpan {
  hadithId: string;
  /** Inclusive word indices into `splitDisplayWords(hadith.text)`. */
  startWord: number;
  endWord: number;
}

interface Token {
  norm: string;
  wordIndex: number;
}

const tokenCache = new Map<string, Token[]>();

function tokenize(text: string): Token[] {
  return splitDisplayWords(text)
    .map((word, wordIndex) => ({ norm: normalizeArabicForTyping(word), wordIndex }))
    .filter((t) => t.norm.length > 0);
}

function hadithTokens(hadith: { id: string; text: string }): Token[] {
  const key = `${hadith.id}\u0000${hadith.text}`;
  let tokens = tokenCache.get(key);
  if (!tokens) {
    tokens = tokenize(hadith.text);
    tokenCache.set(key, tokens);
  }
  return tokens;
}

/**
 * The hadith and word range that `text` is taken from, comparing after the Arabic
 * normalization (tashkeel, punctuation and letter variants ignored). Hadiths are tried
 * in the given order; the first occurrence wins. Null when the text is from no hadith.
 */
export function resolveAudioSpan(text: string, hadiths: readonly { id: string; text: string }[]): AudioSpan | null {
  const query = tokenize(text).map((t) => t.norm);
  if (query.length === 0) return null;
  for (const hadith of hadiths) {
    const tokens = hadithTokens(hadith);
    outer: for (let i = 0; i + query.length <= tokens.length; i++) {
      for (let k = 0; k < query.length; k++) {
        if (tokens[i + k].norm !== query[k]) continue outer;
      }
      return { hadithId: hadith.id, startWord: tokens[i].wordIndex, endWord: tokens[i + query.length - 1].wordIndex };
    }
  }
  return null;
}

/** Lead before the first word, so its onset is not clipped. */
export const SPAN_LEAD_SEC = 0.05;
/** Tail after the last word's boundary end (the vowel decays after it). */
export const SPAN_TAIL_SEC = 0.35;
/** Safety margin before the next word's start, so it never bleeds in. */
export const SPAN_NEXT_WORD_MARGIN_SEC = 0.03;

/** Seconds of the recording to play for words `startWord..endWord` (inclusive). */
export function spanWindow(
  timings: readonly WordTiming[],
  startWord: number,
  endWord: number,
  durationSec: number
): { startSec: number; endSec: number } {
  const first = timings[startWord];
  const last = timings[endWord];
  if (!first || !last || endWord < startWord) throw new Error(`no timings for words ${startWord}..${endWord}`);
  const prevEnd = startWord > 0 ? timings[startWord - 1].endSec : 0;
  const next = timings[endWord + 1];
  const startSec = Math.max(prevEnd, first.startSec - SPAN_LEAD_SEC, 0);
  const endSec = next
    ? Math.max(last.endSec, Math.min(last.endSec + SPAN_TAIL_SEC, next.startSec - SPAN_NEXT_WORD_MARGIN_SEC))
    : Math.min(durationSec > 0 ? durationSec : Infinity, last.endSec + SPAN_TAIL_SEC);
  const ms = (x: number) => Math.round(x * 1000) / 1000;
  return { startSec: ms(startSec), endSec: ms(endSec) };
}

/** Timings of the span's words, relative to the window start and re-indexed from 0. */
export function spanTimings(timings: readonly WordTiming[], startWord: number, endWord: number, windowStartSec: number): WordTiming[] {
  return timings.slice(startWord, endWord + 1).map((t, i) => ({
    index: i,
    word: t.word,
    startSec: Math.max(0, t.startSec - windowStartSec),
    endSec: Math.max(0, t.endSec - windowStartSec),
  }));
}
