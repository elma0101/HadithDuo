/**
 * Pure edit operations of the review workflow, shared by the dev content API and the
 * review screen. None of them changes the hadith text except `replaceText`, which is
 * only reachable through the screen's explicit "edit text" mode.
 */
import { normalizeArabicSpacing, splitDisplayWords } from '../logic/arabicText';
import { applyCardBoundaries, boundariesFromCards, cardIdsFor, proposeCardBoundaries } from './cardSplitter';
import type { TextFinding } from './textChecks';
import type { CardContent, HadithContent } from './types';
import { validateHadithDetailed } from './validate';

const EMPTY_EXPLANATIONS: Pick<CardContent, 'topicCue' | 'meaning' | 'comprehension'> = {
  topicCue: '',
  meaning: '',
  comprehension: { question: '', correct: '', distractors: ['', '', ''] },
};

/**
 * Re-cuts the cards of a DRAFT at new boundaries. A card that starts at the same word and
 * keeps the same text keeps its explanations and approval; a card that starts at the same
 * word but changed keeps its explanations, unapproved; new cards start empty. Ids are
 * renumbered `<id>-c1 … -cN`.
 */
export function setCardBoundaries(hadith: HadithContent, boundaries: number[]): HadithContent {
  if (hadith.reviewStatus !== 'draft') throw new Error('reopen the hadith before changing its cards');
  const texts = applyCardBoundaries(hadith.text, boundaries);
  const oldStarts = boundariesFromCards(hadith.cards);
  const ids = cardIdsFor(hadith.id, texts.length);
  const cards = texts.map((text, i): CardContent => {
    const oldIndex = oldStarts.indexOf(boundaries[i]);
    const old = oldIndex >= 0 ? hadith.cards[oldIndex] : undefined;
    if (!old) return { id: ids[i], text, ...structuredClone(EMPTY_EXPLANATIONS), approved: false };
    const { id: _id, text: oldText, overrides, approved, ...rest } = old;
    const unchanged = oldText === text;
    return {
      ...rest,
      id: ids[i],
      text,
      // Hand-written warm-ups are tied to the old card text: keep them only if it's unchanged.
      ...(unchanged && overrides ? { overrides } : {}),
      approved: unchanged ? Boolean(approved) : false,
    };
  });
  return { ...hadith, cards };
}

/** Adds or removes the card boundary in the gap before word `wordIndex` (drafts only). */
export function toggleBoundary(hadith: HadithContent, wordIndex: number): HadithContent {
  const current = boundariesFromCards(hadith.cards);
  if (wordIndex <= 0 || wordIndex >= splitDisplayWords(hadith.text).length) return hadith;
  const next = current.includes(wordIndex)
    ? current.filter((b) => b !== wordIndex)
    : [...current, wordIndex].sort((a, b) => a - b);
  return setCardBoundaries(hadith, next);
}

/**
 * The owner's explicit text edit (draft only). Whitespace is normalized; if the word count
 * is unchanged the boundaries stay, otherwise the cards are re-split by the rules. Every
 * card becomes unapproved.
 */
export function replaceText(hadith: HadithContent, newText: string): HadithContent {
  if (hadith.reviewStatus !== 'draft') throw new Error('reopen the hadith before editing its text');
  const text = normalizeArabicSpacing(newText);
  const sameLength = splitDisplayWords(text).length === splitDisplayWords(hadith.text).length;
  const boundaries = sameLength ? boundariesFromCards(hadith.cards) : proposeCardBoundaries(text);
  const updated = setCardBoundaries({ ...hadith, text }, boundaries);
  return { ...updated, cards: updated.cards.map((c) => ({ ...c, approved: false })) };
}

/** Marks a hadith reviewed: sets the date and removes the approval flags. */
export function markReviewed(hadith: HadithContent, todayIso: string): HadithContent {
  return {
    ...hadith,
    reviewStatus: 'reviewed',
    reviewedAt: todayIso,
    cards: hadith.cards.map(({ approved: _approved, ...card }) => card),
  };
}

/** Back to draft with every card unapproved. */
export function reopenHadith(hadith: HadithContent): HadithContent {
  return {
    ...hadith,
    reviewStatus: 'draft',
    reviewedAt: null,
    cards: hadith.cards.map((card) => ({ ...card, approved: false })),
  };
}

/** True when the cards of `a` and `b` are cut at the same places over the same text. */
export function sameTextAndBoundaries(a: HadithContent, b: HadithContent): boolean {
  return (
    normalizeArabicSpacing(a.text) === normalizeArabicSpacing(b.text) &&
    a.cards.length === b.cards.length &&
    a.cards.every((card, i) => card.text === b.cards[i]?.text)
  );
}

/**
 * Why a draft cannot be marked reviewed yet (empty = it can): unapproved cards, validator
 * errors of the reviewed version (so incomplete fields count), and text-check errors.
 */
export function reviewBlockers(hadith: HadithContent, textFindings: TextFinding[], todayIso: string): string[] {
  const reasons: string[] = [];
  const unapproved = hadith.cards.filter((c) => c.approved !== true).map((c) => c.id);
  if (unapproved.length > 0) reasons.push(`cards not approved: ${unapproved.join(', ')}`);
  reasons.push(...validateHadithDetailed(markReviewed(hadith, todayIso)).errors);
  reasons.push(...textFindings.filter((f) => f.severity === 'error').map((f) => `text error @${f.start}: ${f.message}`));
  return reasons;
}

/**
 * Word ranges of `text` (as split by `splitDisplayWords`) with their character offsets,
 * used to highlight text-check findings in place.
 */
export function wordSpans(text: string): { word: string; start: number; end: number }[] {
  const spans: { word: string; start: number; end: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) spans.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return spans;
}

/** For each word, the most severe finding touching it (or null). */
export function findingsByWord(text: string, findings: TextFinding[]): ('error' | 'warning' | null)[] {
  return wordSpans(text).map(({ start, end }) => {
    const touching = findings.filter((f) => f.end > start && f.start < end && f.end > f.start);
    if (touching.some((f) => f.severity === 'error')) return 'error';
    return touching.length > 0 ? 'warning' : null;
  });
}
