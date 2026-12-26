/**
 * The questions of a round (pure): made from the hadiths that every player has learned, with the
 * existing exercises of each passage. The right answer has nothing special about it: every option
 * has a random id, and phones receive the right one only with the result.
 */
import { createSeededRandom } from '../content/exerciseGenerator';
import { allowedCuts } from '../content/phraseBoundaries';
import { getHadith, getHadithCards } from '../content/registry';
import type { HadithFlashcard } from '../content/types';
import { normalizeArabicForTyping, splitDisplayWords } from './arabicText';
import { gapParts, threadStart } from './puzzleText';

export const ROOM_KINDS = ['next', 'gap', 'order'] as const;
/** «ماذا يأتي بعد هذا؟», «ما الكلمة الناقصة؟», «رتّب المقطع». */
export type RoomKind = (typeof ROOM_KINDS)[number];

export interface RoomOption {
  id: string;
  text: string;
}
/** What is shown before the scrolls open. The title is part of the question: without it, some have several right answers. */
export interface RoomPrompt {
  kind: RoomKind;
  hadithOrder: number;
  title: string;
  /** `next`: the words before. */
  text?: string;
  /** `gap`: the words around the gap, with the marks that touch it, and whether the passage goes on. */
  gap?: { before: string; lead: string; trail: string; after: string; cutBefore: boolean; cutAfter: boolean };
}
export interface RoomQuestion extends RoomPrompt {
  passage: string;
  /** The whole passage, shown with the result and among the passages to review. */
  passageText: string;
  options: RoomOption[];
  /** Ids of the right answer: one, or all the pieces in their order. */
  right: string[];
}

const MAX_WORDS_AROUND_GAP = 14;
const normalWords = (text: string) => splitDisplayWords(text).map(normalizeArabicForTyping).filter(Boolean);

function occursIn(words: readonly string[], sought: readonly string[]): boolean {
  return words.some((_, i) => sought.every((w, k) => words[i + k] === w));
}

/** Is another option also right at the same place of the same hadith? Then the title cannot help. */
function hasOtherRightAnswer(hadithText: string, before: string, options: readonly string[], correct: string, after: string): boolean {
  const words = normalWords(hadithText);
  const [left, right] = [normalWords(before).slice(-2), normalWords(after).slice(0, 1)];
  const answer = normalWords(correct).join(' ');
  return options.some((option) => {
    const own = normalWords(option);
    return own.join(' ') !== answer && occursIn(words, [...left, ...own, ...right]);
  });
}

