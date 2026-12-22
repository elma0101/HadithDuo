/**
 * Dev-only content API used by the review screen (`#/review`). Registered only outside
 * production and answering loopback requests only. Never changes the hadith text by
 * itself: `draft` slices the owner's text, `regenerate` touches explanation fields only,
 * `review`/`reopen` touch the status and approval flags only. A text change arrives only
 * as a whole-file `PUT` from the screen's explicit "edit text" mode.
 */
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import { NAWAWI_FORTY_HADITHS } from '../src/data/nawawiForty.ts';
import { getLocalDateIso } from '../src/logic/dates.ts';
import { normalizeArabicSpacing } from '../src/logic/arabicText.ts';
import { markReviewed, reopenHadith, reviewBlockers, sameTextAndBoundaries } from '../src/content/reviewEdits.ts';
import { serializeSourceFile } from '../src/content/sourceFile.ts';
import type { HadithContent } from '../src/content/types.ts';
import { validateHadithDetailed } from '../src/content/validate.ts';
import { DEFAULT_CONTENT_DIR, DEFAULT_INDEX_PATH, readHadithFile, writeHadithFile } from '../src/content/writeHadithFile.ts';
import { regenerateCardFields, type DraftingProvider, type RegenerableField } from './contentDrafting.ts';
import {
  checkSource,
  contentStatus,
  DEFAULT_SOURCES_DIR,
  draftFromSource,
  hadithStatus,
  readSource,
  sourceFilePath,
  type PipelinePaths,
} from './contentPipeline.ts';
import { hasBlockingFindings } from '../src/content/textChecks.ts';

export const DEV_CONTENT_BASE = '/api/dev/content';
const REGENERABLE: RegenerableField[] = ['topicCue', 'meaning', 'comprehension'];
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

type Handler = (req: Request, res: Response) => unknown;
/** Express 4 does not catch rejected promises: forward them to the error handler. */
const safe =
  (handler: Handler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    try {
      Promise.resolve(handler(req, res)).catch(next);
    } catch (err) {
      next(err);
    }
  };

export function isLoopbackAddress(address: string | undefined): boolean {
  return Boolean(address && (LOOPBACK.has(address) || address.startsWith('127.')));
}

export interface DevContentOptions extends PipelinePaths {
  provider: DraftingProvider | null;
  /** Local date for `reviewedAt` (default: today, local time). */
  today?: () => string;
  /** Remote address of a request (default: the socket's). Overridable in tests. */
  remoteAddress?: (req: Request) => string | undefined;
  /** Waits between rate-limited AI retries (overridable in tests). */
  sleep?: (ms: number) => Promise<void>;
}

/** Everything the review screen needs about one hadith. */
function describe(id: string, paths: PipelinePaths, aiAvailable: boolean) {
  const hadith = readHadithFile(id, paths.contentDir);
  let source = null;
  let sourceError: string | null = null;
  try {
    source = readSource(id, paths.sourcesDir);
  } catch (err) {
    sourceError = (err as Error).message;
  }
  return {
    id,
    hadith,
    source,
    sourceError,
    validation: hadith ? validateHadithDetailed(hadith) : null,
    findings: hadith ? checkSource(hadith) : source ? checkSource(source) : [],
    status: hadithStatus(id, paths),
    aiAvailable,
  };
}

