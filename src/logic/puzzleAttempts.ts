/**
 * What counts in a puzzle (pure). The learner may try again until he is right, but only the
 * first check of an exercise counts: it gives the scheduler the same mistakes, hints and time
 * as before the puzzles, whatever he tries afterwards.
 *
 * Ordering: a first check with some phrases in place is a hint, and the next wrong check is
 * the mistake. After that mistake the phrases go to their places by themselves.
 */
import { evaluateWordOrderPartialCredit } from './lessonEngine';
import { normalizeArabicForTyping } from './arabicText';

export const PUZZLE_XP = 4;

export interface PuzzleAttempt {
  /** The ordering hint was used. */
  hinted: boolean;
  /** The one mistake of this exercise. */
  mistaken: boolean;
  /** The exercise is over (right, or put right after the ordering mistake). */
  solved: boolean;
}

export const NEW_PUZZLE_ATTEMPT: PuzzleAttempt = { hinted: false, mistaken: false, solved: false };

export interface PuzzleCheck {
  attempt: PuzzleAttempt;
  /** `right`: solved. `wrong`: try again. `hint`: some phrases stay. `settled`: wrong, and the app puts it right. */
  result: 'right' | 'wrong' | 'hint' | 'settled';
  /** To add to the card's telemetry. */
  mistakes: 0 | 1;
  hints: 0 | 1;
  /** Is the time up to this check part of the measurement? */
  timed: boolean;
  /** Ordering: positions that already hold the right phrase. */
  inPlace: number[];
}

/** Meaning, gap and joining: one answer among four. */
export function checkChoice(attempt: PuzzleAttempt, isRight: boolean): PuzzleCheck {
  const first = !attempt.mistaken && !attempt.solved;
  return {
    attempt: { ...attempt, mistaken: attempt.mistaken || !isRight, solved: attempt.solved || isRight },
    result: isRight ? 'right' : 'wrong',
    mistakes: first && !isRight ? 1 : 0,
    hints: 0,
    timed: first,
    inPlace: [],
  };
}

/** Ordering: compares the phrases' text, so two equal phrases are interchangeable. */
export function checkOrder(attempt: PuzzleAttempt, correct: string[], placed: (string | null)[]): PuzzleCheck {
  const { isExact, lockedIndices } = evaluateWordOrderPartialCredit(correct, placed);
  const base = { timed: !attempt.mistaken && !attempt.solved, inPlace: lockedIndices };
  if (isExact) return { ...base, attempt: { ...attempt, solved: true }, result: 'right', mistakes: 0, hints: 0 };
  if (!attempt.hinted && !attempt.mistaken && lockedIndices.length > 0) {
    return { ...base, attempt: { ...attempt, hinted: true }, result: 'hint', mistakes: 0, hints: 1 };
  }
  return {
    ...base,
    attempt: { ...attempt, mistaken: true, solved: true },
    result: 'settled',
    mistakes: attempt.mistaken ? 0 : 1,
    hints: 0,
  };
}

/** The points of a finished exercise: only when its first answer was right. */
export function puzzleXp(attempt: PuzzleAttempt): number {
  return attempt.solved && !attempt.mistaken ? PUZZLE_XP : 0;
}

/** Hadith words are compared without vowel marks or punctuation. */
export function sameHadithWords(a: string, b: string): boolean {
  return normalizeArabicForTyping(a) === normalizeArabicForTyping(b);
}

/**
 * Which tile goes to each position, by text: a tile that is already right stays, and equal
 * phrases take any of their positions.
 */
export function arrangeTiles<T extends { uid: string; text: string }>(
  correct: string[],
  tiles: readonly T[],
  placed: readonly (T | null)[]
): T[] {
  const matches = (text: string, tile: T | null) => evaluateWordOrderPartialCredit([text], [tile?.text ?? null]).isExact;
  const result: (T | null)[] = correct.map((text, i) => (matches(text, placed[i] ?? null) ? placed[i]! : null));
  const free = tiles.filter((t) => !result.some((r) => r?.uid === t.uid));
  return correct.map((text, i) => {
    if (result[i]) return result[i]!;
    const k = free.findIndex((t) => matches(text, t));
    return free.splice(Math.max(0, k), 1)[0];
  });
}
