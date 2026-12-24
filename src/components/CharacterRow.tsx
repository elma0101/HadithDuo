/**
 * A character with its bubble, in a row of fixed height (characters prompt §5). Screens only
 * pass a cue (from logic/characterCues.ts); this component never decides an animation.
 *
 * Small screens: when a step opens (`fitKey` changes), the row is hidden for that step if it
 * would push the step's main button, visible without scrolling today, out of view.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { characterFitsAboveFold } from '../characters/characterSize';
import { INITIAL_CUE_MEMORY, type CharacterCue, type CueMemory } from '../logic/characterCues';
import { PixelCharacter, useCharacterSize } from './PixelCharacter';

function scrollOrigin(el: HTMLElement): { top: number; height: number } {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
      const rect = node.getBoundingClientRect();
      return { top: rect.top - node.scrollTop, height: node.clientHeight };
    }
  }
  return { top: -window.scrollY, height: window.innerHeight };
}

/** Bottom of the first group of main buttons found in `scope`, from the top of the scrolled content. */
function mainButtonBottom(scope: HTMLElement, selectors: readonly string[]): { bottom: number; viewportHeight: number } | null {
  for (const selector of selectors) {
    const found = [...scope.querySelectorAll<HTMLElement>(selector)];
    if (found.length === 0) continue;
    const origin = scrollOrigin(scope);
    const bottom = Math.max(...found.map((el) => el.getBoundingClientRect().bottom));
    return { bottom: bottom - origin.top, viewportHeight: origin.height };
  }
  return null;
}

/** Keeps the cue memory of one screen (same event → same line; never the same line twice). */
export function useCueMemory(compute: (memory: CueMemory) => CharacterCue & { memory: CueMemory }): CharacterCue {
  const memory = useRef<CueMemory>(INITIAL_CUE_MEMORY);
  const cue = compute(memory.current);
  memory.current = cue.memory;
  return cue;
}

export interface CharacterRowProps {
  cue: CharacterCue;
  enabled: boolean;
  /** Identifies the step; the small-screen decision is made once per value. */
  fitKey: string;
  /** Element holding the main buttons (CSS selector). */
  fitScope: string;
  /** Main buttons, most specific first (the first group found is used). */
  mainButtons: readonly string[];
  /** How far the base overlaps the card below (CSS px). */
  overlap?: number;
  testId?: string;
  className?: string;
}

export const CharacterRow: React.FC<CharacterRowProps> = ({
  cue,
  enabled,
  fitKey,
  fitScope,
  mainButtons,
  overlap = 0,
  testId = 'character-row',
  className = '',
}) => {
  const size = useCharacterSize();
  const rowCost = size - overlap;
  const [fit, setFit] = useState<{ key: string; hidden: boolean } | null>(null);
  const [fontsReady, setFontsReady] = useState(
    () => typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded'
  );
  const hidden = fit?.key === fitKey && fit.hidden;

  // Text is measured with its real font: decide again once web fonts have loaded.
  useLayoutEffect(() => {
    if (fontsReady || !document.fonts) return;
    let alive = true;
    void document.fonts.ready.then(() => {
      if (!alive) return;
      setFontsReady(true);
      setFit(null);
    });
    return () => {
      alive = false;
    };
  }, [fontsReady]);

  // Decide once per step, before paint, so the row never jumps within a step.
  useLayoutEffect(() => {
    if (!enabled || fit?.key === fitKey) return;
    const scope = document.querySelector<HTMLElement>(fitScope);
    const main = scope ? mainButtonBottom(scope, mainButtons) : null;
    const fits = characterFitsAboveFold({
      mainBottom: main?.bottom ?? null,
      rowShown: true,
      rowCost,
      viewportHeight: main?.viewportHeight ?? Infinity,
    });
    setFit({ key: fitKey, hidden: !fits });
  }, [enabled, fitKey, fit, rowCost, fitScope, mainButtons]);

  if (!enabled || hidden) return null;

  return (
    <div
      data-testid={testId}
      data-character={cue.who}
      data-character-state={cue.state}
      aria-hidden="true"
      className={`pointer-events-none select-none relative z-20 flex items-start gap-2 ${className}`}
      style={{ height: size, marginBottom: overlap ? -overlap : undefined }}
    >
      <div key={cue.who} className="character-swap shrink-0">
        <PixelCharacter who={cue.who} state={cue.state} rest={cue.rest} playKey={cue.key} size={size} />
      </div>
      {cue.line && (
        <p
          key={cue.key}
          data-testid="character-bubble"
          className="character-swap mt-2 max-w-[15rem] rounded-2xl rounded-tr-sm border border-[#f2b857]/35 bg-[#181c34]/95 px-3 py-1.5 text-xs sm:text-sm font-semibold leading-relaxed text-[#faeccb] shadow-[0_8px_24px_rgba(6,8,18,0.6)]"
        >
          {cue.line}
        </p>
      )}
    </div>
  );
};
