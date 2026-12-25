import { useEffect, useRef } from 'react';

const DIGITS = '1234١٢٣٤';

/** Keys 1–4 (or ١–٤) choose an answer, as before the puzzles. */
export function useDigitChoice(choose: (index: number) => void): void {
  const latest = useRef(choose);
  latest.current = choose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
      const i = DIGITS.indexOf(e.key);
      if (i < 0) return;
      e.preventDefault();
      latest.current(i % 4);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
