/**
 * What today's session contains and in which order (pure, no content lookups).
 *
 * 1. Reviews first: the most urgent ones, up to a daily limit. The rest wait for tomorrow.
 * 2. New passages only when the reviews fit.
 * 3. From three hadiths on, every session mixes at least three of them.
 * 4. Order: never two items of the same hadith in a row when it can be avoided, and never a
 *    passage right after the one before it (the first would give the second away).
 * 5. Each new passage is asked again later in the same session, after other items.
 */
import { STEADY_INTERVAL_DAYS } from './spacing.ts';

export interface PlanState {
  intervalDays: number;
  dueDay: number;
  lastRatedDay: number;
}
export interface PlanPassage {
  id: string;
  hadithId: string;
  order: number;
  words: number;
  state?: PlanState;
}
export interface PlanHadith {
  id: string;
  /** Learned: every passage introduced and the unlock rule met. */
  learned: boolean;
  passages: PlanPassage[];
  /** Schedule of the whole hadith, once it is reviewed as one piece. */
  whole?: PlanState;
}
export type PlanKind = 'review' | 'whole' | 'new' | 'recall';
export interface PlanItem {
  kind: PlanKind;
  id: string;
  hadithId: string;
  order: number;
  /** Not due yet: taken early so that the session mixes three hadiths. */
  early?: boolean;
}
export interface SessionPlan {
  items: PlanItem[];
  /** Due items left for the next days. Never shown as a debt. */
  waiting: number;
  /** New passages held back because reviews fill the day. */
  newHeldBack: boolean;
}

/** Review time per day, in passages of about 17 words, for each daily goal. */
export const REVIEW_LIMIT: Record<number, number> = { 3: 12, 5: 18, 8: 26 };
export const WORDS_PER_UNIT = 17;
export const MIN_HADITHS_MIXED = 3;
/** Items between a new passage and its second recall. */
export const RECALL_GAP = 3;

export const isSteady = (p: PlanPassage) => (p.state?.intervalDays ?? 0) >= STEADY_INTERVAL_DAYS;
/** A learned hadith whose passages are all steady is reviewed as one piece. */
export const isWhole = (h: PlanHadith) =>
  h.learned && h.passages.length > 0 && (Boolean(h.whole) || h.passages.every(isSteady));

export const unitsOf = (words: number) => Math.max(1, Math.round(words / WORDS_PER_UNIT));

interface Candidate {
  item: PlanItem;
  units: number;
  urgency: number;
  due: boolean;
}

function candidates(hadiths: PlanHadith[], today: number): Candidate[] {
  const out: Candidate[] = [];
  const add = (item: PlanItem, words: number, s: PlanState) =>
    out.push({
      item,
      units: unitsOf(words),
      urgency: (today - s.lastRatedDay) / Math.max(1, s.intervalDays),
      due: s.dueDay <= today,
    });
  for (const h of hadiths) {
    const whole = isWhole(h);
    for (const p of h.passages) {
      // Inside a whole hadith only the passages that slipped are asked on their own.
      if (p.state && !(whole && isSteady(p))) {
        add({ kind: 'review', id: p.id, hadithId: h.id, order: p.order }, p.words, p.state);
      }
    }
    if (whole) {
      const first = [...h.passages].sort((a, b) => (a.state?.dueDay ?? 0) - (b.state?.dueDay ?? 0))[0].state;
      const words = h.passages.reduce((sum, p) => sum + p.words, 0);
      const slipped = h.passages.some((p) => !isSteady(p));
      const state = h.whole ?? first;
      if (state && !slipped) add({ kind: 'whole', id: h.id, hadithId: h.id, order: 0 }, words, state);
    }
  }
  return out.sort((a, b) => b.urgency - a.urgency || a.item.order - b.item.order);
}

