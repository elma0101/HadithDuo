/**
 * Builds the warm-up exercises of the flashcard trail from a card's text.
 *
 * - Deterministic: every random choice uses a generator seeded by the card id.
 * - Stable: a card's exercises depend only on its own hadith and the fixed
 *   `distractorWords.json` list, so adding a hadith never changes another one.
 * - Authored `overrides` on a card always win over generated items.
 */
import distractorData from './distractorWords.json';
import {
  markOptionalHonorifics,
  normalizeArabicForTyping,
  splitDisplayWords,
} from '../logic/arabicText';
import { allowedCuts, closingStart, needsNextWord, openingEnd, wordsInFixedPhrases } from './phraseBoundaries';
import type {
  CardContent,
  ChainBossLink,
  ChainBossLinkContent,
  FlashcardComprehensionWarmup,
  FlashcardFillBlankWarmup,
  FlashcardSpotBridgeWarmup,
  FlashcardWordOrderWarmup,
  HadithContent,
  HadithFlashcard,
} from './types';

export const DEFAULT_ANCHOR_WORD_COUNT = 2;
/** Cards shorter than this get no word-order step. */
export const MIN_WORD_ORDER_WORDS = 4;
export const MIN_WORD_ORDER_GROUPS = 3;
/** Chain Boss links shorter than this are merged with a neighbour. */
export const MIN_CHAIN_LINK_WORDS = 6;
/** Hadiths with fewer links than this have no Chain Boss. */
export const MIN_CHAIN_LINKS = 3;

const FIXED_WORDS: readonly string[] = distractorData.words;
const FIXED_PHRASES: readonly string[] = distractorData.phrases;

/** Particles that are never blanked (normalized forms). */
export const NEVER_BLANK_PARTICLES: ReadonlySet<string> = new Set(
  ['مِنْ', 'فِي', 'عَلَى', 'إِلَى', 'عَنْ', 'وَ', 'فَ', 'ثُمَّ', 'أَنْ', 'إِنْ', 'أَنَّ', 'إِنَّ', 'قَدْ', 'لَا', 'مَا'].map(
    (p) => normalizeArabicForTyping(p)
  )
);

// ---------------------------------------------------------------------------
// Seeded randomness
// ---------------------------------------------------------------------------

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 seeded by an FNV-1a hash of `seed`. Returns floats in [0, 1). */
export function createSeededRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seed of one generated exercise. Without a salt it is exactly the Phase 1 seed, so
 * existing cards keep their exercises; a salt gives a different, still stable, variant.
 */
export function exerciseSeed(card: Pick<CardContent, 'id' | 'generatorSalt'>, kind: string): string {
  return card.generatorSalt ? `${card.id}#${card.generatorSalt}:${kind}` : `${card.id}:${kind}`;
}

function seededShuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------------------------------------------------------------------------
// Word helpers
// ---------------------------------------------------------------------------

