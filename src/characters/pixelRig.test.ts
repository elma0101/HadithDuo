import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHARACTER_IDS, frame, SIZE, STATE_IDS, STATES } from './pixelRig';

const golden = JSON.parse(
  readFileSync(new URL('./__fixtures__/characters.golden.json', import.meta.url), 'utf8')
) as { method: string; size: number; hashes: Record<string, string> };

/** The golden file's `method`: ticks 0..55, null → '-', values joined by ',', '\n' after each tick. */
function hashTicks(who: (typeof CHARACTER_IDS)[number], state: (typeof STATE_IDS)[number]): string {
  let text = '';
  for (let tick = 0; tick <= 55; tick++) {
    text += frame(who, state, tick).map((c) => c ?? '-').join(',') + '\n';
  }
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

test('the golden file covers the 27 character and state pairs', () => {
  assert.equal(golden.size, SIZE);
  assert.equal(CHARACTER_IDS.length * STATE_IDS.length, 27);
  assert.deepEqual(
    Object.keys(golden.hashes).sort(),
    CHARACTER_IDS.flatMap((who) => STATE_IDS.map((state) => `${who}.${state}`)).sort()
  );
});

for (const who of CHARACTER_IDS) {
  for (const state of STATE_IDS) {
    test(`port draws the approved pixels: ${who}.${state}`, () => {
      assert.equal(hashTicks(who, state), golden.hashes[`${who}.${state}`]);
    });
  }
}

test('a frame is SIZE × SIZE colours or null', () => {
  const g = frame('student', 'idle', 0);
  assert.equal(g.length, SIZE * SIZE);
  assert.ok(g.every((c) => c === null || /^#[0-9a-f]{3,6}$/i.test(c)));
});

test('one-shots have a length, loops do not', () => {
  assert.deepEqual(
    STATE_IDS.filter((s) => !STATES[s].loop).map((s) => [s, STATES[s].ticks]),
    [
      ['happy', 14],
      ['encourage', 22],
      ['celebrate', 28],
    ]
  );
});
