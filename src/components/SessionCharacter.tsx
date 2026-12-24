/**
 * The character row on top of the session card (characters prompt §3, §5). It only turns
 * the session situation into a cue (`characterCue`) and draws it; it never decides an
 * animation itself. The row keeps the same height for the whole step, bubble or not, and
 * renders nothing at all when the setting is off.
 *
 * Small screens: when a step opens, the row is hidden for that step if it would push the
 * step's main button (visible without scrolling today) out of view.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { characterFitsAboveFold } from '../characters/characterSize';
import { characterCue, INITIAL_CUE_MEMORY, type CueMemory, type SessionSituation } from '../logic/characterCues';
import { PixelCharacter, useCharacterSize } from './PixelCharacter';

/** How far the character's base overlaps the card border (CSS px). */
export const CHARACTER_OVERLAP_PX = 4;

/** The main button of each session state, most specific first (first group found wins). */
const MAIN_BUTTONS = [
  '[data-testid="tier1-start-practice-btn"]',
  '[data-testid="warmup-continue-btn"]',
  '[data-testid="warmup-check-btn"]',
  '[data-testid="oral-reveal-resume-btn"]',
  '[data-testid="flashcard-reveal-btn"]',
  '[data-testid^="rate-"]',
];

function scrollParent(el: HTMLElement): { top: number; height: number } {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
      const rect = node.getBoundingClientRect();
      return { top: rect.top - node.scrollTop, height: node.clientHeight };
    }
  }
  return { top: -window.scrollY, height: window.innerHeight };
}

/** Bottom of the main button from the top of the scrolled content, or null if none. */
function mainButtonBottom(card: HTMLElement): { bottom: number; viewportHeight: number } | null {
  for (const selector of MAIN_BUTTONS) {
    const found = [...card.querySelectorAll<HTMLElement>(selector)];
    if (found.length === 0) continue;
    const origin = scrollParent(card);
    const bottom = Math.max(...found.map((el) => el.getBoundingClientRect().bottom));
    return { bottom: bottom - origin.top, viewportHeight: origin.height };
  }
  return null;
}

export interface SessionCharacterProps {
  situation: SessionSituation;
  enabled: boolean;
}

export const SessionCharacter: React.FC<SessionCharacterProps> = ({ situation, enabled }) => {
  const memory = useRef<CueMemory>(INITIAL_CUE_MEMORY);
  const size = useCharacterSize();
  const rowCost = size - CHARACTER_OVERLAP_PX;
  const stepKey = `${situation.visit}|${situation.cardId}|${situation.step}|${situation.revealed}`;
  const [fit, setFit] = useState<{ key: string; hidden: boolean } | null>(null);
  const [fontsReady, setFontsReady] = useState(
    () => typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded'
  );
  const hidden = fit?.key === stepKey && fit.hidden;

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
    if (!enabled || fit?.key === stepKey) return;
    const card = document.querySelector<HTMLElement>('[data-testid="flashcard-card"]');
    const main = card ? mainButtonBottom(card) : null;
    const fits = characterFitsAboveFold({
      mainBottom: main?.bottom ?? null,
      rowShown: true,
      rowCost,
      viewportHeight: main?.viewportHeight ?? Infinity,
    });
    setFit({ key: stepKey, hidden: !fits });
  }, [enabled, stepKey, fit, rowCost]);

  if (!enabled || hidden) return null;

  // Same situation → same cue (re-renders keep the line); a new event picks a new line.
  const cue = characterCue(situation, memory.current);
  memory.current = cue.memory;

  return (
    <div
      data-testid="session-character"
      data-character={cue.who}
      data-character-state={cue.state}
      aria-hidden="true"
      className="pointer-events-none select-none relative z-20 flex items-start gap-2"
      style={{ height: size, marginBottom: -CHARACTER_OVERLAP_PX }}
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
