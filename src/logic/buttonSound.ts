/**
 * Which sound a pressed button makes (pure). Buttons say it with `data-sound`; without it, `tap`.
 * The sounds are in `public/sounds/ui/`, and `utils/buttonSounds.ts` listens and plays.
 */
export const BUTTON_SOUNDS = ['main', 'tap', 'tab', 'on', 'off', 'open', 'back', 'key'] as const;
export type ButtonSound = (typeof BUTTON_SOUNDS)[number];

/** What decides if anything may be heard, at one moment. */
export interface SoundMoment {
  /** «المؤثرات الصوتية». */
  soundEnabled: boolean;
  /** A hadith is being read, or its audio is loading. */
  voiceActive: boolean;
  /** From the press on «سمّع بصوتك» until the recording has ended. */
  recording: boolean;
  /** The phone is on silent or vibrate. */
  deviceSilent: boolean;
}

export interface ButtonPress {
  /** The `data-sound` attribute. */
  sound: string | null;
  disabled: boolean;
  /** When the button was pressed, before it did anything. */
  before: SoundMoment;
  /** Once it has done its work. */
  after: SoundMoment;
  /** The press itself played `correct`, `wrong`, `match`, `complete` or `welcome`. */
  effectPlayed: boolean;
}

export function buttonSoundFor({ sound, disabled, before, after, effectPlayed }: ButtonPress): ButtonSound | null {
  const kind = sound === null ? 'tap' : BUTTON_SOUNDS.find((s) => s === sound);
  if (!kind || disabled || effectPlayed) return null; // «none» is no kind
  // A press that starts or stops a reading or a recording is silent too.
  if ([before, after].some((m) => m.voiceActive || m.recording || m.deviceSilent)) return null;
  // The switch of the effects is heard both when it turns them on and when it turns them off.
  return before.soundEnabled || after.soundEnabled ? kind : null;
}
