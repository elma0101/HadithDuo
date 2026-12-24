/**
 * Review screen audio (dev only): plays the bundled Edge recording of a hadith
 * (`public/audio/`, `npm run audio:render`) so the owner can check the pronunciation of
 * every word. Whole hadith, one card, or from a clicked word; the spoken word is reported
 * so the text can highlight it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, Volume2 } from 'lucide-react';
import { DEFAULT_BUNDLED_VOICE, type AudioManifest, type AudioManifestEntry, type AudioTimingsFile } from '../content/audioManifest';
import { splitDisplayWords } from '../logic/arabicText';
import { spanWindow } from '../logic/audioSpan';
import type { WordTiming } from '../logic/wordTimestamps';

const AUDIO_BASE = `${import.meta.env?.BASE_URL ?? '/'}audio/`;

/** Fresh on every call: a re-render (`npm run audio:render`) shows up after a reload. */
export async function fetchReviewManifest(): Promise<AudioManifest | null> {
  try {
    const res = await fetch(`${AUDIO_BASE}manifest.json`, { cache: 'no-store' });
    const manifest = res.ok ? ((await res.json()) as AudioManifest) : null;
    return manifest && Array.isArray(manifest.entries) ? manifest : null;
  } catch {
    return null;
  }
}

export function manifestEntry(manifest: AudioManifest | null, hadithId: string): AudioManifestEntry | null {
  return manifest?.entries.find((e) => e.hadithId === hadithId && e.voice === DEFAULT_BUNDLED_VOICE) ?? null;
}

export const recordingUrl = (entry: AudioManifestEntry) => `${AUDIO_BASE}${entry.audio}`;

async function sha256Hex(text: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface HadithRecording {
  url: string;
  edgeVoice: string;
  durationSec: number;
  words: WordTiming[];
}

export type RecordingState =
  | { kind: 'loading' }
  | { kind: 'none' }
  /** The text changed since the file was rendered: timings no longer match the words. */
  | { kind: 'stale'; recording: HadithRecording }
  | { kind: 'ready'; recording: HadithRecording };

/** The bundled recording of `hadithId`, checked against the current `text`. */
export function useHadithRecording(hadithId: string, text: string): RecordingState {
  const [state, setState] = useState<RecordingState>({ kind: 'loading' });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entry = manifestEntry(await fetchReviewManifest(), hadithId);
      if (!entry) return { kind: 'none' } as const;
      const res = await fetch(`${AUDIO_BASE}${entry.timings}`, { cache: 'no-store' }).catch(() => null);
      const timings = res?.ok ? ((await res.json()) as AudioTimingsFile) : null;
      if (!timings) return { kind: 'none' } as const;
      const recording: HadithRecording = {
        url: recordingUrl(entry),
        edgeVoice: entry.edgeVoice,
        durationSec: timings.durationSec,
        words: timings.words,
      };
      const hash = await sha256Hex(text);
      const matches =
        timings.words.length === splitDisplayWords(text).length && (hash === null || hash === entry.textSha256);
      return { kind: matches ? 'ready' : 'stale', recording } as const;
    })().then(
      (next) => !cancelled && setState(next),
      () => !cancelled && setState({ kind: 'none' })
    );
    return () => {
      cancelled = true;
    };
  }, [hadithId, text]);
  return state;
}

/** Seconds to play for words `startWord..endWord` (inclusive) of a recording. */
export function wordRangeWindow(recording: HadithRecording, startWord: number, endWord: number) {
  return spanWindow(recording.words, startWord, endWord, recording.durationSec);
}

export interface ReviewPlayer {
  /** Key of what is playing (e.g. `hadith`, `card-2`, a hadith id), or null. */
  playingKey: string | null;
  /** Index (in the whole hadith) of the word being spoken, or null. */
  currentWord: number | null;
  play: (key: string, url: string, startSec?: number, endSec?: number, words?: WordTiming[]) => void;
  stop: () => void;
}

/** One audio element per screen: starting something stops what was playing. */
export function useReviewPlayer(): ReviewPlayer {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [currentWord, setCurrentWord] = useState<number | null>(null);

  const stop = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    audioRef.current?.pause();
    setPlayingKey(null);
    setCurrentWord(null);
  }, []);

  useEffect(() => stop, [stop]);

  const play = useCallback<ReviewPlayer['play']>(
    (key, url, startSec = 0, endSec = Infinity, words) => {
      stop();
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      if (!audio.src.endsWith(url)) audio.src = url;
      audio.currentTime = startSec;
      const tick = () => {
        const t = audio.currentTime;
        if (t >= endSec || audio.ended) {
          stop();
          return;
        }
        if (words) {
          let index: number | null = null;
          for (const w of words) if (w.startSec <= t + 0.02) index = w.index;
          setCurrentWord(index);
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      setPlayingKey(key);
      audio.play().then(
        () => (frameRef.current = requestAnimationFrame(tick)),
        () => stop()
      );
    },
    [stop]
  );

  return { playingKey, currentWord, play, stop };
}

const button =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

/** Play / pause toggle for one key of a player. */
export const PlayToggle: React.FC<{
  playing: boolean;
  disabled?: boolean;
  label: string;
  testId?: string;
  onPlay: () => void;
  onStop: () => void;
}> = ({ playing, disabled, label, testId, onPlay, onStop }) => (
  <button
    type="button"
    data-testid={testId}
    disabled={disabled}
    onClick={playing ? onStop : onPlay}
    className={`${button} ${playing ? 'border-[#8fe0b8]/60 text-[#8fe0b8] bg-[#4caf87]/10' : 'border-[#f2b857]/40 text-[#faeccb]'}`}
  >
    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {playing ? 'إيقاف' : label}
  </button>
);

/** Whole-hadith player with the recording's status, shown above the text. */
export const RecordingBar: React.FC<{ state: RecordingState; player: ReviewPlayer }> = ({ state, player }) => {
  if (state.kind === 'loading') return <Loader2 className="w-4 h-4 animate-spin text-[#f2b857]" />;
  if (state.kind === 'none') {
    return (
      <p className="text-xs text-[#989ec2] flex items-center gap-2" data-testid="recording-none">
        <Volume2 className="w-4 h-4" /> لا تسجيل بعد. يُسجَّل الحديث بعد اعتماده: npm run audio:render
      </p>
    );
  }
  const { recording } = state;
  const all = recording.words;
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs" data-testid="recording-bar">
      <PlayToggle
        testId="play-hadith"
        label="الاستماع إلى الحديث كاملًا"
        playing={player.playingKey === 'hadith'}
        onPlay={() => player.play('hadith', recording.url, 0, Infinity, state.kind === 'ready' ? all : undefined)}
        onStop={player.stop}
      />
      <span className="text-[#989ec2]">
        {recording.edgeVoice} · {Math.round(recording.durationSec)} ث
        {state.kind === 'ready' ? ' · انقر أي كلمة للاستماع منها' : ''}
      </span>
      {state.kind === 'stale' && (
        <span className="text-[#f2b857]" data-testid="recording-stale">
          تغيّر النص منذ التسجيل: أعد التسجيل بعد الاعتماد (npm run audio:render).
        </span>
      )}
    </div>
  );
};
