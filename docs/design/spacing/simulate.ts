// A rough simulated learner, used to compare the old and the new planner. Not app code.
// Run from the repo root: npx tsx docs/design/spacing/simulate.ts
import { listHadiths, getHadithCards } from '../../../src/content/registry.ts';
import {
  computeNextFlashcardState,
  type FlashcardProgress,
  type FlashcardRating,
} from '../../../src/logic/flashcardEngine.ts';
import { buildDailyFlashcardQueue } from './old-queue.ts';
import { scheduleReview } from '../../../src/logic/spacing.ts';
import { planSession, isWhole, isSteady } from '../../../src/logic/sessionPlan.ts';
const H = listHadiths(),
  path = H.map((h) => h.id),
  C = Object.fromEntries(path.map((id) => [id, getHadithCards(id)]));
const W = (s: string) => s.split(/\s+/).length;
let seed = 7;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
function run(
  mode: 'old' | 'new',
  goal: number,
  days: number,
  skip: (d: number) => boolean,
  sd = 7,
  skill = 1,
  open = 1,
) {
  seed = sd;
  const st: Record<string, FlashcardProgress> = {},
    wh: Record<string, FlashcardProgress> = {},
    mem: Record<string, { s: number; last: number }> = {};
  let newDays = 0,
    adj = 0,
    same = 0,
    seq = 0,
    learned = 0,
    mix3 = 0,
    mixN = 0,
    wholes = 0;
  const load: number[] = [],
    mins: number[] = [];
  let allDone = 0;
  const ask = (id: string, d: number) => {
    const m = mem[id];
    const el = m ? d - m.last : 0;
    const p = m ? 1 / (1 + el / (9 * m.s)) : 1;
    const ok = rnd() < Math.min(1, p);
    const gain = el > 0 ? 1 + 1.6 * (1.1 - p) * 2.4 + 0.25 * Math.min(1, el / m!.s) : 1.04;
    mem[id] = { s: !m ? 1.2 * skill : ok ? m.s * gain : Math.max(0.8, m.s * 0.35), last: d };
    return { ok, p };
  };
  const rate = (ok: boolean, p: number): FlashcardRating =>
    ok ? (p > 0.95 && rnd() < 0.4 ? 'easy' : rnd() < 0.12 ? 'hard' : 'good') : 'again';
  for (let d = 1; d <= days; d++) {
    while (learned < path.length && C[path[learned]].every((c) => st[c.id]?.tier2PlusPassed)) learned++;
    if (learned === path.length && !allDone) allDone = d;
    if (skip(d)) {
      load.push(-1);
      mins.push(-1);
      continue;
    }
    let curI = learned;
    while (curI < path.length && curI < learned + open - 1 && C[path[curI]].every((c) => st[c.id])) curI++;
    const cur = path[curI] ?? null;
    newDays += cur && C[path[curI]].some((c) => !st[c.id]) ? 1 : 0;
    let seqs: { h: string; o: number; k: string }[] = [],
      m = 0;
    if (mode === 'old') {
      const q = buildDailyFlashcardQueue({
        flashcardStates: st,
        today: d,
        newCardsIntroducedDay: 0,
        newCardsIntroducedCount: 0,
        dailyNewCards: goal,
        reviewHadithIds: path.slice(0, curI + 1),
        currentHadithId: cur,
      });
      for (const it of q.items) {
        const { ok, p } = ask(it.card.id, d);
        const r = it.isNew ? 'good' : rate(ok, p);
        st[it.card.id] = computeNextFlashcardState(st[it.card.id], it.card.id, r, d);
        if (r === 'again') {
          st[it.card.id] = computeNextFlashcardState(st[it.card.id], it.card.id, 'good', d);
          m += 25;
        }
        m += it.isNew ? 100 : 25;
        seqs.push({ h: it.hadithId, o: it.card.order, k: it.isNew ? 'new' : 'review' });
      }
    } else {
      const plan = planSession({
        hadiths: path
          .slice(0, curI + 1)
          .map((id, i) => ({
            id,
            learned: i < learned,
            whole: wh[id],
            passages: C[id].map((c) => ({
              id: c.id,
              hadithId: id,
              order: c.order,
              words: W(c.text),
              state: st[c.id],
            })),
          })),
        currentHadithId: cur,
        today: d,
        dailyNew: goal,
        newLeftToday: goal,
      });
      for (const it of plan.items) {
        if (it.kind === 'whole') {
          wholes++;
          const bad: string[] = [];
          for (const c of C[it.id]) {
            const { ok } = ask(c.id, d);
            if (!ok) bad.push(c.id);
            m += 17;
          }
          const prev = wh[it.id] ?? { ...st[C[it.id][0].id], cardId: it.id };
          if (!bad.length) {
            wh[it.id] = scheduleReview(prev, it.id, 'good', d);
            for (const c of C[it.id])
              st[c.id] = {
                ...st[c.id],
                lastRatedDay: d,
                intervalDays: wh[it.id].intervalDays,
                dueDay: wh[it.id].dueDay,
              };
          } else {
            for (const id of bad) {
              st[id] = scheduleReview(st[id], id, 'again', d);
              st[id] = scheduleReview(st[id], id, 'good', d);
              m += 25;
            }
            wh[it.id] = { ...prev, intervalDays: 3, dueDay: d + 3, lastRatedDay: d };
          }
        } else {
          const { ok, p } = ask(it.id, d);
          const r = it.kind === 'new' ? 'good' : rate(ok, p);
          st[it.id] = scheduleReview(st[it.id], it.id, r, d);
          if (r === 'again') {
            st[it.id] = scheduleReview(st[it.id], it.id, 'good', d);
            m += 25;
          }
          m += it.kind === 'new' ? 100 : 25;
        }
        seqs.push({ h: it.hadithId, o: it.order, k: it.kind });
      }
    }
    const rv = seqs;
    rv.forEach((x, i) => {
      if (i) {
        adj++;
        const p = rv[i - 1];
        if (p.h === x.h) {
          same++;
          if (x.k !== 'whole' && p.o === x.o - 1 && x.k !== 'new') seq++;
        }
      }
    });
    if (learned >= 2 && seqs.length) {
      mixN++;
      if (new Set(seqs.map((x) => x.h)).size >= 3) mix3++;
    }
    load.push(seqs.length);
    mins.push(m / 60);
  }
  const seen = path.flatMap((id) => C[id]).filter((c) => mem[c.id]);
  const ret =
    seen.reduce((a, c) => {
      const m = mem[c.id];
      return a + 1 / (1 + (days - m.last) / (9 * m.s));
    }, 0) / seen.length;
  const wholeOk = path.slice(0, learned).filter((id) =>
    C[id].every((c) => {
      const m = mem[c.id];
      return 1 / (1 + (days - m.last) / (9 * m.s)) > 0.85;
    }),
  ).length;
  const mm = mins.filter((x) => x >= 0);
  return {
    mode,
    goal,
    learned,
    finishedDay: allDone,
    passagesSeen: seen.length,
    remembered: (ret * 100).toFixed(1) + '%',
    hadithsSolid: wholeOk,
    minAvg: (mm.reduce((a, b) => a + b) / mm.length).toFixed(1),
    minMax: Math.max(...mm).toFixed(0),
    same: Math.round((100 * same) / Math.max(1, adj)) + '%',
    givesAway: Math.round((100 * seq) / Math.max(1, adj)) + '%',
    threeHadiths: Math.round((100 * mix3) / Math.max(1, mixN)) + '%',
    wholes,
    load,
    mins,
  };
}
const show = (r: any) => {
  const { load, mins, ...x } = r;
  return x;
};