/** About 14 words around the gap, cut only where a hadith may be cut. */
function shortenGap(card: HadithFlashcard): RoomPrompt['gap'] {
  const { before, lead, trail, after } = gapParts(card.fillBlank!);
  const words = [...before, `${lead}${card.fillBlank!.correctAnswer}${trail}`, ...after];
  const at = before.length;
  const half = MAX_WORDS_AROUND_GAP / 2;
  const roomBefore = Math.min(before.length, Math.max(half, MAX_WORDS_AROUND_GAP - after.length));
  const roomAfter = Math.min(after.length, MAX_WORDS_AROUND_GAP - roomBefore);
  const allowed = allowedCuts(words);
  let [start, end] = [at - roomBefore, at + 1 + roomAfter];
  while (start < at && !allowed[start]) start++;
  while (start > 0 && !allowed[start]) start--;
  while (end > at + 1 && !allowed[end]) end--;
  while (end < words.length && !allowed[end]) end++;
  // A hand-written exercise may already be a part of the passage.
  const passage = splitDisplayWords(card.text).join(' ');
  const shown = words.slice(start, end).join(' ');
  return {
    before: words.slice(start, at).join(' '),
    lead,
    trail,
    after: words.slice(at + 1, end).join(' '),
    cutBefore: !passage.startsWith(shown),
    cutAfter: !passage.endsWith(shown),
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** The question of one kind about a passage; null when the passage has none, or when it would be ambiguous. */
export function roomQuestion(card: HadithFlashcard, kind: RoomKind, random: () => number): RoomQuestion | null {
  const hadith = getHadith(card.hadithId);
  if (!hadith) return null;
  const base = { kind, hadithOrder: hadith.order, title: hadith.title, passage: card.id, passageText: card.text };
  const withIds = (texts: readonly string[], rightCount: number) => {
    // `texts` starts with the right answer, or is the right order: the ids are drawn apart from it.
    const ids = shuffled(texts.map((_, i) => String.fromCharCode(97 + i)), random);
    const options = texts.map((text, i) => ({ id: ids[i], text }));
    return { options: [...options].sort((a, b) => (a.id < b.id ? -1 : 1)), right: options.slice(0, rightCount).map((o) => o.id) };
  };
  if (kind === 'next' && card.spotBridge) {
    const { anchorClause, correctAnswer, options } = card.spotBridge;
    const text = threadStart(anchorClause);
    if (hasOtherRightAnswer(hadith.text, text, options, correctAnswer, '')) return null;
    return { ...base, text, ...withIds([correctAnswer, ...options.filter((o) => o !== correctAnswer)], 1) };
  }
  if (kind === 'gap' && card.fillBlank) {
    const { beforeBlank, afterBlank, correctAnswer, options } = card.fillBlank;
    if (hasOtherRightAnswer(hadith.text, beforeBlank, options, correctAnswer, afterBlank)) return null;
    return { ...base, gap: shortenGap(card), ...withIds([correctAnswer, ...options.filter((o) => o !== correctAnswer)], 1) };
  }
  if (kind === 'order' && card.wordOrder) {
    const pieces = card.wordOrder.correctTokens;
    return { ...base, ...withIds(pieces, pieces.length) };
  }
  return null;
}

/** Two pieces with the same words may change places. */
export function isRightChoice(question: Pick<RoomQuestion, 'options' | 'right'>, choice: readonly string[]): boolean {
  const textOf = (id: string) => normalizeArabicForTyping(question.options.find((o) => o.id === id)?.text ?? '');
  return choice.length === question.right.length && choice.every((id, i) => id === question.right[i] || textOf(id) === textOf(question.right[i]));
}

/** Words to read before the scrolls open. */
export function wordsToRead({ text, gap }: RoomPrompt): number {
  return splitDisplayWords(`${text ?? ''} ${gap ? `${gap.before} ${gap.after}` : ''}`).length;
}

/** Kinds already asked about each passage in this room. */
export type UsedPassages = Record<string, RoomKind[]>;

const passagesOf = (hadithIds: readonly string[]) => hadithIds.flatMap((id) => getHadithCards(id));

/**
 * A round: about half «next», a quarter of each other kind, mixed. A passage appears once. Those not
 * used yet in the room come first; when all were used they come back, with other kinds first.
 */
export function makeRound(hadithIds: readonly string[], count: number, used: UsedPassages, seed: string): RoomQuestion[] {
  const random = createSeededRandom(seed);
  const pool = passagesOf(hadithIds)
    .map((card) => ({
      times: used[card.id]?.length ?? 0,
      tie: random(),
      made: ROOM_KINDS.flatMap((kind) => roomQuestion(card, kind, random) ?? []),
      before: used[card.id] ?? [],
    }))
    .filter((p) => p.made.length > 0)
    .sort((a, b) => a.times - b.times || a.tie - b.tie)
    .slice(0, count);

  const next = Math.ceil(pool.length / 2);
  const gap = Math.ceil((pool.length - next) / 2);
  const left: Record<RoomKind, number> = { next, gap, order: pool.length - next - gap };
  const round: RoomQuestion[] = [];
  // The passages with the fewest kinds choose first.
  for (const { made, before } of [...pool].sort((a, b) => a.made.length - b.made.length)) {
    const asked = (kind: RoomKind) => before.filter((k) => k === kind).length;
    const [chosen] = [...made].sort((a, b) => asked(a.kind) - asked(b.kind) || left[b.kind] - left[a.kind]);
    left[chosen.kind]--;
    round.push(chosen);
  }
  return shuffled(round, random);
}
