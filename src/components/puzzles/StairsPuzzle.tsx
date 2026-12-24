import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FlashcardWordOrderWarmup } from '../../content/types';
import { toArabicDigits } from '../../logic/manuscriptMap';
import { arrangeTiles, type PuzzleCheck } from '../../logic/puzzleAttempts';
import { PixelCharacter } from '../PixelCharacter';
import { isNear, sparkAround, useGlide, useLater } from './motion';
import { PuzzleTile, type TileState } from './PuzzleTile';
import type { PuzzleProps } from './types';

export interface PhraseTile {
  uid: string;
  text: string;
}

interface StairsPuzzleProps extends PuzzleProps {
  warmup: FlashcardWordOrderWarmup;
  /** The phrases, shuffled. */
  tiles: PhraseTile[];
  onCheck: (placed: (string | null)[]) => PuzzleCheck;
  /** The student walks down (characters setting on). */
  walker: boolean;
}

const WALK_START_MS = 150;
const WALK_MAX_MS = 1700;
const STUDENT_PX = 56;
/** A phrase with more letters than this needs a wide step. */
const WORDY_LETTERS = 22;
/** The narrowest first step whose text still fits, in px; what is left of the screen makes the ledges. */
function topStepWidth(phrases: readonly string[]): number {
  const wordy = phrases.some(isWordy);
  if (phrases.length > 4) return wordy ? 212 : 172;
  return wordy ? 236 : 188;
}
const isWordy = (text: string) => (text.match(/[\u0621-\u064a]/g) ?? []).length > WORDY_LETTERS;

