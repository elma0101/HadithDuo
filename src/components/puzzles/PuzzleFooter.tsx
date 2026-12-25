import React, { useEffect, useRef } from 'react';
import { PixelGoldButton } from './PixelGoldButton';

export interface PuzzleBoard {
  title: string;
  explanation: string;
}

/** The board that slides up once an exercise is over: a short line, the explanation, «متابعة». */
export const PuzzleFooter: React.FC<{ board: PuzzleBoard | null; onContinue: () => void; onHeight: (px: number) => void }> = ({
  board,
  onContinue,
  onHeight,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = board !== null;
  useEffect(() => {
    onHeight(open ? ref.current?.offsetHeight ?? 0 : 0);
    if (open) button.current?.focus({ preventScroll: true });
  }, [open, onHeight]);
  return (
    <div ref={ref} className="pz-foot" data-open={open || undefined} data-testid="warmup-feedback-banner" aria-hidden={!open}>
      <div className="pz-foot-text" role="status">
        {board && (
          <>
            <b>{board.title}</b>
            <p>{board.explanation}</p>
          </>
        )}
      </div>
      <PixelGoldButton ref={button} data-testid="warmup-continue-btn" disabled={!open} onClick={onContinue}>
        متابعة
      </PixelGoldButton>
    </div>
  );
};