/** Returns false (and registers nothing) in production. */
export function registerDevContentRoutes(app: Express, options: DevContentOptions): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  const paths = {
    sourcesDir: options.sourcesDir ?? DEFAULT_SOURCES_DIR,
    contentDir: options.contentDir ?? DEFAULT_CONTENT_DIR,
    indexPath: options.indexPath ?? DEFAULT_INDEX_PATH,
  };
  const today = options.today ?? (() => getLocalDateIso());
  const remoteAddress = options.remoteAddress ?? ((req: Request) => req.socket.remoteAddress);
  const router = express.Router();

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (!isLoopbackAddress(remoteAddress(req))) {
      res.status(403).json({ error: 'dev content API: loopback only' });
      return;
    }
    next();
  });
  router.use(express.json({ limit: '1mb' }));

  router.param('id', (req: Request, res: Response, next: NextFunction, id: string) => {
    if (!NAWAWI_FORTY_HADITHS.some((h) => h.id === id)) {
      res.status(404).json({ error: `unknown hadith id ${id}` });
      return;
    }
    next();
  });

  router.get('/', safe((_req, res) => {
    res.json({ rows: contentStatus(paths), aiAvailable: Boolean(options.provider) });
  }));

  router.get('/:id', safe((req, res) => {
    res.json(describe(req.params.id, paths, Boolean(options.provider)));
  }));

  router.post('/:id/draft', safe(async (req, res) => {
    const id = req.params.id;
    const body = (req.body ?? {}) as { text?: unknown; source?: unknown; edition?: unknown; overwrite?: unknown };
    const overwrite = body.overwrite === true;
    const existing = readHadithFile(id, paths.contentDir);
    // Refuse before touching the source file, so nothing is half-done.
    if (existing?.reviewStatus === 'reviewed') {
      res.status(409).json({ error: 'already reviewed: never overwritten (reopen it to edit)' });
      return;
    }
    if (existing && !overwrite) {
      res.status(409).json({ error: 'a draft already exists (overwrite to replace it)' });
      return;
    }
    if (body.text !== undefined) {
      if (typeof body.text !== 'string' || typeof body.source !== 'string' || !body.source.trim()) {
        res.status(400).json({ error: 'text and source are required strings' });
        return;
      }
      const edition = typeof body.edition === 'string' ? body.edition.trim() : '';
      const content = serializeSourceFile({ id, source: body.source.trim(), edition, text: normalizeArabicSpacing(body.text) });
      fs.mkdirSync(paths.sourcesDir, { recursive: true });
      fs.writeFileSync(sourceFilePath(id, paths.sourcesDir), content, 'utf8');
    }
    const outcome = await draftFromSource(id, { ...paths, provider: options.provider, overwrite });
    if (!outcome.written) {
      res.status(hasBlockingFindings(outcome.findings) ? 422 : 409).json({ error: outcome.reason, findings: outcome.findings });
      return;
    }
    res.json({ ...describe(id, paths, Boolean(options.provider)), usedAi: outcome.usedAi, rejectedBecause: outcome.rejectedBecause });
  }));

  router.put('/:id', safe((req, res) => {
    const id = req.params.id;
    const hadith = req.body as HadithContent;
    if (!hadith || typeof hadith !== 'object' || hadith.id !== id || !Array.isArray(hadith.cards) || typeof hadith.text !== 'string') {
      res.status(400).json({ error: 'body must be the hadith JSON with this id' });
      return;
    }
    const existing = readHadithFile(id, paths.contentDir);
    const previousStatus = existing?.reviewStatus ?? 'draft';
    if (hadith.reviewStatus !== previousStatus) {
      res.status(409).json({ error: 'the status changes only through review / reopen' });
      return;
    }
    if (existing?.reviewStatus === 'reviewed' && !sameTextAndBoundaries(existing, hadith)) {
      res.status(409).json({ error: 'reopen the hadith before changing its text or cards' });
      return;
    }
    const validation = validateHadithDetailed(hadith);
    const findings = checkSource(hadith);
    if (hadith.reviewStatus === 'reviewed' && (validation.errors.length > 0 || hasBlockingFindings(findings))) {
      res.status(422).json({ error: 'a reviewed hadith with errors is not saved', validation, findings });
      return;
    }
    // Drafts are saved even with errors, so work is never lost.
    writeHadithFile(hadith, paths);
    res.json(describe(id, paths, Boolean(options.provider)));
  }));

  router.post('/:id/regenerate', safe(async (req, res) => {
    const id = req.params.id;
    const { cardIndex, fields } = (req.body ?? {}) as { cardIndex?: unknown; fields?: unknown };
    if (!options.provider) {
      res.status(503).json({ error: 'no GEMINI_API_KEY: regeneration is unavailable' });
      return;
    }
    const hadith = readHadithFile(id, paths.contentDir);
    if (!hadith) {
      res.status(404).json({ error: 'no JSON file yet: draft it first' });
      return;
    }
    if (hadith.reviewStatus !== 'draft') {
      res.status(409).json({ error: 'reopen the hadith before regenerating' });
      return;
    }
    if (
      !Number.isInteger(cardIndex) ||
      !Array.isArray(fields) ||
      fields.length === 0 ||
      !fields.every((f) => REGENERABLE.includes(f as RegenerableField))
    ) {
      res.status(400).json({ error: `body: { cardIndex, fields: (${REGENERABLE.join(' | ')})[] }` });
      return;
    }
    const result = await regenerateCardFields(hadith, cardIndex as number, fields as RegenerableField[], options.provider, options.sleep);
    if ('error' in result) {
      res.status(502).json({ error: 'the AI answer was rejected', details: result.error });
      return;
    }
    writeHadithFile(result.hadith, paths);
    res.json(describe(id, paths, true));
  }));

  router.post('/:id/review', safe((req, res) => {
    const id = req.params.id;
    const hadith = readHadithFile(id, paths.contentDir);
    if (!hadith) {
      res.status(404).json({ error: 'no JSON file yet' });
      return;
    }
    if (hadith.reviewStatus !== 'draft') {
      res.status(409).json({ error: 'already reviewed' });
      return;
    }
    const reasons = reviewBlockers(hadith, checkSource(hadith), today());
    if (reasons.length > 0) {
      res.status(422).json({ error: 'cannot mark reviewed yet', reasons });
      return;
    }
    writeHadithFile(markReviewed(hadith, today()), paths);
    res.json(describe(id, paths, Boolean(options.provider)));
  }));

  router.post('/:id/reopen', safe((req, res) => {
    const id = req.params.id;
    const hadith = readHadithFile(id, paths.contentDir);
    if (!hadith) {
      res.status(404).json({ error: 'no JSON file yet' });
      return;
    }
    if (hadith.reviewStatus !== 'reviewed') {
      res.status(409).json({ error: 'already a draft' });
      return;
    }
    writeHadithFile(reopenHadith(hadith), paths);
    res.json(describe(id, paths, Boolean(options.provider)));
  }));

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status;
    res.status(status && status >= 400 && status < 500 ? status : 500).json({ error: (err as Error)?.message ?? 'error' });
  });

  app.use(DEV_CONTENT_BASE, router);
  return true;
}
