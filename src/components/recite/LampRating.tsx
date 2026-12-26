/** Four lamps, from asleep to shining: how well was it recalled? Keys 1, 2, 3… choose too. */
import React, { useEffect, useRef, useState } from 'react';
import { pressSound } from '../../utils/buttonSounds';
import { usePrefersReducedMotion } from '../PixelCharacter';
import { sparkAround, useLater } from '../puzzles/motion';

export interface Lamp {
  id: string;
  /** Picture: 0 asleep, 3 shining. */
  art: 0 | 1 | 2 | 3;
  label: string;
  note: string;
  testId: string;
  allowed: boolean;
  suggested: boolean;
  /** The rating plays a sound of its own: the press makes none. */
  answers: boolean;
}

const DIGITS = ['1١', '2٢', '3٣', '4٤'];

export const LampRating: React.FC<{ lamps: Lamp[]; prompt: string; groupLabel: string; onPick: (id: string) => void }> = ({ lamps, prompt, groupLabel, onPick }) => {
  const reduced = usePrefersReducedMotion();
  const later = useLater(reduced);
  const group = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const done = useRef(false);
  const latest = useRef(onPick);
  latest.current = onPick;
  const latestLamps = useRef(lamps);
  latestLamps.current = lamps;

  const pick = (index: number) => {
    const lamp = lamps[index];
    if (!lamp?.allowed || done.current) return;
    done.current = true;
    setPicked(lamp.id);
    sparkAround(group.current?.children[index]?.querySelector('i') ?? null, 8, reduced);
    later(420, () => latest.current(lamp.id));
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const index = DIGITS.findIndex((keys) => keys.includes(e.key));
      if (index < 0) return;
      e.preventDefault();
      const lamp = latestLamps.current[index];
      if (!done.current && lamp && !lamp.answers) pressSound(null, !lamp.allowed);
      pickRef.current(index);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="rc-stack">
      <p>{prompt}</p>
      <div ref={group} role="group" aria-label={groupLabel} className="rc-lamps" style={{ gridTemplateColumns: `repeat(${lamps.length}, 1fr)` }}>
        {lamps.map((lamp, i) => (
          <button
            key={lamp.id}
            type="button"
            data-testid={lamp.testId}
            data-sound={lamp.answers ? 'none' : undefined}
            data-suggested={lamp.suggested ? 'true' : undefined}
            data-picked={picked === lamp.id || undefined}
            disabled={!lamp.allowed}
            aria-label={`${lamp.label}${lamp.suggested ? '، مقترح من تسميعك' : ''}${lamp.note ? `، ${lamp.note}` : ''}`}
            onClick={() => pick(i)}
          >
            <i style={{ backgroundImage: `url('/session/lamp-${lamp.allowed ? lamp.art : 'no'}.png')` }} />
            {lamp.label}
            <small>{lamp.note}</small>
          </button>
        ))}
      </div>
    </div>
  );
};
