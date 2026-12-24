import React from 'react';

/** The illuminated page: every hadith text of a session is written on it. */
export const HadithPage = React.forwardRef<
  HTMLDivElement,
  { lit?: boolean; words: number; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>
>(({ lit = false, words, className = '', children, ...rest }, ref) => (
  <div
    ref={ref}
    data-solid=""
    className={`pz-obj pz-page ${lit ? 'is-lit' : ''} ${words > 28 ? 'is-longest' : words > 18 ? 'is-long' : ''} ${className}`}
    {...rest}
  >
    {children}
  </div>
));
HadithPage.displayName = 'HadithPage';
