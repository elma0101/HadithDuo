import assert from 'node:assert/strict';
import test from 'node:test';
import type { FlashcardProgress } from './flashcardEngine.ts';
import { applyWholeReview, MAX_INTERVAL_DAYS, scheduleReview } from './spacing.ts';

const at = (intervalDays: number, lastRatedDay: number, over: Partial<FlashcardProgress> = {}): FlashcardProgress => ({
  cardId: 'c', tier: 3, stabilityDays: intervalDays, intervalDays, dueDay: lastRatedDay + intervalDays,
  reps: 3, lapses: 0, lastRatedDay, easeFactor: 2.2, ...over,
});

test('practising again on the same day changes nothing (it used to reach 37 days)', () => {
  let s = scheduleReview(undefined, 'c', 'good', 1);
  const first = s;
  for (let i = 0; i < 5; i++) s = scheduleReview(s, 'c', 'easy', 1);
  assert.deepEqual(s, first);
});
test('forgotten and then recalled on the same day: back tomorrow, even with «متقنة»', () => {
  const missed = scheduleReview(at(16, 1), 'c', 'again', 17);
  assert.equal(scheduleReview(missed, 'c', 'easy', 17).dueDay, 18);
});
test('forgetting on the same day as a success is still a slip', () => {
  const s = scheduleReview(undefined, 'c', 'good', 1);
  assert.equal(scheduleReview(s, 'c', 'again', 1).dueDay, 1);
});
test('an early review keeps the gap and never multiplies it', () => {
  const s = scheduleReview(at(30, 10), 'c', 'good', 12);
  assert.ok(s.intervalDays >= 30 * 0.88 && s.intervalDays <= 30 * 1.12);
});
test('a late review that succeeds counts for more', () => {
  assert.ok(scheduleReview(at(10, 0), 'c', 'good', 30).intervalDays > scheduleReview(at(10, 0), 'c', 'good', 10).intervalDays);
});
test('no gap is longer than the maximum', () => {
  let s = scheduleReview(undefined, 'c', 'good', 1);
  for (let i = 0; i < 15; i++) s = scheduleReview(s, 'c', 'easy', s.dueDay);
  assert.ok(s.intervalDays <= MAX_INTERVAL_DAYS && s.intervalDays > 70);
});
test('passages learned together drift apart, and the same input gives the same day', () => {
  const next = (id: string) => scheduleReview(at(30, 0), id, 'good', 30).dueDay;
  assert.ok(new Set(['a', 'b', 'c', 'd', 'e', 'f'].map(next)).size > 1);
  assert.equal(next('a'), next('a'));
});
test('a whole hadith that held moves on with all its passages', () => {
  const r = applyWholeReview({ hadithId: 'h', whole: undefined, passages: { a: at(7, 0), b: at(9, 0) }, slipped: [], rating: 'good', today: 8 });
  assert.ok(r.whole.intervalDays >= 14);
  assert.equal(r.passages.a.dueDay, r.whole.dueDay);
  assert.equal(r.passages.b.dueDay, r.whole.dueDay);
});
test('only the passage that slipped is learned again', () => {
  const r = applyWholeReview({ hadithId: 'h', whole: at(20, 0), passages: { a: at(20, 0), b: at(20, 0) }, slipped: ['b'], rating: 'good', today: 20 });
  assert.equal(r.passages.b.dueDay, 20);
  assert.equal(r.passages.b.tier, 2);
  assert.equal(r.passages.a.intervalDays, 20);
});
