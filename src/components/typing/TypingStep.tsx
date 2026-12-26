/** Writing the hidden words of a level: the page above, the strip and the letters below. */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { HADITH_STAGES, type HadithStage } from '../../data/hadithJibril';
import type { CharacterCue } from '../../logic/characterCues';
import { formatHadithText } from '../../logic/lessonEngine';
import type { MnemonicTier, MnemonicTierEvaluation } from '../../logic/mnemonicEngine';
import { evaluateRun, hiddenWords, isLastLetter, runLine, showLetter, startRun, typeText, typingPages, type TypingPageSpec, type TypingRun } from '../../logic/typingRun';
import { playSoundEffect } from '../../utils/sound';
import { sparkAround, useLater } from '../puzzles/motion';
import { tapLight } from '../ui/haptics';
import { LetterBoard } from './LetterBoard';
import { follow, TypingFrame } from './TypingFrame';
import { TypingPage } from './TypingPage';

const PHONE_KEYBOARD_KEY = 'hadithduo_typing_phone_keyboard';
const SHAKE_MS = 520;
const GLOW_MS = 260;
/** The last word of a page is seen before the page is turned. */
const TURN_MS = 1100;

const savedPhoneChoice = () => {
  try {
    return window.localStorage.getItem(PHONE_KEYBOARD_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * The width of every hidden word in em, so its slot is exactly as wide and no line ever moves.
 * Measured outside the page's text, in one go: the words are never left in the document.
 */
function measureWords(prose: HTMLElement, page: TypingPageSpec, tashkeel: boolean): number[] {
  const ghost = prose.cloneNode(false) as HTMLElement;
  ghost.removeAttribute('data-testid');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;top:0;right:0';
  const spans = page.tokens.map((token) => {
    if (!token.isBlank) return null;
    const span = document.createElement('span');
    span.style.display = 'inline-block';
    span.textContent = formatHadithText(token.displayWord, tashkeel);
    ghost.append(span, ' ');
    return span;
  });
  prose.parentElement!.append(ghost);
  const size = parseFloat(getComputedStyle(ghost).fontSize) || 1;
  const widths = spans.map((span) => (span ? Math.ceil((span.getBoundingClientRect().width / size) * 1000) / 1000 : 0));
  ghost.remove();
  return widths;
}

interface TypingStepProps {
  stage: HadithStage;
  tier: MnemonicTier;
  tashkeel: boolean;
  soundEnabled: boolean;
  charactersEnabled: boolean;
  reduced: boolean;
  steps: { labels: string[]; done: number; current: number } | null;
  dawn: number;
  onFinish: (evaluation: MnemonicTierEvaluation, words: number, hints: number) => void;
  onExit: () => void;
}

export const TypingStep: React.FC<TypingStepProps> = ({ stage, tier, tashkeel, soundEnabled, charactersEnabled, reduced, steps, dawn, onFinish, onExit }) => {
  const pages = useMemo(() => typingPages(stage, tier, HADITH_STAGES), [stage, tier]);
  const words = useMemo(() => hiddenWords(pages), [pages]);
  const [run, setRun] = useState(() => startRun(words));
  /** The latest run: two fast keys may come before React draws the first. */
  const latest = useRef(run);
  const [pageIndex, setPageIndex] = useState(0);
  const [mood, setMood] = useState<'good' | 'bad' | null>(null);
  const [streak, setStreak] = useState(0);
  const [phone, setPhone] = useState(savedPhoneChoice);
  const [widths, setWidths] = useState<number[]>([]);
  /** While the strip shakes or the page turns, nothing is written. */
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // The strip keeps its shade as long with reduced motion: only the movement goes.
  const later = useLater(false);

  const page = pages[pageIndex];
  const before = pageIndex === 0 ? 0 : words.filter((w) => w.section !== page.section).length;
  const total = words.filter((w) => w.section === page.section).length;
  const solved = Math.min(total, run.at - before);
  const growing = tier === 4;
  const solvedRef = useRef(solved);
  solvedRef.current = solved;

  const commit = (next: TypingRun) => {
    latest.current = next;
    setRun(next);
  };

  const write = (raw: string, submit = false) => {
    if (busy.current) return;
    const step = typeText(latest.current, words, raw, submit);
    commit(step.run);
    if (step.result === 'wrong') {
      playSoundEffect('wrong', soundEnabled);
      busy.current = true;
      setMood('bad');
      setStreak(0);
      later(SHAKE_MS, () => {
        busy.current = false;
        setMood(null);
        commit({ ...latest.current, typed: step.keep });
      });
    } else if (step.result === 'right') {
      const { at } = step.run;
      playSoundEffect(at < words.length ? 'correct' : 'complete', soundEnabled);
      setMood('good');
      setStreak((n) => n + 1);
      later(GLOW_MS, () => setMood((m) => (m === 'good' ? null : m)));
      if (at === words.length) {
        busy.current = true;
        const { cold, main } = step.run.hints;
        later(TURN_MS, () => onFinish(evaluateRun(tier, words, step.run), words.length, cold + main));
      } else if (words[at].section !== words[at - 1].section) {
        busy.current = true;
        later(TURN_MS, () => {
          busy.current = false;
          setPageIndex((i) => i + 1);
        });
      }
    }
  };

  const letter = (key: string) => {
    tapLight();
    write(latest.current.typed + key);
  };
  const erase = () => {
    tapLight();
    write([...latest.current.typed].slice(0, -1).join(''));
  };
  const hint = () => {
    if (busy.current) return;
    tapLight();
    commit(showLetter(latest.current, words));
  };
  const togglePhone = () => {
    const next = !phone;
    // The keyboard opens or closes only when the strip gets the focus again, within the same press.
    input.current?.blur();
    flushSync(() => setPhone(next));
    input.current?.focus({ preventScroll: true });
    try {
      window.localStorage.setItem(PHONE_KEYBOARD_KEY, next ? '1' : '0');
    } catch {
      // The choice then lasts for this level only.
    }
  };

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (growing) return;
    const measure = () => {
      const prose = scroller.current?.querySelector<HTMLElement>('[data-typing-page]');
      if (prose) setWidths(measureWords(prose, page, tashkeel));
    };
    measure();
    let shown = true;
    // Again once Amiri has arrived.
    void document.fonts?.ready.then(() => shown && measure());
    return () => {
      shown = false;
    };
  }, [page, tashkeel, growing]);

  const followSlot = useCallback(() => follow(scroller.current?.querySelector('[aria-current]') ?? null, scroller.current, reduced), [reduced]);
  useEffect(followSlot, [followSlot, run.at, pageIndex, widths]);
  useEffect(() => {
    // In braces: a recent Chrome returns a promise here, which React would take for a cleanup.
    scroller.current?.scrollTo(0, 0);
  }, [pageIndex]);
  useEffect(() => {
    if (run.at === 0) return;
    const written = scroller.current?.querySelectorAll('.ty-word');
    if (written?.length) sparkAround(written[solvedRef.current - 1] ?? null, 8, reduced);
  }, [run.at, reduced]);

  const active = words[run.at];
  const cue: CharacterCue = { who: 'student', state: 'idle', rest: 'idle', line: null, key: 'typing' };
  return (
    <TypingFrame
      stepKey="typing"
      testId="mnemonic-recall-workspace"
      title={page.title}
      line={runLine(run.line, total - solved)}
      steps={steps}
      dawn={dawn}
      cast={charactersEnabled ? { cue, streak, flares: run.at } : null}
      ownsFocus
      onResize={followSlot}
      scroller={scroller}
      onExit={onExit}
      bottom={
        <LetterBoard
          input={input}
          typed={run.typed}
          mood={mood}
          phone={phone}
          lastLetter={isLastLetter(run, words)}
          callHint={run.tries >= 2 && mood === null && run.shown < (active?.token.normalizedExpected.length ?? 0)}
          onText={(raw) => write(raw)}
          onEnter={() => write(latest.current.typed, true)}
          onLetter={letter}
          onErase={erase}
          onHint={hint}
          onTogglePhone={togglePhone}
        />
      }
    >
      <TypingPage key={page.section} page={page} solved={solved} shown={run.shown} active={solved < total} tashkeel={tashkeel} growing={growing} widths={widths} />
    </TypingFrame>
  );
};
