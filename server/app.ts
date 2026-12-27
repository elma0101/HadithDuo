/**
 * The Express app, without `listen` (server.ts starts it; tests use it directly).
 *
 * Production (`NODE_ENV=production`): only `GET /api/health`, `POST /api/recitation/assess`,
 * `/api/circle`, `/api/rooms`, `GET /privacy` and `GET /delete`, plus the built web app unless `API_ONLY=1`. The live TTS routes and
 * the dev content API exist in development only.
 */
import express, { type Express, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getContentVersion } from '../src/content/contentVersion.ts';
import { createCorsMiddleware } from './cors.ts';
import { registerCircleRoutes, type CIRCLE_LIMITS } from './circle.ts';
import type { CircleStore } from './circleStore.ts';
import { registerRoomRoutes, type ROOM_LIMITS } from './rooms.ts';
import { createRoomService } from './roomService.ts';
import type { RoomStore } from './roomStore.ts';
import { DELETE_PAGE_HTML, PRIVACY_POLICY_HTML } from './privacy.ts';
import { createReceiptSigner } from './receipts.ts';
import {
  createDeviceDailyLimiter,
  createRateLimiter,
  RECITATION_RATE_LIMIT,
  registerRecitationRoutes,
  type TranscriptionProvider,
} from './recitation.ts';

type Setup = (app: Express) => void | Promise<void>;

export interface AppOptions {
  production: boolean;
  /** Production: serve the API only, not the web app (`API_ONLY=1`). */
  apiOnly?: boolean;
  transcriptionProvider: TranscriptionProvider | null;
  allowedOrigins: string[];
  recitationDailyLimit: number;
  /** Per-IP recitation limit (default RECITATION_RATE_LIMIT, 20 per minute). */
  recitationIpLimit?: { windowMs: number; max: number };
  /** The circle's data; null: the circle is not available, everything else works. */
  circleStore?: CircleStore | null;
  /** The private rooms; null: not available. */
  roomStore?: RoomStore | null;
  roomLimits?: typeof ROOM_LIMITS;
  /** `POINTS_SECRET`: signs voice results for the circle. */
  pointsSecret?: string;
  circleLimits?: typeof CIRCLE_LIMITS;
  /** Express `trust proxy` (e.g. `1` behind Cloud Run), so per-IP limits see client IPs. */
  trustProxy?: string;
  distDir?: string;
  /** Development only: routes needing their own body parser, routes after the JSON parser, the Vite frontend. */
  dev?: { beforeJson?: Setup; afterJson?: Setup; frontend?: Setup };
  /** Extra fields for /api/health (dev TTS readiness). */
  health?: Record<string, unknown>;
  now?: () => Date;
}

export async function createApp(options: AppOptions): Promise<Express> {
  const app = express();
  app.disable('x-powered-by');
  if (options.trustProxy) {
    const n = Number(options.trustProxy);
    app.set('trust proxy', Number.isInteger(n) ? n : options.trustProxy);
  }

  app.use('/api', createCorsMiddleware(options.allowedOrigins));

  const clock = () => (options.now?.() ?? new Date()).getTime();
  const receipts = createReceiptSigner(options.pointsSecret, clock);

  // Registered before the global JSON parser: this route reads its own raw audio body (8 MB max).
  registerRecitationRoutes(app, {
    provider: options.transcriptionProvider,
    includeDrafts: !options.production,
    rateLimiter: createRateLimiter(options.recitationIpLimit ?? RECITATION_RATE_LIMIT),
    deviceLimiter: createDeviceDailyLimiter({ limit: options.recitationDailyLimit, now: options.now }),
    // Without the circle nobody reads them.
    receipts: options.circleStore ? receipts : null,
  });
  if (!options.production) await options.dev?.beforeJson?.(app);

  app.use(express.json({ limit: '64kb' }));
  const rooms = options.roomStore ? createRoomService({ store: options.roomStore, now: clock }) : null;
  registerCircleRoutes(app, { store: options.circleStore ?? null, receipts, now: clock, limits: options.circleLimits, rooms });
  registerRoomRoutes(app, rooms, options.roomLimits);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      recitationAvailable: Boolean(options.transcriptionProvider),
      circleAvailable: Boolean(options.circleStore),
      // False: `POINTS_SECRET` is missing or short, and recitations count as self-rating.
      ...(options.circleStore ? { circleVoice: Boolean(receipts) } : {}),
      contentVersion: getContentVersion(),
      ...(options.production ? {} : options.health),
    });
  });

  for (const [route, html] of [['/privacy', PRIVACY_POLICY_HTML], ['/delete', DELETE_PAGE_HTML]]) {
    app.get(route, (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(html);
    });
  }

  if (!options.production) {
    await options.dev?.afterJson?.(app);
    await options.dev?.frontend?.(app);
    return app;
  }

  if (!options.apiOnly && options.distDir && fs.existsSync(options.distDir)) {
    const distDir = options.distDir;
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'not found' });
  });
  return app;
}
