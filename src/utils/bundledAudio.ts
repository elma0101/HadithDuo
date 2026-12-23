/**
 * Bundled hadith audio (`public/audio/`, rendered by `npm run audio:render`): the manifest,
 * per-hadith word timings, and the span of a recording that speaks a given text.
 */
import {
  DEFAULT_BUNDLED_VOICE,
  type AudioManifest,
  type AudioManifestEntry,
  type AudioTimingsFile,
} from '../content/audioManifest';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { listHadiths } from '../content/registry';
import { splitDisplayWords } from '../logic/arabicText';
import { resolveAudioSpan, spanTimings, spanWindow } from '../logic/audioSpan';
import type { WordTiming } from '../logic/wordTimestamps';

const AUDIO_BASE = `${import.meta.env?.BASE_URL ?? '/'}audio/`;

let manifestPromise: Promise<AudioManifest | null> | null = null;
const timingsPromises = new Map<string, Promise<AudioTimingsFile | null>>();

export function loadAudioManifest(): Promise<AudioManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch(`${AUDIO_BASE}manifest.json`)
      .then((res) => (res.ok ? (res.json() as Promise<AudioManifest>) : null))
      .then((m) => (m && Array.isArray(m.entries) ? m : null))
      .catch(() => {
        manifestPromise = null;
        return null;
      });
  }
  return manifestPromise;
}

function loadTimings(entry: AudioManifestEntry): Promise<AudioTimingsFile | null> {
  let promise = timingsPromises.get(entry.timings);
  if (!promise) {
    promise = fetch(`${AUDIO_BASE}${entry.timings}`)
      .then((res) => (res.ok ? (res.json() as Promise<AudioTimingsFile>) : null))
      .catch(() => {
        timingsPromises.delete(entry.timings);
        return null;
      });
    timingsPromises.set(entry.timings, promise);
  }
  return promise;
}

/** Voices that have bundled files. */
export function bundledVoices(manifest: AudioManifest | null): string[] {
  return [...new Set((manifest?.entries ?? []).map((e) => e.voice))];
}

/**
 * Voice used for bundled audio. Dev builds keep the learner's choice (other voices go
 * through the dev network path); other builds fall back to the bundled default voice.
 */
export function effectiveBundledVoice(selected: string, manifest: AudioManifest | null, isDev: boolean): string {
  if (isDev) return selected;
  return bundledVoices(manifest).includes(selected) ? selected : DEFAULT_BUNDLED_VOICE;
}

export interface BundledSpan {
  url: string;
  hadithId: string;
  startSec: number;
  endSec: number;
  /** Timings of the spoken words, relative to `startSec`. */
  timings: WordTiming[];
}

/** The bundled recording span that speaks `text` with `voice`, or null. */
export async function findBundledSpan(text: string, voice: string): Promise<BundledSpan | null> {
  const manifest = await loadAudioManifest();
  if (!manifest) return null;
  const entries = manifest.entries.filter((e) => e.voice === voice);
  const hadiths = listHadiths(CLIENT_CONTENT_OPTIONS).filter((h) => entries.some((e) => e.hadithId === h.id));
  const span = resolveAudioSpan(text, hadiths);
  if (!span) return null;
  const entry = entries.find((e) => e.hadithId === span.hadithId)!;
  const timings = await loadTimings(entry);
  const hadith = hadiths.find((h) => h.id === span.hadithId)!;
  // Timings rendered from another version of the text are never used.
  if (!timings || timings.textSha256 !== entry.textSha256 || timings.words.length !== splitDisplayWords(hadith.text).length) {
    return null;
  }
  const window = spanWindow(timings.words, span.startWord, span.endWord, timings.durationSec);
  return {
    url: `${AUDIO_BASE}${entry.audio}`,
    hadithId: span.hadithId,
    startSec: window.startSec,
    endSec: window.endSec,
    timings: spanTimings(timings.words, span.startWord, span.endWord, window.startSec),
  };
}
