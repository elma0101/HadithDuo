import test from 'node:test';
import assert from 'node:assert/strict';
import v4Snapshot from './__fixtures__/v4-progress-snapshot.json';
import v5Snapshot from './__fixtures__/v5-progress-snapshot.json';
import {
  backupFileName,
  createBackup,
  keepUndoCopy,
  parseBackup,
  PRE_IMPORT_KEY,
  readUndoCopy,
  shouldSuggestBackup,
  summarizeProgress,
} from './backup';
import { createProgressionContext } from './manuscriptMap';
import { createFreshProgress, migrateV4ToV5, sanitizeProgressV5, type LoadOptions } from './progressStorage';
import { createMemoryAdapter } from './storageAdapter';

const TODAY = '2026-12-25';
const NOW = new Date(2026, 11, 25, 1, 30);
const options: LoadOptions = { todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext({ todayIso: TODAY }) };
const saved = () => sanitizeProgressV5(v5Snapshot, options);
const edited = (change: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(createBackup(saved(), NOW)), ...change });

test('round trip: export then import gives the same progress, plus the export date', () => {
  const progress = saved();
  const parsed = parseBackup(createBackup(progress, NOW), options);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.progress, { ...progress, lastBackupAt: TODAY });
  assert.ok(Object.keys(parsed.progress.flashcardStates).length > 0, 'the snapshot has reviews to carry');
  assert.equal(parsed.exportedAt, NOW.toISOString());
});

test('the file is named by the local date and holds no device id', () => {
  assert.equal(backupFileName(NOW), 'siraj-al-hadith-backup-2026-12-25.json');
  assert.doesNotMatch(createBackup(saved(), NOW), /device/i);
});

test('a v4 progress inside a backup goes through the existing migration', () => {
  const parsed = parseBackup(edited({ progressVersion: 4, progress: v4Snapshot }), options);
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.progress, migrateV4ToV5(v4Snapshot, options));
});

test('corrupted files, other apps and empty progress are rejected', () => {
  const whole = createBackup(saved(), NOW);
  const bad = [
    '', 'null', '[]', 'hello', whole.slice(0, -40),
    edited({ app: 'other' }), edited({ format: '1' }), edited({ format: 0 }), edited({ exportedAt: 'yesterday' }),
    edited({ progress: null }), edited({ progress: {} }), edited({ progress: [] }), edited({ progressVersion: 3 }),
  ];
  for (const text of bad) assert.deepEqual(parseBackup(text, options), { ok: false, error: 'invalid' }, text.slice(0, 60));
});

test('a newer format or progress version is named as such', () => {
  assert.deepEqual(parseBackup(edited({ format: 2 }), options), { ok: false, error: 'newer' });
  assert.deepEqual(parseBackup(edited({ progressVersion: 6 }), options), { ok: false, error: 'newer' });
});

test('the replaced progress is kept and restored', async () => {
  const storage = createMemoryAdapter();
  assert.equal(await readUndoCopy(storage, options), null);
  const before = saved();
  assert.equal(await keepUndoCopy(storage, before), true);
  assert.deepEqual([...storage.data.keys()], [PRE_IMPORT_KEY]);
  assert.deepEqual(await readUndoCopy(storage, options), before);
});

test('no undo copy, no import: a storage that drops the write is reported', async () => {
  assert.equal(await keepUndoCopy({ ...createMemoryAdapter(), set: async () => {} }, saved()), false);
});

test('the summary counts points, the streak shown today, learned and mastered hadiths', () => {
  const base = createFreshProgress(options);
  const state = Object.values(base.hadithStates)[0];
  const progress = {
    ...base, xp: 90, streakDays: 7, lastPracticedDate: '2026-12-01',
    hadithStates: {
      'nawawi-1': { ...state, status: 'learned' as const, masteredAt: '2026-12-01' },
      'nawawi-2': { ...state, status: 'learned' as const },
      'nawawi-3': { ...state, status: 'learning' as const },
    },
  };
  assert.deepEqual(summarizeProgress(progress, TODAY), { xp: 90, streak: 0, learned: 2, mastered: 1 });
  assert.equal(summarizeProgress({ ...progress, lastPracticedDate: TODAY }, TODAY).streak, 7);
});

test('the reminder shows only after a learned hadith, and 30 days after an export', () => {
  const fresh = createFreshProgress(options);
  assert.equal(shouldSuggestBackup(fresh, TODAY), false);
  const state = { ...Object.values(fresh.hadithStates)[0], status: 'learned' as const };
  const learned = (lastBackupAt: string | null) => ({ ...fresh, hadithStates: { 'nawawi-1': state }, lastBackupAt });
  assert.equal(shouldSuggestBackup(learned(null), TODAY), true);
  assert.equal(shouldSuggestBackup(learned('2026-11-25'), TODAY), false); // 30 days
  assert.equal(shouldSuggestBackup(learned('2026-11-24'), TODAY), true); // 31 days
});

test('older saves load with no export date, and a bad date is dropped', () => {
  assert.equal(saved().lastBackupAt, null);
  assert.equal(sanitizeProgressV5({ ...v5Snapshot, lastBackupAt: 'x' }, options).lastBackupAt, null);
});
