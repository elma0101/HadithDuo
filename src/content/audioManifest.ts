/**
 * Pre-rendered hadith audio (`npm run audio:render`): one MP3 per reviewed hadith and
 * voice, plus one timing per word of the hadith `text`. Files live in `public/audio/`.
 */
import type { WordTiming } from '../logic/wordTimestamps';

export const AUDIO_MANIFEST_VERSION = 1;

/**
 * Voices rendered and bundled. All 3 neural voices for the 42 hadiths were estimated at
 * ~74 MB (96 kbps), over the 30 MB budget, so only the default voice ships (Phase 3 §1).
 */
export const BUNDLED_VOICES = ['Charon'] as const;
export const DEFAULT_BUNDLED_VOICE = 'Charon';
/** Edge output format of the bundled files: the same quality as the dev /api/tts path. */
export const BUNDLED_AUDIO_FORMAT = 'audio-24khz-96kbitrate-mono-mp3';
export const BUNDLED_AUDIO_KBPS = 96;

export interface AudioManifestEntry {
  hadithId: string;
  /** App voice id (Charon, Fenrir, Puck). */
  voice: string;
  /** Edge neural voice the file was rendered with. */
  edgeVoice: string;
  /** Paths relative to the `audio/` folder. */
  audio: string;
  timings: string;
  durationSec: number;
  sizeBytes: number;
  wordCount: number;
  /** SHA-256 (hex) of the hadith `text` the file was rendered from. */
  textSha256: string;
  renderedAt: string;
}

export interface AudioManifest {
  version: typeof AUDIO_MANIFEST_VERSION;
  format: string;
  entries: AudioManifestEntry[];
}

export interface AudioTimingsFile {
  hadithId: string;
  voice: string;
  textSha256: string;
  durationSec: number;
  words: WordTiming[];
}

export const audioFilePath = (voice: string, hadithId: string) => `${voice}/${hadithId}.mp3`;
export const timingsFilePath = (voice: string, hadithId: string) => `${voice}/${hadithId}.json`;
