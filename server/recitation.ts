/**
 * Voice recitation assessment route.
 *
 * Privacy: recordings are processed in memory only and discarded after the
 * response (no disk cache, unlike TTS). Transcripts are never logged.
 *
 * Integrity: the reference text is resolved on the server from `src/data`;
 * the transcription step is BLIND (it never receives the reference text) and
 * all grading is done by the deterministic engine in `recitationScoring.ts`.
 */
import express from 'express';
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { getCard, getChainBossLinks, getHadithCards, type ContentOptions } from '../src/content/registry.ts';
import { splitDisplayWords } from '../src/logic/arabicText.ts';
import { trimNeighbourText } from '../src/logic/recitationContinuation.ts';
import type { ReceiptSigner } from './receipts.ts';
import {
  assessRecitation,
  type RecitationAssessment,
  type RecitationMode,
} from '../src/logic/recitationScoring.ts';

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

export const MAX_RECITATION_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_RECITATION_DURATION_MS = 120_000;
export const RECITATION_RATE_LIMIT = { windowMs: 60_000, max: 20 };
export const DEFAULT_TRANSCRIPTION_TIMEOUT_MS = 25_000;

const ALLOWED_AUDIO_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
]);

// ---------------------------------------------------------------------------
// Transcription provider (Gemini today; Whisper or others can implement the same interface)
// ---------------------------------------------------------------------------

export interface TranscriptionProvider {
  readonly name: string;
  /** Blind, verbatim transcription. Must NOT be given the reference text. */
  transcribe(audio: Buffer, mimeType: string): Promise<string>;
}

/**
 * Blind, verbatim transcription prompt. It never contains the reference text, and it
 * warns the model that mistakes are expected: live evaluation showed that a neutral
 * "verbatim" prompt still let models restore the canonical word order of famous phrases.
 */
export const BLIND_TRANSCRIPTION_PROMPT = [
  'This audio is a memorization test: the speaker recites Arabic from memory and often makes mistakes such as skipping words, swapping the order of words, or saying wrong words.',
  'Your transcript is used to detect those mistakes, so transcribe strictly verbatim: write exactly the words that are spoken, in exactly the order they are spoken, in Arabic script.',
  'Even if the result is ungrammatical or differs from a well-known phrase, Quran verse or hadith, do NOT fix the word order, do NOT add missing words and do NOT replace wrong words.',
  'Keep hesitations, repetitions and false starts. Do not add punctuation, diacritics, comments or translations.',
  'If there is no intelligible speech, return an empty string.',
].join(' ');

/**
 * Default transcription model. Chosen by live evaluation (scripts/eval-recitation.ts):
 * `gemini-3.5-transcribe` silently restored the canonical order of swapped words,
 * `gemini-transcribe-1` kept the learner's order. Override with GEMINI_TRANSCRIBE_MODEL.
 */
export const DEFAULT_TRANSCRIPTION_MODEL = 'gemini-transcribe-1';

/**
 * Normalizes a plain-text model answer into a bare transcript: drops code fences,
 * surrounding quotes and a leading "Transcript:" label, and tolerates a JSON object
 * answer `{ "transcript": "…" }`.
 */
export function cleanTranscriptText(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '').trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as { transcript?: unknown };
      return typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '';
    } catch {
      // not JSON after all: keep the text
    }
  }
  text = text.replace(/^(transcript|transcription|النص)\s*[:：]\s*/i, '');
  text = text.replace(/^["'“”«»]+|["'“”«»]+$/g, '').trim();
  return text;
}

/** Minimal slice of the @google/genai client used here (keeps the provider testable). */
interface GeminiLikeClient {
  models: {
    generateContent(request: unknown): Promise<{ text?: string | null }>;
  };
}

export function createGeminiTranscriptionProvider(params: {
  ai: GeminiLikeClient;
  enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  model?: string;
}): TranscriptionProvider {
  const { ai, enqueue, model = DEFAULT_TRANSCRIPTION_MODEL } = params;
  return {
    name: 'gemini',
    transcribe: (audio, mimeType) =>
      enqueue(async () => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const response = await ai.models.generateContent({
              model,
              contents: {
                parts: [
                  { inlineData: { mimeType, data: audio.toString('base64') } },
                  { text: BLIND_TRANSCRIPTION_PROMPT },
                ],
              },
              // No generation config: the transcription model rejects JSON mode
              // ("JSON mode is not enabled for this model") and answers in plain text.
            });
            return cleanTranscriptText(response.text ?? '');
          } catch (err) {
            lastError = err;
            const status = (err as { status?: number })?.status;
            if ((status === 500 || status === 503) && attempt < 2) {
              await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
              continue;
            }
            throw err;
          }
        }
        throw lastError instanceof Error ? lastError : new Error('Transcription failed');
      }),
  };
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export type RecitationTargetType = 'card' | 'chainLink';

