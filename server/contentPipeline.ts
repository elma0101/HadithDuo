/**
 * Content pipeline shared by `npm run content:*` and the dev content API:
 * source file → text checks → draft (AI or rule-based) → hadith JSON file; plus the
 * status of all 42 hadiths. Node only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAWAWI_FORTY_HADITHS } from '../src/data/nawawiForty.ts';
import { resolveChainBossLinks } from '../src/content/exerciseGenerator.ts';
import { parseSourceFile, type HadithSource } from '../src/content/sourceFile.ts';
import {
  checkHadithText,
  checkSourceLine,
  hasBlockingFindings,
  type HonorificStyle,
  type TextFinding,
} from '../src/content/textChecks.ts';
import type { HadithContent } from '../src/content/types.ts';
import { validateHadithDetailed } from '../src/content/validate.ts';
import {
  DEFAULT_CONTENT_DIR,
  DEFAULT_INDEX_PATH,
  readHadithFile,
  writeHadithFile,
} from '../src/content/writeHadithFile.ts';
import { draftHadith, type DraftingProvider } from './contentDrafting.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_SOURCES_DIR = path.join(ROOT, 'content-sources');
const STYLE_FILE = path.join(ROOT, 'src', 'content', 'style.json');

export interface PipelinePaths {
  sourcesDir?: string;
  contentDir?: string;
  indexPath?: string;
}

function resolvePaths(paths: PipelinePaths) {
  return {
    sourcesDir: paths.sourcesDir ?? DEFAULT_SOURCES_DIR,
    contentDir: paths.contentDir ?? DEFAULT_CONTENT_DIR,
    indexPath: paths.indexPath ?? DEFAULT_INDEX_PATH,
  };
}

/** Project honorific convention (`src/content/style.json`); null until the owner chooses. */
export function readHonorificStyle(): HonorificStyle | null {
  try {
    const style = JSON.parse(fs.readFileSync(STYLE_FILE, 'utf8')) as { honorificStyle?: unknown };
    return style.honorificStyle === 'vocalized' || style.honorificStyle === 'plain' || style.honorificStyle === 'ligature'
      ? style.honorificStyle
      : null;
  } catch {
    return null;
  }
}

export function sourceFilePath(hadithId: string, sourcesDir = DEFAULT_SOURCES_DIR): string {
  return path.join(sourcesDir, `${hadithId}.md`);
}

export function readSource(hadithId: string, sourcesDir = DEFAULT_SOURCES_DIR): HadithSource | null {
  const file = sourceFilePath(hadithId, sourcesDir);
  return fs.existsSync(file) ? parseSourceFile(fs.readFileSync(file, 'utf8'), hadithId) : null;
}

/** Ids of every source file present. */
export function listSourceIds(sourcesDir = DEFAULT_SOURCES_DIR): string[] {
  if (!fs.existsSync(sourcesDir)) return [];
  return fs
    .readdirSync(sourcesDir)
    .map((f) => /^(nawawi-\d{1,2})\.md$/.exec(f)?.[1])
    .filter((id): id is string => Boolean(id));
}

/** Text-check findings of a source (text + takhrij line). */
export function checkSource(source: Pick<HadithSource, 'text' | 'source'>): TextFinding[] {
  return [...checkHadithText(source.text, { honorificStyle: readHonorificStyle() }), ...checkSourceLine(source.source)];
}

export type DraftOutcome =
  | { id: string; written: true; usedAi: boolean; attempts: number; rejectedBecause: string[]; findings: TextFinding[]; file: string }
  | { id: string; written: false; reason: string; findings: TextFinding[] };

/**
 * Drafts one hadith from its source file. Refuses: a missing source, blocking text
 * errors, an existing draft (unless `overwrite`), and ALWAYS a reviewed file.
 */
