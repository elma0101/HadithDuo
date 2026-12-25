/**
 * Backup files (Phase 4 §5): the learner's progress as a file they keep themselves.
 * Pure: building, reading and checking a file, the import summary, the undo copy and the
 * gentle reminder. The file never holds the anonymous device id.
 */
import { calendarDaysBetween, getLocalDateIso } from './dates';
import type { UserProgress } from './lessonEngine';
import { migrateV4ToV5, sanitizeProgressV5, type LoadOptions } from './progressStorage';
import type { StorageAdapter } from './storageAdapter';
import { getDisplayedStreak } from './streak';

export const BACKUP_APP = 'sirajalhadith';
export const BACKUP_FORMAT = 1;
const PROGRESS_VERSION = 5;
/** The progress replaced by an import, kept so the import can be undone. */
export const PRE_IMPORT_KEY = 'hadithduo_pre_import_backup';
/** A full backup is well under 200 kB; anything huge is some other file. */
export const MAX_BACKUP_BYTES = 5_000_000;
export const BACKUP_NUDGE_DAYS = 30;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  /** ISO date and time. */
  exportedAt: string;
  progressVersion: number;
  progress: UserProgress;
}

export type BackupError = 'invalid' | 'newer';
export const BACKUP_ERROR_TEXT: Record<BackupError, string> = {
  invalid: 'هذا الملف ليس نسخة احتياطية صالحة من سراج الحديث.',
  newer: 'هذه النسخة من إصدار أحدث من التطبيق',
};

export type ParsedBackup = { ok: true; exportedAt: string; progress: UserProgress } | { ok: false; error: BackupError };

export function backupFileName(now: Date): string {
  return `siraj-al-hadith-backup-${getLocalDateIso(now)}.json`;
}

/** The file's text. Its progress already records this export, so the date survives an import. */
export function createBackup(progress: UserProgress, now: Date): string {
  const file: BackupFile = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: now.toISOString(),
    progressVersion: progress.version,
    progress: { ...progress, lastBackupAt: getLocalDateIso(now) },
  };
  return JSON.stringify(file, null, 2);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function parseBackup(text: string, options: LoadOptions): ParsedBackup {
  const invalid: ParsedBackup = { ok: false, error: 'invalid' };
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return invalid;
  }
  if (!isObject(file) || file.app !== BACKUP_APP) return invalid;
  const { format, progressVersion, exportedAt, progress } = file;
  if (!Number.isInteger(format) || !Number.isInteger(progressVersion)) return invalid;
  if ((format as number) > BACKUP_FORMAT || (progressVersion as number) > PROGRESS_VERSION) return { ok: false, error: 'newer' };
  if ((format as number) < 1 || (progressVersion as number) < 4) return invalid;
  if (typeof exportedAt !== 'string' || Number.isNaN(Date.parse(exportedAt))) return invalid;
  // Without these an "empty" import would silently erase the learner's progress.
  if (!isObject(progress) || !isObject(progress.flashcardStates) || typeof progress.xp !== 'number') return invalid;
  try {
    const read = progressVersion === 4 ? migrateV4ToV5 : sanitizeProgressV5;
    return { ok: true, exportedAt, progress: read(progress, options) };
  } catch {
    return invalid;
  }
}

export interface BackupSummary {
  xp: number;
  streak: number;
  learned: number;
  mastered: number;
}

/** What the learner sees before anything is replaced. */
export function summarizeProgress(progress: UserProgress, todayIso: string): BackupSummary {
  const hadiths = Object.values(progress.hadithStates);
  return {
    xp: progress.xp,
    streak: getDisplayedStreak(progress, todayIso).days,
    learned: hadiths.filter((h) => h.status === 'learned').length,
    mastered: hadiths.filter((h) => h.masteredAt !== null).length,
  };
}

/** A learned hadith, and no export in the last 30 days. */
export function shouldSuggestBackup(progress: UserProgress, todayIso: string): boolean {
  if (!Object.values(progress.hadithStates).some((h) => h.status === 'learned')) return false;
  if (progress.lastBackupAt === null) return true;
  const age = calendarDaysBetween(progress.lastBackupAt, todayIso);
  return age === null || age > BACKUP_NUDGE_DAYS;
}

/** Keeps the current progress before an import. False if it could not be stored: don't import. */
export async function keepUndoCopy(storage: StorageAdapter, progress: UserProgress): Promise<boolean> {
  const value = JSON.stringify(progress);
  try {
    await storage.set(PRE_IMPORT_KEY, value);
    return (await storage.get(PRE_IMPORT_KEY)) === value;
  } catch {
    return false;
  }
}

export async function readUndoCopy(storage: StorageAdapter, options: LoadOptions): Promise<UserProgress | null> {
  try {
    const raw: unknown = JSON.parse((await storage.get(PRE_IMPORT_KEY)) ?? 'null');
    return isObject(raw) ? sanitizeProgressV5(raw, options) : null;
  } catch {
    return null;
  }
}
