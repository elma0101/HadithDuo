import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeededRandom,
  generateChainBossLinks,
  generateFillBlank,
  getBlankableWordIndices,
  NEVER_BLANK_PARTICLES,
  resolveChainBossLinks,
  resolveHadithCards,
  splitIntoWordGroups,
} from './exerciseGenerator';
import { getHadith, JIBRIL_HADITH_ID } from './registry';
import type { CardContent, HadithContent, HadithFlashcard } from './types';
import {
  markOptionalHonorifics,
  normalizeArabicForTyping,
  normalizeArabicSpacing,
  normalizeArabicText,
  splitDisplayWords,
} from '../logic/arabicText';
import { evaluateWordOrderPartialCredit } from '../logic/lessonEngine';

// Fixtures reuse Jibril's real, reviewed text (never invented text) with the authored
// warm-ups removed, so every exercise below is generated.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function generatedJibril(id = 'nawawi-3'): HadithContent {
  const source = clone(getHadith(JIBRIL_HADITH_ID)!);
  return {
    ...source,
    id,
    order: Number(id.split('-')[1]),
    chainBossOverride: null,
    cards: source.cards.map((card, i) => ({
      ...card,
      id: `${id}-c${i + 1}`,
      overrides: undefined,
    })),
  };
}

/** A hadith made of consecutive slices of Jibril's text (word ranges, end exclusive). */
function slicedHadith(id: string, ranges: [number, number][]): HadithContent {
  const words = splitDisplayWords(getHadith(JIBRIL_HADITH_ID)!.text);
  const base = generatedJibril(id);
  const cards: CardContent[] = ranges.map(([a, b], i) => ({
    ...base.cards[0],
    id: `${id}-c${i + 1}`,
    text: words.slice(a, b).join(' '),
    topicCue: `مقطع ${i + 1}`,
  }));
  return { ...base, text: cards.map((c) => c.text).join(' '), cards };
}

/** The player's answer check for single-choice warm-ups. */
const playerAccepts = (selected: string, correct: string) =>
  normalizeArabicForTyping(selected) === normalizeArabicForTyping(correct);

// ---------------------------------------------------------------------------
// Determinism & stability
// ---------------------------------------------------------------------------

test('seeded random: same seed, same sequence; different seed, different sequence', () => {
  const a = createSeededRandom('nawawi-3-c1');
  const b = createSeededRandom('nawawi-3-c1');
  const c = createSeededRandom('nawawi-3-c2');
  const seqA = [a(), a(), a()];
  assert.deepEqual(seqA, [b(), b(), b()]);
  assert.notDeepEqual(seqA, [c(), c(), c()]);
});

test('determinism: the same hadith always produces the same exercises', () => {
  assert.deepEqual(resolveHadithCards(generatedJibril()), resolveHadithCards(generatedJibril()));
  assert.deepEqual(resolveChainBossLinks(generatedJibril()), resolveChainBossLinks(generatedJibril()));
});

test('stability: adding another hadith changes nothing in an existing one', () => {
  const before = resolveHadithCards(generatedJibril('nawawi-3'));
  // A "new hadith" sharing many words with the first one.
  const other = slicedHadith('nawawi-4', [[0, 20], [20, 40], [40, 60]]);
  resolveHadithCards(other);
  resolveChainBossLinks(other);
  assert.deepEqual(resolveHadithCards(generatedJibril('nawawi-3')), before);
});

test('authored overrides always win over generated items', () => {
  const hadith = generatedJibril();
  const authored = clone(getHadith(JIBRIL_HADITH_ID)!.cards[0].overrides!.fillBlank!);
  hadith.cards[0].overrides = { fillBlank: authored };
  const [first] = resolveHadithCards(hadith);
  assert.deepEqual(first.fillBlank, authored);
  assert.notDeepEqual(first.wordOrder, undefined, 'other steps are still generated');
});

// ---------------------------------------------------------------------------
// Fill blank
// ---------------------------------------------------------------------------

const cards = resolveHadithCards(generatedJibril());

