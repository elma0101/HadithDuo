import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANDSCAPE_LAYOUT, PORTRAIT_LAYOUT, splashFrame, type SplashLayout } from './splashAnimation';

/** Width and height from a PNG header. */
function pngSize(path: string): [number, number] {
  const b = readFileSync(new URL(`../../public${path}`, import.meta.url));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

const layouts: [string, SplashLayout][] = [
  ['portrait', PORTRAIT_LAYOUT],
  ['landscape', LANDSCAPE_LAYOUT],
];

test('splash layouts match their pictures', () => {
  for (const [name, layout] of layouts) {
    assert.deepEqual(pngSize(layout.image), [layout.width, layout.height], name);
  }
});

test('splash animation: every pixel is inside the picture, the same for the same time', () => {
  for (const [name, layout] of layouts) {
    for (let t = 0; t < 14; t += 0.25) {
      const frame = splashFrame(layout, t);
      assert.ok(frame.length > 20, `${name} draws at ${t}s`);
      for (const p of frame) {
        assert.ok(p.x >= 0 && p.y >= 0 && p.x < layout.width && p.y < layout.height, `${name} ${t}s ${p.x},${p.y}`);
        assert.match(p.color, /^rgba\(\d+,\d+,\d+,(0|1)\.\d\d\)$/);
      }
    }
    assert.deepEqual(splashFrame(layout, 3.3), splashFrame(layout, 3.3), `${name} deterministic`);
  }
});

test('splash animation moves: frames differ over time, and a shooting star crosses the sky', () => {
  for (const [name, layout] of layouts) {
    const key = (t: number) => JSON.stringify(splashFrame(layout, t));
    assert.notEqual(key(0.5), key(1.5), `${name} changes`);
    // A shooting star at the start of each 6.5 s cycle: bright pixels high in the sky.
    const streak = (t: number) =>
      splashFrame(layout, t).filter((p) => p.y <= layout.skyBottom && p.color.startsWith('rgba(255,246,214'));
    assert.ok(streak(0.3).length >= 3, `${name} shooting star at 0.3 s`);
    assert.equal(streak(3).length, 0, `${name} no shooting star at 3 s`);
  }
});
