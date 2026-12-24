/**
 * The one writer for hadith JSON files (Node only: scripts and the dev API, never the
 * browser bundle). Stable key order (schema order), 2-space indent, trailing newline,
 * atomic write (temp file + rename). Creating a file refreshes the generated index.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GENERATED_INDEX_FILE, renderHadithIndex } from './hadithIndex.ts';
import type { HadithContent } from './types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONTENT_DIR = path.join(HERE, 'hadiths');
export const DEFAULT_INDEX_PATH = path.join(HERE, GENERATED_INDEX_FILE);

const HADITH_KEYS = [
  'id',
  'order',
  'volume',
  'title',
  'narrator',
  'source',
  'edition',
  'text',
  'reviewStatus',
  'reviewedAt',
  'cards',
  'chainBossOverride',
] as const;
const CARD_KEYS = [
  'id',
  'text',
  'topicCue',
  'meaning',
  'anchorWordCount',
  'comprehension',
  'overrides',
  'approved',
  'generatorSalt',
  'describesPerson',
] as const;
const COMPREHENSION_KEYS = ['question', 'correct', 'distractors'] as const;

type Plain = Record<string, unknown>;

/** Copies `obj` with `keys` first (in that order), then any other keys; drops `undefined`. */
function ordered(obj: Plain, keys: readonly string[]): Plain {
  const out: Plain = {};
  for (const key of keys) if (obj[key] !== undefined) out[key] = obj[key];
  for (const [key, value] of Object.entries(obj)) if (!(key in out) && value !== undefined) out[key] = value;
  return out;
}

/** JSON text of a hadith file, in the canonical format. */
export function serializeHadith(hadith: HadithContent): string {
  const top = ordered(hadith as unknown as Plain, HADITH_KEYS);
  top.cards = (hadith.cards ?? []).map((card) => {
    const c = ordered(card as unknown as Plain, CARD_KEYS);
    if (card.comprehension) c.comprehension = ordered(card.comprehension as unknown as Plain, COMPREHENSION_KEYS);
    return c;
  });
  return `${JSON.stringify(top, null, 2)}\n`;
}

/** Writes `content` to `file` atomically (a reader never sees a half-written file). */
export function writeFileAtomic(file: string, content: string): void {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

export interface ContentPaths {
  contentDir?: string;
  indexPath?: string;
}

/** Regenerates the import list from the folder. Returns whether the file changed. */
export function writeHadithIndex(paths: ContentPaths = {}): { path: string; changed: boolean } {
  const contentDir = paths.contentDir ?? DEFAULT_CONTENT_DIR;
  const indexPath = paths.indexPath ?? DEFAULT_INDEX_PATH;
  const next = renderHadithIndex(fs.readdirSync(contentDir));
  const current = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
  if (current === next) return { path: indexPath, changed: false };
  writeFileAtomic(indexPath, next);
  return { path: indexPath, changed: true };
}

export function hadithFilePath(hadithId: string, contentDir = DEFAULT_CONTENT_DIR): string {
  return path.join(contentDir, `${hadithId}.json`);
}

/** Writes a hadith file; refreshes the generated index when the file is new. */
export function writeHadithFile(
  hadith: HadithContent,
  paths: ContentPaths = {}
): { path: string; created: boolean } {
  const contentDir = paths.contentDir ?? DEFAULT_CONTENT_DIR;
  const file = hadithFilePath(hadith.id, contentDir);
  const created = !fs.existsSync(file);
  writeFileAtomic(file, serializeHadith(hadith));
  if (created) writeHadithIndex(paths);
  return { path: file, created };
}

export function readHadithFile(hadithId: string, contentDir = DEFAULT_CONTENT_DIR): HadithContent | null {
  const file = hadithFilePath(hadithId, contentDir);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as HadithContent) : null;
}
