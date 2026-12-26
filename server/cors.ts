/**
 * CORS for the API: the Capacitor apps' origins plus `ALLOWED_ORIGINS`, nothing else.
 * Same-origin requests (the web app served by this server) need no CORS and pass.
 */
import type { RequestHandler } from 'express';

/** Capacitor WebView origins: iOS, Android, and Android with http scheme. */
export const CAPACITOR_ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost'] as const;

export function parseAllowedOrigins(env: string | undefined): string[] {
  const extra = (env ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set([...CAPACITOR_ORIGINS, ...extra])];
}

const ALLOWED_HEADERS = 'Content-Type, Authorization, X-Device-Id, X-Recording-Duration-Ms, X-Target-Type, X-Target-Id, X-Mode';

/** For `/api/*`: allowed origins get CORS headers; other cross-origin requests get 403. */
export function createCorsMiddleware(allowedOrigins: string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next(); // not a browser cross-origin request (native fetch, curl, same-origin GET)
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host === req.headers.host;
    } catch {
      sameOrigin = false;
    }
    if (sameOrigin) return next();
    if (!allowed.has(origin)) {
      res.status(403).json({ error: 'origin not allowed' });
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
      res.setHeader('Access-Control-Max-Age', '600');
      res.status(204).end();
      return;
    }
    next();
  };
}
