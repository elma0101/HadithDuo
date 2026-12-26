import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CIRCLE_ADJECTIVES, CIRCLE_EMBLEMS, CIRCLE_NOUNS, circleNameText, freeCircleName, readCircleProfile } from './circleNames';

test('the lists have no double, and nothing outside plain Arabic words', () => {
  for (const list of [CIRCLE_NOUNS, CIRCLE_ADJECTIVES]) {
    assert.equal(new Set<string>(list).size, list.length);
    for (const word of list) assert.match(word, /^[\u0621-\u064a\u0651]+$/, word);
    // One gender: a feminine word would break the agreement.
    for (const word of list) assert.doesNotMatch(word, /[ةى]$/, word);
  }
  assert.equal(circleNameText({ noun: 1, adjective: 1 }), 'نجم ساطع');
});

test('the 12 emblems have their picture', () => {
  assert.equal(CIRCLE_EMBLEMS.length, 12);
  for (const id of CIRCLE_EMBLEMS) assert.ok(existsSync(new URL(`../../public/circle/em-${id}.png`, import.meta.url)), id);
});

test('a taken name gets another adjective, then another noun', () => {
  const wanted = { noun: 2, adjective: CIRCLE_ADJECTIVES.length - 1 };
  assert.deepEqual(freeCircleName(wanted, []), wanted);
  assert.deepEqual(freeCircleName(wanted, [wanted]), { noun: 2, adjective: 0 });
  const all = CIRCLE_ADJECTIVES.map((_, adjective) => ({ noun: 2, adjective }));
  assert.equal(freeCircleName(wanted, all).noun, 3);
});

test('only indices of the lists are read, never a text', () => {
  assert.deepEqual(readCircleProfile({ noun: 0, adjective: 0, emblem: 11, name: 'x' }), { noun: 0, adjective: 0, emblem: 11 });
  for (const bad of [null, {}, { noun: -1, adjective: 0, emblem: 0 }, { noun: 0.5, adjective: 0, emblem: 0 }, { noun: 0, adjective: 'ساطع', emblem: 0 }, { noun: 0, adjective: 0, emblem: 12 }]) {
    assert.equal(readCircleProfile(bad), null);
  }
});
