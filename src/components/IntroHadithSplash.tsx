import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WELCOME_HADITH } from '../data/welcomeHadith';
import { requestDesktopFullscreen } from '../utils/fullscreen';
import { playSoundEffect } from '../utils/sound';
import { tapLight } from './ui/haptics';
import { LivingSplashScene, type LivingSplashHandle } from './splash/LivingSplashScene';
import titleSvg from './splash/title.svg?raw';
import {
  ARRIVE_AT,
  PORTRAIT_LAYOUT,
  TITLE_LEAVES_AT,
  WIDE_FADE_AT,
  WIDE_LAYOUT,
  splashGeometry,
  toArt,
  type Box,
} from '../logic/splashAnimation';

/**
 * Opening (living splash, docs/design/splash): the teacher and the student on their rug, the
 * title in calligraphy and one pixel button. Pressing it lights the lantern and lifts the view
 * into the night sky (portrait; wide screens fade), then the welcome hadith when it is due
 * (over the empty sky, no character in view), then the path, already open underneath.
 * A tap during this goes straight to the path.
 */

/** The words on the button. [OWNER: change them here if you choose others.] */
export const SPLASH_BUTTON_LABEL = 'هيّا نبدأ';

const HADITH_MS = 1600;
const ARRIVE_FADE_MS = 450;
const SKIP_FADE_MS = 250;

/** Portrait screens get the tall picture. */
const portraitQuery = '(max-aspect-ratio: 1/1)';

/** The title's outlines, inline: hidden from screen readers (the heading carries the words); each vowel mark gets its turn. */
const TITLE_MARKUP = (() => {
  let k = 0;
  return titleSvg
    .replace(' role="img" aria-label="الأربعون النووية"', ' aria-hidden="true" focusable="false"')
    .replace(/<path d=/g, () => `<path style="--k:${k++}" d=`);
})();

interface IntroHadithSplashProps {
  soundEnabled: boolean;
  /** Show the welcome hadith after the press. */
  withHadith: boolean;
  onUserInteraction: () => void;
  onFinish: () => void;
}

type Phase = 'scene' | 'pressed' | 'hadith';

const prefersReducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const viewSize = () => ({ w: window.innerWidth || 390, h: window.innerHeight || 844 });

