import { onAppBackground } from '../utils/appLifecycle';
import { useCallback, useEffect, useRef, useState } from 'react';

// ---------------------------------------------------------------------------
// Backend interface — the web implementation below can later be swapped for a
// native (e.g. Capacitor) recorder without touching the hook or the UI.
// ---------------------------------------------------------------------------

export interface RecordedAudio {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}

export interface RecorderSession {
  stop(): Promise<RecordedAudio>;
  cancel(): void;
}

export interface RecorderBackend {
  isSupported(): boolean;
  /** Requests the microphone and starts recording. Rejects with a RecorderError. */
  start(handlers: { onLevel: (level: number) => void }): Promise<RecorderSession>;
}

/** `interrupted`: the app went to the background during a recording (discarded). */
export type RecorderErrorKind = 'unsupported' | 'denied' | 'no_device' | 'failed' | 'interrupted';

export class RecorderError extends Error {
  readonly kind: RecorderErrorKind;
  constructor(kind: RecorderErrorKind, message = kind) {
    super(message);
    this.kind = kind;
  }
}

/** Preferred container order: Opus/WebM (Chrome, Firefox, Android), then MP4/AAC (Safari, iOS). */
export const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function createWebRecorderBackend(): RecorderBackend {
  const isSupported = () =>
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.MediaRecorder !== 'undefined';

  return {
    isSupported,
    async start({ onLevel }) {
      if (!isSupported()) throw new RecorderError('unsupported');

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name === 'NotAllowedError' || name === 'SecurityError') throw new RecorderError('denied');
        if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new RecorderError('no_device');
        throw new RecorderError('failed');
      }

      const releaseTracks = () => stream.getTracks().forEach((track) => track.stop());

      const mimeType =
        RECORDER_MIME_CANDIDATES.find((type) => {
          try {
            return MediaRecorder.isTypeSupported(type);
          } catch {
            return false;
          }
        }) ?? '';

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(
          stream,
          mimeType ? { mimeType, audioBitsPerSecond: 48_000 } : undefined
        );
      } catch {
        releaseTracks();
        throw new RecorderError('failed');
      }

      // Input level meter (RMS of the time-domain signal).
      let levelCtx: AudioContext | null = null;
      let rafId = 0;
      try {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) {
          levelCtx = new Ctor();
          const analyser = levelCtx.createAnalyser();
          analyser.fftSize = 1024;
          levelCtx.createMediaStreamSource(stream).connect(analyser);
          const samples = new Float32Array(analyser.fftSize);
          const tick = () => {
            analyser.getFloatTimeDomainData(samples);
            let sum = 0;
            for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
            onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 5));
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        }
      } catch {
        // The meter is cosmetic; recording works without it.
      }

      const chunks: Blob[] = [];
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      });

      let cleanedUp = false;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        cancelAnimationFrame(rafId);
        onLevel(0);
        releaseTracks();
        if (levelCtx) void levelCtx.close().catch(() => {});
      };

      const startedAt = now();
      recorder.start(250);

      return {
        stop: () =>
          new Promise<RecordedAudio>((resolve, reject) => {
            const durationMs = Math.round(now() - startedAt);
            recorder.addEventListener(
              'stop',
              () => {
                cleanup();
                const type = recorder.mimeType || mimeType || 'audio/webm';
                const blob = new Blob(chunks, { type });
                if (blob.size === 0) {
                  reject(new RecorderError('failed'));
                  return;
                }
                resolve({ blob, mimeType: type, durationMs });
              },
              { once: true }
            );
            try {
              if (recorder.state !== 'inactive') {
                recorder.stop();
              } else {
                recorder.dispatchEvent(new Event('stop'));
              }
            } catch {
              cleanup();
              reject(new RecorderError('failed'));
            }
          }),
        cancel: () => {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            // ignore
          }
          chunks.length = 0;
          cleanup();
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'finishing' | 'error';

export const DEFAULT_MAX_RECORDING_MS = 90_000;

let defaultBackend: RecorderBackend | null = null;
function getDefaultBackend(): RecorderBackend {
  if (!defaultBackend) defaultBackend = createWebRecorderBackend();
  return defaultBackend;
}

export interface RecitationRecorderController {
  state: RecorderState;
  errorKind: RecorderErrorKind | null;
  isSupported: boolean;
  elapsedMs: number;
  remainingMs: number;
  maxDurationMs: number;
  /** Input level 0..1 for the meter. */
  level: number;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => void;
  reset: () => void;
}

export function useRecitationRecorder(options: {
  onRecorded: (audio: RecordedAudio) => void;
  maxDurationMs?: number;
  backend?: RecorderBackend;
}): RecitationRecorderController {
  const { maxDurationMs = DEFAULT_MAX_RECORDING_MS } = options;
  const backend = options.backend ?? getDefaultBackend();

  const [state, setState] = useState<RecorderState>('idle');
  const [errorKind, setErrorKind] = useState<RecorderErrorKind | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);

  const sessionRef = useRef<RecorderSession | null>(null);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onRecordedRef = useRef(options.onRecorded);
  onRecordedRef.current = options.onRecorded;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stop = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    clearTimer();
    setState('finishing');
    try {
      const audio = await session.stop();
      if (!mountedRef.current) return;
      setState('idle');
      onRecordedRef.current(audio);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorKind(err instanceof RecorderError ? err.kind : 'failed');
      setState('error');
    }
  }, []);

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    setErrorKind(null);
    setElapsedMs(0);
    setState('requesting');
    try {
      let shownAt = 0;
      const session = await backend.start({
        // About 8 times a second, like the characters: enough for the meter, and cheap.
        onLevel: (value) => {
          const at = now();
          if (!mountedRef.current || (value > 0 && at - shownAt < 120)) return;
          shownAt = at;
          setLevel(value);
        },
      });
      if (!mountedRef.current) {
        session.cancel();
        return;
      }
      sessionRef.current = session;
      startedAtRef.current = Date.now();
      setState('recording');
      clearTimer();
      timerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current;
        setElapsedMs(elapsed);
        if (elapsed >= maxDurationMs) void stopRef.current();
      }, 200);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorKind(err instanceof RecorderError ? err.kind : 'failed');
      setState('error');
    }
  }, [backend, maxDurationMs]);

  const cancel = useCallback(() => {
    clearTimer();
    sessionRef.current?.cancel();
    sessionRef.current = null;
    setElapsedMs(0);
    setLevel(0);
    setState('idle');
  }, []);

  const reset = useCallback(() => {
    setErrorKind(null);
    setState('idle');
  }, []);

  // App to the background while recording: stop, discard the audio, release the mic.
  useEffect(
    () =>
      onAppBackground(() => {
        if (!sessionRef.current) return;
        clearTimer();
        sessionRef.current.cancel();
        sessionRef.current = null;
        setElapsedMs(0);
        setLevel(0);
        setErrorKind('interrupted');
        setState('error');
      }),
    []
  );

  // Always release the microphone when the component unmounts.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      sessionRef.current?.cancel();
      sessionRef.current = null;
    };
  }, []);

  return {
    state,
    errorKind,
    isSupported: backend.isSupported(),
    elapsedMs,
    remainingMs: Math.max(0, maxDurationMs - elapsedMs),
    maxDurationMs,
    level,
    start,
    stop,
    cancel,
    reset,
  };
}
