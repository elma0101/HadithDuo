import { BUTTON_SOUNDS, type ButtonSound } from '../logic/buttonSound';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  // Suspended, or interrupted by a call (iOS).
  if (audioCtx && audioCtx.state !== 'running' && audioCtx.state !== 'closed') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

let deviceSilent = false;
/** The phone is on silent or vibrate: no effect is heard (the hadith audio is not an effect). */
export function setDeviceSilent(silent: boolean): void {
  deviceSilent = silent;
}
export const isDeviceSilent = (): boolean => deviceSilent;

/** Suspends the effects context (app in the background); the next effect resumes it. */
export function suspendSoundEffects(): void {
  if (audioCtx && audioCtx.state === 'running') audioCtx.suspend().catch(() => {});
}

/** On a touch: wakes the context and loads the button sounds, once. */
export function unlockSoundEffects(): void {
  const ctx = getAudioContext();
  if (ctx) loadButtonFiles(ctx);
}

// ---- the button sounds: public/sounds/ui/ --------------------------------------------------
/** One volume for all the files: their loudness is already balanced. */
const BUTTON_VOLUME = 1;
const SAME_KIND_MS = 40;
/** A press waits this long at most for its file; later the sound would be a surprise. */
const LATE_MS = 250;
/** Each press of `key` changes the speed by up to 4%. */
const KEY_SPEED = 0.04;

const files = new Map<ButtonSound, AudioBuffer>();
let filesReady: Promise<unknown> | null = null;
const playedAt = new Map<ButtonSound, number>();

function loadButtonFiles(ctx: AudioContext): Promise<unknown> {
  filesReady ??= Promise.all(
    BUTTON_SOUNDS.map(async (kind) => {
      try {
        const response = await fetch(`/sounds/ui/${kind}.wav`);
        if (response.ok) files.set(kind, await ctx.decodeAudioData(await response.arrayBuffer()));
      } catch {
        // This button stays silent.
      }
    })
  );
  return filesReady;
}

/** Plays the file. Whether it may be heard is decided in `buttonSounds.ts`. */
export function playButtonFile(kind: ButtonSound, volume = 1): void {
  const now = performance.now();
  if (now - (playedAt.get(kind) ?? -Infinity) < SAME_KIND_MS) return;
  playedAt.set(kind, now);
  const ctx = getAudioContext();
  if (!ctx) return;
  const play = () => {
    const buffer = files.get(kind);
    if (!buffer || performance.now() - now > LATE_MS) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (kind === 'key') source.playbackRate.value = 1 + (Math.random() * 2 - 1) * KEY_SPEED;
    const gain = ctx.createGain();
    gain.gain.value = BUTTON_VOLUME * volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
  };
  if (files.has(kind)) play();
  else void loadButtonFiles(ctx).then(play);
}

// ---- the other effects ---------------------------------------------------------------------

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

function playTransitionWhoosh(durationSec = 0.28, gainPeak = 0.032) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1400, ctx.currentTime + durationSec);
    filter.Q.setValueAtTime(1.4, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(gainPeak, ctx.currentTime + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(ctx.currentTime);
    src.stop(ctx.currentTime + durationSec + 0.02);
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

let effects = 0;
/** How many effects have started: a button that has just played one makes no sound of its own. */
export const effectsPlayed = (): number => effects;

export function playSoundEffect(kind: 'correct' | 'wrong' | 'match' | 'complete' | 'welcome', enabled: boolean) {
  if (!enabled || deviceSilent) return;
  effects += 1;

  switch (kind) {
    case 'welcome':
      playTransitionWhoosh(0.26);
      playTone(660, 0.18, 'sine', 0.06, 0.03);
      break;
    case 'match':
      playTone(587.33, 0.1, 'triangle', 0.09, 0);
      playTone(783.99, 0.14, 'triangle', 0.09, 0.06);
      break;
    case 'correct':
      playTone(523.25, 0.11, 'triangle', 0.1, 0);
      playTone(659.25, 0.16, 'triangle', 0.11, 0.07);
      break;
    case 'wrong':
      playTone(240, 0.14, 'sawtooth', 0.05, 0);
      playTone(195, 0.18, 'sawtooth', 0.05, 0.09);
      break;
    case 'complete':
      playTone(523.25, 0.12, 'triangle', 0.1, 0);
      playTone(659.25, 0.12, 'triangle', 0.1, 0.09);
      playTone(783.99, 0.14, 'triangle', 0.1, 0.18);
      playTone(1046.5, 0.28, 'triangle', 0.12, 0.27);
      break;
  }
}
