/**
 * The reader's display choices (kept on this device, apart from the learner's progress) and
 * the small sums behind the listening board.
 */
import type { ReaderSection } from './readerSections';

export const READER_FONT_SIZES = [21, 24, 28] as const;
export type ReaderFontSize = (typeof READER_FONT_SIZES)[number];

export interface ReaderDisplay {
  fontSize: ReaderFontSize;
  /** Mark the memorized passages. */
  mark: boolean;
}

export const DEFAULT_READER_DISPLAY: ReaderDisplay = { fontSize: 24, mark: true };
const STORAGE_KEY = 'hadithduo_reader_display_v1';

/** Anything unreadable falls back to the default, field by field. */
export function parseReaderDisplay(raw: string | null): ReaderDisplay {
  let value: { fontSize?: unknown; mark?: unknown } | null = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    // Default below.
  }
  return {
    fontSize: READER_FONT_SIZES.find((s) => s === value?.fontSize) ?? DEFAULT_READER_DISPLAY.fontSize,
    mark: typeof value?.mark === 'boolean' ? value.mark : DEFAULT_READER_DISPLAY.mark,
  };
}

export function loadReaderDisplay(): ReaderDisplay {
  try {
    return parseReaderDisplay(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_READER_DISPLAY;
  }
}

export function saveReaderDisplay(display: ReaderDisplay): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(display));
  } catch {
    // Storage unavailable: the choice lasts until the page closes.
  }
}

/** Index of the passage that holds a word of the hadith (the first one before any word). */
export function sectionOfWord(sections: readonly Pick<ReaderSection, 'firstWord'>[], word: number): number {
  let found = 0;
  sections.forEach((s, i) => {
    if (s.firstWord <= word) found = i;
  });
  return found;
}

/** Lit blocks out of `total` once `word` (0-based, -1 before the first) of `count` is being read. */
export function litBlocks(word: number, count: number, total: number): number {
  if (count <= 0 || word < 0) return 0;
  return Math.min(total, Math.ceil(((word + 1) / count) * total));
}
