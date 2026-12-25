import React from 'react';
import { toArabicDigits } from '../../logic/manuscriptMap';

/** One small star per step of the card, lit once the step is finished. */
export const StepPips: React.FC<{ labels: string[]; done: number; current: number }> = ({ labels, done, current }) => (
  <div
    className="pz-pips"
    role="img"
    data-testid="new-card-step-trail"
    data-done={done}
    aria-label={`الخطوة ${toArabicDigits(current + 1)} من ${toArabicDigits(labels.length)}: ${labels[current] ?? ''}`}
  >
    {labels.map((label, i) => (
      <i key={label} data-on={i < done || undefined} data-now={i === current || undefined} />
    ))}
  </div>
);
