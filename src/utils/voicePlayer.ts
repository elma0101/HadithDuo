import type { VoiceId, VoiceSource } from '../logic/speechPrompt';
import type { WordTiming } from '../logic/wordTimestamps';
import { apiUrl } from './apiBase';
import { effectiveBundledVoice, findBundledSpan, loadAudioManifest } from './bundledAudio';

export type VoiceStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface VoicePlaybackState {
  status: VoiceStatus;
  activeKey: string | null;
  errorMessage: string | null;
  isRateLimit?: boolean;
}

// Caches of the dev network path only (bundled audio needs none).
const blobUrlCache = new Map<string, string>();
const timestampsCache = new Map<string, WordTiming[]>();
export const STORAGE_AUDIO_PREFIX = 'hadithduo_audio_v1:';
export const STORAGE_TS_PREFIX = 'hadithduo_ts_v1:';
const MAX_LOCAL_AUDIO_BYTES = 450_000; // Stay safely under browser 5MB localStorage quota

let activeAudio: HTMLAudioElement | null = null;
let activeAbortController: AbortController | null = null;
let activeSyncRafId = 0;

interface ActivePlaybackContext {
  audio: HTMLAudioElement;
  keyId: string;
  pauseTriggered: boolean;
  startSyncLoop: () => void;
  onStateChange: (state: VoicePlaybackState) => void;
}
let activePlaybackContext: ActivePlaybackContext | null = null;

function hashKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function makeCacheKey(
  text: string,
  voiceName: VoiceId,
  voiceSource: VoiceSource,
  styleMode: string
): string {
  return `${voiceSource}:${voiceName}:${styleMode}:${text.trim()}`;
}

function readStoredAudioUrl(cacheKey: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`);
    return raw && raw.startsWith('data:audio/') ? raw : null;
  } catch {
    return null;
  }
}

function storeAudioBlob(cacheKey: string, blob: Blob) {
  if (blob.size > MAX_LOCAL_AUDIO_BYTES) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage || typeof FileReader === 'undefined') {
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') return;
      try {
        window.localStorage.setItem(
          `${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`,
          reader.result
        );
      } catch {
        // Evict older audio entries on quota pressure
        try {
          for (let i = window.localStorage.length - 1; i >= 0; i--) {
            const k = window.localStorage.key(i);
            if (k?.startsWith(STORAGE_AUDIO_PREFIX)) {
              window.localStorage.removeItem(k);
            }
          }
          window.localStorage.setItem(
            `${STORAGE_AUDIO_PREFIX}${hashKey(cacheKey)}`,
            reader.result
          );
        } catch {
          // Ignore if storage unavailable
        }
      }
    };
    reader.readAsDataURL(blob);
  } catch {
    // Ignore storage failures
  }
}

export function getCachedWordTimestamps(
  text: string,
  voiceName: VoiceId,
  voiceSource: VoiceSource = 'neural',
  styleMode: 'prompt' | 'hadith' | 'word' = 'hadith'
): WordTiming[] | null {
  const cacheKey = makeCacheKey(text, voiceName, voiceSource, styleMode);
  const mem = timestampsCache.get(cacheKey);
  if (mem) return mem;

  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${STORAGE_TS_PREFIX}${hashKey(cacheKey)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WordTiming[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      timestampsCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function storeWordTimestamps(cacheKey: string, timings: WordTiming[]) {
  timestampsCache.set(cacheKey, timings);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${STORAGE_TS_PREFIX}${hashKey(cacheKey)}`,
      JSON.stringify(timings)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function stopSyncLoop() {
  if (activeSyncRafId) {
    window.cancelAnimationFrame(activeSyncRafId);
    activeSyncRafId = 0;
  }
}

export function stopVoicePlayback() {
  stopSyncLoop();
  activePlaybackContext = null;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
}

/**
 * Stops playback from outside the player (the app going to the background) and tells the
 * component that started it, so its buttons return to "listen".
 */
export function interruptVoicePlayback() {
  const ctx = activePlaybackContext;
  stopVoicePlayback();
  ctx?.onStateChange({ status: 'idle', activeKey: null, errorMessage: null });
}

export async function resumeVoicePlayback(): Promise<boolean> {
  const ctx = activePlaybackContext;
  if (!ctx || !activeAudio || activeAudio !== ctx.audio) {
    return false;
  }
  try {
    ctx.onStateChange({ status: 'playing', activeKey: ctx.keyId, errorMessage: null });
    await ctx.audio.play();
    ctx.startSyncLoop();
    return true;
  } catch {
    ctx.onStateChange({
      status: 'idle',
      activeKey: null,
      errorMessage: null,
    });
    return false;
  }
}

/** Shown when a passage has no bundled audio (production and mobile builds). */
export const AUDIO_UNAVAILABLE_MESSAGE = 'الصوت غير متاح لهذا المقطع.';

/** One audio element per bundled hadith file, reused for every span of that hadith. */
const bundledElements = new Map<string, HTMLAudioElement>();

function bundledElement(url: string): HTMLAudioElement {
  let audio = bundledElements.get(url);
  if (!audio) {
    audio = new Audio(url);
    audio.preload = 'auto';
    bundledElements.set(url, audio);
  }
  return audio;
}

function waitForMetadata(audio: HTMLAudioElement, signal: AbortSignal): Promise<void> {
  if (audio.readyState >= 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      audio.removeEventListener('loadedmetadata', done);
      audio.removeEventListener('error', fail);
      resolve();
    };
    const fail = () => {
      audio.removeEventListener('loadedmetadata', done);
      audio.removeEventListener('error', fail);
      reject(new Error('audio load failed'));
    };
    audio.addEventListener('loadedmetadata', done);
    audio.addEventListener('error', fail);
    signal.addEventListener('abort', done);
    audio.load();
  });
}

