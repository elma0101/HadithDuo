import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStorageAdapter, createMemoryAdapter, createPreferencesAdapter } from './storageAdapter';
import { copyWebProgressToNative, createProgressSaver, loadProgressFrom, WEB_COPY_DONE_KEY } from './progressPersistence';
import { createFreshProgress, PROGRESS_KEY_V4, PROGRESS_KEY_V5, type LoadOptions } from './progressStorage';
import { createProgressionContext } from './manuscriptMap';
import { DEVICE_ID_KEY, initDeviceId } from '../utils/deviceId';
import v4Snapshot from './__fixtures__/v4-progress-snapshot.json';

const TODAY = '2026-12-22';
const options = (): LoadOptions => ({
  todayIso: TODAY,
  allowDayOffset: false,
  progression: createProgressionContext({ contentOptions: { includeDrafts: false }, todayIso: TODAY }),
});
const progressWithXp = (xp: number) => ({ ...createFreshProgress(options()), xp });

test('load order: v5 first, else v4 migrated, else fresh', async () => {
  const v5 = createMemoryAdapter({ [PROGRESS_KEY_V5]: JSON.stringify(progressWithXp(42)), [PROGRESS_KEY_V4]: JSON.stringify(v4Snapshot) });
  assert.deepEqual([(await loadProgressFrom(v5, options())).source, (await loadProgressFrom(v5, options())).progress.xp], ['v5', 42]);
  const v4 = createMemoryAdapter({ [PROGRESS_KEY_V4]: JSON.stringify(v4Snapshot) });
  const fromV4 = await loadProgressFrom(v4, options());
  assert.equal(fromV4.source, 'v4');
  assert.equal(fromV4.progress.version, 5);
  assert.equal((await loadProgressFrom(createMemoryAdapter(), options())).source, 'fresh');
  const broken = createMemoryAdapter({ [PROGRESS_KEY_V5]: '{not json' });
  assert.equal((await loadProgressFrom(broken, options())).source, 'fresh', 'bad data never crashes');
});

test('first native launch copies web progress (v5, v4 and device id) once', async () => {
  const web = createMemoryAdapter({
    [PROGRESS_KEY_V5]: JSON.stringify(progressWithXp(7)),
    [PROGRESS_KEY_V4]: JSON.stringify(v4Snapshot),
    [DEVICE_ID_KEY]: '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b',
    unrelated: 'x',
  });
  const native = createMemoryAdapter();
  assert.equal(await copyWebProgressToNative(native, web, TODAY), 'copied');
  assert.equal((await loadProgressFrom(native, options())).progress.xp, 7);
  assert.equal(native.data.get(DEVICE_ID_KEY), '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b');
  assert.equal(native.data.has('unrelated'), false);
  assert.equal(native.data.get(WEB_COPY_DONE_KEY), TODAY);
  assert.equal(web.data.has(PROGRESS_KEY_V5), true, 'the web copy is left as a safety copy');
  // later launches: never again, even if the web storage changes
  await web.set(PROGRESS_KEY_V5, JSON.stringify(progressWithXp(999)));
  await native.set(PROGRESS_KEY_V5, JSON.stringify(progressWithXp(8)));
  assert.equal(await copyWebProgressToNative(native, web, TODAY), 'skipped');
  assert.equal((await loadProgressFrom(native, options())).progress.xp, 8);
});

test('the copy never overwrites native progress, and only v4 on the web is enough', async () => {
  const native = createMemoryAdapter({ [PROGRESS_KEY_V5]: JSON.stringify(progressWithXp(5)) });
  const web = createMemoryAdapter({ [PROGRESS_KEY_V5]: JSON.stringify(progressWithXp(50)) });
  assert.equal(await copyWebProgressToNative(native, web, TODAY), 'none');
  assert.equal((await loadProgressFrom(native, options())).progress.xp, 5);

  const native2 = createMemoryAdapter();
  const v4Only = createMemoryAdapter({ [PROGRESS_KEY_V4]: JSON.stringify(v4Snapshot) });
  assert.equal(await copyWebProgressToNative(native2, v4Only, TODAY), 'copied');
  assert.equal((await loadProgressFrom(native2, options())).source, 'v4');

  const native3 = createMemoryAdapter();
  assert.equal(await copyWebProgressToNative(native3, createMemoryAdapter(), TODAY), 'none');
  assert.equal(native3.data.get(WEB_COPY_DONE_KEY), TODAY);
});