export const IntroHadithSplash: React.FC<IntroHadithSplashProps> = ({ soundEnabled, withHadith, onUserInteraction, onFinish }) => {
  const [phase, setPhase] = useState<Phase>('scene');
  const [leaving, setLeaving] = useState<number | null>(null);
  const [sceneGone, setSceneGone] = useState<false | 'fade' | 'now'>(false);
  const [layout] = useState(() => (typeof window !== 'undefined' && window.matchMedia?.(portraitQuery).matches ? PORTRAIT_LAYOUT : WIDE_LAYOUT));
  const [reduced] = useState(prefersReducedMotion);
  const [view, setView] = useState(viewSize);
  const [hadithBox, setHadithBox] = useState<Box | null>(null);
  const sceneRef = useRef<LivingSplashHandle>(null);
  const hadithRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef(false);
  const doneRef = useRef(false);
  const timers = useRef<number[]>([]);
  const geometry = splashGeometry(layout, view.w, view.h);

  useEffect(() => {
    const onResize = () => setView(viewSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  /** Into the app: the path is already there underneath; the splash fades away. */
  const leave = useCallback(
    (fadeMs: number) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setLeaving(fadeMs);
      window.setTimeout(onFinish, fadeMs);
    },
    [onFinish]
  );

  const showHadith = useCallback(() => {
    if (doneRef.current) return;
    // Never a character beside a hadith: if the climb is not over (late frames, missing layers), hide the scene.
    if (!sceneRef.current?.settle()) setSceneGone('now');
    setPhase('hadith');
    later(HADITH_MS, () => leave(ARRIVE_FADE_MS));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leave]);

  /** The button (or Enter, Space, Escape): once only, from the very first moment. */
  const press = useCallback(() => {
    if (pressedRef.current) return;
    pressedRef.current = true;
    requestDesktopFullscreen();
    onUserInteraction();
    playSoundEffect('welcome', soundEnabled);
    tapLight();
    setPhase('pressed');
    if (reduced) {
      // The still picture, then a plain fade.
      if (withHadith) {
        showHadith();
      } else leave(ARRIVE_FADE_MS);
      return;
    }
    sceneRef.current?.press();
    if (layout.kind === 'portrait') {
      later(ARRIVE_AT * 1000, () => (withHadith ? showHadith() : leave(ARRIVE_FADE_MS)));
    } else if (withHadith) {
      later(WIDE_FADE_AT * 1000, () => setSceneGone('fade'));
      later(WIDE_FADE_AT * 1000 + ARRIVE_FADE_MS, showHadith);
    } else {
      later(WIDE_FADE_AT * 1000, () => leave(ARRIVE_FADE_MS));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, reduced, withHadith, soundEnabled, onUserInteraction, leave, showHadith]);

  /** After the press, any tap or key goes straight to the path. */
  const skip = useCallback(() => {
    requestDesktopFullscreen();
    leave(SKIP_FADE_MS);
  }, [leave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (phase === 'scene') press();
        else skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, press, skip]);

  // The welcome hadith: no star behind its words.
  useLayoutEffect(() => {
    if (phase !== 'hadith' || !hadithRef.current) return;
    const r = hadithRef.current.getBoundingClientRect();
    const a = toArt(geometry, r.left, r.top);
    const b = toArt(geometry, r.right, r.bottom);
    setHadithBox({ x0: Math.floor(a.x) - 4, y0: Math.floor(a.y) - 4, x1: Math.ceil(b.x) + 4, y1: Math.ceil(b.y) + 4 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, view]);

  const hasQuotes = WELCOME_HADITH.text.startsWith('«') && WELCOME_HADITH.text.endsWith('»');
  const innerHadith = hasQuotes ? WELCOME_HADITH.text.slice(1, -1) : WELCOME_HADITH.text;
  const leaveAt = `${TITLE_LEAVES_AT * 1000}ms`;
  const off = phase !== 'scene';

  return (
    <div
      role="region"
      aria-label={phase === 'hadith' ? 'الحديث الترحيبي' : 'الأربعون النووية'}
      data-testid="intro-hadith-splash"
      data-phase={phase}
      data-layout={layout.kind}
      className={`ui-splash fixed inset-0 z-50 bg-[#14172b] ${off ? 'cursor-pointer' : ''}`}
      style={leaving !== null ? { opacity: 0, pointerEvents: 'none', transition: `opacity ${leaving}ms ease` } : undefined}
      onClick={off ? skip : undefined}
    >
      <div
        className="absolute inset-0"
        data-testid="opening-scene"
        style={sceneGone ? { opacity: 0, transition: sceneGone === 'now' ? 'none' : `opacity ${ARRIVE_FADE_MS}ms ease` } : undefined}
        onPointerDown={off ? undefined : (e) => sceneRef.current?.touch(e.clientX, e.clientY)}
      >
        <LivingSplashScene ref={sceneRef} layout={layout} geometry={geometry} still={reduced} textBox={phase === 'hadith' ? hadithBox : null} />
      </div>

      <h1
        className="ui-splash-title"
        data-testid="splash-title"
        data-off={off || undefined}
        aria-hidden={off || undefined}
        style={{
          left: geometry.title.left,
          top: geometry.title.top,
          width: geometry.title.width,
          height: geometry.title.height,
          transitionDelay: off && !reduced ? leaveAt : undefined,
        }}
      >
        <span className="sr-only">الأربعون النووية</span>
        <span className="contents" dangerouslySetInnerHTML={{ __html: TITLE_MARKUP }} />
      </h1>

      <div
        className="ui-splash-enter absolute inset-x-0 bottom-[calc(40px+env(safe-area-inset-bottom))] flex justify-center"
        data-off={off || undefined}
        style={off && !reduced ? { transitionDelay: leaveAt } : undefined}
      >
        <button
          type="button"
          className="ui-pixel-btn"
          data-testid="splash-enter"
          data-down={off || undefined}
          autoFocus
          onClick={(e) => {
            e.stopPropagation();
            press();
          }}
        >
          <b>{SPLASH_BUTTON_LABEL}</b>
          <i aria-hidden="true" />
        </button>
      </div>

      {phase === 'hadith' && (
        <div ref={hadithRef} className="ui-splash-hadith absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto max-w-3xl px-6 text-center space-y-6" dir="rtl">
          <p className="text-sm sm:text-base font-semibold text-[#f2b857]">{WELCOME_HADITH.leadIn}</p>
          <p
            data-testid="welcome-hadith-text"
            className="font-hadith text-3xl sm:text-5xl text-[#faeccb] leading-[2.1] text-balance drop-shadow-[0_2px_16px_rgba(14,16,32,0.7)]"
          >
            {hasQuotes ? (
              <>
                <span className="text-[#f2b857]">«</span>
                <span>{innerHadith}</span>
                <span className="text-[#f2b857]">»</span>
              </>
            ) : (
              WELCOME_HADITH.text
            )}
          </p>
          <p className="text-xs sm:text-sm text-[#989ec2]">{WELCOME_HADITH.source}</p>
          <div className="pt-4">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                skip();
              }}
              className="text-xs font-semibold text-[#faeccb]/90 hover:text-[#faeccb] border border-[#f2b857]/35 hover:border-[#f2b857] bg-[#181b30]/75 hover:bg-[#f2b857]/15 px-5 py-2.5 rounded-lg transition-colors cursor-pointer"
            >
              دخول سريع
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