test('fill blank: never blanks an honorific or a particle', () => {
  for (const card of cards) {
    assert.ok(card.fillBlank, `${card.id} has a fill-blank step`);
    const words = splitDisplayWords(card.text);
    const norms = words.map((w) => normalizeArabicForTyping(w));
    const honorific = markOptionalHonorifics(norms);
    const answer = normalizeArabicForTyping(card.fillBlank.correctAnswer);
    assert.ok(!NEVER_BLANK_PARTICLES.has(answer), `${card.id} blanked particle «${answer}»`);
    const index = splitDisplayWords(card.fillBlank.beforeBlank).filter((w) => normalizeArabicForTyping(w)).length;
    assert.equal(norms[index], answer, `${card.id} blank position`);
    assert.equal(honorific[index], false, `${card.id} blanked an honorific word`);
  }
});

test('fill blank: honorific-only and particle-only cards get no fill-blank step', () => {
  const words = splitDisplayWords(getHadith(JIBRIL_HADITH_ID)!.text);
  // «صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ» is words 13..16 of card 1 (honorific only).
  assert.deepEqual(getBlankableWordIndices(words.slice(13, 17).join(' ')), []);
  const hadith = slicedHadith('nawawi-5', [[0, 13], [13, 17], [17, 30]]);
  assert.equal(generateFillBlank(hadith.cards[1], hadith), undefined);
});

test('fill blank: the sentence is rebuilt exactly and the player accepts only the right option', () => {
  for (const card of cards) {
    const fb = card.fillBlank!;
    assert.equal(
      normalizeArabicText(`${fb.beforeBlank} ${fb.correctAnswer} ${fb.afterBlank}`),
      normalizeArabicText(card.text),
      card.id
    );
    assert.equal(fb.options.length, 4);
    assert.equal(new Set(fb.options.map((o) => normalizeArabicForTyping(o))).size, 4, `${card.id} distinct options`);
    assert.equal(fb.options.filter((o) => playerAccepts(o, fb.correctAnswer)).length, 1, card.id);
  }
});

test('fill blank: distractors are real words of similar length', () => {
  for (const card of cards) {
    const fb = card.fillBlank!;
    const target = normalizeArabicForTyping(fb.correctAnswer).length;
    for (const option of fb.options.slice(1)) {
      assert.equal(splitDisplayWords(option).length, 1, `${card.id} «${option}» is one word`);
      assert.ok(Math.abs(normalizeArabicForTyping(option).length - target) <= 4, `${card.id} «${option}» length`);
    }
  }
});

// ---------------------------------------------------------------------------
// Word order
// ---------------------------------------------------------------------------

test('word order: 4–6 groups that rebuild the card, accepted by the player in order only', () => {
  for (const card of cards) {
    const wo = card.wordOrder!;
    assert.ok(wo.correctTokens.length >= 4 && wo.correctTokens.length <= 6, `${card.id}: ${wo.correctTokens.length} groups`);
    assert.equal(normalizeArabicSpacing(wo.correctTokens.join(' ')), normalizeArabicSpacing(card.text));
    assert.equal(evaluateWordOrderPartialCredit(wo.correctTokens, wo.correctTokens).isExact, true);
    assert.equal(evaluateWordOrderPartialCredit(wo.correctTokens, [...wo.correctTokens].reverse()).isExact, false);
    assert.ok(wo.stepDownCloze.options.includes(wo.stepDownCloze.correctAnswer));
    assert.notEqual(
      normalizeArabicForTyping(wo.stepDownCloze.options[0]),
      normalizeArabicForTyping(wo.stepDownCloze.options[1])
    );
  }
});

test('word order: honorific phrases are never split across groups', () => {
  for (const card of cards) {
    for (const group of card.wordOrder!.correctTokens) {
      const norm = normalizeArabicForTyping(group);
      if (norm.startsWith('الله عليه') || norm.startsWith('عليه وسلم') || norm.startsWith('وسلم')) {
        assert.fail(`${card.id}: honorific split at «${group}»`);
      }
    }
  }
});

test('word order: a short card may have 3 groups, with the salutation apart', () => {
  const short = getHadith('nawawi-12')!.cards[0];
  const groups = splitIntoWordGroups(short.text);
  assert.equal(groups.length, 3);
  assert.equal(normalizeArabicForTyping(groups[1]), 'رضي الله عنه');
});