test('saves are debounced; flush saves the latest progress immediately (app to the background)', async () => {
  const storage = createMemoryAdapter();
  const timers: (() => void)[] = [];
  const saver = createProgressSaver(storage, {
    delayMs: 400,
    setTimer: (fn) => (timers.push(fn), timers.length - 1),
    clearTimer: (h) => {
      timers[h as number] = () => {};
    },
  });
  saver.schedule(progressWithXp(1));
  saver.schedule(progressWithXp(2));
  saver.schedule(progressWithXp(3));
  assert.equal(storage.data.has(PROGRESS_KEY_V5), false, 'nothing written yet');
  timers.forEach((fn) => fn());
  await saver.flush();
  assert.equal(JSON.parse(storage.data.get(PROGRESS_KEY_V5)!).xp, 3, 'one write with the latest');

  saver.schedule(progressWithXp(4));
  await saver.flush(); // before the timer fires
  assert.equal(JSON.parse(storage.data.get(PROGRESS_KEY_V5)!).xp, 4);
  timers.forEach((fn) => fn());
  await saver.flush();
  assert.equal(JSON.parse(storage.data.get(PROGRESS_KEY_V5)!).xp, 4, 'no stale write afterwards');
});

test('a failing storage never throws from the saver', async () => {
  const failing = { ...createMemoryAdapter(), set: async () => Promise.reject(new Error('disk full')) };
  const saver = createProgressSaver(failing, { setTimer: () => 0, clearTimer: () => {} });
  saver.schedule(progressWithXp(1));
  await saver.flush();
});

test('adapters: localStorage and Preferences shapes; device id stored through the adapter', async () => {
  const map = new Map<string, string>();
  const local = createLocalStorageAdapter({
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  });
  await local.set('a', '1');
  assert.equal(await local.get('a'), '1');
  await local.remove('a');
  assert.equal(await local.get('a'), null);
  const throwing = createLocalStorageAdapter({
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {},
  });
  assert.equal(await throwing.get('a'), null);
  await throwing.set('a', '1');

  const prefs = new Map<string, string>();
  const native = createPreferencesAdapter({
    get: async ({ key }) => ({ value: prefs.get(key) ?? null }),
    set: async ({ key, value }) => void prefs.set(key, value),
    remove: async ({ key }) => void prefs.delete(key),
  });
  const id = await initDeviceId(native);
  assert.equal(prefs.get(DEVICE_ID_KEY), id);
  assert.equal(await initDeviceId(native), id, 'stable across launches');
});

test('Android back button: opening → sheet → player → settings → reader → tabs → path → exit', async () => {
  const { resolveBackAction } = await import('./backNavigation');
  const base: Parameters<typeof resolveBackAction>[0] = { introShown: false, sheetOpen: false, playerOpen: false, view: 'stages' };
  assert.equal(resolveBackAction({ ...base, introShown: true, sheetOpen: true, playerOpen: true }), 'skip_intro');
  assert.equal(resolveBackAction({ ...base, sheetOpen: true, playerOpen: true }), 'close_sheet');
  assert.equal(resolveBackAction({ ...base, playerOpen: true, view: 'settings' }), 'close_player');
  assert.equal(resolveBackAction({ ...base, view: 'settings' }), 'settings_to_progress');
  assert.equal(resolveBackAction({ ...base, view: 'reader' }), 'reader_back');
  assert.equal(resolveBackAction({ ...base, view: 'hadiths' }), 'to_path');
  assert.equal(resolveBackAction({ ...base, view: 'progress' }), 'to_path');
  assert.equal(resolveBackAction(base), 'exit');
});
