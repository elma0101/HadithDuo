/**
 * A short fingerprint of the published hadiths (card ids and text). The app and the recitation
 * server each compute their own: when they differ, one of the two was built from older content
 * and the server may not know a card, or may grade an old text. Drafts never count, so a
 * development server and a published app agree.
 */
import { listHadiths } from './registry';

/** FNV-1a, 32 bits: the same in the browser and on the server, and enough to spot a difference. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function contentVersionOf(hadiths: readonly { id: string; text: string; cards: readonly { id: string }[] }[]): string {
  return fnv1a(JSON.stringify(hadiths.map((h) => [h.id, h.text, h.cards.map((c) => c.id)])));
}

let cached: string | null = null;
export function getContentVersion(): string {
  cached ??= contentVersionOf(listHadiths());
  return cached;
}
