/** The first three on their steps, then the others on a board (docs/design/circle). */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CIRCLE_EMBLEMS, circleNameText } from '../../logic/circleNames';
import type { CircleRow } from '../../logic/circleTypes';
import { beforeClimb, circlePointsPhrase } from '../../logic/circleView';
import { formatNumber } from '../../logic/numbers';
import { tapLight } from '../ui/haptics';

const CLIMB_MS = 700;
const COUNT_STEPS = 16;
const COUNT_STEP_MS = 40;

const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export const Emblem: React.FC<{ emblem: number; frame?: 'me' | 'gold' }> = ({ emblem, frame }) => (
  <i className="cr-av" data-frame={frame} aria-hidden="true">
    <i style={{ backgroundImage: `url(/circle/em-${CIRCLE_EMBLEMS[emblem]}.png)` }} />
  </i>
);

const spoken = (r: CircleRow) =>
  `المركز ${formatNumber(r.place)}، ${circleNameText(r)}${r.me ? '، أنت' : ''}، ${circlePointsPhrase(r.points)}`;

const nameKey = (r: CircleRow) => `${r.noun}-${r.adjective}`;

const RowFace: React.FC<{ row: CircleRow }> = ({ row }) => (
  <>
    <u>{formatNumber(row.place)}</u>
    <Emblem emblem={row.emblem} frame={row.me && 'me'} />
    <span>
      {circleNameText(row)}
      {row.me && <small>أنت</small>}
    </span>
    <em>{formatNumber(row.points)}</em>
  </>
);

const Row: React.FC<{ row: CircleRow; flipKey?: string; onOpenMine: () => void }> = ({ row, flipKey, onOpenMine }) => (
  <li value={row.place} data-flip={flipKey} data-me={row.me} data-testid={row.me ? 'circle-my-row' : 'circle-row'}>
    {row.me ? (
      <button type="button" className="cr-row" data-me="" data-sound="open" aria-label={`${spoken(row)}. نقاطك هذا الأسبوع`} onClick={onOpenMine}>
        <RowFace row={row} />
      </button>
    ) : (
      <div className="cr-row">
        <span className="sr-only">{spoken(row)}</span>
        <div className="contents" aria-hidden="true">
          <RowFace row={row} />
        </div>
      </div>
    )}
  </li>
);

const Step: React.FC<{ place: 1 | 2 | 3; row?: CircleRow; flipKey?: string; onOpenMine: () => void }> = ({ place, row, flipKey, onOpenMine }) => {
  const person = row && (
    <>
      <Emblem emblem={row.emblem} frame={place === 1 ? 'gold' : row.me && 'me'} />
      <b className="tb-ink">{row.me ? 'أنت' : circleNameText(row)}</b>
      <small className="tb-ink">{circlePointsPhrase(row.points)}</small>
    </>
  );
  return (
    <li data-place={place} data-flip={flipKey} data-me={row?.me} data-testid={`circle-step-${place}`} aria-hidden={!row || undefined}>
      {row?.me ? (
        <button type="button" className="cr-person" data-sound="open" aria-label={`${spoken(row)}. نقاطك هذا الأسبوع`} onClick={onOpenMine}>
          {person}
        </button>
      ) : (
        row && (
          <div className="cr-person">
            <span className="sr-only">{spoken(row)}</span>
            <div className="contents" aria-hidden="true">
              {person}
            </div>
          </div>
        )
      )}
      <div className="cr-step" aria-hidden="true" style={{ backgroundImage: `url(/circle/podium-${place}.png)` }}>
        {place}
      </div>
    </li>
  );
};

interface RankingProps {
  label: string;
  rows: readonly CircleRow[];
  /** The learner and the two people around, far below the first ones. */
  around?: readonly CircleRow[];
  /** Points of the last visit: the number counts up from there and the row climbs, once. */
  climbFrom?: number | null;
  /** A copy of the learner's row stays above the tab bar while the row is out of view. */
  follow?: boolean;
  onOpenMine: () => void;
  children?: React.ReactNode;
}

