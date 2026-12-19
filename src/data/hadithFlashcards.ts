/**
 * Thin adapter over the content registry for Hadith Jibril's flashcards and Chain Boss
 * links. The data itself lives in `src/content/hadiths/nawawi-2.json`.
 *
 * Kept so the Jibril-only extras, the server and the existing tests keep their imports.
 * New code should use `src/content/registry.ts` directly.
 */
import { normalizeArabicSpacing } from '../logic/arabicText.ts';
import { getChainBossLinks, getHadithCards, JIBRIL_HADITH_ID } from '../content/registry.ts';
import type { ChainBossLink, HadithFlashcard } from '../content/types.ts';
import { CANONICAL_HADITH_TEXT } from './hadithJibril.ts';

export type {
  ChainBossLink,
  FlashcardComprehensionWarmup,
  FlashcardFillBlankWarmup,
  FlashcardSpotBridgeWarmup,
  FlashcardWordOrderWarmup,
  HadithFlashcard,
} from '../content/types.ts';

/** Jibril is reviewed content, so it is visible with or without drafts. */
export const HADITH_JIBRIL_FLASHCARDS: HadithFlashcard[] = getHadithCards(JIBRIL_HADITH_ID);
export const CHAIN_BOSS_LINKS: ChainBossLink[] = getChainBossLinks(JIBRIL_HADITH_ID);

export function reconstructHadithFromFlashcards(
  cards: HadithFlashcard[] = HADITH_JIBRIL_FLASHCARDS
): string {
  return normalizeArabicSpacing(cards.map((c) => c.text).join(' '));
}

/** Cross-check: the JSON cards rebuild the canonical text kept in `hadithJibril.ts`. */
export function verifyFlashcardDeckCanonicalIntegrity(): boolean {
  return reconstructHadithFromFlashcards() === normalizeArabicSpacing(CANONICAL_HADITH_TEXT);
}

export function verifyChainBossCanonicalIntegrity(): boolean {
  return (
    normalizeArabicSpacing(CHAIN_BOSS_LINKS.map((l) => l.text).join(' ')) ===
    normalizeArabicSpacing(CANONICAL_HADITH_TEXT)
  );
}
