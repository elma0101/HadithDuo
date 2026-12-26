/**
 * One listener for the sounds of every button (the rule is in `logic/buttonSound.ts`).
 * `click`, so a finger that scrolls a list makes no sound, and the keyboard and screen readers
 * work too. Only `key` sounds as soon as the finger is down.
 */
import { buttonSoundFor, type ButtonSound, type SoundMoment } from '../logic/buttonSound';
import { effectsPlayed, isDeviceSilent, playButtonFile, unlockSoundEffects } from './sound';

export type AppSoundState = Omit<SoundMoment, 'deviceSilent'>;

let readState: () => AppSoundState = () => ({ soundEnabled: false, voiceActive: false, recording: false });
const moment = (): SoundMoment => ({ ...readState(), deviceSilent: isDeviceSilent() });

/** The press of a button or of its keyboard shortcut: heard once its work is done, unless that played an effect. */
export function pressSound(sound: string | null, disabled = false): void {
  const before = moment();
  const effects = effectsPlayed();
  window.setTimeout(() => {
    const kind = buttonSoundFor({ sound, disabled, before, after: moment(), effectPlayed: effectsPlayed() !== effects });
    if (kind) playButtonFile(kind);
  }, 0);
}

/** A sound that waits for nothing: a tile under the finger, a number of a wheel. */
export function playButtonSound(sound: ButtonSound, volume = 1): void {
  const now = moment();
  if (buttonSoundFor({ sound, disabled: false, before: now, after: now, effectPlayed: false })) playButtonFile(sound, volume);
}

/** The closest element that says something about its sound (the dimmed screen behind a sheet is no button). */
function pressed(event: Event): { sound: string | null; disabled: boolean } | null {
  const el = event.target instanceof Element ? event.target.closest('button, [role="button"], [data-sound]') : null;
  if (!el) return null;
  const disabled = (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
  return { sound: el.getAttribute('data-sound'), disabled };
}

export function attachButtonSounds(state: () => AppSoundState): () => void {
  readState = state;
  /**
   * All was said when the finger came down: a key was heard, or the button is silent. The click
   * that follows adds nothing, even on the tile that has just slid under the finger, or on a
   * letter that ended a word and is an ordinary key again.
   */
  let settled = false;

  const unlock = () => {
    settled = false;
    if (readState().soundEnabled && !isDeviceSilent()) unlockSoundEffects();
  };
  const onPointerDown = (event: PointerEvent) => {
    unlock();
    const press = pressed(event);
    settled = press?.sound === 'none';
    if (press?.sound !== 'key' || press.disabled || !event.isPrimary || event.button !== 0) return;
    settled = true;
    playButtonSound('key');
  };
  const onClick = (event: MouseEvent) => {
    const press = settled ? null : pressed(event);
    settled = false;
    if (press) pressSound(press.sound, press.disabled);
  };

  const options = { capture: true, passive: true };
  window.addEventListener('pointerdown', onPointerDown, options);
  window.addEventListener('keydown', unlock, options);
  window.addEventListener('click', onClick, options);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, options);
    window.removeEventListener('keydown', unlock, options);
    window.removeEventListener('click', onClick, options);
  };
}
