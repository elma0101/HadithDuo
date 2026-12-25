import type { RecitationAssessment, RecitationMode } from '../logic/recitationScoring';
import { getContentVersion } from '../content/contentVersion';
import { encodeRecordingAsWav } from './wavEncoder';
import { apiUrl } from './apiBase';
import { getDeviceId } from './deviceId';

export type RecitationTargetType = 'card' | 'chainLink';

export type RecitationApiErrorKind = 'unavailable' | 'rate_limited' | 'timeout' | 'network' | 'too_long' | 'rejected';

export class RecitationApiError extends Error {
  readonly kind: RecitationApiErrorKind;
  constructor(kind: RecitationApiErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

/** Any server or network problem: never the learner's doing, and never the server's own words. */
export const RECITATION_PROBLEM_TITLE = 'تعذّر التقييم الآن';
export const RECITATION_PROBLEM_TEXT = 'ليس الخطأ منك. حاول بعد قليل، أو أظهر النص وقيّم نفسك.';

/** A short title and at most one sentence. */
export interface RecitationProblem {
  title: string;
  text?: string;
}

/** What the learner reads after a failure: our calm words, unless the server says what to do (limits, too long). */
export function recitationProblem(err: unknown): RecitationProblem {
  if (err instanceof RecitationApiError && (err.kind === 'rate_limited' || err.kind === 'too_long')) {
    return { title: err.message, text: 'يمكنك إظهار النص والتقييم الذاتي كالمعتاد.' };
  }
  return { title: RECITATION_PROBLEM_TITLE, text: RECITATION_PROBLEM_TEXT };
}

let versionChecked = false;
/** Logs once when the server was built from other content than this app (docs/RELEASE.md). */
function checkContentVersion(serverVersion: unknown): void {
  if (versionChecked) return;
  versionChecked = true;
  const appVersion = getContentVersion();
  if (serverVersion !== appVersion) {
    console.warn(`Recitation server content ${String(serverVersion ?? 'unknown')} differs from the app's ${appVersion}: deploy the server again.`);
  }
}

/** Client-side ceiling: server transcription timeout (25 s) + upload headroom. */
export const RECITATION_CLIENT_TIMEOUT_MS = 35_000;

/**
 * `available`: the server can grade recitations. `unavailable`: it answered but has no
 * transcription provider (the button stays hidden). `offline`: no connection or the API is
 * unreachable (the button explains that it needs the internet).
 */
export type RecitationAvailability = 'available' | 'unavailable' | 'offline';

let availabilityPromise: Promise<RecitationAvailability> | null = null;

/** Cached per page load; an `offline` answer is retried on the next call. */
export function fetchRecitationStatus(): Promise<RecitationAvailability> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve('offline');
  if (!availabilityPromise) {
    const pending: Promise<RecitationAvailability> = fetch(apiUrl('/api/health'))
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((body: { recitationAvailable?: unknown; contentVersion?: unknown }): RecitationAvailability => {
        checkContentVersion(body?.contentVersion);
        return body?.recitationAvailable === true ? 'available' : 'unavailable';
      })
      .catch(() => 'offline' as const);
    availabilityPromise = pending;
    void pending.then((status) => {
      if (status === 'offline' && availabilityPromise === pending) availabilityPromise = null;
    });
  }
  return availabilityPromise;
}

/** Whether the server can assess recitations right now. */
export function fetchRecitationAvailability(): Promise<boolean> {
  return fetchRecitationStatus().then((status) => status === 'available');
}

export async function assessRecitationAudio(params: {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  targetType: RecitationTargetType;
  targetId: string;
  mode: RecitationMode;
  signal?: AbortSignal;
}): Promise<RecitationAssessment> {
  const { blob, mimeType, durationMs, targetType, targetId, mode, signal } = params;

  // 16 kHz mono WAV: universally accepted by transcription APIs and lets the server
  // verify the duration from the header. Falls back to the recorder's own format.
  const wav = await encodeRecordingAsWav(blob).catch(() => null);
  const body = wav ?? blob;
  const contentType = wav ? 'audio/wav' : mimeType || blob.type || 'audio/webm';

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, RECITATION_CLIENT_TIMEOUT_MS);

  const query = new URLSearchParams({ targetType, targetId, mode });
  try {
    const res = await fetch(apiUrl(`/api/recitation/assess?${query.toString()}`), {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
        'X-Recording-Duration-Ms': String(Math.round(durationMs)),
        'X-Device-Id': getDeviceId(),
      },
      body,
      signal: controller.signal,
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      const message = payload?.error ?? 'تعذر تحليل التسميع حالياً.';
      if (res.status === 503) throw new RecitationApiError('unavailable', message);
      if (res.status === 429) throw new RecitationApiError('rate_limited', message);
      if (res.status === 413) throw new RecitationApiError('too_long', message);
      if (res.status === 504) throw new RecitationApiError('timeout', message);
      throw new RecitationApiError('rejected', message);
    }
    return (await res.json()) as RecitationAssessment;
  } catch (err) {
    if (err instanceof RecitationApiError) throw err;
    if (timedOut) {
      throw new RecitationApiError('timeout', 'استغرق تحليل التسميع وقتاً أطول من المتوقع.');
    }
    if (signal?.aborted) throw err;
    throw new RecitationApiError('network', 'تعذر الاتصال بالخادم لتحليل التسميع.');
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
