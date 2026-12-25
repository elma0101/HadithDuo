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

/** A free host puts the server to sleep when idle; waking it takes about a minute. */
const WAKE_LIMIT_MS = 90_000;
const WAKE_RETRY_MS = 3_000;
/** Failed connections in a row before giving up: no server at all, not a sleeping one. */
const MAX_CONNECTION_FAILURES = 3;
/** Without an answer for this long, the server may be asleep again (Render: 15 minutes). */
const STALE_AFTER_MS = 10 * 60_000;

/**
 * Asks the server for its state and waits while it wakes up: the host holds the request, or
 * answers something that is not ours until the server runs.
 */
export async function probeRecitationServer(
  clock: { now: () => number; sleep: (ms: number) => Promise<void> } = {
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
): Promise<RecitationAvailability> {
  const deadline = clock.now() + WAKE_LIMIT_MS;
  let connectionFailures = 0;
  while (clock.now() < deadline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(0, deadline - clock.now()));
    try {
      const res = await fetch(apiUrl('/api/health'), { signal: controller.signal });
      connectionFailures = 0;
      const body = res.ok ? ((await res.json().catch(() => null)) as { ok?: unknown; recitationAvailable?: unknown; contentVersion?: unknown } | null) : null;
      if (body?.ok === true) {
        checkContentVersion(body.contentVersion);
        return body.recitationAvailable === true ? 'available' : 'unavailable';
      }
    } catch {
      connectionFailures++;
      if (connectionFailures >= MAX_CONNECTION_FAILURES) return 'offline';
    } finally {
      clearTimeout(timer);
    }
    await clock.sleep(WAKE_RETRY_MS);
  }
  return 'offline';
}

let availabilityPromise: Promise<RecitationAvailability> | null = null;
let lastAnswerAt = 0;

function probeOnce(): Promise<RecitationAvailability> {
  const pending = probeRecitationServer();
  availabilityPromise = pending;
  void pending.then((status) => {
    if (status !== 'offline') lastAnswerAt = Date.now();
    else if (availabilityPromise === pending) availabilityPromise = null;
  });
  return pending;
}

/** Cached per page load; an `offline` answer is retried on the next call. Called when the app opens, to wake the server early. */
export function fetchRecitationStatus(): Promise<RecitationAvailability> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve('offline');
  return availabilityPromise ?? probeOnce();
}

/** Before recording and sending: wakes the server if it has been quiet long enough to sleep. */
export async function wakeRecitationServer(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (lastAnswerAt > 0 && Date.now() - lastAnswerAt >= STALE_AFTER_MS) {
    lastAnswerAt = 0; // one check at a time; others wait for it below
    void probeOnce();
  }
  await availabilityPromise;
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

  // The time limit below starts once the server is awake.
  await wakeRecitationServer();
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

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
    const assessment = (await res.json()) as RecitationAssessment;
    lastAnswerAt = Date.now();
    return assessment;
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
