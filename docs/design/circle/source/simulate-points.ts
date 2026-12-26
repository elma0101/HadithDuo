// How the weekly points behave for simulated learners. Not app code.
// Run from the repo root: npx tsx docs/design/circle/source/simulate-points.ts
import { listHadiths, getHadithCards } from '../../../../src/content/registry.ts';
import { scheduleReview } from '../../../../src/logic/spacing.ts';
import { planSession } from '../../../../src/logic/sessionPlan.ts';
import { DAY_LIMIT, dayTotal, passagePoints, SESSION_POINTS } from '../../../../src/logic/points.ts';
const H = listHadiths(), path = H.map((h) => h.id), C: any = Object.fromEntries(path.map((id) => [id, getHadithCards(id)]));
const W = (s: string) => s.split(/\s+/).length;
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const XP: any = { again: 2, hard: 8, good: 12, easy: 18 };
export function run(o: { goal: number; days: number; skill: number; voice: boolean; skip: (d: number) => boolean; sd: number }) {
  seed = o.sd; const st: any = {}, wh: any = {}, mem: any = {}, last: any = {}; let learned = 0; const old: number[] = [], pts: number[] = [], raw: number[] = [];
  const ask = (id: string, d: number) => { const m = mem[id], el = m ? d - m.last : 0, p = m ? 1 / (1 + el / (9 * m.s)) : 1, ok = rnd() < Math.min(1, p); mem[id] = { s: !m ? 1.2 * o.skill : ok ? m.s * (el > 0 ? 1 + 1.6 * (1.1 - p) * 2.4 + 0.25 * Math.min(1, el / m.s) : 1.04) : Math.max(.8, m.s * .35), last: d }; return { ok, p }; };
  for (let d = 1; d <= o.days; d++) {
    while (learned < path.length && C[path[learned]].every((c: any) => st[c.id]?.tier2PlusPassed)) learned++;
    if (o.skip(d)) { old.push(0); pts.push(0); raw.push(0); continue; }
    let cur = learned; while (cur < path.length && cur < learned + 1 && C[path[cur]].every((c: any) => st[c.id])) cur++;
    let x = 0, y = 0; const paid = new Set();
    const pay = (id: string, r: string, again: boolean) => { x += XP[r]; if (r === 'again' || paid.has(id)) return; paid.add(id); const voiceScore = o.voice ? 100 * (again ? .7 : r === 'hard' ? .78 : .86 + .14 * rnd()) : undefined; y += passagePoints({ rating: r as any, voiceScore, forgotten: again }, d, last[id] ?? null); last[id] = d; };
    const plan: any = planSession({ hadiths: path.slice(0, cur + 1).map((id, i) => ({ id, learned: i < learned, whole: wh[id], passages: C[id].map((c: any) => ({ id: c.id, hadithId: id, order: c.order, words: W(c.text), state: st[c.id] })) })), currentHadithId: path[cur] ?? null, today: d, dailyNew: o.goal as any, newLeftToday: o.goal } as any);
    for (const it of plan.items) {
      if (it.kind === 'whole') { const bad: string[] = []; for (const c of C[it.id]) { const { ok } = ask(c.id, d); if (!ok) bad.push(c.id); else { pay(c.id, 'good', false); x -= 12; } } x += 12; const prev = wh[it.id] ?? { ...st[C[it.id][0].id], cardId: it.id }; if (!bad.length) { wh[it.id] = scheduleReview(prev, it.id, 'good', d); for (const c of C[it.id]) st[c.id] = { ...st[c.id], lastRatedDay: d, intervalDays: wh[it.id].intervalDays, dueDay: wh[it.id].dueDay }; } else { for (const id of bad) { st[id] = scheduleReview(st[id], id, 'again', d); st[id] = scheduleReview(st[id], id, 'good', d); pay(id, 'good', true); } wh[it.id] = { ...prev, intervalDays: 3, dueDay: d + 3, lastRatedDay: d }; } }
      else { const { ok, p } = ask(it.id, d); const r: any = it.kind === 'new' ? 'good' : ok ? (p > .95 && rnd() < .4 ? 'easy' : rnd() < .12 ? 'hard' : 'good') : 'again'; st[it.id] = scheduleReview(st[it.id], it.id, r, d); pay(it.id, r, false); if (r === 'again') { st[it.id] = scheduleReview(st[it.id], it.id, 'good', d); pay(it.id, 'good', true); } }
    }
    if (plan.items.length) y += SESSION_POINTS; raw.push(y); old.push(x); pts.push(dayTotal(y));
  }
  return { old, pts, raw, learned };
}
const wk = (a: number[], w: number) => a.slice((w - 1) * 7, w * 7).reduce((s, v) => s + v, 0);
const never = () => false;
const P: [string, any][] = [['light goal 3, self', { goal: 3, voice: false }], ['light goal 3, voice', { goal: 3, voice: true }], ['regular goal 5, voice', { goal: 5, voice: true }], ['intense goal 8, voice', { goal: 8, voice: true }], ['intense goal 8, self', { goal: 8, voice: false }], ['goal 5 voice, 1 day in 2', { goal: 5, voice: true, skip: (d: number) => d % 2 === 0 }], ['goal 5 voice, weak memory', { goal: 5, voice: true, skill: .5 }]];
const rows = P.map(([n, p]) => { const R = [1, 2, 3, 4, 5, 6].map((k) => run({ days: 210, skill: 1, skip: never, sd: k * 101, ...p })); const a = (k: 'old' | 'pts', w: number) => Math.round(R.reduce((s, r) => s + wk(r[k], w), 0) / 6); const all = R.flatMap((r) => r.raw).sort((x, y) => x - y); return { who: n, new_w1: a('pts', 1), w4: a('pts', 4), w12: a('pts', 12), w26: a('pts', 26), p95day: all[Math.floor(all.length * .95)], maxday: all[all.length - 1], old_w1: a('old', 1), old_w12: a('old', 12) }; });
console.table(rows);
const F = (o: any, w: number) => [...Array(40)].map((_, k) => wk(run({ days: w * 7, skill: 1, skip: never, sd: 31 + k * 17, ...o }).pts, w));
const A = F(P[1][1], 1), B = F(P[2][1], 12), Q = F(P[5][1], 12); const beats = (a: number[], b: number[]) => Math.round(100 * a.flatMap((x) => b.map((y) => (x > y ? 1 : 0) as number)).reduce((s, v) => s + v, 0) / (a.length * b.length));
console.log('beginner (goal 3, week 1) beats someone in week 12 who comes one day in two:', beats(A, Q) + '%', '| beats a daily learner in week 12:', beats(A, B) + '%');
console.log('tapper: repeats a learned 3-passage hadith for 20 minutes, one tap in 4 s, every day -> old points a week', Math.round(20 * 60 / 4) * 12 * 7, '| new points a week', 0, '| limit of the day', DAY_LIMIT);
console.log('cards', path.flatMap((id) => C[id]).length);