export async function draftFromSource(
  hadithId: string,
  options: PipelinePaths & { provider: DraftingProvider | null; overwrite?: boolean }
): Promise<DraftOutcome> {
  const { sourcesDir, contentDir, indexPath } = resolvePaths(options);
  let source: HadithSource | null;
  try {
    source = readSource(hadithId, sourcesDir);
  } catch (err) {
    return { id: hadithId, written: false, reason: (err as Error).message, findings: [] };
  }
  if (!source) return { id: hadithId, written: false, reason: `no source file content-sources/${hadithId}.md`, findings: [] };
  const findings = checkSource(source);
  if (hasBlockingFindings(findings)) {
    return { id: hadithId, written: false, reason: 'the source text has errors (see findings)', findings };
  }
  const existing = readHadithFile(hadithId, contentDir);
  if (existing?.reviewStatus === 'reviewed') {
    return { id: hadithId, written: false, reason: 'already reviewed: never overwritten', findings };
  }
  if (existing && !options.overwrite) {
    return { id: hadithId, written: false, reason: 'a draft already exists (pass --overwrite to replace it)', findings };
  }
  const result = await draftHadith(source, options.provider);
  const { path: file } = writeHadithFile(result.hadith, { contentDir, indexPath });
  return {
    id: hadithId,
    written: true,
    usedAi: result.usedAi,
    attempts: result.attempts,
    rejectedBecause: result.rejectedBecause,
    findings,
    file,
  };
}

export type ContentStatus = 'no_source' | 'source_only' | 'draft' | 'reviewed';

export interface ContentStatusRow {
  id: string;
  order: number;
  title: string;
  status: ContentStatus;
  cardCount: number;
  hasChainBoss: boolean;
  errors: string[];
  warnings: string[];
}

function findingText(f: TextFinding): string {
  return `${f.severity === 'error' ? 'text error' : 'text warning'} @${f.start}: ${f.message}`;
}

/** Status of one hadith: its JSON (validator + text checks) or its source file. */
export function hadithStatus(hadithId: string, paths: PipelinePaths = {}): ContentStatusRow {
  const { sourcesDir, contentDir } = resolvePaths(paths);
  const meta = NAWAWI_FORTY_HADITHS.find((h) => h.id === hadithId);
  const base = { id: hadithId, order: meta?.order ?? 0, title: meta?.title ?? hadithId };
  let hadith: HadithContent | null = null;
  try {
    hadith = readHadithFile(hadithId, contentDir);
  } catch (err) {
    return { ...base, status: 'draft', cardCount: 0, hasChainBoss: false, errors: [`unreadable JSON: ${(err as Error).message}`], warnings: [] };
  }
  if (hadith) {
    const validation = validateHadithDetailed(hadith);
    const textFindings = checkSource(hadith);
    let hasChainBoss = false;
    try {
      hasChainBoss = resolveChainBossLinks(hadith).length > 0;
    } catch {
      // invalid cards are already reported by the validator
    }
    return {
      ...base,
      status: hadith.reviewStatus === 'reviewed' ? 'reviewed' : 'draft',
      cardCount: hadith.cards?.length ?? 0,
      hasChainBoss,
      errors: [...validation.errors, ...textFindings.filter((f) => f.severity === 'error').map(findingText)],
      warnings: [...validation.warnings, ...textFindings.filter((f) => f.severity === 'warning').map(findingText)],
    };
  }
  try {
    const source = readSource(hadithId, sourcesDir);
    if (!source) return { ...base, status: 'no_source', cardCount: 0, hasChainBoss: false, errors: [], warnings: [] };
    const findings = checkSource(source);
    return {
      ...base,
      status: 'source_only',
      cardCount: 0,
      hasChainBoss: false,
      errors: findings.filter((f) => f.severity === 'error').map(findingText),
      warnings: findings.filter((f) => f.severity === 'warning').map(findingText),
    };
  } catch (err) {
    return { ...base, status: 'source_only', cardCount: 0, hasChainBoss: false, errors: [(err as Error).message], warnings: [] };
  }
}

/** Status of all 42 hadiths, in Nawawi order. */
export function contentStatus(paths: PipelinePaths = {}): ContentStatusRow[] {
  return NAWAWI_FORTY_HADITHS.map((h) => hadithStatus(h.id, paths));
}
