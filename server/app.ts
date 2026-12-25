/**
 * The Express app, without `listen` (server.ts starts it; tests use it directly).
 *
 * Production (`NODE_ENV=production`): only `GET /api/health`, `POST /api/recitation/assess`
 * and `GET /privacy`, plus the built web app unless `API_ONLY=1`. The live TTS routes and
 * the dev content API exist in development only.
 */
import express, { type Express, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getContentVersion } from '../src/content/contentVersion.ts';
import { createCorsMiddleware } from './cors.ts';
import { PRIVACY_POLICY_HTML } from './privacy.ts';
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

  // Registered before the global JSON parser: this route reads its own raw audio body (8 MB max).
  registerRecitationRoutes(app, {
    provider: options.transcriptionProvider,
    includeDrafts: !options.production,
    rateLimiter: createRateLimiter(options.recitationIpLimit ?? RECITATION_RATE_LIMIT),
    deviceLimiter: createDeviceDailyLimiter({ limit: options.recitationDailyLimit, now: options.now }),
  });
  if (!options.production) await options.dev?.beforeJson?.(app);

  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      recitationAvailable: Boolean(options.transcriptionProvider),
      contentVersion: getContentVersion(),
      ...(options.production ? {} : options.health),
    });
  });

  app.get('/privacy', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(PRIVACY_POLICY_HTML);
  });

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