const avg = (mode: any, g: number, days: number, open: number, skip = (d: number) => false) => {
  const R = [1, 2, 3, 4, 5, 6].map((k) => run(mode, g, days, skip, k * 101, 1, open));
  const n = (k: string) => R.reduce((a: any, r: any) => a + parseFloat(r[k]), 0) / R.length;
  return {
    planner: mode,
    open,
    goal: g,
    finishedDay: Math.round(n('finishedDay')),
    learned: n('learned').toFixed(1),
    remembered: n('remembered').toFixed(1) + '%',
    solid: n('hadithsSolid').toFixed(1),
    minAvg: n('minAvg').toFixed(1),
    minMax: n('minMax').toFixed(0),
    same: n('same').toFixed(0) + '%',
    givesAway: n('givesAway').toFixed(0) + '%',
    three: n('threeHadiths').toFixed(0) + '%',
  };
};
for (const g of [3, 5, 8])
  console.table([avg('old', g, 240, 1), avg('new', g, 240, 1), avg('new', g, 240, 2), avg('new', g, 240, 3)]);
console.log('one day in three missed');
console.table([avg('old', 5, 240, 1, (d) => d % 3 === 0), avg('new', 5, 240, 3, (d) => d % 3 === 0)]);
for (const [m, o] of [
  ['old', 1],
  ['new', 3],
] as const) {
  const r = run(m, 5, 90, (d) => d >= 40 && d < 47, 7, 1, o);
  console.log(
    m,
    'away 40-46, items:',
    r.load.slice(35, 58).join(' '),
    '| minutes',
    r.mins
      .slice(46, 56)
      .map((x: number) => x.toFixed(0))
      .join(' '),
  );
}
