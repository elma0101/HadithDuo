/**
 * The recitation API as one Vercel Function (`npm run build:vercel`): the same app as
 * `npm start` with `API_ONLY=1`, without its own port.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app.ts';
import { createPostgresStore } from './circlePostgres.ts';
import { parseAllowedOrigins } from './cors.ts';
import { enqueueGeminiTask, geminiClient } from './gemini.ts';
import { createGeminiTranscriptionProvider, parseDailyLimit } from './recitation.ts';

const database = process.env.DATABASE_URL?.trim() ? createPostgresStore(process.env.DATABASE_URL) : null;

const app = createApp({
  production: true,
  apiOnly: true,
  transcriptionProvider: geminiClient
    ? createGeminiTranscriptionProvider({
        ai: geminiClient,
        enqueue: enqueueGeminiTask,
        model: process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || undefined,
      })
    : null,
  allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
  recitationDailyLimit: parseDailyLimit(process.env.RECITATION_DAILY_LIMIT),
  circleStore: database,
  roomStore: database?.rooms ?? null,
  pointsSecret: process.env.POINTS_SECRET,
  // Vercel overwrites X-Forwarded-For with the client's address.
  trustProxy: '1',
});

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  (await app)(req as never, res as never);
}
