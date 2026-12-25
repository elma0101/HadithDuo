import React, { useEffect, useRef, useState } from 'react';
import { sparkAround, useLater } from './motion';
import type { ChoicePuzzleProps } from './types';
import { useDigitChoice } from './useDigitChoice';

type ScrollState = 'closed' | 'open' | 'lit' | 'dim' | 'shut' | 'gone';

/** Four scrolls. The right one gets a gold seal; a wrong one rolls itself shut and stays shut. */
export const MeaningPuzzle: React.FC<ChoicePuzzleProps> = ({ options, reduced, onCheck, onDone }) => {
  const [states, setStates] = useState<ScrollState[]>(() => options.map(() => (reduced ? 'open' : 'closed')));
  const later = useLater(reduced);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const solved = useRef(false);
  const set = (i: number, state: ScrollState) => setStates((all) => all.map((s, k) => (k === i ? state : s)));

  useEffect(() => {
    if (!reduced) options.forEach((_, i) => later(120 + i * 110, () => setStates((all) => all.map((s, k) => (k === i && s === 'closed' ? 'open' : s)))));
    // Once, when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (i: number) => {
    if (solved.current || !['open', 'closed'].includes(states[i])) return;
    if (onCheck(options[i]).result !== 'right') {
      set(i, 'dim');
      later(460, () => set(i, 'shut'));
      return;
    }
    solved.current = true;
    setStates((all) => all.map((_, k) => (k === i ? 'lit' : 'shut')));
    sparkAround(refs.current[i], 14, reduced);
    later(480, () => setStates((all) => all.map((s) => (s === 'lit' ? s : 'gone'))));
    later(180, onDone);
  };
  useDigitChoice((i) => i < options.length && pick(i));

  return (
    <div className="pz-scrolls" data-testid="ex1-comprehension-options">
      {options.map((option, i) => {
        const state = states[i];
        const closed = state === 'closed' || state === 'shut' || state === 'gone';
        return (
          <button
            key={option}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            className={`pz-scroll is-${state}`}
            data-state={state}
            data-solid={state === 'gone' || state === 'shut' ? undefined : ''}
            aria-disabled={['shut', 'gone', 'dim', 'lit'].includes(state) || undefined}
            aria-hidden={state === 'gone' || undefined}
            tabIndex={state === 'gone' ? -1 : undefined}
            onClick={() => pick(i)}
          >
            <i className="pz-roller" aria-hidden="true" />
            <span className="pz-obj pz-paper" data-closed={closed || undefined}>
              <span>{option}</span>
            </span>
            <i className="pz-roller" aria-hidden="true" />
            {state === 'lit' && <i className="pz-seal" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
};