const LEADING_PUNCT = /^[«"'“(\[]+/;
const TRAILING_PUNCT = /[»"'”،,:؛;.!؟?)\]]+$/;
const ENDS_WITH_BREAK = /[،,:؛;.!؟?»]$/;

function splitPunctuation(word: string): { lead: string; core: string; trail: string } {
  const lead = word.match(LEADING_PUNCT)?.[0] ?? '';
  const rest = word.slice(lead.length);
  const trail = rest.match(TRAILING_PUNCT)?.[0] ?? '';
  const core = rest.slice(0, rest.length - trail.length);
  return { lead, core: core || word, trail };
}

/** The first words of a text (about `count`, never cutting a phrase), without punctuation at the edges. */
function openingOf(text: string, count: number): string {
  const all = splitDisplayWords(text);
  const words = all.slice(0, openingEnd(all, count));
  if (words.length === 0) return '';
  words[0] = words[0].replace(LEADING_PUNCT, '');
  words[words.length - 1] = words[words.length - 1].replace(TRAILING_PUNCT, '');
  return words.join(' ').trim();
}

function hadithNormalizedWords(hadith: HadithContent): Set<string> {
  return new Set(splitDisplayWords(hadith.text).map((w) => normalizeArabicForTyping(w)).filter(Boolean));
}

/** Picks up to `count` items whose normalized form is unique and not in `exclude`. */
function pickDistinct(candidates: string[], count: number, exclude: Set<string>): string[] {
  const picked: string[] = [];
  const seen = new Set(exclude);
  for (const candidate of candidates) {
    const norm = normalizeArabicForTyping(candidate);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    picked.push(candidate);
    if (picked.length === count) break;
  }
  return picked;
}

/** Would both answers be true? (One is the beginning of the other: pieces differ in length.) */
function sameBeginning(a: string, b: string): boolean {
  const [x, y] = [a, b].map((t) => `${normalizeArabicForTyping(t)} `);
  return x.startsWith(y) || y.startsWith(x);
}

function cardIndexOf(hadith: HadithContent, card: CardContent): number {
  const index = hadith.cards.findIndex((c) => c.id === card.id);
  if (index < 0) throw new Error(`Card ${card.id} is not part of ${hadith.id}`);
  return index;
}

// ---------------------------------------------------------------------------
// Comprehension (from the card's authored question)
// ---------------------------------------------------------------------------

export function generateComprehension(card: CardContent): FlashcardComprehensionWarmup {
  const { question, correct, distractors } = card.comprehension;
  return {
    instruction: question,
    correctAnswer: correct,
    options: [correct, distractors[0], distractors[1], distractors[2]],
    hint: `تلميح: ${card.topicCue}`,
    explanation: card.meaning,
  };
}

// ---------------------------------------------------------------------------
// Fill blank
// ---------------------------------------------------------------------------

/** Indices of words that may be blanked (no honorifics, no particles, ≥ 3 letters). */
export function getBlankableWordIndices(text: string): number[] {
  const words = splitDisplayWords(text);
  const norms = words.map((w) => normalizeArabicForTyping(w));
  const honorific = markOptionalHonorifics(norms);
  return words
    .map((_, i) => i)
    .filter((i) => !honorific[i] && !NEVER_BLANK_PARTICLES.has(norms[i]) && norms[i].length >= 3);
}

export function generateFillBlank(
  card: CardContent,
  hadith: HadithContent
): FlashcardFillBlankWarmup | undefined {
  // The ranking always uses the unsalted seed (a stable order that a salt walks down);
  // the salt only changes which word is taken and the distractor draw. Without a salt this
  // is the exact Phase 1 random stream.
  const rankRandom = createSeededRandom(exerciseSeed({ id: card.id }, 'fill-blank'));
  const random = card.generatorSalt ? createSeededRandom(exerciseSeed(card, 'fill-blank')) : rankRandom;
  const words = splitDisplayWords(card.text);
  const blankable = getBlankableWordIndices(card.text);
  if (blankable.length === 0) return undefined;

  // Prefer longer words; words without attached punctuation read better as a blank.
  const scored = blankable.map((i) => {
    const { lead, core, trail } = splitPunctuation(words[i]);
    const length = normalizeArabicForTyping(core).length;
    return { i, score: length - (lead || trail ? 0.5 : 0) + rankRandom() * 0.9 };
  });
  scored.sort((a, b) => b.score - a.score);
  // A salt walks down the ranking of DISTINCT words: «another variant» blanks a different
  // word. The top choice (no salt) is unchanged.
  // A word inside a phrase that stays whole («رَسُولُ اللَّهِ») is never the blank, nor a word like «وَلَا».
  const fixedPhrase = wordsInFixedPhrases(words);
  const seenWords = new Set<string>();
  const ranking = scored.filter(({ i }) => {
    if (fixedPhrase[i] || (needsNextWord(words[i]) && !ENDS_WITH_BREAK.test(words[i]))) return false;
    const norm = normalizeArabicForTyping(splitPunctuation(words[i]).core);
    if (seenWords.has(norm)) return false;
    seenWords.add(norm);
    return true;
  });
  if (ranking.length === 0) return undefined;
  const index = ranking[(card.generatorSalt ?? 0) % ranking.length].i;
  const { lead, core, trail } = splitPunctuation(words[index]);
  const correctNorm = normalizeArabicForTyping(core);
  const targetLength = correctNorm.length;

  // Distractors: real words of similar length, first from this hadith's other cards.
  const sameHadith = new Set(hadith.cards.filter((c) => c.id !== card.id).flatMap((c) => {
    const otherWords = splitDisplayWords(c.text);
    return getBlankableWordIndices(c.text).map((i) => splitPunctuation(otherWords[i]).core);
  }));
  const inHadith = hadithNormalizedWords(hadith);
  const fixed = FIXED_WORDS.filter((w) => !inHadith.has(normalizeArabicForTyping(w)));
  const near = (w: string) => Math.abs(normalizeArabicForTyping(w).length - targetLength) <= 2;
  const ordered = [
    ...seededShuffle([...sameHadith].filter(near), random),
    ...seededShuffle(fixed.filter(near), random),
    ...seededShuffle([...sameHadith].filter((w) => !near(w)), random),
    ...seededShuffle(fixed.filter((w) => !near(w)), random),
  ];
  const distractors = pickDistinct(ordered, 3, new Set([correctNorm]));
  if (distractors.length < 3) return undefined;

  const before = [...words.slice(0, index), lead].filter(Boolean).join(' ');
  const after = [trail, ...words.slice(index + 1)].filter(Boolean).join(' ');
  const firstLetters = correctNorm.startsWith('ال') ? correctNorm.slice(0, 3) : correctNorm.slice(0, 1);

  return {
    instruction: 'أكمل الفراغ بالكلمة الصحيحة من الحديث',
    beforeBlank: before,
    afterBlank: after,
    correctAnswer: core,
    options: [core, distractors[0], distractors[1], distractors[2]],
    hint: `تلميح: تبدأ الكلمة بـ«${firstLetters}».`,
    explanation: `اللفظ النبوي: «${card.text}»`,
  };
}

// ---------------------------------------------------------------------------
// Word order
// ---------------------------------------------------------------------------

/**
 * Splits a card into 4–6 groups, at punctuation first, then evenly, only where a cut is allowed.
 * A short card may put a salutation in a group of its own, or have 3 groups; fewer → no exercise.
 */
export function splitIntoWordGroups(text: string, salt = 0): string[] {
  const words = splitDisplayWords(text);
  const groups = groupWords(words, allowedCuts(words), salt);
  if (groups.length >= 4) return groups;
  const apart = groupWords(words, allowedCuts(words, true), salt);
  return apart.length >= MIN_WORD_ORDER_GROUPS ? apart : [];
}

function groupWords(words: string[], allowed: boolean[], salt: number): string[] {
  const n = words.length;
  if (n < MIN_WORD_ORDER_WORDS) return [];
  const canSplitAfter = (i: number) => allowed[i + 1];

  const baseTarget = Math.min(n, Math.max(4, Math.min(6, Math.round(n / 3))));
  // A salt cycles the group count through 4..6 (where the card is long enough).
  const maxTarget = Math.min(n, 6);
  const target = salt ? 4 + ((baseTarget - 4 + salt) % (maxTarget - 3)) : baseTarget;
  // Segments as [start, end] inclusive word indices, initially cut at punctuation.
  let segments: [number, number][] = [];
  let start = 0;
  for (let i = 0; i < n - 1; i++) {
    if (ENDS_WITH_BREAK.test(words[i]) && canSplitAfter(i)) {
      segments.push([start, i]);
      start = i + 1;
    }
  }
  segments.push([start, n - 1]);

  const size = (s: [number, number]) => s[1] - s[0] + 1;
  while (segments.length > target) {
    let best = 0;
    for (let k = 1; k < segments.length - 1; k++) {
      if (size(segments[k]) + size(segments[k + 1]) < size(segments[best]) + size(segments[best + 1])) best = k;
    }
    segments = [...segments.slice(0, best), [segments[best][0], segments[best + 1][1]], ...segments.slice(best + 2)];
  }
  while (segments.length < target) {
    let splitDone = false;
    const bySize = segments.map((s, k) => ({ s, k })).sort((a, b) => size(b.s) - size(a.s) || a.k - b.k);
    for (const { s, k } of bySize) {
      const middle = (s[0] + s[1]) / 2;
      const points = [];
      for (let i = s[0]; i < s[1]; i++) if (canSplitAfter(i)) points.push(i);
      if (points.length === 0) continue;
      points.sort((a, b) => Math.abs(a + 0.5 - middle) - Math.abs(b + 0.5 - middle) || a - b);
      const cut = points[0];
      segments = [...segments.slice(0, k), [s[0], cut], [cut + 1, s[1]], ...segments.slice(k + 1)];
      splitDone = true;
      break;
    }
    if (!splitDone) break;
  }
  return segments.map(([a, b]) => words.slice(a, b + 1).join(' '));
}

export function generateWordOrder(
  card: CardContent,
  hadith: HadithContent
): FlashcardWordOrderWarmup | undefined {
  const groups = splitIntoWordGroups(card.text, card.generatorSalt ?? 0);
  if (groups.length === 0) return undefined;
  const random = createSeededRandom(exerciseSeed(card, 'word-order'));
  const last = groups[groups.length - 1];
  const lastWordCount = splitDisplayWords(last).length;
  const inHadith = hadithNormalizedWords(hadith);
  const candidates = [
    ...seededShuffle(
      hadith.cards.filter((c) => c.id !== card.id).map((c) => openingOf(c.text, lastWordCount)),
      random
    ),
    ...seededShuffle(
      FIXED_PHRASES.filter((p) => !inHadith.has(normalizeArabicForTyping(p))),
      random
    ),
  ];
  const [distractor] = pickDistinct(candidates.filter((c) => !sameBeginning(c, last)), 1, new Set([normalizeArabicForTyping(last)]));
  if (!distractor) return undefined;
  return {
    instruction: 'رتّب عبارات المقطع بالترتيب الصحيح',
    contextPrompt: '',
    correctTokens: groups,
    stepDownCloze: {
      beforeBlank: groups.slice(0, -1).join(' '),
      afterBlank: '',
      correctAnswer: last,
      options: [last, distractor],
    },
    hint: `تلميح: يبدأ المقطع بـ«${groups[0]}».`,
    explanation: `الترتيب الصحيح: «${card.text}»`,
  };
}

// ---------------------------------------------------------------------------
// Spot bridge (what comes right after this card)
// ---------------------------------------------------------------------------

export function generateSpotBridge(
  card: CardContent,
  hadith: HadithContent
): FlashcardSpotBridgeWarmup | undefined {
  const index = cardIndexOf(hadith, card);
  const next = hadith.cards[index + 1];
  if (!next) return undefined; // last card or single-card hadith
  const random = createSeededRandom(exerciseSeed(card, 'spot-bridge'));
  const nextWordCount = splitDisplayWords(next.text).length;
  const openingLength = Math.min(nextWordCount, nextWordCount >= 8 ? 4 : 3);
  const correct = openingOf(next.text, openingLength);
  const cardWords = splitDisplayWords(card.text);
  const tail = cardWords.slice(closingStart(cardWords, 4)).join(' ');

  const inHadith = hadithNormalizedWords(hadith);
  const candidates = [
    ...seededShuffle(
      hadith.cards.filter((c) => c.id !== next.id).map((c) => openingOf(c.text, openingLength)),
      random
    ),
    ...seededShuffle(
      FIXED_PHRASES.filter((p) => !inHadith.has(normalizeArabicForTyping(p))),
      random
    ),
  ];
  const distractors = pickDistinct(
    candidates.filter((c) => !sameBeginning(c, correct)),
    3,
    new Set([normalizeArabicForTyping(correct)])
  );
  if (distractors.length < 3) return undefined;
  return {
    instruction: 'ماذا يأتي بعد هذا الموضع مباشرة في الحديث؟',
    anchorClause: `... ${tail}`,
    correctAnswer: correct,
    options: [correct, distractors[0], distractors[1], distractors[2]],
    hint: `تلميح: المقطع التالي عن «${next.topicCue}».`,
    explanation: `الوصل الصحيح: «${tail} ${correct}...»`,
  };
}

// ---------------------------------------------------------------------------
// Chain Boss links
// ---------------------------------------------------------------------------

/** One link per card; cards under 6 words merge with a neighbour. Fewer than 3 links → none. */
export function generateChainBossLinks(hadith: HadithContent): ChainBossLinkContent[] {
  const wordCount = (cards: CardContent[]) =>
    cards.reduce((sum, c) => sum + splitDisplayWords(c.text).length, 0);
  let groups: CardContent[][] = hadith.cards.map((c) => [c]);
  let merged = true;
  while (merged && groups.length > 1) {
    merged = false;
    for (let k = 0; k < groups.length; k++) {
      if (wordCount(groups[k]) >= MIN_CHAIN_LINK_WORDS) continue;
      const target = k + 1 < groups.length ? k + 1 : k - 1;
      const [a, b] = target > k ? [k, target] : [target, k];
      groups = [...groups.slice(0, a), [...groups[a], ...groups[b]], ...groups.slice(b + 1)];
      merged = true;
      break;
    }
  }
  if (groups.length < MIN_CHAIN_LINKS) return [];
  return groups.map((cards, i) => ({
    order: i + 1,
    title: cards.map((c) => c.topicCue).join(' · '),
    anchorOpening: `${openingOf(cards[0].text, 3)}...`,
    cardIds: cards.map((c) => c.id),
  }));
}

// ---------------------------------------------------------------------------
// Resolution (content + overrides → what the players use)
// ---------------------------------------------------------------------------

export function resolveCard(card: CardContent, hadith: HadithContent): HadithFlashcard {
  const overrides = card.overrides ?? {};
  const resolved: HadithFlashcard = {
    id: card.id,
    hadithId: hadith.id,
    order: cardIndexOf(hadith, card) + 1,
    topicCue: card.topicCue,
    text: card.text,
    anchorWordCount: card.anchorWordCount ?? DEFAULT_ANCHOR_WORD_COUNT,
    comprehension: overrides.comprehension ?? generateComprehension(card),
  };
  const fillBlank = overrides.fillBlank ?? generateFillBlank(card, hadith);
  const wordOrder = overrides.wordOrder ?? generateWordOrder(card, hadith);
  const spotBridge = overrides.spotBridge ?? generateSpotBridge(card, hadith);
  if (fillBlank) resolved.fillBlank = fillBlank;
  if (wordOrder) resolved.wordOrder = wordOrder;
  if (spotBridge) resolved.spotBridge = spotBridge;
  if (card.describesPerson !== undefined) resolved.describesPerson = card.describesPerson;
  return resolved;
}

export function resolveHadithCards(hadith: HadithContent): HadithFlashcard[] {
  return hadith.cards.map((card) => resolveCard(card, hadith));
}

export function resolveChainBossLinks(hadith: HadithContent): ChainBossLink[] {
  const links = hadith.chainBossOverride ?? generateChainBossLinks(hadith);
  const textById = new Map(hadith.cards.map((c) => [c.id, c.text]));
  return links.map((link) => ({
    passageOrder: link.order,
    title: link.title,
    anchorOpening: link.anchorOpening,
    cardIds: [...link.cardIds],
    text: link.cardIds.map((id) => textById.get(id) ?? '').join(' '),
  }));
}