export function planSession(params: {
  hadiths: PlanHadith[];
  currentHadithId: string | null;
  today: number;
  dailyNew: number;
  newLeftToday: number;
  /** Review units already done today: a second session gets what is left of the day, not a new day. */
  unitsDone?: number;
}): SessionPlan {
  const { hadiths, currentHadithId, today, dailyNew, newLeftToday, unitsDone = 0 } = params;
  const limit = REVIEW_LIMIT[dailyNew] ?? REVIEW_LIMIT[3];
  const all = candidates(hadiths, today);

  const picked: Candidate[] = [];
  let units = unitsDone;
  let waiting = 0;
  for (const c of all.filter((x) => x.due)) {
    if (units === 0 || units + c.units <= limit) {
      picked.push(c);
      units += c.units;
    } else waiting += 1;
  }

  const unseen = hadiths.find((h) => h.id === currentHadithId)?.passages.filter((p) => !p.state) ?? [];
  let newCount = Math.min(unseen.length, Math.max(0, newLeftToday));
  const wanted = newCount;
  if (waiting > 0) newCount = 0;
  else if (units > limit * 0.7) newCount = Math.ceil(newCount / 2);
  const fresh = [...unseen].sort((a, b) => a.order - b.order).slice(0, newCount);

  // From three started hadiths on, the session mixes three of them.
  const started = hadiths.filter((h) => h.passages.some((p) => p.state)).length;
  const present = new Set(picked.map((c) => c.item.hadithId));
  if (fresh.length > 0 && currentHadithId) present.add(currentHadithId);
  if (picked.length + fresh.length > 0) {
    for (const c of all) {
      if (present.size >= Math.min(MIN_HADITHS_MIXED, started)) break;
      if (c.due || present.has(c.item.hadithId) || c.urgency <= 0) continue;
      picked.push({ ...c, item: { ...c.item, early: true } });
      present.add(c.item.hadithId);
    }
  }

  return { items: arrange(picked.map((c) => c.item), fresh), waiting, newHeldBack: newCount < wanted };
}

/** Mixes the hadiths and spreads the new passages and their second recall. */
export function arrange(reviews: PlanItem[], fresh: PlanPassage[]): PlanItem[] {
  const out: PlanItem[] = [];
  const left = [...reviews];
  const news = fresh.map((p): PlanItem => ({ kind: 'new', id: p.id, hadithId: p.hadithId, order: p.order }));
  const recalls: { item: PlanItem; from: number }[] = [];
  const every = news.length > 0 ? Math.max(1, Math.floor(left.length / (news.length + 1))) : Infinity;
  let sinceNew = 0;

  const givesAway = (x: PlanItem) =>
    x.kind !== 'whole' &&
    out.slice(-2).some((o) => o.hadithId === x.hadithId && (o.kind === 'whole' || o.order === x.order - 1));
  const best = (list: PlanItem[]) => {
    const count = new Map<string, number>();
    for (const x of left) count.set(x.hadithId, (count.get(x.hadithId) ?? 0) + 1);
    const last = out[out.length - 1]?.hadithId;
    const cost = (x: PlanItem, i: number) =>
      (x.hadithId === last ? 1000 : 0) + (givesAway(x) ? 400 : 0) - (count.get(x.hadithId) ?? 0) * 10 + i * 0.01;
    return list.map((x, i) => ({ x, c: cost(x, i) })).sort((a, b) => a.c - b.c)[0];
  };

  while (left.length + news.length + recalls.length > 0) {
    const ready = recalls.filter((r) => r.from <= out.length).map((r) => r.item);
    const review = left.length > 0 ? best(left) : undefined;
    const recall = ready.length > 0 ? best(ready) : undefined;
    let next: PlanItem;
    if (recall && (recall.c < 1000 || !review)) next = recall.x;
    else if (news.length > 0 && (sinceNew >= every || !review)) next = news[0];
    else if (review) next = review.x;
    else next = recalls[0].item;

    if (next.kind === 'new') {
      news.shift();
      sinceNew = 0;
      recalls.push({ item: { ...next, kind: 'recall' }, from: out.length + 1 + RECALL_GAP });
    } else if (next.kind === 'recall') {
      recalls.splice(recalls.findIndex((r) => r.item.id === next.id), 1);
    } else {
      left.splice(left.indexOf(next), 1);
      sinceNew += 1;
    }
    out.push(next);
  }
  return out;
}
