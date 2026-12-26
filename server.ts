import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.ts';
import { createMemoryStore, type CircleStore } from './server/circleStore.ts';
import { createMemoryRoomStore, type RoomStore } from './server/roomStore.ts';
import { parseAllowedOrigins } from './server/cors.ts';
import { enqueueGeminiTask, geminiClient, geminiTtsClient, withGeminiRetries } from './server/gemini.ts';
import { createGeminiTranscriptionProvider, parseDailyLimit, type TranscriptionProvider } from './server/recitation.ts';

// `npm start` passes --production instead of an inline `NODE_ENV=production`, which
// does not work in every shell (e.g. Windows cmd). Set before anything reads NODE_ENV.
if (process.argv.includes('--production')) {
  process.env.NODE_ENV = 'production';
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const production = process.env.NODE_ENV === 'production';
const ai = geminiClient;

// Blind speech-to-text for recitation assessment (same Gemini client + serialized queue).
const transcriptionProvider: TranscriptionProvider | null = ai
  ? createGeminiTranscriptionProvider({
      ai,
      enqueue: enqueueGeminiTask,
      model: process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || undefined,
    })
  : null;

/** Postgres with `DATABASE_URL`; in development, `CIRCLE_IN_MEMORY=1` tries the circle and the rooms without one. */
async function openStores(): Promise<{ circleStore: CircleStore | null; roomStore: RoomStore | null }> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const store = (await import('./server/circlePostgres.ts')).createPostgresStore(url);
    return { circleStore: store, roomStore: store.rooms };
  }
  if (!production && process.env.CIRCLE_IN_MEMORY === '1') return { circleStore: createMemoryStore(), roomStore: createMemoryRoomStore() };
  return { circleStore: null, roomStore: null };
}

async function startServer() {
  const app = await createApp({
    production,
    apiOnly: process.env.API_ONLY === '1',
    transcriptionProvider,
    allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),
    ...(await openStores()),
    pointsSecret: process.env.POINTS_SECRET,
    recitationDailyLimit: parseDailyLimit(process.env.RECITATION_DAILY_LIMIT),
    trustProxy: process.env.TRUST_PROXY?.trim() || undefined,
    distDir: path.resolve(__dirname, 'dist'),
    health: { ttsReady: true, neuralTtsReady: true, geminiTtsReady: Boolean(geminiTtsClient) },
    // Development only: never imported in production.
    dev: {
      beforeJson: async (devApp) => {
        // Dev-only content review API (own 1 MB JSON parser, loopback only).
        const { registerDevContentRoutes } = await import('./server/devContent.ts');
        const { createGeminiDraftingProvider } = await import('./server/contentDrafting.ts');
        registerDevContentRoutes(devApp, {
          provider: ai
            ? createGeminiDraftingProvider({
                ai,
                enqueue: enqueueGeminiTask,
                retry: withGeminiRetries,
                model: process.env.GEMINI_DRAFT_MODEL?.trim() || undefined,
              })
            : null,
        });
      },
      afterJson: async (devApp) => {
        const { registerTtsRoutes } = await import('./server/ttsRoutes.ts');
        registerTtsRoutes(devApp, { ai, ttsAi: geminiTtsClient });
      },
      frontend: async (devApp) => {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
        devApp.use(vite.middlewares);
      },
    },
  });

  app.listen(PORT, '0.0.0.0', () => {
    const mode = production ? (process.env.API_ONLY === '1' ? 'production, API only' : 'production') : 'development';
    console.log(`sirajalhadith server listening on http://0.0.0.0:${PORT} (${mode})`);
  });
}

startServer();
