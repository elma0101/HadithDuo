import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCharacterClock, FRAME_MS } from './characterClock';
import { crispCharacterSize, CHARACTER_SIZE_DEFAULT, CHARACTER_SIZE_SHORT } from './characterSize';
import { SIZE } from './pixelRig';

function fakeTimers() {
  const intervals = new Map<number, () => void>();
  let next = 1;
  return {
    intervals,
    env: {
      setInterval: (fn: () => void, ms: number) => {
        assert.equal(ms, FRAME_MS);
        intervals.set(next, fn);
        return next++;
      },
      clearInterval: (id: unknown) => void intervals.delete(id as number),
    },
    fire: () => [...intervals.values()].forEach((fn) => fn()),
  };
}

test('the clock runs only while something is mounted, with one timer for all', () => {
  const timers = fakeTimers();
  const clock = createCharacterClock(timers.env);
  assert.equal(clock.isRunning(), false);
  const seenA: number[] = [];
  const seenB: number[] = [];
  const offA = clock.subscribe((t) => seenA.push(t));
  const offB = clock.subscribe((t) => seenB.push(t));
  assert.equal(timers.intervals.size, 1, 'one shared timer');
  timers.fire();
  timers.fire();
  assert.deepEqual(seenA, [1, 2]);
  assert.deepEqual(seenB, [1, 2]);
  offA();
  assert.equal(clock.isRunning(), true);
  offB();
  assert.equal(clock.isRunning(), false);
  assert.equal(timers.intervals.size, 0, 'no leftover timer');
});

test('the clock stops while the page is hidden or the app is in the background', () => {
  const timers = fakeTimers();
  const clock = createCharacterClock(timers.env);
  const off = clock.subscribe(() => {});
  clock.setPaused('hidden', true);
  assert.equal(clock.isRunning(), false);
  clock.setPaused('hidden', false);
  assert.equal(clock.isRunning(), true);
  clock.setPaused('background', true);
  assert.equal(clock.isRunning(), false);
  clock.setPaused('hidden', true);
  clock.setPaused('background', false);
  assert.equal(clock.isRunning(), false, 'still hidden');
  clock.setPaused('hidden', false);
  assert.equal(clock.isRunning(), true);
  off();
  assert.equal(timers.intervals.size, 0);
});

test('character sizes give whole device pixels per art pixel', () => {
  for (const dpr of [1, 1.5, 2, 2.625, 2.75, 3, 3.5, 4]) {
    for (const target of [CHARACTER_SIZE_DEFAULT, CHARACTER_SIZE_SHORT, 56]) {
      const size = crispCharacterSize(target, dpr);
      const perArtPx = (size * dpr) / SIZE;
      assert.ok(Math.abs(perArtPx - Math.round(perArtPx)) < 1e-9, `${target}@${dpr}x`);
      assert.ok(size <= target + 1e-9, `${target}@${dpr}x never grows`);
    }
  }
  assert.equal(crispCharacterSize(112, 2), 112);
  assert.equal(crispCharacterSize(112, 3), 112);
  assert.equal(crispCharacterSize(84, 2), 84);
  assert.equal(Number(crispCharacterSize(84, 3).toFixed(2)), 74.67);
  assert.equal(crispCharacterSize(56, 3), 56);
});

test('one-shots play from frame 0, end by elapsed time, then the rest state applies', async () => {
  const { playbackFrame, oneShotDurationMs } = await import('./playback');
  const at = (now: number, reducedMotion = false) =>
    playbackFrame({ state: 'happy', rest: 'idle', startedAt: 1000, now, clockTick: 77, reducedMotion });
  assert.equal(oneShotDurationMs('happy'), 14 * FRAME_MS);
  assert.deepEqual(at(1000), { state: 'happy', tick: 0, ended: false });
  assert.deepEqual(at(1000 + 3 * FRAME_MS + 10), { state: 'happy', tick: 3, ended: false });
  assert.deepEqual(at(1000 + 14 * FRAME_MS - 1), { state: 'happy', tick: 13, ended: false });
  assert.deepEqual(at(1000 + 14 * FRAME_MS), { state: 'idle', tick: 77, ended: true });
  // Reduced motion: one still frame (tick 3) per state, and the state still changes on time.
  assert.deepEqual(at(1000, true), { state: 'happy', tick: 3, ended: false });
  assert.deepEqual(at(1000 + 14 * FRAME_MS, true), { state: 'idle', tick: 3, ended: true });
  // Loops follow the shared clock.
  assert.deepEqual(
    playbackFrame({ state: 'think', rest: 'think', startedAt: 0, now: 99999, clockTick: 12, reducedMotion: false }),
    { state: 'think', tick: 12, ended: false }
  );
  assert.equal(oneShotDurationMs('encourage'), 2750);
  assert.equal(oneShotDurationMs('celebrate'), 3500);
});

test('the character hides only when it would push a visible main button out of view', async () => {
  const { characterFitsAboveFold: fits } = await import('./characterSize');
  const vh = 640;
  // Button visible today at 560: the 80 px row would push it to 640, still visible.
  assert.equal(fits({ mainBottom: 560, rowShown: false, rowCost: 80, viewportHeight: vh }), true);
  // Visible today at 637 (measured 717 with the row): hide.
  assert.equal(fits({ mainBottom: 717, rowShown: true, rowCost: 80, viewportHeight: vh }), false);
  assert.equal(fits({ mainBottom: 637, rowShown: false, rowCost: 80, viewportHeight: vh }), false);
  // Already below the fold today: the character may stay.
  assert.equal(fits({ mainBottom: 900, rowShown: true, rowCost: 80, viewportHeight: vh }), true);
  // No main button on screen.
  assert.equal(fits({ mainBottom: null, rowShown: true, rowCost: 80, viewportHeight: vh }), true);
});
