/**
 * Registry of all hadith content files. Every file in `src/content/hadiths/` must be
 * imported here explicitly (a test fails otherwise): `import.meta.glob` would not work
 * in the tsx server or the tests.
 *
 * Callers decide whether drafts are visible: the client passes `import.meta.env.DEV`,
 * the server passes `process.env.NODE_ENV !== 'production'`. The default hides drafts.
 */
import nawawi1 from './hadiths/nawawi-1.json';
import nawawi2 from './hadiths/nawawi-2.json';
import nawawi16 from './hadiths/nawawi-16.json';
import { resolveChainBossLinks, resolveHadithCards } from './exerciseGenerator';
import type { ChainBossLink, HadithContent, HadithFlashcard } from './types';

export const JIBRIL_HADITH_ID = 'nawawi-2';

/**
 * Every imported file. In production builds a draft file is replaced by `null`
 * (Vite plugin `strip-draft-hadiths`), so its text never reaches the bundle.
 */
const IMPORTED_CONTENT: (HadithContent | null)[] = [
  nawawi1 as HadithContent | null,
  nawawi2 as HadithContent | null,
  nawawi16 as HadithContent | null,
];

/** Raw content of every registered hadith, in Nawawi order. */
export const ALL_HADITH_CONTENT: readonly HadithContent[] = IMPORTED_CONTENT.filter(
  (h): h is HadithContent => h !== null
).sort((a, b) => a.order - b.order);

export interface ContentOptions {
  /** Include `draft` hadiths (dev builds only). Default false. */
  includeDrafts?: boolean;
}

/** Reviewed content is always visible; drafts only when `includeDrafts` is set. */
export function isHadithVisible(hadith: HadithContent, options: ContentOptions = {}): boolean {
  return hadith.reviewStatus === 'reviewed' || Boolean(options.includeDrafts);
}

export function listHadiths(options: ContentOptions = {}): HadithContent[] {
  return ALL_HADITH_CONTENT.filter((h) => isHadithVisible(h, options));
}

export function getHadith(id: string, options: ContentOptions = {}): HadithContent | undefined {
  const hadith = ALL_HADITH_CONTENT.find((h) => h.id === id);
  return hadith && isHadithVisible(hadith, options) ? hadith : undefined;
}

// Resolution is pure and deterministic, so results are cached per hadith.
const cardsCache = new Map<string, HadithFlashcard[]>();
const linksCache = new Map<string, ChainBossLink[]>();

/** Resolved flashcards of a hadith (authored overrides + generated warm-ups), in order. */
export function getHadithCards(hadithId: string, options: ContentOptions = {}): HadithFlashcard[] {
  const hadith = getHadith(hadithId, options);
  if (!hadith) return [];
  let cards = cardsCache.get(hadith.id);
  if (!cards) {
    cards = resolveHadithCards(hadith);
    cardsCache.set(hadith.id, cards);
  }
  return cards;
}

/** Chain Boss links of a hadith (authored override or generated). Empty → no Chain Boss. */
export function getChainBossLinks(hadithId: string, options: ContentOptions = {}): ChainBossLink[] {
  const hadith = getHadith(hadithId, options);
  if (!hadith) return [];
  let links = linksCache.get(hadith.id);
  if (!links) {
    links = resolveChainBossLinks(hadith);
    linksCache.set(hadith.id, links);
  }
  return links;
}

export function getHadithForCard(cardId: string, options: ContentOptions = {}): HadithContent | undefined {
  const hadith = ALL_HADITH_CONTENT.find((h) => h.cards.some((c) => c.id === cardId));
  return hadith && isHadithVisible(hadith, options) ? hadith : undefined;
}

export function getCard(cardId: string, options: ContentOptions = {}): HadithFlashcard | undefined {
  const hadith = getHadithForCard(cardId, options);
  if (!hadith) return undefined;
  return getHadithCards(hadith.id, options).find((c) => c.id === cardId);
}
