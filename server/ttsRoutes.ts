/**
 * Live TTS routes: `POST /api/tts` and `POST /api/tts/timestamps`. Development only
 * (the review screen's drafts, other voices, the Gemini voice). Production and mobile
 * builds play the bundled hadith audio instead, and the production server never
 * registers these routes (Phase 3 §4).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Express, Request, Response } from 'express';
import { Type, type GoogleGenAI } from '@google/genai';
import { enqueueGeminiTask } from './gemini.ts';
import { DEFAULT_NEURAL_VOICE, edgeVoiceFor, synthesizeEdge } from './edgeTts.ts';
import {
  alignTranscribedTimestamps,
  type RawTranscribedWord,
  splitArabicWords,
  type WordTiming,
} from '../src/logic/wordTimestamps.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_VOICES = new Set(['Charon', 'Fenrir', 'Puck', 'Kore', 'Zephyr']);
const MAX_CACHE_ENTRIES = 250;
const DISK_CACHE_DIR = path.resolve(__dirname, '..', '.cache', 'tts');

interface CachedAudioEntry {
  buffer: Buffer;
  mimeType: 'audio/mpeg' | 'audio/wav';
}

const audioCache = new Map<string, CachedAudioEntry>();
const timestampsCache = new Map<string, WordTiming[]>();

function ensureDiskCacheDir() {
  try {
    fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
  } catch {
    // Ignore if filesystem is read-only
  }
}

function getDiskCachePath(cacheKey: string, ext: 'mp3' | 'wav' | 'json'): string {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
  return path.join(DISK_CACHE_DIR, `${hash}.${ext}`);
}

function getSpeechStyle(styleMode: string, voiceName: string): string {
  if (voiceName === 'Fenrir') {
    return styleMode === 'hadith'
      ? 'Strong, bold, authoritative Classical Arabic narrator; crisp articulation and steady reverent pace.'
      : 'Strong, clear, decisive Arabic voice reading an interactive prompt.';
  }
  switch (styleMode) {
    case 'hadith':
      return 'Deep, warm, dignified Classical Arabic narrator voice; resonant baritone tone, clear articulation of every Arabic word and vowel, calm reverent pace.';
    case 'word':
      return 'Deep, clear Classical Arabic teacher voice; crisp pronunciation of a short Arabic phrase at a steady pace.';
    default:
      return 'Deep, calm, authoritative Arabic voice reading an interactive Hadith memorization prompt clearly and distinctly.';
  }
}

async function synthesizeNeuralArabic(
  text: string,
  voiceName: string,
  _styleMode: string
): Promise<{ buffer: Buffer; wordTimings: WordTiming[] }> {
  // Selected voice first, then the default voice as a fallback.
  const candidates = [...new Set([edgeVoiceFor(voiceName), edgeVoiceFor(DEFAULT_NEURAL_VOICE)])];
  let lastErr: unknown;
  for (const edgeVoice of candidates) {
    try {
      const { buffer, boundaries } = await synthesizeEdge(text, edgeVoice);
      return { buffer, wordTimings: alignTranscribedTimestamps(splitArabicWords(text), boundaries) };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Neural TTS failed');
}

function setCachedAudio(key: string, entry: CachedAudioEntry) {
  if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey !== undefined) {
      audioCache.delete(oldestKey);
    }
  }
  audioCache.set(key, entry);

  try {
    ensureDiskCacheDir();
    const ext = entry.mimeType === 'audio/mpeg' ? 'mp3' : 'wav';
    fs.writeFileSync(getDiskCachePath(key, ext), entry.buffer);
  } catch {
    // Ignore disk cache write errors
  }
}

function getCachedAudio(
  key: string,
  mimeType: 'audio/mpeg' | 'audio/wav'
): Buffer | undefined {
  const mem = audioCache.get(key);
  if (mem && mem.mimeType === mimeType) return mem.buffer;

  try {
    const ext = mimeType === 'audio/mpeg' ? 'mp3' : 'wav';
    const filePath = getDiskCachePath(key, ext);
    if (fs.existsSync(filePath)) {
      const diskBuf = fs.readFileSync(filePath);
      audioCache.set(key, { buffer: diskBuf, mimeType });
      return diskBuf;
    }
  } catch {
    // Ignore disk cache read errors
  }
  return undefined;
}

function getCachedTimestamps(key: string): WordTiming[] | undefined {
  const mem = timestampsCache.get(key);
  if (mem) return mem;

  try {
    const filePath = getDiskCachePath(`ts:${key}`, 'json');
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as WordTiming[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        timestampsCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore disk cache read errors
  }
  return undefined;
}

function setCachedTimestamps(key: string, timings: WordTiming[]) {
  timestampsCache.set(key, timings);
  try {
    ensureDiskCacheDir();
    fs.writeFileSync(getDiskCachePath(`ts:${key}`, 'json'), JSON.stringify(timings));
  } catch {
    // Ignore disk cache write errors
  }
}

export function registerTtsRoutes(app: Express, clients: { ai: GoogleGenAI | null; ttsAi: GoogleGenAI | null }): void {
  const { ai, ttsAi } = clients;
  ensureDiskCacheDir();

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        text?: unknown;
        voiceName?: unknown;
        styleMode?: unknown;
        voiceSource?: unknown;
      };

      const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'النص المطلوب قراءته غير موجود.' });
        return;
      }
      if (rawText.length > 2500) {
        res.status(400).json({ error: 'النص أطول من الحد المسموح للقراءة الصوتية.' });
        return;
      }

      const requestedVoice =
        typeof body?.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : 'Charon';

      const styleMode =
        typeof body?.styleMode === 'string' &&
        ['hadith', 'prompt', 'word'].includes(body.styleMode)
          ? body.styleMode
          : 'prompt';

      const voiceSource = body?.voiceSource === 'gemini' ? 'gemini' : 'neural';

      if (voiceSource === 'neural') {
        const cacheKey = `neural-v3:${requestedVoice}:${styleMode}:${rawText}`;
        const cached = getCachedAudio(cacheKey, 'audio/mpeg');
        if (cached) {
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(cached);
          return;
        }

        const { buffer: mp3Buffer, wordTimings } = await synthesizeNeuralArabic(
          rawText,
          requestedVoice,
          styleMode
        );
        setCachedAudio(cacheKey, { buffer: mp3Buffer, mimeType: 'audio/mpeg' });
        if (wordTimings.length > 0) {
          setCachedTimestamps(cacheKey, wordTimings);
        }
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(mp3Buffer);
        return;
      }

      // Gemini Cloud TTS path
      if (!ttsAi) {
        res.status(503).json({
          error: 'الخدمة الصوتية السحابية تتطلب إعداد مفتاح GEMINI_API_KEY في الخادم.',
        });
        return;
      }

      const cacheKey = `${requestedVoice}:${styleMode}:${rawText}`;
      const cached = getCachedAudio(cacheKey, 'audio/wav');
      if (cached) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(cached);
        return;
      }

      const wavBuffer = await enqueueGeminiTask(async () => {
        const recheck = getCachedAudio(cacheKey, 'audio/wav');
        if (recheck) return recheck;

        let response: Awaited<ReturnType<typeof ttsAi.models.generateContent>> | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            response = await ttsAi.models.generateContent({
              model: 'gemini-3.8-flash-lite-tts',
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: rawText,
                      speechMetadata: {
                        style: getSpeechStyle(styleMode, requestedVoice),
                      },
                    } as { text: string; speechMetadata: { style: string } },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: requestedVoice },
                  },
                },
              },
            });
            break;
          } catch (err) {
            const status = (err as { status?: number })?.status;
            if ((status === 503 || status === 500) && attempt < 2) {
              await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
              continue;
            }
            throw err;
          }
        }

        const parts = response?.candidates?.[0]?.content?.parts ?? [];
        const audioPart = parts.find((p) => p.inlineData?.data);
        const base64Audio = audioPart?.inlineData?.data;

        if (!base64Audio) {
          const finishReason = response?.candidates?.[0]?.finishReason ?? 'UNKNOWN';
          throw Object.assign(new Error(`Empty TTS audio (${finishReason})`), {
            status: 502,
          });
        }

        const buf = Buffer.from(base64Audio, 'base64');
        setCachedAudio(cacheKey, { buffer: buf, mimeType: 'audio/wav' });
        return buf;
      });

      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(wavBuffer);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : 'Unknown TTS error';
      console.error('TTS generation error:', status, message);
      const httpCode = status === 429 ? 429 : status === 400 ? 400 : 502;
      res.status(httpCode).json({
        error:
          status === 429
            ? 'تم بلوغ حد طلبات الصوت على المفتاح المجاني مؤقتاً. يمكنك التبديل إلى الصوت الطبيعي المجاني بدون حدود.'
            : 'تعذر توليد الصوت العربي حالياً، يرجى المحاولة مجدداً.',
      });
    }
  });

  app.post('/api/tts/timestamps', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        text?: unknown;
        voiceName?: unknown;
        styleMode?: unknown;
        voiceSource?: unknown;
        durationSec?: unknown;
      };

      const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'النص المطلوب تحليله غير موجود.' });
        return;
      }
      if (rawText.length > 2500) {
        res.status(400).json({ error: 'النص أطول من الحد المسموح.' });
        return;
      }

      const requestedVoice =
        typeof body?.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : 'Charon';
      const styleMode =
        typeof body?.styleMode === 'string' &&
        ['hadith', 'prompt', 'word'].includes(body.styleMode)
          ? body.styleMode
          : 'hadith';
      const voiceSource = body?.voiceSource === 'gemini' ? 'gemini' : 'neural';
      const durationSec =
        typeof body?.durationSec === 'number' && Number.isFinite(body.durationSec)
          ? body.durationSec
          : undefined;

      const cacheKey =
        voiceSource === 'neural'
          ? `neural-v3:${requestedVoice}:${styleMode}:${rawText}`
          : `${requestedVoice}:${styleMode}:${rawText}`;

      const cachedTimings = getCachedTimestamps(cacheKey);
      if (cachedTimings) {
        res.json({
          words: cachedTimings,
          source: voiceSource === 'neural' ? 'neural-word-boundary' : 'gemini-3.5-transcribe',
          cached: true,
        });
        return;
      }

      if (voiceSource === 'neural') {
        const { buffer: mp3Buffer, wordTimings } = await synthesizeNeuralArabic(
          rawText,
          requestedVoice,
          styleMode
        );
        setCachedAudio(cacheKey, { buffer: mp3Buffer, mimeType: 'audio/mpeg' });
        if (wordTimings.length > 0) {
          setCachedTimestamps(cacheKey, wordTimings);
        }
        res.json({
          words: wordTimings,
          source: 'neural-word-boundary',
          cached: false,
        });
        return;
      }

      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY unavailable for timestamp transcription.' });
        return;
      }

      const audioBuffer = getCachedAudio(cacheKey, 'audio/wav');
      if (!audioBuffer) {
        res.status(404).json({ error: 'Audio buffer not ready yet.' });
        return;
      }

      const displayWords = splitArabicWords(rawText);
      const transcribedTimings = await enqueueGeminiTask(async () => {
        const recheck = getCachedTimestamps(cacheKey);
        if (recheck) return recheck;

        const audioPart = {
          inlineData: {
            mimeType: 'audio/wav',
            data: audioBuffer.toString('base64'),
          },
        };

        const response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              audioPart,
              {
                text: `Align this Classical Arabic Hadith audio word-for-word to the exact reference words below and return the start and end time in seconds for each spoken word.\nReference text (${displayWords.length} space-separated words):\n${displayWords.join(' ')}`,
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  startSec: { type: Type.NUMBER },
                  endSec: { type: Type.NUMBER },
                },
                required: ['word', 'startSec', 'endSec'],
              },
            },
          },
        });

        const rawJson = (response.text ?? '[]').trim();
        let parsed: RawTranscribedWord[] = [];
        try {
          parsed = JSON.parse(rawJson) as RawTranscribedWord[];
        } catch {
          parsed = [];
        }

        const aligned = alignTranscribedTimestamps(displayWords, parsed, durationSec);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCachedTimestamps(cacheKey, aligned);
        }
        return aligned;
      });

      res.json({
        words: transcribedTimings,
        source: 'gemini-3.5-transcribe',
        cached: false,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : 'Unknown transcription error';
      console.error('Timestamp transcription error:', status, message);
      res.status(status === 429 ? 429 : 502).json({
        error: 'تعذر استخراج التوقيت الدقيق للكلمات حالياً.',
      });
    }
  });
}
