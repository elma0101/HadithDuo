import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PIECE_WORDS, closingStart, isCutAllowed, openingEnd } from './phraseBoundaries';
import { listHadiths } from './registry';
import { resolveCard, resolveChainBossLinks } from './exerciseGenerator';
import { evaluateWordOrderPartialCredit } from '../logic/lessonEngine';
import { normalizeArabicForTyping, normalizeArabicSpacing, splitDisplayWords } from '../logic/arabicText';

/** Written out here on purpose, so the rules are not checked against themselves. */
const NEVER_LAST = new Set(['لا', 'ولا', 'فلا', 'لم', 'فلم', 'لن', 'ولن', 'ما', 'في', 'من', 'علي', 'الي', 'عن', 'ان', 'وان', 'يا', 'صلي', 'رضي', 'ابي', 'بن', 'عبد']);
const NEVER_INSIDE = [
  'صلي الله عليه وسلم',
  'رضي الله عنه',
  'رضي الله عنها',
  'رضي الله عنهما',
  'رسول الله',
  'لا اله الا الله',
].map((p) => p.split(' '));

const norms = (text: string) => splitDisplayWords(text).map((w) => normalizeArabicForTyping(w));
const pauses = (text: string) => /[،,:؛;.!؟?»]$/.test(text);

/** The two sides of a cut, as normalized words: does it fall inside a phrase that stays whole? */
function cutsPhrase(before: string[], after: string[]): boolean {
  return NEVER_INSIDE.some((p) =>
    p.some((_, k) => k > 0 && p.slice(0, k).every((w, i) => before[before.length - k + i] === w) && p.slice(k).every((w, i) => after[i] === w))
  );
}

const CARDS = listHadiths().flatMap((h) =>
  h.cards.map((card, i) => ({ h, card, next: h.cards[i + 1], made: resolveCard({ ...card, overrides: undefined }, h) }))
);

test('every visible card is checked', () => {
  assert.equal(listHadiths().length, 42);
  assert.ok(CARDS.length >= 161);
});

test('joining: whole phrases on both sides, and the answer is still what follows', () => {
  for (const { h, card, next, made } of CARDS) {
    const sb = made.spotBridge;
    assert.equal(Boolean(sb), Boolean(next), card.id);
    if (!sb) continue;
    const text = norms(card.text);
    const tail = norms(sb.anchorClause.replace(/^\.\.\. /, ''));
    assert.deepEqual(text.slice(-tail.length), tail, `${card.id}: the first half is the end of the card`);
    assert.ok(!cutsPhrase(text.slice(0, -tail.length), tail), `${card.id}: «${sb.anchorClause}»`);
    if (tail.length < text.length) assert.ok(!NEVER_LAST.has(text[text.length - tail.length - 1]) || pauses(splitDisplayWords(card.text)[text.length - tail.length - 1]), `${card.id}: «${sb.anchorClause}»`);

    const follow = norms(next.text);
    const answer = norms(sb.correctAnswer);
    assert.deepEqual(follow.slice(0, answer.length), answer, `${card.id}: the answer follows in the hadith`);
    assert.equal(new Set(sb.options.map((o) => normalizeArabicForTyping(o))).size, 4, card.id);
    for (const option of sb.options) {
      const words = norms(option);
      assert.ok(words.length <= MAX_PIECE_WORDS, `${card.id}: «${option}» is long`);
      // Each option is the opening of a card of this hadith, or one of the fixed phrases.
      const source = option === sb.correctAnswer ? next : h.cards.find((c) => words.every((w, i) => norms(c.text)[i] === w));
      const rest = source ? norms(source.text).slice(words.length) : [];
      assert.ok(!cutsPhrase(words, rest), `${card.id}: «${option}»`);
      const cutWord = source ? splitDisplayWords(source.text)[words.length - 1] : '';
      if (rest.length) assert.ok(!NEVER_LAST.has(words.at(-1)!) || pauses(cutWord), `${card.id}: «${option}»`);
      // No wrong option may also be true (the beginning of the right one, or the reverse).
      if (option !== sb.correctAnswer) assert.ok(!words.every((w, i) => follow[i] === w), `${card.id}: «${option}» is also right`);
    }
  }
});

