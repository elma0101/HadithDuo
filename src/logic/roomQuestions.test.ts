import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRandom } from '../content/exerciseGenerator';
import { getHadith, getHadithCards, listHadiths } from '../content/registry';
import { normalizeArabicForTyping, splitDisplayWords } from './arabicText';
import { isRightChoice, makeRound, ROOM_KINDS, roomQuestion, wordsToRead, type RoomQuestion, type UsedPassages } from './roomQuestions';

const normal = (text: string) => splitDisplayWords(text).map(normalizeArabicForTyping).filter(Boolean).join(' ');
const contains = (text: string, part: string) => ` ${text} `.includes(` ${part} `);
const cards = listHadiths().flatMap((h) => getHadithCards(h.id));
const all = cards.flatMap((card) => ROOM_KINDS.flatMap((kind) => roomQuestion(card, kind, createSeededRandom(`${card.id}${kind}`)) ?? []));
const hadithOf = (q: RoomQuestion) => normal(getHadith(cards.find((c) => c.id === q.passage)!.hadithId)!.text);
const three = ['nawawi-1', 'nawawi-2', 'nawawi-3'];

function orders<T>(items: T[]): T[][] {
  return items.length < 2 ? [items] : items.flatMap((x, i) => orders(items.filter((_, k) => k !== i)).map((rest) => [x, ...rest]));
}

test('every question of the 42 hadiths has exactly one right answer when its title is shown', () => {
  assert.equal(listHadiths().length, 42);
  for (const q of all) {
    assert.ok(q.title.length > 0);
    if (q.kind === 'order') continue;
    const sentence = (option: string) => (q.gap ? `${normal(q.gap.before)} ${normal(option)} ${normal(q.gap.after)}` : `${normal(q.text!)} ${normal(option)}`).trim();
    const fitting = q.options.filter((o) => contains(hadithOf(q), sentence(o.text)));
    assert.deepEqual(fitting.map((o) => o.id), q.right, `${q.passage} ${q.kind}`);
    assert.equal(new Set(q.options.map((o) => normal(o.text))).size, 4, `${q.passage} ${q.kind}`);
  }
});

test('pieces: only the order of the passage is right, equal pieces may change places', () => {
  let withEqualPieces = 0;
  for (const q of all.filter((x) => x.kind === 'order')) {
    const textOf = (id: string) => q.options.find((o) => o.id === id)!.text;
    // A hand-written exercise may order a part of the passage only.
    const inOrder = normal(q.right.map(textOf).join(' '));
    assert.ok(contains(normal(q.passageText), inOrder), q.passage);
    const accepted = orders(q.options.map((o) => o.id)).filter((order) => isRightChoice(q, order));
    for (const order of accepted) assert.equal(normal(order.map(textOf).join(' ')), inOrder);
    if (accepted.length > 1) withEqualPieces++;
  }
  assert.equal(withEqualPieces, 3);
});

test('a question where another option is right too is left out', () => {
  const count = (kind: string) => all.filter((q) => q.kind === kind).length;
  assert.equal(count('gap'), cards.filter((c) => c.fillBlank).length - 1);
  assert.equal(count('next'), cards.filter((c) => c.spotBridge).length);
  assert.equal(count('order'), cards.filter((c) => c.wordOrder).length);
});

test('the words around a gap are a slice of the passage, about 14 words', () => {
  for (const q of all.filter((x) => x.gap)) {
    const { before, lead, trail, after, cutBefore, cutAfter } = q.gap!;
    const answer = q.options.find((o) => o.id === q.right[0])!.text;
    const shown = [before, `${lead}${answer}${trail}`, after].filter(Boolean).join(' ');
    const passage = splitDisplayWords(q.passageText).join(' ');
    assert.ok(contains(passage, shown), `${q.passage}: ${shown}`);
    assert.equal(cutBefore, !passage.startsWith(shown));
    assert.equal(cutAfter, !passage.endsWith(shown));
    assert.ok(wordsToRead(q) <= 18, `${q.passage}: ${wordsToRead(q)} words`);
  }
});

test('the ids say nothing about the right answer', () => {
  const firsts = all.filter((q) => q.kind !== 'order').map((q) => q.right[0]);
  for (const id of ['a', 'b', 'c', 'd']) {
    const share = firsts.filter((x) => x === id).length / firsts.length;
    assert.ok(share > 0.15 && share < 0.35, `${id}: ${share}`);
  }
});

test('15 questions with 3 hadiths: a passage once, half «next», a quarter of each other kind', () => {
  for (let i = 0; i < 50; i++) {
    const round = makeRound(three, 15, {}, `seed ${i}`);
    assert.equal(round.length, 15);
    assert.equal(new Set(round.map((q) => q.passage)).size, 15);
    const count = (kind: string) => round.filter((q) => q.kind === kind).length;
    assert.ok(count('next') >= 7 && count('next') <= 8, `next: ${count('next')}`);
    assert.ok(count('gap') >= 3 && count('gap') <= 5, `gap: ${count('gap')}`);
    assert.ok(count('order') >= 3 && count('order') <= 5, `order: ${count('order')}`);
  }
});

test('the next rounds start with unused passages, then bring them back with other kinds', () => {
  const used: UsedPassages = {};
  const play = (n: number, seed: string) => {
    const round = makeRound(three, n, used, seed);
    for (const q of round) (used[q.passage] ??= []).push(q.kind);
    return round;
  };
  const total = three.flatMap((id) => getHadithCards(id)).length; // 16
  play(10, 'one');
  const second = play(10, 'two');
  assert.equal(second.filter((q) => used[q.passage].length === 1).length, total - 10);
  play(10, 'three');
  for (const [passage, kinds] of Object.entries(used)) {
    const possible = ROOM_KINDS.filter((k) => all.some((q) => q.passage === passage && q.kind === k)).length;
    assert.equal(new Set(kinds).size, Math.min(kinds.length, possible), `${passage}: ${kinds}`);
  }
});

test('the same seed gives the same round', () => {
  assert.deepEqual(makeRound(three, 5, {}, 'x'), makeRound(three, 5, {}, 'x'));
});
