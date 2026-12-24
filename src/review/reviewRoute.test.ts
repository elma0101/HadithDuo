import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReviewRoute, reviewHash } from './reviewRoute';
import { parseAppViewFromHash } from '../logic/viewRouting';

test('review routes: list, one hadith, anything else is not a review route', () => {
  assert.deepEqual(parseReviewRoute('#/review'), { kind: 'list' });
  assert.deepEqual(parseReviewRoute('#/review/'), { kind: 'list' });
  assert.deepEqual(parseReviewRoute('#/review/nawawi-3'), { kind: 'hadith', id: 'nawawi-3' });
  assert.equal(parseReviewRoute('#/review/../etc'), null);
  assert.equal(parseReviewRoute('#/stages'), null);
  assert.equal(parseReviewRoute(''), null);
  assert.equal(reviewHash('nawawi-3'), '#/review/nawawi-3');
  assert.equal(reviewHash(), '#/review');
  // the learner app never treats a review hash as one of its views
  assert.equal(parseAppViewFromHash('#/review'), 'stages');
});
