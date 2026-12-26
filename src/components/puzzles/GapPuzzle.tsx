import React, { useLayoutEffect, useRef, useState } from 'react';
import type { FlashcardFillBlankWarmup } from '../../content/types';
import { gapParts } from '../../logic/puzzleText';
import { HadithPage } from './HadithPage';
import { isNear, sparkAround, useGlide, useLater } from './motion';
import { PuzzleTile } from './PuzzleTile';
import type { ChoicePuzzleProps } from './types';
import { useDigitChoice } from './useDigitChoice';

const DROP_PX = 26;
const LIGHT_MS = 80;

/** The missing word is a card: dragged or tapped into the gap, it becomes ink and light crosses the sentence. */
export const GapPuzzle: React.FC<ChoicePuzzleProps & { warmup: FlashcardFillBlankWarmup }> = ({
  warmup,
  options,
  format,
  reduced,
  onCheck,
  onDone,
  onTouch,
}) => {
  const [dim, setDim] = useState<number | null>(null);
  const [placed, setPlaced] = useState<number | null>(null);
  const [litWord, setLitWord] = useState(-1);
  const [over, setOver] = useState(false);
  const [slotWidth, setSlotWidth] = useState<number>();
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLSpanElement>(null);
  const later = useLater(reduced);
  const glide = useGlide(root, reduced, 380);
  const { before, lead, trail, after } = gapParts(warmup);
  const total = before.length + 1 + after.length;
  const solved = placed !== null;

  // The gap is as wide as the widest card, so its size tells nothing.
  useLayoutEffect(() => {
    const measure = () => {
      const cards = [...(root.current?.querySelectorAll<HTMLElement>('.pz-word') ?? [])];
      if (cards.length) setSlotWidth(Math.max(...cards.map((c) => c.offsetWidth)) - 12);
    };
    measure();
    void document.fonts?.ready.then(measure);
  }, []);

  const put = (i: number): boolean => {
    setOver(false);
    if (solved || dim !== null) return false;
    if (onCheck(options[i]).result !== 'right') {
      setDim(i);
      later(900, () => setDim(null));
      return false; // it goes back at once
    }
    onTouch();
    glide();
    setPlaced(i);
    for (let k = 0; k < total; k++) later(300 + k * LIGHT_MS, () => setLitWord(k));
    later(300 + total * LIGHT_MS + 240, () => setLitWord(total));
    later(300, () => sparkAround(page.current, 18, reduced));
    later(180, onDone);
    return true;
  };
  useDigitChoice((i) => i < options.length && put(i));

  const word = (text: string, k: number) => (
    <span key={k} data-flip={`w${k}`} className="pz-w" data-on={litWord === k || undefined}>
      {format(text)}
    </span>
  );
  const spaced = (list: string[], from: number) =>
    list.map((w, i) => (
      <React.Fragment key={from + i}>
        {i > 0 && ' '}
        {word(w, from + i)}
      </React.Fragment>
    ));

  return (
    <div ref={root}>
      <HadithPage ref={page} words={total} lit={solved}>
        <p className="pz-had" data-testid="fill-blank-sentence">
          {spaced(before, 0)}
          {before.length > 0 && ' '}
          <span className="pz-nowrap">
            {lead}
            {placed === null ? (
              <span ref={slot} className="pz-slot" data-testid="inline-hadith-blank" data-over={over || undefined} style={{ width: slotWidth }} role="img" aria-label="كلمة ناقصة" />
            ) : (
              <span data-flip={`option-${placed}`} className="pz-w pz-ink" data-on={litWord === before.length || undefined}>
                {format(warmup.correctAnswer)}
              </span>
            )}
            {trail}
          </span>
          {after.length > 0 && ' '}
          {spaced(after, before.length + 1)}
        </p>
      </HadithPage>
      <div className="pz-tray" data-testid="ex2-fill-options">
        {options.map((option, i) => (
          <PuzzleTile
            answers
            key={option}
            id={`option-${i}`}
            text={format(option)}
            state={solved ? 'gone' : dim === i ? 'dim' : 'plain'}
            reduced={reduced}
            onTap={() => put(i)}
            onMove={(x, y) => slot.current && setOver(isNear(x, y, slot.current.getBoundingClientRect(), DROP_PX))}
            onDrop={(x, y) => (slot.current && isNear(x, y, slot.current.getBoundingClientRect(), DROP_PX) ? put(i) : false)}
            onCancel={() => setOver(false)}
          />
        ))}
      </div>
    </div>
  );
};