test('ordering: every card keeps its exercise; tiles rebuild the card and hold whole phrases', () => {
  for (const { card, made } of CARDS) {
    const wo = made.wordOrder;
    assert.ok(wo, `${card.id} has an ordering step`);
    const tiles = wo.correctTokens;
    assert.ok(tiles.length >= 3 && tiles.length <= 6, `${card.id}: ${tiles.length} tiles`);
    assert.equal(normalizeArabicSpacing(tiles.join(' ')), normalizeArabicSpacing(card.text), card.id);
    tiles.slice(0, -1).forEach((tile, i) => {
      assert.ok(!cutsPhrase(norms(tile), norms(tiles.slice(i + 1).join(' '))), `${card.id}: «${tile} | ${tiles[i + 1]}»`);
      assert.ok(!NEVER_LAST.has(norms(tile).at(-1)!) || pauses(tile), `${card.id}: «${tile}»`);
    });
    // Two tiles that read the same must be interchangeable for the check («قَالَ:» and «قَالَ» are not).
    tiles.forEach((a, i) =>
      tiles.slice(i + 1).forEach((b) => {
        if (normalizeArabicForTyping(a) !== normalizeArabicForTyping(b)) return;
        assert.ok(evaluateWordOrderPartialCredit([a], [b]).isExact, `${card.id}: «${a}» and «${b}»`);
      })
    );
  }
});

test('gap: the hidden word is never part of a phrase that stays whole', () => {
  for (const { card, made } of CARDS) {
    const fb = made.fillBlank;
    assert.ok(fb, `${card.id} has a gap step`);
    const before = norms(fb.beforeBlank);
    const answer = normalizeArabicForTyping(fb.correctAnswer);
    const after = norms(fb.afterBlank).filter(Boolean);
    assert.ok(!cutsPhrase(before.filter(Boolean), [answer, ...after]) && !cutsPhrase([...before.filter(Boolean), answer], after), `${card.id}: «${fb.correctAnswer}»`);
    assert.ok(!NEVER_LAST.has(answer), `${card.id}: «${fb.correctAnswer}»`);
  }
});

test('Chain Boss: each generated opening ends on a whole phrase', () => {
  for (const h of listHadiths()) {
    for (const link of resolveChainBossLinks({ ...h, chainBossOverride: null })) {
      const opening = norms(link.anchorOpening.replace(/\.\.\.$/, ''));
      const text = norms(link.text);
      assert.deepEqual(text.slice(0, opening.length), opening, link.anchorOpening);
      assert.ok(!cutsPhrase(opening, text.slice(opening.length)), `${h.id}: «${link.anchorOpening}»`);
      if (opening.length < text.length) assert.ok(!NEVER_LAST.has(opening.at(-1)!), `${h.id}: «${link.anchorOpening}»`);
    }
  }
});

test('boundaries: a pause frees a word, and a piece that would be too long is shortened', () => {
  const card = (id: string) => splitDisplayWords(listHadiths().flatMap((h) => h.cards).find((c) => c.id === id)!.text);
  // «قَالَ:» may end a piece, «قَالَ رَسُولُ» may not be cut.
  const c = card('nawawi-26-c1');
  const said = c.findIndex((w) => normalizeArabicForTyping(w) === 'قال');
  assert.equal(isCutAllowed(c, said + 1), true);
  assert.equal(isCutAllowed(c, said + 2), false);
  // «سَمِعْت رَسُولَ اللَّهِ صلى» grows to the end of the salutation.
  assert.equal(openingEnd(card('nawawi-9-c2'), 4), 7);
  // «عَنْ أَمِيرِ الْمُؤْمِنِينَ أَبِي»: every piece stays within the limit.
  for (const { card: k } of CARDS) {
    const words = splitDisplayWords(k.text);
    assert.ok(openingEnd(words, 4) <= MAX_PIECE_WORDS, k.id);
    assert.ok(words.length - closingStart(words, 4) <= MAX_PIECE_WORDS, k.id);
  }
});
