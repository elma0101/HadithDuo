/**
 * Shared Arabic text normalization used by the client (typing recall, feedback)
 * and the server (recitation assessment). Pure functions, no DOM / Node APIs.
 */

export const ARABIC_DIACRITICS_REGEX = /[ً-ٰٟۖ-ۭ]/g;
const TATWEEL_REGEX = /ـ/g;
const ZERO_WIDTH_REGEX = /[​-‏‪-‮⁦-⁩﻿]/g;
const ARABIC_PUNCTUATION_REGEX = /[«»"'“”‘’،,:؛;.!؟?()[\]{}\-–—…_*]/g;
const SALLA_LIGATURE_REGEX = /ﷺ/g; // ﷺ
const SALLA_EXPANSION = 'صلى الله عليه وسلم';

const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic (٠-٩) and Persian (۰-۹) digits to Western digits. */
export function toWesternDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (d) => {
    const eastern = EASTERN_DIGITS.indexOf(d);
    if (eastern >= 0) return String(eastern);
    return String(PERSIAN_DIGITS.indexOf(d));
  });
}

/** Expands the ﷺ ligature into its four spoken words. */
export function expandArabicHonorificLigatures(input: string): string {
  return input.replace(SALLA_LIGATURE_REGEX, ` ${SALLA_EXPANSION} `);
}

/**
 * Normalizes Arabic text for forgiving, tashkeel-free comparison:
 * - expands ﷺ to «صلى الله عليه وسلم» and unifies digits
 * - strips tashkeel, Quranic marks, tatweel, zero-width chars and punctuation
 * - أ / إ / آ / ٱ → ا, ى → ي, ة → ه
 */
export function normalizeArabicText(input: string): string {
  return toWesternDigits(expandArabicHonorificLigatures(input))
    .replace(ZERO_WIDTH_REGEX, '')
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(ARABIC_PUNCTUATION_REGEX, ' ')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalization for single typed words in the mnemonic typing exercises.
 * Punctuation is removed without inserting a space so a typed word stays one token.
 */
export function normalizeArabicForTyping(input: string): string {
  return toWesternDigits(expandArabicHonorificLigatures(input))
    .replace(ZERO_WIDTH_REGEX, '')
    .replace(ARABIC_DIACRITICS_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(ARABIC_PUNCTUATION_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Collapses runs of whitespace to single spaces and trims. */
export function normalizeArabicSpacing(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/** Splits text on whitespace, keeping display tokens as written (with tashkeel). */
export function splitDisplayWords(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

/** Normalized word tokens of a text (ﷺ expanded, punctuation-only tokens dropped). */
export function tokenizeNormalizedWords(text: string): string[] {
  const normalized = normalizeArabicText(text);
  return normalized ? normalized.split(' ') : [];
}

/** Honorific phrases whose recitation is optional (normalized form). */
export const OPTIONAL_HONORIFIC_PHRASES: readonly (readonly string[])[] = [
  ['صلي', 'الله', 'عليه', 'وسلم'],
  ['رضي', 'الله', 'عنهما'],
  ['رضي', 'الله', 'عنها'],
  ['رضي', 'الله', 'عنه'],
  ['عليه', 'السلام'],
];

/**
 * Returns a boolean mask marking tokens that belong to an optional honorific phrase.
 * Longest phrases are matched first, phrases never overlap.
 */
export function markOptionalHonorifics(normalizedTokens: readonly string[]): boolean[] {
  const mask = normalizedTokens.map(() => false);
  const phrases = [...OPTIONAL_HONORIFIC_PHRASES].sort((a, b) => b.length - a.length);
  let i = 0;
  while (i < normalizedTokens.length) {
    let matchedLength = 0;
    for (const phrase of phrases) {
      if (i + phrase.length > normalizedTokens.length) continue;
      if (phrase.every((word, k) => normalizedTokens[i + k] === word)) {
        matchedLength = phrase.length;
        break;
      }
    }
    if (matchedLength > 0) {
      for (let k = 0; k < matchedLength; k++) mask[i + k] = true;
      i += matchedLength;
    } else {
      i += 1;
    }
  }
  return mask;
}

/** Levenshtein distance between two strings (code-point based). */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  const aChars = Array.from(a);
  const bChars = Array.from(b);
  if (aChars.length === 0) return bChars.length;
  if (bChars.length === 0) return aChars.length;
  let prev = Array.from({ length: bChars.length + 1 }, (_, j) => j);
  for (let i = 1; i <= aChars.length; i++) {
    const curr = [i];
    for (let j = 1; j <= bChars.length; j++) {
      const cost = aChars[i - 1] === bChars[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[bChars.length];
}

/** Character-level similarity in [0, 1] of two already-normalized words. */
export function normalizedWordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(Array.from(a).length, Array.from(b).length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}
