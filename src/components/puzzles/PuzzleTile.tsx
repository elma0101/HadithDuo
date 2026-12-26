import React from 'react';
import { useTileDrag, type TileDragOptions } from './useTileDrag';

/** `lit`: right. `dim`: wrong (evening shade and a short shake). `gone`: no longer needed. */
export type TileState = 'plain' | 'lit' | 'dim' | 'gone';

interface PuzzleTileProps extends Omit<TileDragOptions, 'disabled'> {
  id: string;
  text: string;
  state?: TileState;
  /** Tells screen readers more than the text («الدرجة 2»...). */
  label?: string;
  locked?: boolean;
  className?: string;
  testId?: string;
  /** The tap is the answer: only its right or wrong sound is heard. */
  answers?: boolean;
}

/** A phrase or a word that can be tapped or dragged. The picture sits behind the text (::before). */
export const PuzzleTile: React.FC<PuzzleTileProps> = ({ id, text, state = 'plain', label, locked = false, className = '', testId, answers = false, ...drag }) => {
  const inactive = locked || state === 'gone';
  const handlers = useTileDrag({ ...drag, disabled: inactive });
  return (
    <button
      type="button"
      data-flip={state === 'gone' ? undefined : id}
      data-solid={state === 'gone' ? undefined : ''}
      data-testid={testId}
      data-sound={answers ? 'none' : 'key'}
      data-state={state}
      aria-label={label}
      aria-disabled={inactive || undefined}
      aria-hidden={state === 'gone' || undefined}
      tabIndex={state === 'gone' ? -1 : undefined}
      className={`pz-obj pz-word is-${state} ${className}`}
      {...handlers}
    >
      {text}
    </button>
  );
};
