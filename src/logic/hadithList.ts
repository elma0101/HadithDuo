/**
 * The الأحاديث tab (mobile UI §3): search and the state shown on each row. Pure functions.
 */
import { normalizeArabicText } from './arabicText';
import type { PathNode } from './manuscriptMap';

/**
 * True when a hadith matches the search: its title ignoring tashkeel and letter variants
 * (أ/إ/آ → ا, ى → ي, ة → ه), or its number in Arabic or Western digits.
 */
export function matchesHadithSearch(hadith: { order: number; title: string }, query: string): boolean {
  const q = normalizeArabicText(query);
  if (!q) return true;
  if (/^\d+$/.test(q)) return hadith.order === Number(q);
  return normalizeArabicText(hadith.title).includes(q);
}

export type HadithRowStatus = 'mastered' | 'learned' | 'current' | 'learning' | 'locked' | 'coming_soon';

export function hadithRowStatus(node: Pick<PathNode, 'state' | 'isCurrent'>): HadithRowStatus {
  if (node.state === 'learning') return node.isCurrent ? 'current' : 'learning';
  return node.state;
}

/** Short label of a row (locked rows show only a lock icon). */
export const HADITH_ROW_LABEL: Record<HadithRowStatus, string> = {
  mastered: 'متقن',
  learned: 'حُفظ',
  current: 'الحالي',
  learning: 'قيد الحفظ',
  locked: '',
  coming_soon: 'قريبًا',
};

/** The line under a hadith's title in its sheet. */
export function hadithStateLine(order: string, status: HadithRowStatus): string {
  switch (status) {
    case 'mastered':
      return `الحديث ${order}، حُفظ ونِلت رُتبة الإتقان`;
    case 'learned':
      return `الحديث ${order}، حُفظ، وتستمر مراجعته`;
    case 'current':
    case 'learning':
      return `الحديث ${order}، قيد الحفظ`;
    case 'locked':
      return `الحديث ${order}، يُفتح بعد حفظ ما قبله`;
    case 'coming_soon':
      return `الحديث ${order}، قريبًا`;
  }
}

/** The state of a hadith in words, on the board of the forty stars. */
export const HADITH_STAR_LABEL: Record<HadithRowStatus, string> = {
  mastered: 'متقن',
  learned: 'حُفظ',
  current: 'حديثك الحالي',
  learning: 'قيد الحفظ',
  locked: 'لم يُفتح بعد',
  coming_soon: 'قريبًا',
};