/** The phrases become a staircase; the student walks down it, and each step lights as he reaches it. */
export const StairsPuzzle: React.FC<StairsPuzzleProps> = ({ warmup, tiles, format, reduced, onCheck, onDone, onTouch, walker }) => {
  const n = tiles.length;
  const [placed, setPlaced] = useState<(PhraseTile | null)[]>(() => tiles.map(() => null));
  const [locked, setLocked] = useState<number[]>([]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [phase, setPhase] = useState<'build' | 'judge' | 'walk' | 'done'>('build');
  const [at, setAt] = useState(-1);
  const [over, setOver] = useState<number | null>(null);
  const [student, setStudent] = useState({ left: 4, top: 0 });
  const root = useRef<HTMLDivElement>(null);
  const steps = useRef<(HTMLLIElement | null)[]>([]);
  const finished = useRef(false);
  const later = useLater(reduced);
  const glide = useGlide(root, reduced);
  const many = n > 4;
  const inTray = tiles.filter((t) => !placed.some((p) => p?.uid === t.uid));

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    setAt(n - 1);
    setPhase('done');
    onDone();
  };

  // The student stands on the free end of a step, beside its phrase.
  useLayoutEffect(() => {
    const step = steps.current[Math.max(0, at)];
    if (!step) return;
    const above = steps.current[at - 1];
    const ledge = above ? (step.offsetWidth - above.offsetWidth) / 2 : 0;
    const next = { left: step.offsetLeft + (at > 0 ? ledge / 2 - STUDENT_PX / 2 : 4), top: step.offsetTop - 44 };
    setStudent((s) => (s.left === next.left && s.top === next.top ? s : next));
  }, [at, placed]);

  // A phrase that does not fit its step gets the tighter two-line text (never below 16 px).
  useLayoutEffect(() => {
    for (const el of root.current?.querySelectorAll<HTMLElement>('.pz-step .pz-word') ?? []) {
      delete el.dataset.tight;
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) el.dataset.tight = '';
    }
  });

  const judge = (now: (PhraseTile | null)[]) => {
    const check = onCheck(now.map((t) => t?.text ?? null));
    if (check.result === 'right') {
      setLocked(now.map((_, i) => i));
      setPhase('walk');
      const pace = Math.min(420, WALK_MAX_MS / n);
      now.forEach((_, i) =>
        later(WALK_START_MS + i * pace, () => {
          if (finished.current) return;
          setAt(i);
          sparkAround(steps.current[i], 8, reduced);
        })
      );
      later(WALK_START_MS + n * pace, finish);
      return;
    }
    const bad = now.map((_, i) => i).filter((i) => !check.inPlace.includes(i));
    setLocked(check.inPlace);
    setWrong(bad);
    setPhase('judge');
    later(700, () => {
      glide();
      setWrong([]);
      if (check.result === 'hint') {
        setPlaced(now.map((t, i) => (check.inPlace.includes(i) ? t : null)));
        setPhase('build');
        return;
      }
      // After the mistake the phrases go to their places by themselves.
      setPlaced(arrangeTiles(warmup.correctTokens, tiles, now));
      setLocked(now.map((_, i) => i));
      later(340, finish);
    });
  };

  const update = (next: (PhraseTile | null)[]) => {
    onTouch();
    glide();
    setPlaced(next);
    if (next.every(Boolean)) {
      setPhase('judge');
      later(320, () => judge(next));
    }
  };
  const putOn = (tile: PhraseTile, step: number): boolean => {
    if (phase !== 'build' || locked.includes(step)) return false;
    const from = placed.findIndex((p) => p?.uid === tile.uid);
    if (from === step) return false;
    const next = [...placed];
    // A phrase already there changes places, or goes back to the tray.
    if (from >= 0) next[from] = next[step];
    next[step] = tile;
    update(next);
    return true;
  };
  const takeOff = (tile: PhraseTile): boolean => {
    if (phase !== 'build' || !placed.some((p) => p?.uid === tile.uid)) return false;
    update(placed.map((p) => (p?.uid === tile.uid ? null : p)));
    return true;
  };
  const stepAt = (x: number, y: number): number => {
    // Neighbouring steps touch: the one under the finger first, then the nearest within reach.
    const boxes = steps.current.slice(0, n).map((s) => s!.getBoundingClientRect());
    const inside = boxes.findIndex((b) => isNear(x, y, b, 0));
    if (inside >= 0) return inside;
    const gap = (b: DOMRect) => Math.max(b.left - x, x - b.right, b.top - y, y - b.bottom);
    const best = boxes.reduce((k, b, i) => (gap(b) < gap(boxes[k]) ? i : k), 0);
    return gap(boxes[best]) < 26 ? best : -1;
  };

  // A tap anywhere skips the walk.
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    if (phase !== 'walk') return;
    const skip = (e: Event) => {
      // Enter must not also press «متابعة», which takes the focus now.
      if (e.type === 'keydown') e.preventDefault();
      finishRef.current();
    };
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    return () => {
      window.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', skip);
    };
  }, [phase]);

  const drag = (tile: PhraseTile) => ({
    reduced,
    onMove: (x: number, y: number) => {
      const s = stepAt(x, y);
      setOver(s >= 0 && !locked.includes(s) ? s : null);
    },
    onCancel: () => setOver(null),
    onDrop: (x: number, y: number) => {
      setOver(null);
      const s = stepAt(x, y);
      return s >= 0 ? putOn(tile, s) : takeOff(tile);
    },
  });
  const stateOf = (i: number): TileState => {
    if (wrong.includes(i)) return 'dim';
    if (phase === 'walk') return i <= at ? 'lit' : 'plain';
    return locked.includes(i) ? 'lit' : 'plain';
  };

  return (
    <div ref={root} className={many ? 'pz-many' : ''}>
      <ol className="pz-stairs" data-testid="word-order-tray" style={{ '--n': n, '--top': `${topStepWidth(tiles.map((t) => t.text))}px` } as React.CSSProperties}>
        {placed.map((tile, i) => (
          <li
            key={i}
            ref={(el) => {
              steps.current[i] = el;
            }}
            className="pz-step"
            data-testid={`word-slot-${i}`}
            data-slot-state={!tile ? 'empty' : wrong.includes(i) ? 'misplaced' : locked.includes(i) ? 'locked' : 'placed'}
            data-over={over === i || undefined}
            data-solid=""
            style={{ '--i': i } as React.CSSProperties}
          >
            {tile ? (
              <PuzzleTile
                id={tile.uid}
                text={format(tile.text)}
                state={stateOf(i)}
                label={`${format(tile.text)}، الدرجة ${toArabicDigits(i + 1)}`}
                locked={phase !== 'build' || locked.includes(i)}
                onTap={() => takeOff(tile)}
                {...drag(tile)}
              />
            ) : (
              <span className="pz-obj pz-ghost" aria-label={`الدرجة ${toArabicDigits(i + 1)} فارغة`} role="img">
                {toArabicDigits(i + 1)}
              </span>
            )}
          </li>
        ))}
        {walker && (
          <li className="pz-walker" aria-hidden="true" style={student} data-still={reduced || undefined}>
            <PixelCharacter
              who="student"
              size={STUDENT_PX}
              state={phase === 'walk' || phase === 'done' ? 'happy' : wrong.length ? 'encourage' : 'think'}
              rest={phase === 'done' ? 'idle' : 'think'}
              playKey={phase}
            />
          </li>
        )}
      </ol>
      <div className="pz-tray" data-testid="ex3-word-bank">
        {inTray.map((tile) => (
          <PuzzleTile
            key={tile.uid}
            id={tile.uid}
            text={format(tile.text)}
            locked={phase !== 'build'}
            onTap={() => {
              const free = placed.findIndex((p) => p === null);
              if (free >= 0) putOn(tile, free);
            }}
            {...drag(tile)}
          />
        ))}
      </div>
    </div>
  );
};