test('word order: cards under 4 words get no word-order step', () => {
  // «قَالَ: صَدَقْتَ.» (2 words) taken from Jibril's text
  const words = splitDisplayWords(getHadith(JIBRIL_HADITH_ID)!.text);
  const start = words.findIndex((w) => w.startsWith('صَدَقْتَ')) - 1;
  assert.deepEqual(splitIntoWordGroups(words.slice(start, start + 2).join(' ')), []);
  assert.deepEqual(splitIntoWordGroups(words.slice(0, 3).join(' ')), []);
});

// ---------------------------------------------------------------------------
// Spot bridge
// ---------------------------------------------------------------------------

test('spot bridge: the answer is the opening of the next card; the last card has none', () => {
  cards.forEach((card: HadithFlashcard, i) => {
    const next = cards[i + 1];
    if (!next) {
      assert.equal(card.spotBridge, undefined, 'last card has no spot-bridge step');
      return;
    }
    const sb = card.spotBridge!;
    assert.ok(normalizeArabicText(next.text).startsWith(normalizeArabicText(sb.correctAnswer)), card.id);
    const words = splitDisplayWords(sb.correctAnswer).length;
    assert.ok(words >= 3 && words <= 9, `${card.id} opening has ${words} words`);
    assert.equal(sb.options.filter((o) => playerAccepts(o, sb.correctAnswer)).length, 1, card.id);
    assert.equal(new Set(sb.options.map((o) => normalizeArabicForTyping(o))).size, 4);
  });
});

test('spot bridge: a single-card hadith has none; a 2-card hadith falls back to fixed phrases', () => {
  const single = slicedHadith('nawawi-6', [[0, 19]]);
  assert.equal(resolveHadithCards(single)[0].spotBridge, undefined);
  const pair = slicedHadith('nawawi-7', [[0, 19], [19, 38]]);
  const sb = resolveHadithCards(pair)[0].spotBridge!;
  assert.equal(sb.options.length, 4);
  assert.equal(new Set(sb.options.map((o) => normalizeArabicForTyping(o))).size, 4);
});

// ---------------------------------------------------------------------------
// Chain Boss links
// ---------------------------------------------------------------------------

test('chain links: one per card, every card once and in order', () => {
  const hadith = generatedJibril();
  const links = generateChainBossLinks(hadith);
  assert.equal(links.length, hadith.cards.length); // every Jibril card has ≥ 6 words
  assert.deepEqual(links.flatMap((l) => l.cardIds), hadith.cards.map((c) => c.id));
  const resolved = resolveChainBossLinks(hadith);
  assert.equal(normalizeArabicSpacing(resolved.map((l) => l.text).join(' ')), normalizeArabicSpacing(hadith.text));
  assert.ok(resolved.every((l) => l.anchorOpening.endsWith('...')));
});

test('chain links: cards under 6 words merge with a neighbour', () => {
  // sizes 10, 2, 10, 3 → [10], [2+10], [3] → [10], [12+3]: fewer than 3 links → no Chain Boss
  const merged = slicedHadith('nawawi-8', [[0, 10], [10, 12], [12, 22], [22, 25]]);
  assert.deepEqual(generateChainBossLinks(merged), []);
  // sizes 8, 2, 8, 8 → [8], [2+8], [8] (a short card merges with the next one)
  const three = slicedHadith('nawawi-9', [[0, 8], [8, 10], [10, 18], [18, 26]]);
  const links = generateChainBossLinks(three);
  assert.deepEqual(links.map((l) => l.cardIds.length), [1, 2, 1]);
  // last card short → merges backwards
  const tail = slicedHadith('nawawi-10', [[0, 8], [8, 16], [16, 24], [24, 26]]);
  assert.deepEqual(generateChainBossLinks(tail).map((l) => l.cardIds.length), [1, 1, 2]);
});

test('chain links: hadiths with fewer than 3 links have no Chain Boss; an override replaces generation', () => {
  assert.deepEqual(generateChainBossLinks(slicedHadith('nawawi-11', [[0, 19], [19, 38]])), []);
  const jibril = getHadith(JIBRIL_HADITH_ID)!;
  assert.equal(resolveChainBossLinks(jibril).length, jibril.chainBossOverride!.length);
});
