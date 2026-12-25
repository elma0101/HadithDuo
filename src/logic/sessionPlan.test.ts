import assert from 'node:assert/strict';
import test from 'node:test';
import { getHadithCards, listHadiths } from '../content/registry.ts';
import { splitDisplayWords } from './arabicText.ts';
import { planSession, RECALL_GAP, REVIEW_LIMIT, type PlanHadith, type PlanState } from './sessionPlan.ts';

const TODAY = 100;
const real = listHadiths().map((h) => ({
  id: h.id,
  cards: getHadithCards(h.id).map((c) => ({ id: c.id, hadithId: h.id, order: c.order, words: splitDisplayWords(c.text).length })),
}));
/** The first `n` hadiths; `state` gives each passage its schedule. */
const make = (n: number, state: (h: number, p: number) => PlanState | undefined, learned = true): PlanHadith[] =>
  real.slice(0, n).map((h, i) => ({ id: h.id, learned, passages: h.cards.map((c, j) => ({ ...c, state: state(i, j) })) }));
const due = (interval: number, late = 0): PlanState => ({ intervalDays: interval, lastRatedDay: TODAY - interval - late, dueDay: TODAY - late });
const plan = (hadiths: PlanHadith[], current: string | null = null, dailyNew = 5) =>
  planSession({ hadiths, currentHadithId: current, today: TODAY, dailyNew, newLeftToday: dailyNew });

test('reviews of several hadiths never follow each other within one hadith', () => {
  const { items } = plan(make(6, () => due(3)));
  assert.ok(new Set(items.map((x) => x.hadithId)).size >= 4);
  items.forEach((x, i) => i && assert.notEqual(x.hadithId, items[i - 1].hadithId, `${i}`));
});
test('from three hadiths on, a quiet day still mixes three of them', () => {
  const list = make(4, (h) => (h === 0 ? due(3) : { intervalDays: 20, lastRatedDay: TODAY - 5 - h, dueDay: TODAY + 15 - h }), false);
  const { items } = plan(list);
  assert.ok(new Set(items.map((x) => x.hadithId)).size >= 3);
  assert.ok(items.some((x) => x.early));
});
test('nothing is pulled early when nothing is due and nothing is new', () => {
  assert.equal(plan(make(5, () => ({ intervalDays: 20, lastRatedDay: TODAY - 5, dueDay: TODAY + 15 }))).items.length, 0);
});
test('after a long absence the day stays within its limit, with no new passages', () => {
  const list = make(20, () => due(3, 12));
  const next: PlanHadith = { id: real[20].id, learned: false, passages: real[20].cards };
  const p = plan([...list, next], next.id);
  const units = p.items.reduce((n, x) => n + Math.max(1, Math.round(real.flatMap((h) => h.cards).find((c) => c.id === x.id)!.words / 17)), 0);
  assert.ok(units <= REVIEW_LIMIT[5]);
  assert.ok(p.waiting > 0 && p.newHeldBack);
  assert.ok(p.items.every((x) => x.kind !== 'new'));
});
test('each new passage is asked again later, never right away when other items exist', () => {
  const next: PlanHadith = { id: real[8].id, learned: false, passages: real[8].cards };
  const { items } = plan([...make(3, () => due(3)), next], next.id, 8);
  const fresh = items.filter((x) => x.kind === 'new');
  assert.ok(fresh.length > 0);
  for (const n of fresh) {
    const gap = items.findIndex((x) => x.kind === 'recall' && x.id === n.id) - items.indexOf(n);
    assert.ok(gap > RECALL_GAP - 1, `${n.id}: ${gap}`);
  }
});
test('the first day works: one hadith, only new passages, each recalled once', () => {
  const { items } = plan([{ id: real[1].id, learned: false, passages: real[1].cards }], real[1].id, 3);
  assert.equal(items.filter((x) => x.kind === 'new').length, 3);
  assert.equal(items.filter((x) => x.kind === 'recall').length, 3);
});
test('a steady learned hadith comes back whole, a slipped passage alone', () => {
  assert.deepEqual(plan(make(1, () => due(10))).items.map((x) => x.kind), ['whole']);
  const list = make(1, (_, p) => (p === 1 ? due(1) : due(10)));
  list[0].whole = due(10);
  assert.deepEqual(plan(list).items.map((x) => [x.kind, x.order]), [['review', 2]]);
});
test('the same day always gives the same plan', () => {
  const list = make(12, (h, p) => due(1 + ((h * 7 + p * 3) % 9)));
  assert.deepEqual(plan(list), plan(list));
});
