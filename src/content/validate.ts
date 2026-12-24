/**
 * Content validator for hadith JSON files. Returns readable messages naming the file and
 * the field, e.g. `nawawi-1.json › cards[2].comprehension.distractors: …`.
 * Run on every file by `npm test` (src/content/content.test.ts).
 */
import { normalizeArabicForTyping, normalizeArabicSpacing, splitDisplayWords } from '../logic/arabicText';
import type { HadithContent } from './types';

export const NAWAWI_HADITH_COUNT = 42;
/** Documented exception: Jibril keeps its pre-registry card ids so saved progress keeps working. */
export const LEGACY_CARD_ID_EXCEPTIONS: Readonly<Record<string, RegExp>> = {
  'nawawi-2': /^jibril-c\d+$/,
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function expectedVolume(order: number): 1 | 2 | 3 | 4 {
  if (order <= 10) return 1;
  if (order <= 20) return 2;
  if (order <= 30) return 3;
  return 4;
}

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export interface ValidationResult {
  /** Block publishing (and `npm test` for committed files). */
  errors: string[];
  /** Shown to the owner, never blocking (incomplete draft, missing edition…). */
  warnings: string[];
}

/** Validates one hadith file. `fileName` is used in messages and must match the id. */
export function validateHadith(hadith: HadithContent, fileName = `${hadith?.id}.json`): string[] {
  return validateHadithDetailed(hadith, fileName).errors;
}

/**
 * Errors and warnings of one hadith file. Drafts may be incomplete: empty topic cues,
 * meanings or comprehension fields are warnings there, errors once reviewed.
 */
export function validateHadithDetailed(
  hadith: HadithContent,
  fileName = `${hadith?.id}.json`
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (field: string, message: string) => errors.push(`${fileName} › ${field}: ${message}`);
  const warn = (field: string, message: string) => warnings.push(`${fileName} › ${field}: ${message}`);

  if (!hadith || typeof hadith !== 'object') {
    err('(root)', 'not a JSON object');
    return { errors, warnings };
  }
  const isDraft = hadith.reviewStatus === 'draft';
  /** Missing explanation content: a warning in drafts, an error once reviewed. */
  const incomplete = (field: string, message: string) =>
    isDraft ? warn(field, `incomplete draft: ${message}`) : err(field, message);

  // Identity, order, volume
  const idMatch = /^nawawi-(\d+)$/.exec(hadith.id ?? '');
  if (!idMatch) err('id', `must look like "nawawi-<n>", got "${hadith.id}"`);
  if (fileName !== `${hadith.id}.json`) err('id', `file name must be "${hadith.id}.json"`);
  if (!Number.isInteger(hadith.order) || hadith.order < 1 || hadith.order > NAWAWI_HADITH_COUNT) {
    err('order', `must be an integer 1..${NAWAWI_HADITH_COUNT}, got ${hadith.order}`);
  } else {
    if (idMatch && Number(idMatch[1]) !== hadith.order) err('order', `does not match id "${hadith.id}"`);
    if (hadith.volume !== expectedVolume(hadith.order)) {
      err('volume', `hadith #${hadith.order} belongs to volume ${expectedVolume(hadith.order)}, got ${hadith.volume}`);
    }
  }

  for (const field of ['title', 'narrator', 'source', 'text'] as const) {
    if (!isNonEmptyString(hadith[field])) err(field, 'must be a non-empty string');
  }
  if (hadith.reviewStatus !== 'draft' && hadith.reviewStatus !== 'reviewed') {
    err('reviewStatus', `must be "draft" or "reviewed", got "${hadith.reviewStatus}"`);
  }
  if (hadith.reviewedAt !== null && !(typeof hadith.reviewedAt === 'string' && ISO_DATE.test(hadith.reviewedAt))) {
    err('reviewedAt', 'must be null or a YYYY-MM-DD date');
  }
  if (hadith.reviewStatus === 'reviewed' && !hadith.reviewedAt) {
    err('reviewedAt', 'a reviewed hadith needs its review date');
  }
  if (hadith.edition !== undefined && typeof hadith.edition !== 'string') {
    err('edition', 'must be a string');
  } else if (hadith.reviewStatus === 'reviewed' && !isNonEmptyString(hadith.edition)) {
    warn('edition', 'reviewed hadith without the edition its text was copied from');
  }

  // Cards
  if (!Array.isArray(hadith.cards) || hadith.cards.length === 0) {
    err('cards', 'must be a non-empty array');
    return { errors, warnings };
  }
  const legacyIdPattern = LEGACY_CARD_ID_EXCEPTIONS[hadith.id];
  const cardIds = new Set<string>();
  const unmarkedPersonCards: number[] = [];
  hadith.cards.forEach((card, i) => {
    const at = `cards[${i}]`;
    if (!isNonEmptyString(card.id)) {
      err(`${at}.id`, 'must be a non-empty string');
    } else {
      if (cardIds.has(card.id)) err(`${at}.id`, `duplicate card id "${card.id}"`);
      cardIds.add(card.id);
      const prefixed = card.id.startsWith(`${hadith.id}-`);
      if (!prefixed && !(legacyIdPattern && legacyIdPattern.test(card.id))) {
        err(`${at}.id`, `must start with "${hadith.id}-", got "${card.id}"`);
      }
    }
    if (!isNonEmptyString(card.text)) err(`${at}.text`, 'must be a non-empty string');
    for (const field of ['topicCue', 'meaning'] as const) {
      if (!isNonEmptyString(card[field])) incomplete(`${at}.${field}`, 'must be a non-empty string');
    }
    if (card.approved !== undefined) {
      if (typeof card.approved !== 'boolean') err(`${at}.approved`, 'must be true or false');
      else if (hadith.reviewStatus === 'reviewed') err(`${at}.approved`, 'approval flags are removed when a hadith is reviewed');
    }
    if (card.generatorSalt !== undefined && !(Number.isInteger(card.generatorSalt) && card.generatorSalt >= 0)) {
      err(`${at}.generatorSalt`, 'must be a non-negative integer');
    }
    if (card.describesPerson === undefined) {
      unmarkedPersonCards.push(i);
    } else if (typeof card.describesPerson !== 'boolean') {
      err(`${at}.describesPerson`, 'must be true or false');
    }
    const wordCount = isNonEmptyString(card.text) ? splitDisplayWords(card.text).length : 0;
    if (card.anchorWordCount !== undefined) {
      if (!Number.isInteger(card.anchorWordCount) || card.anchorWordCount < 1 || card.anchorWordCount >= wordCount) {
        err(`${at}.anchorWordCount`, `must be an integer between 1 and ${Math.max(1, wordCount - 1)}`);
      }
    }

    const comp = card.comprehension;
    if (!comp || !isNonEmptyString(comp.question) || !isNonEmptyString(comp.correct)) {
      incomplete(`${at}.comprehension`, 'needs a question and a correct answer');
    } else if (!Array.isArray(comp.distractors) || comp.distractors.length !== 3) {
      err(`${at}.comprehension.distractors`, 'must contain exactly 3 distractors');
    } else if (comp.distractors.some((d) => !isNonEmptyString(d))) {
      incomplete(`${at}.comprehension.distractors`, 'every distractor must be written');
    } else {
      const all = [comp.correct, ...comp.distractors].map((o) => normalizeArabicForTyping(String(o)));
      if (new Set(all).size !== 4 || all.some((o) => !o)) {
        err(`${at}.comprehension.distractors`, 'distractors must differ from each other and from the correct answer');
      }
    }

    const ov = card.overrides;
    if (ov?.comprehension && !ov.comprehension.options.includes(ov.comprehension.correctAnswer)) {
      err(`${at}.overrides.comprehension.options`, 'must contain the correct answer');
    }
    for (const key of ['fillBlank', 'spotBridge'] as const) {
      const item = ov?.[key];
      if (!item) continue;
      const norms = item.options.map((o) => normalizeArabicForTyping(o));
      if (!norms.includes(normalizeArabicForTyping(item.correctAnswer))) {
        err(`${at}.overrides.${key}.options`, 'must contain the correct answer');
      }
      if (new Set(norms).size !== norms.length) err(`${at}.overrides.${key}.options`, 'options must be distinct');
    }
    if (ov?.wordOrder && ov.wordOrder.correctTokens.length < 2) {
      err(`${at}.overrides.wordOrder.correctTokens`, 'needs at least 2 groups');
    }
  });

  if (unmarkedPersonCards.length > 0) {
    warn(
      `cards[${unmarkedPersonCards.join(',')}].describesPerson`,
      `not set on ${unmarkedPersonCards.length} card(s): the teacher character stays hidden there until the owner decides`
    );
  }

  // The card texts must rebuild the full text exactly (whitespace-normalized only).
  if (isNonEmptyString(hadith.text)) {
    const joined = normalizeArabicSpacing(hadith.cards.map((c) => c.text ?? '').join(' '));
    const full = normalizeArabicSpacing(hadith.text);
    if (joined !== full) {
      const a = joined.split(' ');
      const b = full.split(' ');
      let k = 0;
      while (k < Math.min(a.length, b.length) && a[k] === b[k]) k++;
      err('cards[].text', `joined card texts differ from "text" at word ${k + 1}: «${a[k] ?? '∅'}» vs «${b[k] ?? '∅'}»`);
    }
  }

  // Optional authored Chain Boss links: consecutive cards, every card exactly once, in order.
  if (hadith.chainBossOverride !== null && hadith.chainBossOverride !== undefined) {
    const links = hadith.chainBossOverride;
    if (!Array.isArray(links) || links.length === 0) {
      err('chainBossOverride', 'must be null or a non-empty array');
    } else {
      links.forEach((link, i) => {
        if (link.order !== i + 1) err(`chainBossOverride[${i}].order`, `must be ${i + 1}`);
        if (!isNonEmptyString(link.title)) err(`chainBossOverride[${i}].title`, 'must be a non-empty string');
        if (!isNonEmptyString(link.anchorOpening)) err(`chainBossOverride[${i}].anchorOpening`, 'must be a non-empty string');
      });
      const used = links.flatMap((l) => l.cardIds ?? []);
      const expected = hadith.cards.map((c) => c.id);
      if (used.join('|') !== expected.join('|')) {
        err('chainBossOverride[].cardIds', 'must list every card exactly once, in card order');
      }
    }
  }

  return { errors, warnings };
}

/** Validates every file plus cross-file rules (unique hadith ids, orders and card ids). */
export function validateAllHadiths(files: { fileName: string; hadith: HadithContent }[]): string[] {
  const errors = files.flatMap(({ fileName, hadith }) => validateHadith(hadith, fileName));
  const seenIds = new Map<string, string>();
  const seenOrders = new Map<number, string>();
  const seenCards = new Map<string, string>();
  for (const { fileName, hadith } of files) {
    if (seenIds.has(hadith.id)) errors.push(`${fileName} › id: "${hadith.id}" already used by ${seenIds.get(hadith.id)}`);
    seenIds.set(hadith.id, fileName);
    if (seenOrders.has(hadith.order)) {
      errors.push(`${fileName} › order: ${hadith.order} already used by ${seenOrders.get(hadith.order)}`);
    }
    seenOrders.set(hadith.order, fileName);
    for (const card of hadith.cards ?? []) {
      if (seenCards.has(card.id)) errors.push(`${fileName} › cards: card id "${card.id}" already used by ${seenCards.get(card.id)}`);
      seenCards.set(card.id, fileName);
    }
  }
  return errors;
}
