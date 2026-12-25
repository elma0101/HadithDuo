import React from 'react';
import { useTileDrag, type TileDragOptions } from './useTileDrag';

/** `lit`: right. `dim`: wrong (evening shade and a short shake). `gone`: no longer needed. */
export type TileState = 'plain' | 'lit' | 'dim' | 'gone';

interface PuzzleTileProps extends Omit<TileDragOptions, 'disabled'> {
  id: string;
  text: string;
  state?: TileState;
  /** Tells screen readers more than the text («الدرجة ٢»...). */
  label?: string;
  locked?: boolean;
  className?: string;
  testId?: string;
}

/** A phrase or a word that can be tapped or dragged. The picture sits behind the text (::before). */
export const PuzzleTile: React.FC<PuzzleTileProps> = ({ id, text, state = 'plain', label, locked = false, className = '', testId, ...drag }) => {
  const inactive = locked || state === 'gone';
  const handlers = useTileDrag({ ...drag, disabled: inactive });
  return (
    <button
      type="button"
      data-flip={state === 'gone' ? undefined : id}
      data-solid={state === 'gone' ? undefined : ''}
      data-testid={testId}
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
