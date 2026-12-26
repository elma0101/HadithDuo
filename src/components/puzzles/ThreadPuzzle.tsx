import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FlashcardSpotBridgeWarmup } from '../../content/types';
import { splitDisplayWords } from '../../logic/arabicText';
import { threadStart } from '../../logic/puzzleText';
import { HadithPage } from './HadithPage';
import { isNear, sparkAround, useGlide, useLater } from './motion';
import { PuzzleTile, type TileState } from './PuzzleTile';
import type { ChoicePuzzleProps } from './types';
import { useDigitChoice } from './useDigitChoice';
import { useTileDrag } from './useTileDrag';

const DROP_PX = 26;
type Point = [number, number];

/** A sagging string with a small light every few pixels, in art pixels (2 CSS px each). */
function drawString(ctx: CanvasRenderingContext2D, from: Point, to: Point, lit: number) {
  const [x0, y0] = from.map((v) => v / 2);
  const [x1, y1] = to.map((v) => v / 2);
  const length = Math.hypot(x1 - x0, y1 - y0);
  const sag = Math.max(6, 26 - length / 8);
  const at = (t: number): Point => [Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag)];
  const dot = (colour: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  const points = Math.max(2, Math.round(length * 1.6));
  for (let i = 0; i <= points; i++) dot('#1d1430', at(i / points)[0] - 1, at(i / points)[1] - 1, 3, 3);
  for (let i = 0; i <= points; i++) dot('#b87d2c', at(i / points)[0], at(i / points)[1], 1, 1);
  const lights = Math.max(1, Math.round(length / 9));
  for (let i = 1; i < lights; i++) {
    const [x, y] = at(i / lights);
    const on = i / lights <= lit;
    dot('#1d1430', x - 2, y, 5, 6);
    if (on) {
      dot('#ffdf8f88', x - 4, y + 2, 9, 2);
      dot('#ffdf8f88', x - 1, y - 2, 3, 10);
    }
    dot(on ? '#ffffff' : '#ffcf6b', x - 1, y + 1, 3, 4);
    if (!on) dot('#fff0bd', x, y + 2, 1, 2);
  }
}

/** A string of lights from the page to the phrase that comes next; the two pieces become one page. */
export const ThreadPuzzle: React.FC<ChoicePuzzleProps & { warmup: FlashcardSpotBridgeWarmup }> = ({
  warmup,
  options,
  format,
  reduced,
  onCheck,
  onDone,
  onTouch,
}) => {
  const [states, setStates] = useState<TileState[]>(() => options.map(() => 'plain'));
  const [joined, setJoined] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const raf = useRef(0);
  const later = useLater(reduced);
  const glide = useGlide(root, reduced, 420);
  const start = threadStart(warmup.anchorClause);

  useLayoutEffect(() => {
    const fit = () => {
      if (!canvas.current || !root.current) return;
      canvas.current.width = Math.ceil(root.current.offsetWidth / 2);
      canvas.current.height = Math.ceil(root.current.offsetHeight / 2);
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (root.current) ro.observe(root.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const ends = () => [...root.current!.querySelectorAll<HTMLElement>('.pz-end')];
  const origin = () => root.current!.getBoundingClientRect();
  const knot = (): Point => {
    const [r, o] = [page.current!.getBoundingClientRect(), origin()];
    return [r.left - o.left + r.width / 2, r.bottom - o.top + 1];
  };
  const ring = (i: number): Point => {
    const [r, o] = [ends()[i].getBoundingClientRect(), origin()];
    return [r.left - o.left + r.width / 2, r.top - o.top - 7];
  };
  const show = (to: Point | null, lit = -1) => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (to) drawString(ctx, knot(), to, lit);
  };
  const animate = (ms: number, draw: (t: number) => void, then?: () => void) => {
    cancelAnimationFrame(raf.current);
    if (reduced || ms <= 0) {
      draw(1);
      then?.();
      return;
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      draw(t);
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else then?.();
    };
    raf.current = requestAnimationFrame(tick);
  };
  const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const pullBack = (from: Point) => animate(260, (t) => show(between(from, knot(), t)), () => show(null));

  const pick = (i: number, pulled: boolean) => {
    if (busy.current || states[i] !== 'plain') return;
    busy.current = true;
    const right = onCheck(options[i]).result === 'right';
    if (right) later(180, onDone);
    const end = ring(i);
    animate(pulled ? 0 : 200, (t) => show(between(knot(), end, t)), () => {
      if (!right) {
        setStates((all) => all.map((s, k) => (k === i ? 'dim' : s)));
        later(300, () => {
          busy.current = false;
          pullBack(end);
        });
        return;
      }
      onTouch();
      setStates((all) => all.map((_, k) => (k === i ? 'lit' : 'gone')));
      animate(360, (t) => show(end, t), () => {
        show(null);
        glide();
        setJoined(i);
        later(420, () => sparkAround(page.current, 18, reduced));
      });
    });
  };
  useDigitChoice((i) => i < options.length && pick(i, false));

  /** The card under the finger, or else one within reach. */
  const endAt = (x: number, y: number) => {
    const find = (margin: number) =>
      ends().findIndex((e, i) => states[i] === 'plain' && isNear(x, y, e.getBoundingClientRect(), margin));
    const under = find(0);
    return under >= 0 ? under : find(DROP_PX);
  };
  const last = useRef<Point>([0, 0]);
  const pull = useTileDrag({
    reduced,
    lift: false,
    disabled: joined !== null,
    onMove: (x, y) => {
      if (busy.current) return;
      const o = origin();
      last.current = [x - o.left, y - o.top];
      cancelAnimationFrame(raf.current);
      const i = endAt(x, y);
      // Within reach it ties itself to the card's ring: no light lies over the words.
      show(i >= 0 ? ring(i) : last.current);
      setOver(i >= 0 ? i : null);
    },
    onDrop: (x, y) => {
      setOver(null);
      if (busy.current) return true;
      const i = endAt(x, y);
      if (i < 0) return false;
      pick(i, true);
      return true;
    },
    onCancel: () => {
      setOver(null);
      if (!busy.current) pullBack(last.current);
    },
  });

  return (
    <div ref={root} className="pz-thread" data-joined={joined !== null || undefined}>
      <HadithPage
        ref={page}
        words={splitDisplayWords(start).length}
        lit={joined !== null}
        className="pz-pull"
        data-testid="spot-bridge-anchor-clause"
        {...pull}
      >
        <p className="pz-had">
          <span data-flip="start">{format(start)}</span>
          {joined !== null && (
            <>
              {' '}
              <span data-flip={`end-${joined}`} className="pz-ink pz-joined">
                {format(warmup.correctAnswer)}
              </span>
            </>
          )}
        </p>
        {joined === null && <i className="pz-knot" aria-hidden="true" />}
      </HadithPage>
      <canvas ref={canvas} className="pz-string" aria-hidden="true" />
      {joined === null && (
        <div className="pz-ends" data-testid="ex4-spot-bridge-options">
          {options.map((option, i) => (
            <PuzzleTile
              answers
              key={option}
              id={`end-${i}`}
              text={format(option)}
              state={states[i]}
              locked={states[i] !== 'plain'}
              className={`pz-end ${over === i ? 'is-over' : ''}`}
              lift={false}
              reduced={reduced}
              onTap={() => pick(i, false)}
              onDrop={() => false}
            />
          ))}
        </div>
      )}
    </div>
  );
};
