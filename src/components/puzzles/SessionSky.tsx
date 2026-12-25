/**
 * The setting of a new card: one tall sky that moves up with each finished step (night to
 * sunrise) and two cloud layers that drift slowly and get brighter. Decorative only.
 */
import React, { useEffect, useState } from 'react';
import { onAppBackground, onAppForeground } from '../../utils/appLifecycle';

const SKY_ART = { width: 240, height: 730 };
export const SKY_STEPS = 6;
/** 122 CSS px at 2 CSS px per art pixel; less on a tall phone, so the picture still covers the last step. */
const SKY_STEP_ART = 61;
const MAX_VIEW_ART = 500;

/** Whole CSS px per art pixel (2 on phones) and art pixels per step, for a screen size. */
export function skyLayout(width: number, height: number): { scale: number; step: number } {
  const scale = Math.max(2, Math.ceil(height / MAX_VIEW_ART), Math.ceil(width / SKY_ART.width));
  return { scale, step: Math.min(SKY_STEP_ART, Math.floor((SKY_ART.height - height / scale) / SKY_STEPS)) };
}

const currentLayout = () => (typeof window === 'undefined' ? skyLayout(0, 0) : skyLayout(window.innerWidth, window.innerHeight));

/** False in the background: nothing moves when nobody looks. */
function useInForeground(): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const sync = () => setShown(!document.hidden);
    const offBackground = onAppBackground(() => setShown(false));
    const offForeground = onAppForeground(() => setShown(true));
    document.addEventListener('visibilitychange', sync);
    return () => {
      offBackground();
      offForeground();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return shown;
}

/** The tall picture at its place for `dawn`. */
const SkyArt: React.FC<{ dawn: number }> = ({ dawn }) => {
  const [{ scale, step: stepArt }, setLayout] = useState(currentLayout);
  useEffect(() => {
    const onResize = () => setLayout(currentLayout());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return (
    <div
      className="pz-sky-art"
      style={{
        width: SKY_ART.width * scale,
        height: SKY_ART.height * scale,
        marginLeft: (-SKY_ART.width * scale) / 2,
        transform: `translateY(${-Math.round(stepOf(dawn) * stepArt) * scale}px)`,
      }}
    />
  );
};

const stepOf = (dawn: number) => Math.min(1, Math.max(0, dawn)) * SKY_STEPS;

/**
 * Behind a fixed header: the same sky again, over the content, so what scrolls up fades out
 * below the header instead of running under the status bar.
 */
export const SkyVeil: React.FC<{ dawn: number }> = ({ dawn }) => (
  <div className="pz-veil" aria-hidden="true">
    <SkyArt dawn={dawn} />
  </div>
);

/** `dawn`: 0 (night) to 1 (sunrise). `calm`: no stars behind text. `still`: out of sight, nothing moves. */
export const SessionSky: React.FC<{ dawn: number; calm?: boolean; still?: boolean }> = ({ dawn, calm = false, still = false }) => {
  const moving = useInForeground() && !still;
  // The clouds go on from where they were on the screen before.
  const [drift] = useState(() => ({ animationDelay: `${-Math.round(typeof performance === 'undefined' ? 0 : performance.now())}ms` }));
  const step = stepOf(dawn);
  return (
    <div className={`pz-sky ${calm ? 'is-calm' : ''}`} aria-hidden="true" data-testid="session-sky" data-paused={!moving || undefined}>
      <SkyArt dawn={dawn} />
      <div className="pz-cloud is-far" style={{ ...drift, filter: `brightness(${0.5 + step * 0.085}) saturate(${0.8 + step * 0.04})` }} />
      <div className="pz-cloud is-near" style={{ ...drift, filter: `brightness(${0.7 + step * 0.06})` }} />
    </div>
  );
};
