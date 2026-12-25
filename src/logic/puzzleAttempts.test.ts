import test from 'node:test';
import assert from 'node:assert/strict';
import { NEW_PUZZLE_ATTEMPT, arrangeTiles, checkChoice, checkOrder, puzzleXp, sameHadithWords } from './puzzleAttempts';
import { computeNextFlashcardState, type FlashcardRating } from './flashcardEngine';
import { evaluateWordOrderPartialCredit } from './lessonEngine';
import { listHadiths } from '../content/registry';
import { resolveHadithCards } from '../content/exerciseGenerator';

interface Tally {
  mistakes: number;
  hints: number;
  xp: number;
  /** Which checks (from 0) the time was measured at. */
  timedAt: number[];
}

/** The session player before the puzzles: one check decided the exercise. */
function choiceBefore(answers: boolean[]): Tally {
  return { mistakes: answers[0] ? 0 : 1, hints: 0, xp: answers[0] ? 4 : 0, timedAt: [0] };
}
function orderBefore(correct: string[], checks: string[][]): Tally {
  const t: Tally = { mistakes: 0, hints: 0, xp: 0, timedAt: [] };
  let nudgeUsed = false;
  for (const [i, placed] of checks.entries()) {
    t.timedAt.push(i);
    const partial = evaluateWordOrderPartialCredit(correct, placed);
    if (partial.isExact) return { ...t, xp: 4 };
    if (!nudgeUsed && partial.lockedIndices.length > 0) {
      t.hints += 1;
      nudgeUsed = true;
      continue;
    }
    return { ...t, mistakes: 1 };
  }
  return t;
}

function choiceNow(answers: boolean[]): Tally {
  const t: Tally = { mistakes: 0, hints: 0, xp: 0, timedAt: [] };
  let attempt = NEW_PUZZLE_ATTEMPT;
  for (const [i, right] of answers.entries()) {
    if (attempt.solved) break;
    const c = checkChoice(attempt, right);
    attempt = c.attempt;
    t.mistakes += c.mistakes;
    t.hints += c.hints;
    if (c.timed) t.timedAt.push(i);
  }
  return { ...t, xp: puzzleXp(attempt) };
}
function orderNow(correct: string[], checks: string[][]): Tally {
  const t: Tally = { mistakes: 0, hints: 0, xp: 0, timedAt: [] };
  let attempt = NEW_PUZZLE_ATTEMPT;
  for (const [i, placed] of checks.entries()) {
    if (attempt.solved) break;
    const c = checkOrder(attempt, correct, placed);
    attempt = c.attempt;
    t.mistakes += c.mistakes;
    t.hints += c.hints;
    if (c.timed) t.timedAt.push(i);
  }
  return { ...t, xp: puzzleXp(attempt) };
}

const permutations = <T>(items: T[]): T[][] =>
  items.length <= 1 ? [items] : items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((p) => [x, ...p]));

test('one answer among four: only the first check counts, however many follow', () => {
  for (const answers of [[true], [false, true], [false, false, true], [false, false, false, true]]) {
    assert.deepEqual(choiceNow(answers), choiceBefore(answers), JSON.stringify(answers));
  }
});

test('ordering: the same hints, mistakes, points and time as before, for every pair of checks', () => {
  const correct = ['أ', 'ب', 'ج', 'د'];
  const all = permutations(correct);
  for (const first of all) for (const second of all) {
    assert.deepEqual(orderNow(correct, [first, second]), orderBefore(correct, [first, second]), `${first} then ${second}`);
  }
});

test('the scheduler gets the same card state for the same first answers', () => {
  const ratings: FlashcardRating[] = ['again', 'hard', 'good', 'easy'];
  const order = ['أ', 'ب', 'ج'];
  for (const a of [[true], [false, true], [false, false, true]]) for (const placed of permutations(order)) for (const rating of ratings) {
    const sum = (x: Tally, y: Tally) => ({ responseTimeMs: 5000, hintsUsed: x.hints + y.hints, mistakesCount: x.mistakes + y.mistakes });
    const next = (t: ReturnType<typeof sum>) => computeNextFlashcardState(undefined, 'nawawi-1-c1', rating, 100, t);
    assert.deepEqual(next(sum(choiceNow(a), orderNow(order, [placed, order]))), next(sum(choiceBefore(a), orderBefore(order, [placed, order]))));
  }
});

test('ordering: after the mistake the exercise is over and gives no points', () => {
  const c = checkOrder(NEW_PUZZLE_ATTEMPT, ['أ', 'ب', 'ج'], ['ب', 'ج', 'أ']);
  assert.equal(c.result, 'settled');
  assert.equal(c.attempt.solved, true);
  assert.equal(puzzleXp(c.attempt), 0);
  assert.equal(puzzleXp(NEW_PUZZLE_ATTEMPT), 0, 'nothing before the exercise is finished');
});

test('cards with the same phrase twice: the two tiles are interchangeable', () => {
  const cards = listHadiths().flatMap((h) => resolveHadithCards(h));
  for (const id of ['nawawi-6-c4', 'nawawi-10-c4', 'nawawi-42-c3']) {
    const tokens = cards.find((c) => c.id === id)!.wordOrder!.correctTokens;
    const tiles = tokens.map((text, i) => ({ uid: `t${i}`, text }));
    for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
      const swapped = [...tiles];
      [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
      const same = sameHadithWords(tokens[i], tokens[j]);
      assert.equal(checkOrder(NEW_PUZZLE_ATTEMPT, tokens, swapped.map((t) => t.text)).result === 'right', same, `${id} ${i}/${j}`);
    }
    // Put right by the app: every tile used once, whatever was placed.
    const arranged = arrangeTiles(tokens, tiles, [...tiles].reverse());
    assert.deepEqual(arranged.map((t) => t.text), tokens);
    assert.equal(new Set(arranged.map((t) => t.uid)).size, tiles.length);
  }
});