export interface ResolvedRecitationTarget {
  /** The passages it covers: itself, or those of the chain link. */
  cardIds: readonly string[];
  referenceText: string;
  /** Number of leading words shown on screen as an anchor. */
  anchorWordCount: number;
  /** Words of the same hadith before and after the passage, in order. */
  before: string[];
  after: string[];
}

function neighbourWords<T extends { text: string }>(passages: T[], index: number) {
  const words = (list: T[]) => list.flatMap((p) => splitDisplayWords(p.text));
  return { before: words(passages.slice(0, index)), after: words(passages.slice(index + 1)) };
}

/**
 * Grades a transcript. A learner who started before the passage or went on after it recited
 * more of the hadith, not extra words, so those words are set aside first. When what is left
 * cannot be graded, the whole transcript decides: it is then another passage, not silence.
 */
export function gradeTranscript(target: ResolvedRecitationTarget, transcript: string, mode: RecitationMode): RecitationAssessment {
  const { referenceText, before, after } = target;
  const anchorWordCount = mode === 'after_anchor' ? target.anchorWordCount : 0;
  const trimmed = trimNeighbourText(splitDisplayWords(referenceText), splitDisplayWords(transcript), { before, after }, anchorWordCount);
  if (trimmed.wordsBefore + trimmed.wordsAfter > 0) {
    const assessment = assessRecitation({ referenceText, transcript: trimmed.transcriptWords.join(' '), anchorWordCount });
    if (assessment.status === 'graded') {
      return { ...assessment, transcript: transcript.trim(), wordsBefore: trimmed.wordsBefore, wordsAfter: trimmed.wordsAfter };
    }
  }
  return { ...assessRecitation({ referenceText, transcript, anchorWordCount }), wordsBefore: 0, wordsAfter: 0 };
}

function countAnchorWords(anchorOpening: string): number {
  return splitDisplayWords(anchorOpening.replace(/\.{2,}|…/g, ' ')).length;
}

/** Chain links are addressed as `<hadithId>:<linkOrder>`, e.g. `nawawi-2:4`. */
export const CHAIN_LINK_TARGET_ID = /^(nawawi-\d{1,2}):(\d{1,2})$/;

/**
 * Resolves the reference passage on the server from the content registry. Client-sent
 * text is never trusted. Drafts are only visible when `options.includeDrafts` is set.
 */
export function resolveRecitationTarget(
  targetType: string,
  targetId: string,
  options: ContentOptions = {}
): ResolvedRecitationTarget | null {
  if (targetType === 'card') {
    const card = getCard(targetId, options);
    if (!card) return null;
    const wordCount = splitDisplayWords(card.text).length;
    const cards = getHadithCards(card.hadithId, options);
    return {
      ...neighbourWords(cards, cards.findIndex((c) => c.id === card.id)),
      cardIds: [card.id],
      referenceText: card.text,
      anchorWordCount: Math.max(1, Math.min(card.anchorWordCount || 2, wordCount - 1)),
    };
  }
  if (targetType === 'chainLink') {
    const match = CHAIN_LINK_TARGET_ID.exec(targetId);
    if (!match) return null;
    const links = getChainBossLinks(match[1], options);
    const index = links.findIndex((l) => String(l.passageOrder) === match[2]);
    if (index < 0) return null;
    return {
      ...neighbourWords(links, index),
      cardIds: links[index].cardIds,
      referenceText: links[index].text,
      anchorWordCount: countAnchorWords(links[index].anchorOpening),
    };
  }
  return null;
}

/** Duration of a PCM WAV file from its header, or null when the buffer is not a parsable WAV. */
export function parseWavDurationMs(buffer: Buffer): number | null {
  if (buffer.length < 44) return null;
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ' && offset + 16 <= buffer.length) {
      byteRate = buffer.readUInt32LE(offset + 16);
    } else if (chunkId === 'data') {
      if (!byteRate) return null;
      const dataBytes = Math.min(chunkSize, buffer.length - offset - 8);
      return Math.round((dataBytes / byteRate) * 1000);
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

export function baseMimeType(contentType: string | undefined): string {
  return (contentType ?? '').split(';')[0].trim().toLowerCase();
}

/** Simple fixed-window-per-IP limiter (in memory; enough for a single instance). */
export function createRateLimiter(options: { windowMs: number; max: number; now?: () => number }) {
  const hits = new Map<string, number[]>();
  const now = options.now ?? (() => Date.now());
  const middleware: RequestHandler = (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const t = now();
    const recent = (hits.get(key) ?? []).filter((ts) => t - ts < options.windowMs);
    if (recent.length >= options.max) {
      hits.set(key, recent);
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({ error: 'طلبات كثيرة، يرجى الانتظار قليلاً ثم المحاولة.', fallback: true });
      return;
    }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, list] of hits) {
        if (list.every((ts) => t - ts >= options.windowMs)) hits.delete(k);
      }
    }
    next();
  };
  return middleware;
}

