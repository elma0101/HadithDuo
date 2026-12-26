/** The routes of the circle, `/api/circle`. No name, address, IP or free text is read, stored or logged. */
import express, { type Express, type Request, type RequestHandler, type Response } from 'express';
import { readCircleProfile } from '../src/logic/circleNames.ts';
import { CircleError, createCircleService, type CircleErrorCode, type CircleService, type KnownPassage, type SentEvent } from './circleRules.ts';
import type { CircleStore } from './circleStore.ts';
import type { RoomService } from './roomService.ts';
import type { ReceiptSigner } from './receipts.ts';
import { createRateLimiter, resolveRecitationTarget } from './recitation.ts';

const MAX_EVENTS = 100;
const MAX_KNOWN = 400;
const PASSAGE_ID = /^[a-z0-9-]{1,40}$/i;
const TOKEN = /^Bearer ([\w-]{43})$/;
const RATINGS = ['hard', 'good', 'easy'];

const STATUS: Record<CircleErrorCode, number> = { unknown_learner: 401, too_soon: 409, name_taken: 409 };

/** Per address and per server, in memory only. A whole class may join from one school. */
export const CIRCLE_LIMITS = {
  join: { windowMs: 3_600_000, max: 60 },
  use: { windowMs: 60_000, max: 120 },
  cleanUp: { windowMs: 60_000, max: 5 },
};

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readKnown(raw: unknown): KnownPassage[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_KNOWN) return null;
  const ok = raw.every(
    (k) => isObject(k) && typeof k.passage === 'string' && PASSAGE_ID.test(k.passage) && Number.isInteger(k.daysAgo) && (k.daysAgo as number) >= 0
  );
  return ok ? raw.map(({ passage, daysAgo }) => ({ passage, daysAgo })) : null;
}

/** Times are read as «how long ago», from the phone's own clock. */
function readEvents(body: unknown): SentEvent[] | null {
  if (!isObject(body) || !isTime(body.sentAt) || !Array.isArray(body.events) || body.events.length > MAX_EVENTS) return null;
  const sentAt = body.sentAt;
  const events: SentEvent[] = [];
  for (const e of body.events) {
    if (!isObject(e) || !isTime(e.at)) return null;
    const agoMs = Math.max(0, sentAt - e.at);
    if (e.session === true) events.push({ session: true, agoMs });
    else if (typeof e.passage === 'string' && PASSAGE_ID.test(e.passage) && RATINGS.includes(e.rating as string)) {
      events.push({
        passage: e.passage,
        rating: e.rating as 'hard' | 'good' | 'easy',
        forgotten: e.forgotten === true,
        ...(typeof e.receipt === 'string' ? { receipt: e.receipt } : {}),
        agoMs,
      });
    } else return null;
  }
  return events;
}

export function registerCircleRoutes(
  app: Express,
  options: { store: CircleStore | null; receipts: ReceiptSigner | null; now?: () => number; limits?: typeof CIRCLE_LIMITS; rooms?: RoomService | null }
): void {
  const { store, receipts, now, limits = CIRCLE_LIMITS, rooms = null } = options;
  const router = express.Router();

  if (store) {
    const service = createCircleService({
      store,
      receipts,
      now,
      cardsOf: (type, id) => resolveRecitationTarget(type, id)?.cardIds ?? [],
    });
    registerOn(router, service, limits, rooms);
  }

  router.use((_req, res) => {
    if (store) res.status(404).json({ error: 'not found' });
    else res.status(503).json({ code: 'unavailable' });
  });
  app.use('/api/circle', router);
}

function registerOn(router: express.Router, service: CircleService, limits: typeof CIRCLE_LIMITS, rooms: RoomService | null): void {
  const joinLimit = createRateLimiter(limits.join);
  const useLimit = createRateLimiter(limits.use);

  /** Answers our errors with a code; anything else is «unavailable», and the phone tries again later. */
  const route =
    (run: (req: Request, res: Response) => Promise<void>): RequestHandler =>
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        await run(req, res);
      } catch (err) {
        if (err instanceof CircleError) {
          res.status(STATUS[err.code]).json({ code: err.code });
          return;
        }
        console.error('Circle error:', (err as { code?: string })?.code ?? (err as Error)?.name ?? 'unknown');
        res.status(503).json({ code: 'unavailable' });
      }
    };
  const withToken = (run: (token: string, req: Request, res: Response) => Promise<void>) =>
    route(async (req, res) => {
      const token = TOKEN.exec(req.headers.authorization ?? '')?.[1];
      if (!token) throw new CircleError('unknown_learner');
      await run(token, req, res);
    });
  const refuse = (res: Response) => void res.status(400).json({ code: 'invalid' });

  router.post('/join', joinLimit, route(async (req, res) => {
    const profile = readCircleProfile(req.body);
    const known = readKnown(req.body?.known ?? []);
    if (!profile || !known) return refuse(res);
    res.status(201).json(await service.join(profile, known));
  }));
  router.post('/events', useLimit, withToken(async (token, req, res) => {
    const events = readEvents(req.body);
    if (!events) return refuse(res);
    await service.addEvents(token, events);
    res.status(204).end();
  }));
  router.get('/mine', useLimit, withToken(async (token, _req, res) => void res.json(await service.mine(token))));
  router.get('/all', useLimit, withToken(async (token, _req, res) => void res.json(await service.all(token))));
  router.patch('/me', useLimit, withToken(async (token, req, res) => {
    const profile = readCircleProfile(req.body);
    if (!profile) return refuse(res);
    await service.rename(token, profile);
    res.status(204).end();
  }));
  router.delete('/me', useLimit, withToken(async (token, _req, res) => {
    await rooms?.erase(token);
    await service.leave(token);
    res.status(204).end();
  }));
  // Called once a day by Vercel. It only erases what is due, so anyone may call it.
  router.get('/clean-up', createRateLimiter(limits.cleanUp), route(async (_req, res) => {
    await Promise.all([service.cleanUp(), rooms?.cleanUp()]);
    res.status(204).end();
  }));
}
