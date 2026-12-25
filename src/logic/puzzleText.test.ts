import test from 'node:test';
import assert from 'node:assert/strict';
import { gapParts, threadStart } from './puzzleText';
import { listHadiths } from '../content/registry';
import { resolveHadithCards } from '../content/exerciseGenerator';

const cards = listHadiths().flatMap((h) => resolveHadithCards(h));
const solid = (text: string) => text.replace(/\s+/g, '');

test('gap: the page shows exactly the words of the exercise, in order, for every card', () => {
  for (const { id, fillBlank: f } of cards) {
    if (!f) continue;
    const { before, lead, trail, after } = gapParts(f);
    assert.equal(solid([...before, lead, f.correctAnswer, trail, ...after].join('')), solid(f.beforeBlank + f.correctAnswer + f.afterBlank), id);
    assert.ok(!/[\u0621-\u064a]/.test(lead + trail), `${id}: only marks touch the gap`);
  }
});

test('string of lights: only the dots of the cut are removed, no word', () => {
  assert.equal(threadStart('...وَأَنَّ'), 'وَأَنَّ');
  for (const { id, spotBridge } of cards) {
    if (!spotBridge) continue;
    const letters = (t: string) => t.replace(/[.…\s]/g, '');
    assert.equal(letters(threadStart(spotBridge.anchorClause)), letters(spotBridge.anchorClause), id);
  }
});