/** Default recitations per device per day (`RECITATION_DAILY_LIMIT`). */
export const DEFAULT_RECITATION_DAILY_LIMIT = 60;
/** Anonymous device id sent by the app: a UUID made on first launch. */
const DEVICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseDailyLimit(env: string | undefined): number {
  const n = Number(env);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_RECITATION_DAILY_LIMIT;
}

/**
 * Daily recitation limit per anonymous device (`X-Device-Id`), to cap transcription costs.
 * In memory: it resets when the server restarts. Requests without a valid device id are
 * limited per IP only (by the per-minute limiter).
 */
export function createDeviceDailyLimiter(options: { limit: number; now?: () => Date }) {
  const now = options.now ?? (() => new Date());
  let day = '';
  const counts = new Map<string, number>();
  const middleware: RequestHandler = (req, res, next) => {
    const raw = req.headers['x-device-id'];
    const deviceId = typeof raw === 'string' ? raw.trim() : '';
    if (!DEVICE_ID.test(deviceId)) return next();
    const today = now().toISOString().slice(0, 10); // UTC day
    if (today !== day) {
      day = today;
      counts.clear();
    }
    const used = counts.get(deviceId) ?? 0;
    if (used >= options.limit) {
      res.status(429).json({
        error: `بلغتَ الحدّ اليومي للتسميع الصوتي (${options.limit.toLocaleString('ar-EG')} مرة). تابع بالتقييم الذاتي، ويتجدّد الحدّ غدًا.`,
        fallback: true,
      });
      return;
    }
    counts.set(deviceId, used + 1);
    next();
  };
  return middleware;
}

function readParam(req: Request, queryKey: string, headerKey: string): string {
  const fromQuery = req.query[queryKey];
  if (typeof fromQuery === 'string') return fromQuery.trim();
  const fromHeader = req.headers[headerKey];
  return typeof fromHeader === 'string' ? fromHeader.trim() : '';
}

class TimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new TimeoutError('Transcription timed out')), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

interface ValidatedRecitationRequest {
  targetType: 'card' | 'chainLink';
  targetId: string;
  target: ResolvedRecitationTarget;
  mode: RecitationMode;
  declaredDurationMs: number | null;
}

export interface RecitationApiResponse {
  status: RecitationAssessment['status'];
  grade: RecitationAssessment['grade'];
  score: number;
  transcript: string;
  words: RecitationAssessment['words'];
  inserted: RecitationAssessment['inserted'];
  weakPoints: RecitationAssessment['weakPoints'];
  wordsBefore?: number;
  wordsAfter?: number;
  /** Signed result, for the points of the circle. Only for a graded recitation. */
  receipt?: string;
}

