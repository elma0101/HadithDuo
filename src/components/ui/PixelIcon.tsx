import React from 'react';

/** Sizes in art pixels (public/ui); always shown at 2 CSS px per art pixel. */
const ART = {
  'i-again': [11, 9],
  'i-back': [10, 8],
  'i-bell-off': [11, 10],
  'i-check': [7, 5],
  'i-clock': [11, 11],
  'i-erase': [11, 7],
  'i-find': [9, 9],
  'i-lock': [8, 9],
  'i-moon': [11, 11],
  'i-phone': [11, 9],
  'i-play-ink': [8, 8],
  'i-speak': [10, 9],
  'i-sun': [11, 11],
  'i-sunrise': [11, 10],
  'i-tune': [10, 9],
  'day-on': [16, 14],
  'day-off': [16, 14],
  'day-safe': [16, 14],
  'mark-on': [11, 11],
  'mark-off': [11, 11],
} as const;

export type PixelIconName = keyof typeof ART;

/** A small pixel drawing. Decorative: the text beside it, or the button's label, says the same. */
export const PixelIcon: React.FC<{ name: PixelIconName; className?: string }> = ({ name, className = '' }) => (
  <i
    aria-hidden="true"
    className={`tb-ic ${className}`}
    data-icon={name}
    style={{ width: ART[name][0] * 2, height: ART[name][1] * 2, backgroundImage: `url(/ui/${name}.png)` }}
  />
);
