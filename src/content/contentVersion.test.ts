import assert from 'node:assert/strict';
import test from 'node:test';
import { contentVersionOf, getContentVersion } from './contentVersion';
import { listHadiths } from './registry';

test('the content version is short, stable, and changes with a card or a text', () => {
  const published = listHadiths();
  assert.match(getContentVersion(), /^[0-9a-f]{8}$/);
  assert.equal(contentVersionOf(published), getContentVersion());
  assert.notEqual(contentVersionOf(published.slice(1)), getContentVersion(), 'a hadith is missing');
  const [first, ...rest] = published;
  assert.notEqual(contentVersionOf([{ ...first, cards: first.cards.slice(1) }, ...rest]), getContentVersion(), 'a card is missing');
  assert.notEqual(contentVersionOf([{ ...first, text: `${first.text} ` }, ...rest]), getContentVersion(), 'a text changed');
});