export const Ranking: React.FC<RankingProps> = ({ label, rows, around = [], climbFrom = null, follow = false, onOpenMine, children }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<readonly CircleRow[]>(() => (climbFrom === null ? rows : beforeClimb(rows, climbFrom)));
  const wasAt = useRef<Map<string, DOMRect> | null>(null);
  const [away, setAway] = useState(false);

  const flips = () => [...(boxRef.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
  const scrollToMe = (behavior: ScrollBehavior) =>
    boxRef.current?.querySelector('li[data-me]')?.scrollIntoView({ block: 'center', behavior });

  useLayoutEffect(() => {
    const target = rows.find((r) => r.me)?.points;
    if (climbFrom === null || target === undefined || reducedMotion()) {
      setShown(rows);
      return;
    }
    const before = beforeClimb(rows, climbFrom);
    const climbs = before.find((r) => r.me)!.place !== rows.find((r) => r.me)!.place;
    setShown(before);
    let step = 0;
    let timer = window.setTimeout(function count() {
      if (step === 0) scrollToMe('smooth');
      step += 1;
      if (step <= COUNT_STEPS) {
        const points = climbFrom + Math.round(((target - climbFrom) * step) / COUNT_STEPS);
        setShown(before.map((r) => (r.me ? { ...r, points } : r)));
        timer = window.setTimeout(count, COUNT_STEP_MS);
        return;
      }
      if (climbs) {
        wasAt.current = new Map(flips().map((el) => [el.dataset.flip!, el.getBoundingClientRect()]));
        tapLight();
      }
      setShown(rows);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [rows, climbFrom]);

  // The new order is in place: everyone slides from where they were.
  useLayoutEffect(() => {
    const before = wasAt.current;
    if (!before) return;
    wasAt.current = null;
    scrollToMe('instant');
    for (const el of flips()) {
      const [from, to] = [before.get(el.dataset.flip!), el.getBoundingClientRect()];
      if (!from) continue;
      // Between a row and a step only the height is kept: the two have different shapes.
      const x = Math.abs(from.width - to.width) < 1 ? from.left - to.left : 0;
      const y = from.top - to.top;
      if (!x && !y) continue;
      const zIndex = el.dataset.me ? 3 : 0;
      el.animate([{ transform: `translate(${x}px, ${y}px)`, zIndex }, { transform: 'none', zIndex }], {
        duration: CLIMB_MS,
        easing: 'cubic-bezier(.3, .8, .3, 1)',
      });
    }
  }, [shown]);

  const me = shown.find((r) => r.me);
  const myPlace = me?.place;
  useEffect(() => {
    const mine = boxRef.current?.querySelector('li[data-me]');
    if (!follow || !mine || typeof IntersectionObserver === 'undefined') {
      setAway(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), { root: mine.closest('.ui-panel'), threshold: 0.3 });
    observer.observe(mine);
    return () => observer.disconnect();
  }, [follow, myPlace]);

  const below = shown.slice(3);
  const key = (r: CircleRow, i: number) => (follow ? nameKey(r) : `${i}`);
  return (
    <>
      <div ref={boxRef} data-testid="circle-ranking">
        <ol className="cr-podium" aria-label={`${label}: الثلاثة الأوائل`}>
          {([1, 2, 3] as const).map((place) => {
            const row = shown[place - 1];
            return <Step key={place} place={place} row={row} flipKey={row && nameKey(row)} onOpenMine={onOpenMine} />;
          })}
        </ol>
        {below.length + around.length > 0 && (
          <div className="tb-board cr-board">
            <ol aria-label={label} start={4}>
              {below.map((r, i) => (
                <Row key={key(r, i)} row={r} flipKey={nameKey(r)} onOpenMine={onOpenMine} />
              ))}
              {around.length > 0 && around[0].place > shown.length + 1 && (
                <li className="cr-gap" aria-hidden="true">
                  ···
                </li>
              )}
              {around.map((r) => (
                <Row key={`around-${r.place}`} row={r} onOpenMine={onOpenMine} />
              ))}
            </ol>
          </div>
        )}
      </div>
      {children}
      {follow && me && (
        // The row itself is what a screen reader and the keyboard reach.
        <div className="cr-follow" data-shown={away} aria-hidden="true" data-testid="circle-follow">
          <button type="button" className="cr-row" data-me="" data-sound="open" tabIndex={-1} onClick={onOpenMine}>
            <RowFace row={me} />
          </button>
        </div>
      )}
    </>
  );
};
