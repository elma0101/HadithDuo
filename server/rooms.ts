/** The routes of the private rooms, `/api/rooms`. No name, address or free text is stored or logged. */
import express, { type Express, type Request, type RequestHandler, type Response } from 'express';
import { listHadiths } from '../src/content/registry.ts';
import { readCircleProfile } from '../src/logic/circleNames.ts';
import { QUESTION_COUNTS, RoomError, type Entrant, type RoomSettings } from '../src/logic/roomEngine.ts';
import { ROOM_PROTOCOL } from '../src/logic/roomTypes.ts';
import { createRateLimiter } from './recitation.ts';
import { RoomServiceError, type PlayerEvent, type RoomService, type ServiceErrorCode } from './roomService.ts';

/** Oldest app that understands the answers of this server. */
const OLDEST_PROTOCOL = 1;
const TOKEN = /^Bearer ([\w-]{43})$/;
const CODE = /^[1-9]\d{4}$/;

const STATUS: Record<ServiceErrorCode, number> = {
  no_room: 404,
  not_here: 404,
  removed: 403,
  locked: 403,
  not_host: 403,
  full: 409,
  cannot_start: 409,
  late: 409,
  invalid: 400,
  too_many_codes: 429,
};

/** Per address, in memory only. Ten friends may play behind one address, each asking once a second. */
export const ROOM_LIMITS = {
  create: { windowMs: 600_000, max: 30 },
  join: { windowMs: 60_000, max: 60 },
  state: { windowMs: 60_000, max: 1_200 },
  act: { windowMs: 60_000, max: 400 },
};

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function readEntrant(body: unknown): Omit<Entrant, 'key'> | null {
  const profile = readCircleProfile(body);
  const learned = isObject(body) ? body.learned : null;
  if (!profile || !Array.isArray(learned) || learned.length > 100) return null;
  const known = new Set(listHadiths().map((h) => h.id));
  return { profile, learned: [...new Set(learned.filter((id): id is string => typeof id === 'string' && known.has(id)))] };
}

function readSettings(body: unknown): RoomSettings | null {
  if (!isObject(body) || typeof body.slow !== 'boolean') return null;
  const questions = QUESTION_COUNTS.find((n) => n === body.questions);
  return questions ? { questions, slow: body.slow } : null;
}

function readAnswer(body: unknown): PlayerEvent | null {
  if (!isObject(body) || typeof body.question !== 'string' || typeof body.usedMs !== 'number' || !Array.isArray(body.choice)) return null;
  const choice = body.choice.filter((id): id is string => typeof id === 'string' && /^[a-z]$/.test(id));
  return choice.length === body.choice.length ? { type: 'answer', question: body.question, choice, usedMs: Math.round(body.usedMs) } : null;
}

export function registerRoomRoutes(app: Express, service: RoomService | null, limits: typeof ROOM_LIMITS = ROOM_LIMITS): void {
  const router = express.Router();
  if (service) registerOn(router, service, limits);
  router.use((_req, res) => {
    if (service) res.status(404).json({ error: 'not found' });
    else res.status(503).json({ code: 'unavailable' });
  });
  app.use('/api/rooms', router);
}

function registerOn(router: express.Router, service: RoomService, limits: typeof ROOM_LIMITS): void {
  const stateLimit = createRateLimiter(limits.state);
  const actLimit = createRateLimiter(limits.act);

  const withToken =
    (run: (token: string, req: Request, res: Response) => Promise<void>): RequestHandler =>
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const token = TOKEN.exec(req.headers.authorization ?? '')?.[1];
        if (!token) throw new RoomServiceError('not_here');
        await run(token, req, res);
      } catch (err) {
        if (err instanceof RoomServiceError || err instanceof RoomError) {
          res.status(STATUS[err.code]).json({ code: err.code });
          return;
        }
        console.error('Room error:', (err as { code?: string })?.code ?? (err as Error)?.name ?? 'unknown');
        res.status(503).json({ code: 'unavailable' });
      }
    };
  const invalid = () => new RoomServiceError('invalid');
  /** An app too old would show the questions wrongly: it is told so before entering. */
  const current: RequestHandler = (req, res, next) => {
    const protocol = Number(req.body?.protocol);
    if (protocol >= OLDEST_PROTOCOL && protocol <= ROOM_PROTOCOL) next();
    else res.status(426).json({ code: 'update' });
  };

  router.post('/create', createRateLimiter(limits.create), current, withToken(async (token, req, res) => {
    const entrant = readEntrant(req.body);
    const settings = readSettings(req.body);
    if (!entrant || !settings) throw invalid();
    res.status(201).json(await service.create(token, entrant, settings));
  }));
  router.post('/join', createRateLimiter(limits.join), current, withToken(async (token, req, res) => {
    const entrant = readEntrant(req.body);
    const code = req.body?.code;
    if (!entrant || typeof code !== 'string' || !CODE.test(code)) throw invalid();
    res.json(await service.enter(token, code, entrant, req.ip ?? ''));
  }));
  router.get('/state', stateLimit, withToken(async (token, _req, res) => void res.json(await service.state(token))));

  const action = (path: string, read: (body: unknown) => PlayerEvent | null) =>
    router.post(path, actLimit, withToken(async (token, req, res) => {
      const event = read(req.body);
      if (!event) throw invalid();
      const view = await service.act(token, event);
      if (view) res.json(view);
      else res.status(204).end();
    }));
  action('/settings', (body) => {
    const settings = readSettings(body);
    return settings && { type: 'settings', settings };
  });
  action('/start', () => ({ type: 'start' }));
  action('/again', () => ({ type: 'again' }));
  action('/leave', () => ({ type: 'leave' }));
  action('/answer', readAnswer);
  action('/remove', (body) => (isObject(body) && Number.isInteger(body.seat) ? { type: 'remove', seat: body.seat as number } : null));
}
