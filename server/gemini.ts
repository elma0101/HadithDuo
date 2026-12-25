/**
 * Shared Gemini access for the server, the recitation route, content drafting and the
 * content scripts: one client per API version and ONE serialized request queue (with a
 * short pause between calls) so the free-tier rate limits are respected.
 *
 * Callers must load `dotenv/config` before importing this module.
 */
import { GoogleGenAI } from '@google/genai';

export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return undefined;
  return key;
}

const apiKey = getGeminiApiKey();

/** Default client (text, transcription, timestamps). Null without GEMINI_API_KEY. */
export const geminiClient: GoogleGenAI | null = apiKey
  ? new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'sirajalhadith' } } })
  : null;

/** TTS client: speechMetadata and speechConfig require v1beta on SDK >= 2.29.1. */
export const geminiTtsClient: GoogleGenAI | null = apiKey
  ? new GoogleGenAI({ apiKey, apiVersion: 'v1beta', httpOptions: { headers: { 'User-Agent': 'sirajalhadith' } } })
  : null;

let queueChain: Promise<void> = Promise.resolve();

/** Runs Gemini calls one at a time, 400 ms apart. */
export function enqueueGeminiTask<T>(task: () => Promise<T>): Promise<T> {
  const run = queueChain.then(task, task);
  queueChain = run.then(
    () => new Promise((r) => setTimeout(r, 400)),
    () => new Promise((r) => setTimeout(r, 400))
  );
  return run;
}

/** Retries a Gemini call on transient 500/503 errors (2 extra attempts). */
export async function withGeminiRetries<T>(call: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await call();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if ((status === 500 || status === 503) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini call failed');
}