interface PlayOptions {
  /** Part of the file to play (bundled spans); the whole file when absent. */
  window?: { startSec: number; endSec: number };
  /** Word timings known up front (bundled spans), relative to the window start. */
  timings?: WordTiming[];
}

export async function playArabicVoice(params: {
  text: string;
  voiceName: VoiceId;
  voiceSource?: VoiceSource;
  styleMode?: 'prompt' | 'hadith' | 'word';
  keyId?: string;
  requestTimestamps?: boolean;
  pauseAtRatio?: number;
  onPausedAtSlice?: (pausedAtSec: number, durationSec: number) => void;
  onStateChange: (state: VoicePlaybackState) => void;
  onTimeUpdate?: (currentTimeSec: number, durationSec: number) => void;
  onTimestampsReady?: (timings: WordTiming[]) => void;
  onEnded?: () => void;
}): Promise<void> {
  const {
    text,
    voiceName,
    voiceSource = 'neural',
    styleMode = 'hadith',
    keyId = text,
    requestTimestamps = false,
    pauseAtRatio,
    onPausedAtSlice,
    onStateChange,
    onTimeUpdate,
    onTimestampsReady,
    onEnded,
  } = params;
  const trimmed = text.trim();
  if (!trimmed) return;

  stopVoicePlayback();

  const isDev = Boolean(import.meta.env?.DEV);
  // The Gemini voice source exists in dev builds only.
  const source: VoiceSource = isDev ? voiceSource : 'neural';
  const cacheKey = makeCacheKey(trimmed, voiceName, source, styleMode);
  const controller = new AbortController();
  activeAbortController = controller;

  const ensureWordTimestamps = async (durationSec?: number) => {
    if (!requestTimestamps || !onTimestampsReady) return;
    const cached = getCachedWordTimestamps(trimmed, voiceName, source, styleMode);
    if (cached) {
      if (!controller.signal.aborted) {
        onTimestampsReady(cached);
      }
      return;
    }

    try {
      const tsResponse = await fetch(apiUrl('/api/tts/timestamps'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voiceName,
          voiceSource: source,
          styleMode,
          durationSec,
        }),
        signal: controller.signal,
      });
      if (!tsResponse.ok || controller.signal.aborted) return;
      const payload = (await tsResponse.json()) as { words?: WordTiming[] };
      if (
        Array.isArray(payload.words) &&
        payload.words.length > 0 &&
        !controller.signal.aborted
      ) {
        storeWordTimestamps(cacheKey, payload.words);
        onTimestampsReady(payload.words);
      }
    } catch {
      // Weighted duration fallback continues seamlessly if transcription is unavailable
    }
  };

  const play = async (audio: HTMLAudioElement, options: PlayOptions = {}) => {
    if (controller.signal.aborted) return;
    activeAudio = audio;
    const win = options.window;
    const startSec = win?.startSec ?? 0;
    // Position and length reported to the caller are relative to the span.
    const spanDuration = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      return win ? Math.max(0, Math.min(win.endSec, dur || win.endSec) - startSec) : dur;
    };
    const relTime = () => Math.max(0, (audio.currentTime || 0) - startSec);

    const ctx: ActivePlaybackContext = {
      audio,
      keyId,
      pauseTriggered: false,
      startSyncLoop: () => {},
      onStateChange,
    };

    const finish = () => {
      stopSyncLoop();
      audio.ontimeupdate = null;
      if (activeAudio === audio) {
        if (win) audio.pause();
        activeAudio = null;
        activePlaybackContext = null;
        onTimeUpdate?.(spanDuration(), spanDuration());
        onStateChange({ status: 'idle', activeKey: null, errorMessage: null });
        onEnded?.();
      }
    };

    // Span end: checked every frame and on timeupdate (frames pause in background tabs).
    const reachedSpanEnd = () => Boolean(win) && (audio.currentTime || 0) >= win!.endSec;

    const startSyncLoop = () => {
      stopSyncLoop();
      const tick = () => {
        if (activeAudio !== audio || controller.signal.aborted) return;
        if (reachedSpanEnd()) {
          finish();
          return;
        }
        const curr = relTime();
        const dur = spanDuration();

        if (
          typeof pauseAtRatio === 'number' &&
          pauseAtRatio > 0 &&
          pauseAtRatio < 0.95 &&
          !ctx.pauseTriggered &&
          dur > 0 &&
          curr >= dur * pauseAtRatio
        ) {
          ctx.pauseTriggered = true;
          audio.pause();
          stopSyncLoop();
          onTimeUpdate?.(curr, dur);
          onStateChange({ status: 'paused', activeKey: keyId, errorMessage: null });
          onPausedAtSlice?.(curr, dur);
          return;
        }

        onTimeUpdate?.(curr, dur);
        if (!audio.paused && !audio.ended) {
          activeSyncRafId = window.requestAnimationFrame(tick);
        }
      };
      activeSyncRafId = window.requestAnimationFrame(tick);
    };

    ctx.startSyncLoop = startSyncLoop;
    activePlaybackContext = ctx;

    audio.ontimeupdate = () => {
      if (activeAudio === audio && reachedSpanEnd()) finish();
    };
    audio.onended = finish;
    audio.onerror = () => {
      stopSyncLoop();
      if (activeAudio === audio) {
        activeAudio = null;
        activePlaybackContext = null;
        onStateChange({
          status: 'error',
          activeKey: null,
          errorMessage: 'تعذر تشغيل الملف الصوتي.',
        });
      }
    };

    try {
      onStateChange({ status: 'playing', activeKey: keyId, errorMessage: null });
      if (win) {
        await waitForMetadata(audio, controller.signal);
        if (controller.signal.aborted) return;
        audio.currentTime = startSec;
        onTimeUpdate?.(0, spanDuration());
        if (options.timings && onTimestampsReady) onTimestampsReady(options.timings);
      } else {
        audio.onloadedmetadata = () => {
          if (activeAudio !== audio || controller.signal.aborted) return;
          const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
          onTimeUpdate?.(audio.currentTime || 0, dur);
          void ensureWordTimestamps(dur > 0 ? dur : undefined);
        };
        const cachedTs = getCachedWordTimestamps(trimmed, voiceName, source, styleMode);
        if (cachedTs && onTimestampsReady) {
          onTimestampsReady(cachedTs);
        }
      }
      await audio.play();
      startSyncLoop();
    } catch (err) {
      stopSyncLoop();
      if (controller.signal.aborted) return;
      activeAudio = null;
      const isAutoplayBlocked =
        err instanceof DOMException && err.name === 'NotAllowedError';
      onStateChange({
        status: isAutoplayBlocked ? 'idle' : 'error',
        activeKey: null,
        errorMessage: isAutoplayBlocked ? null : 'اضغط على استمع لتشغيل الصوت.',
      });
    }
  };

  // 1. Bundled recording of the hadith + the span of this text (offline, every build).
  if (source === 'neural') {
    const manifest = await loadAudioManifest();
    if (controller.signal.aborted) return;
    const voice = effectiveBundledVoice(voiceName, manifest, isDev);
    const span = await findBundledSpan(trimmed, voice).catch(() => null);
    if (controller.signal.aborted) return;
    if (span) {
      await play(bundledElement(span.url), {
        window: { startSec: span.startSec, endSec: span.endSec },
        timings: span.timings,
      });
      return;
    }
  }

  // 3. Production and mobile builds: no network TTS.
  if (!isDev) {
    onStateChange({ status: 'error', activeKey: null, errorMessage: AUDIO_UNAVAILABLE_MESSAGE });
    return;
  }

  // 2. Dev builds only: the server TTS (drafts in the review screen, other voices, Gemini).
  const cachedUrl = blobUrlCache.get(cacheKey) ?? readStoredAudioUrl(cacheKey);
  if (cachedUrl) {
    blobUrlCache.set(cacheKey, cachedUrl);
    await play(new Audio(cachedUrl));
    return;
  }

  onStateChange({ status: 'loading', activeKey: keyId, errorMessage: null });

  try {
    const response = await fetch(apiUrl('/api/tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: trimmed, voiceName, voiceSource: source, styleMode }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let msg = 'تعذر توليد الصوت حالياً.';
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) msg = data.error;
      } catch {
        // Use default message
      }
      if (!controller.signal.aborted) {
        onStateChange({
          status: 'error',
          activeKey: null,
          errorMessage: msg,
          isRateLimit: response.status === 429,
        });
      }
      return;
    }

    const blob = await response.blob();
    if (controller.signal.aborted) return;

    storeAudioBlob(cacheKey, blob);
    const objectUrl = URL.createObjectURL(blob);
    blobUrlCache.set(cacheKey, objectUrl);
    await play(new Audio(objectUrl));
  } catch (err) {
    if (controller.signal.aborted) return;
    if (err instanceof DOMException && err.name === 'AbortError') return;
    onStateChange({
      status: 'error',
      activeKey: null,
      errorMessage: 'تعذر الاتصال بخدمة الصوت.',
    });
  }
}