export function registerRecitationRoutes(
  app: Express,
  options: {
    provider: TranscriptionProvider | null;
    rateLimiter?: RequestHandler;
    /** Per-device daily limit (after validation, so refused requests don't count). */
    deviceLimiter?: RequestHandler;
    timeoutMs?: number;
    /** Draft hadiths are assessable in development only. */
    includeDrafts?: boolean;
    receipts?: ReceiptSigner | null;
  }
): void {
  const {
    provider,
    timeoutMs = DEFAULT_TRANSCRIPTION_TIMEOUT_MS,
    includeDrafts = process.env.NODE_ENV !== 'production',
  } = options;
  const rateLimiter = options.rateLimiter ?? createRateLimiter(RECITATION_RATE_LIMIT);

  // Validate everything that does not need the body BEFORE reading up to 8 MB of audio.
  const validateRequest: RequestHandler = (req, res, next) => {
    if (!provider) {
      res.status(503).json({ error: 'تقييم التسميع الصوتي غير متاح حالياً.', fallback: true });
      return;
    }
    const targetType = readParam(req, 'targetType', 'x-target-type');
    const targetId = readParam(req, 'targetId', 'x-target-id');
    const modeRaw = readParam(req, 'mode', 'x-mode') || 'full';
    if (targetType !== 'card' && targetType !== 'chainLink') {
      res.status(400).json({ error: 'نوع المقطع غير صالح.' });
      return;
    }
    if (!/^[a-z0-9:-]{1,40}$/i.test(targetId)) {
      res.status(400).json({ error: 'معرّف المقطع غير صالح.' });
      return;
    }
    if (modeRaw !== 'full' && modeRaw !== 'after_anchor') {
      res.status(400).json({ error: 'نمط التقييم غير صالح.' });
      return;
    }
    const target = resolveRecitationTarget(targetType, targetId, { includeDrafts });
    if (!target) {
      // Most likely this server was built from older content (compare `contentVersion`). An app
      // that shows the server's own words must not blame the learner for it.
      res.status(404).json({ error: 'تعذّر التقييم الآن. ليس الخطأ منك.', code: 'unknown_target', fallback: true });
      return;
    }
    if (!ALLOWED_AUDIO_TYPES.has(baseMimeType(req.headers['content-type']))) {
      res.status(415).json({ error: 'صيغة التسجيل الصوتي غير مدعومة.', fallback: true });
      return;
    }
    const declaredRaw = readParam(req, 'durationMs', 'x-recording-duration-ms');
    const declaredDurationMs = declaredRaw ? Number(declaredRaw) : null;
    if (declaredDurationMs !== null && (!Number.isFinite(declaredDurationMs) || declaredDurationMs < 0)) {
      res.status(400).json({ error: 'مدة التسجيل غير صالحة.' });
      return;
    }
    if (declaredDurationMs !== null && declaredDurationMs > MAX_RECITATION_DURATION_MS) {
      res.status(413).json({ error: 'التسجيل أطول من دقيقتين.' });
      return;
    }
    const validated: ValidatedRecitationRequest = {
      targetType,
      targetId,
      target,
      mode: modeRaw,
      declaredDurationMs,
    };
    res.locals.recitation = validated;
    next();
  };

  const rawAudioParser = express.raw({ type: 'audio/*', limit: MAX_RECITATION_AUDIO_BYTES });
  const parseAudio: RequestHandler = (req, res, next) => {
    rawAudioParser(req, res, (err?: unknown) => {
      if (err) {
        const status = (err as { status?: number })?.status;
        res
          .status(status === 413 ? 413 : 400)
          .json({ error: status === 413 ? 'حجم التسجيل يتجاوز 8 ميغابايت.' : 'تعذر قراءة التسجيل.' });
        return;
      }
      next();
    });
  };

  const handleAssess = async (req: Request, res: Response, _next: NextFunction) => {
    const { targetType, targetId, target, mode, declaredDurationMs } = res.locals.recitation as ValidatedRecitationRequest;
    let audio: Buffer | null = Buffer.isBuffer(req.body) ? req.body : null;
    if (!audio || audio.length === 0) {
      res.status(400).json({ error: 'لم يصل أي تسجيل صوتي.' });
      return;
    }
    const mimeType = baseMimeType(req.headers['content-type']);
    const isWav = mimeType === 'audio/wav' || mimeType === 'audio/x-wav' || mimeType === 'audio/wave';
    const measuredDurationMs = isWav ? parseWavDurationMs(audio) : null;
    if (isWav && measuredDurationMs === null) {
      res.status(400).json({ error: 'ملف WAV غير صالح.' });
      return;
    }
    if (!isWav && declaredDurationMs === null) {
      res.status(400).json({ error: 'مدة التسجيل مطلوبة.' });
      return;
    }
    const durationMs = measuredDurationMs ?? declaredDurationMs ?? 0;
    if (durationMs > MAX_RECITATION_DURATION_MS) {
      res.status(413).json({ error: 'التسجيل أطول من دقيقتين.' });
      return;
    }

    try {
      const transcript = await withTimeout(provider!.transcribe(audio, mimeType), timeoutMs);
      audio = null; // discard the recording as soon as it is transcribed
      const assessment = gradeTranscript(target, transcript, mode);
      const body: RecitationApiResponse = {
        status: assessment.status,
        grade: assessment.grade,
        score: assessment.score,
        transcript: assessment.transcript,
        words: assessment.words,
        inserted: assessment.inserted,
        weakPoints: assessment.weakPoints,
        wordsBefore: assessment.wordsBefore,
        wordsAfter: assessment.wordsAfter,
        ...(assessment.grade && options.receipts
          ? { receipt: options.receipts.sign({ targetType, targetId, mode, score: assessment.score }) }
          : {}),
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const isTimeout = err instanceof TimeoutError;
      // Never log transcripts or audio; status codes only.
      console.error('Recitation assessment error:', isTimeout ? 'timeout' : status ?? 'unknown');
      res.status(isTimeout ? 504 : status === 429 ? 429 : 502).json({
        error: isTimeout
          ? 'استغرق تحليل التسميع وقتاً أطول من المتوقع.'
          : 'تعذر تحليل التسميع حالياً.',
        fallback: true,
      });
    } finally {
      audio = null;
    }
  };

  const deviceLimiter: RequestHandler =
    options.deviceLimiter ?? createDeviceDailyLimiter({ limit: parseDailyLimit(process.env.RECITATION_DAILY_LIMIT) });
  app.post('/api/recitation/assess', rateLimiter, validateRequest, deviceLimiter, parseAudio, handleAssess);
}
