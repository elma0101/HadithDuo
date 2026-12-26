/**
 * Names in the circle: a noun and an adjective from two fixed lists. No free text, because
 * children use the app. The server stores the indices: only ever add at the end of a list.
 *
 * Every word is masculine singular, so any noun goes with any adjective. No religious title, no
 * name of God, and no common first name (that leaves out هلال، ربيع، منير، ثابت، وفيّ…).
 */
export const CIRCLE_NOUNS = [
  'قنديل', 'نجم', 'غصن', 'نهر', 'جبل', 'بستان', 'زورق', 'طائر',
  'جدول', 'شاطئ', 'مرفأ', 'قارب', 'حقل', 'برج', 'جسر', 'قلم',
  'دفتر', 'شراع', 'شعاع', 'ينبوع', 'غزال', 'عصفور', 'بلبل', 'كنز',
] as const;

export const CIRCLE_ADJECTIVES = [
  'مثابر', 'ساطع', 'هادئ', 'نشيط', 'لامع', 'مضيء', 'دافئ', 'رائع', 'مشرق', 'مبتهج',
  'متألق', 'متفائل', 'صامد', 'شجاع', 'مبتسم', 'طموح', 'دؤوب', 'يقظ', 'ذهبيّ', 'فضيّ',
] as const;

/** Files `public/circle/em-<id>.png`, in this order. */
export const CIRCLE_EMBLEMS = [
  'lantern', 'star', 'moon', 'book', 'pen', 'palm', 'mountain', 'gate', 'jug', 'sun', 'boat', 'flower',
] as const;

export interface CircleName {
  noun: number;
  adjective: number;
}
/** What the others see of a learner. */
export interface CircleProfile extends CircleName {
  emblem: number;
}

const isIndex = (value: unknown, length: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length;

export function readCircleProfile(raw: unknown): CircleProfile | null {
  const { noun, adjective, emblem } = (raw ?? {}) as Record<string, unknown>;
  return isIndex(noun, CIRCLE_NOUNS.length) && isIndex(adjective, CIRCLE_ADJECTIVES.length) && isIndex(emblem, CIRCLE_EMBLEMS.length)
    ? { noun, adjective, emblem }
    : null;
}

export const circleNameText = ({ noun, adjective }: CircleName) => `${CIRCLE_NOUNS[noun]} ${CIRCLE_ADJECTIVES[adjective]}`;

const sameName = (a: CircleName, b: CircleName) => a.noun === b.noun && a.adjective === b.adjective;

/** The wanted name, or the nearest free one: another adjective first, then another noun. */
export function freeCircleName(wanted: CircleName, taken: readonly CircleName[]): CircleName {
  for (let i = 0; i < CIRCLE_NOUNS.length; i++) {
    for (let j = 0; j < CIRCLE_ADJECTIVES.length; j++) {
      const name = { noun: (wanted.noun + i) % CIRCLE_NOUNS.length, adjective: (wanted.adjective + j) % CIRCLE_ADJECTIVES.length };
      if (!taken.some((t) => sameName(t, name))) return name;
    }
  }
  return wanted;
}
