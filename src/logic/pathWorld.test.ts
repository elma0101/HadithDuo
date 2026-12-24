import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ART_ROAD_WIDTH,
  STONE_CLEAR_PX,
  layoutPath,
  nightTop,
  roadStones,
  sceneryBands,
  starImages,
  starLeftPx,
  starState,
  type StarState,
} from './pathView';
import { buildHadithPathNodes, createProgressionContext, groupPathByVolume, type PathNode } from './manuscriptMap';
import { createFreshProgress } from './progressStorage';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const TODAY = '2026-12-24';
const LAYOUT = layoutPath([10, 10, 10, 12]);

test('the path layout is the one the scenery was drawn for (layout.json)', () => {
  const fixture = JSON.parse(readFileSync(here('./__fixtures__/path-layout.json'), 'utf8'));
  assert.deepEqual(LAYOUT, fixture, 'if this fails, draw the art again: docs/design/path-world/source/');
  // A volume title sits 148 px below the last star before it, clear of the next star.
  for (const v of [1, 2, 3]) {
    assert.equal(LAYOUT.volumes[v].y, LAYOUT.stars[v * 10 - 1].y + 148);
    assert.equal(LAYOUT.stars[v * 10].y - LAYOUT.volumes[v].y, 92);
  }
});

test('the real path has volumes of 10, 10, 10 and 12 hadiths, in dev and in production', () => {
  for (const contentOptions of [{ includeDrafts: true }, {}]) {
    const ctx = { contentOptions, todayIso: TODAY };
    const progress = createFreshProgress({ todayIso: TODAY, allowDayOffset: false, progression: createProgressionContext(ctx) });
    const sizes = groupPathByVolume(buildHadithPathNodes(progress, ctx)).map((v) => v.nodes.length);
    assert.deepEqual(sizes, [10, 10, 10, 12]);
  }
});

test('scenery: one image per volume, edge to edge, from 140 px above the road to 116 px below', () => {
  const bands = sceneryBands(LAYOUT);
  assert.deepEqual(
    bands.map((b) => b.src),
    ['/path/volume-1-night.png', '/path/volume-2-mountains.png', '/path/volume-3-dunes.png', '/path/volume-4-village.png']
  );
  assert.equal(bands[0].top, -140);
  bands.slice(1).forEach((b, i) => {
    assert.equal(b.top, LAYOUT.volumes[i + 1].y);
    assert.equal(bands[i].top + bands[i].height, b.top, 'no gap or overlap between volumes');
  });
  assert.equal(bands[3].top + bands[3].height, LAYOUT.height + 116);
  // Each image covers its band at 2 CSS px per art pixel (PNG height from the header).
  for (const b of bands) {
    const png = readFileSync(here(`../../public${b.src}`));
    assert.equal(png.readUInt32BE(16), 240, 'images are 240 art px wide');
    assert.ok(png.readUInt32BE(20) * 2 >= b.height, `${b.src} covers its band`);
  }
});

test('stars stay in the 390 px band the art was drawn for', () => {
  assert.equal(starLeftPx(50, 640), 320);
  assert.equal(starLeftPx(0, 640), 320 - 195);
  assert.equal(starLeftPx(100, 390), 390);
  assert.equal(starLeftPx(24, 344), 344 * 0.24);
  assert.equal(ART_ROAD_WIDTH, 390);
});

for (const width of [344, 390, 640]) {
  test(`road stones at ${width} px: spaced, clear of stars, between every two stars`, () => {
    const stones = roadStones(LAYOUT, width);
    const star = (i: number) => ({ x: starLeftPx(LAYOUT.stars[i].x, width), y: LAYOUT.stars[i].y });
    for (const s of stones) {
      assert.ok(s.x % 2 === 0 && s.y % 2 === 0, 'on even pixels');
      for (let i = 0; i < LAYOUT.stars.length; i++) {
        const c = star(i);
        assert.ok(Math.hypot(s.x - c.x, s.y - c.y) > STONE_CLEAR_PX, `stone ${s.x},${s.y} is clear of star ${i + 1}`);
      }
    }
    for (let seg = 0; seg < LAYOUT.stars.length - 1; seg++) {
      const own = stones.filter((s) => s.segment === seg);
      assert.ok(own.length >= 1, `segment ${seg + 1}→${seg + 2} has stones`);
      for (let k = 1; k < own.length; k++) {
        const d = Math.hypot(own[k].x - own[k - 1].x, own[k].y - own[k - 1].y);
        assert.ok(d >= 20 && d <= 32, `spacing ${d.toFixed(1)} px`);
      }
      // No hole at either end: the first and last stones sit just outside the clear zone.
      const [a, b] = [star(seg), star(seg + 1)];
      assert.ok(Math.hypot(own[0].x - a.x, own[0].y - a.y) < STONE_CLEAR_PX + 30);
      assert.ok(Math.hypot(own.at(-1)!.x - b.x, own.at(-1)!.y - b.y) < STONE_CLEAR_PX + 30);
    }
    assert.deepEqual(roadStones(LAYOUT, width), stones, 'deterministic');
  });
}

const path = (states: PathNode['state'][]) => states.map((state) => ({ state }));
const fill = (head: PathNode['state'][], rest: PathNode['state'] = 'locked') => path([...head, ...Array(42 - head.length).fill(rest)]);

test('night: 100 px below the lowest star the learner has reached', () => {
  // New learner: only the first hadith.
  assert.equal(nightTop(fill(['learning']), LAYOUT), LAYOUT.stars[0].y + 100);
  // Middle of a volume.
  const middle = fill([...Array(14).fill('learned'), 'learning']);
  assert.equal(nightTop(middle, LAYOUT), LAYOUT.stars[14].y + 100);
  // Two hadiths in progress: the lower one.
  const two = fill(['learned', 'learning', 'locked', 'learning']);
  assert.equal(nightTop(two, LAYOUT), LAYOUT.stars[3].y + 100);
  // A hadith not published yet in front of the first: the night follows the reached one.
  assert.equal(nightTop(fill(['coming_soon', 'learning']), LAYOUT), LAYOUT.stars[1].y + 100);
  // Everything learned: no night.
  assert.equal(nightTop(fill([], 'learned'), LAYOUT), null);
  assert.equal(nightTop(fill([...Array(41).fill('learned'), 'mastered']), LAYOUT), null);
  // Last hadith still in progress: night below it.
  assert.equal(nightTop(fill([...Array(41).fill('learned'), 'learning']), LAYOUT), LAYOUT.stars[41].y + 100);
  // Waiting at a finished hadith: the night holds above the newly opened one.
  const justFinished = fill(['learned', 'learned', 'learning']);
  assert.equal(nightTop(justFinished, LAYOUT, 2), LAYOUT.stars[1].y + 100);
});

test('star images for every path node state', () => {
  const nodes: Pick<PathNode, 'state' | 'isCurrent'>[] = [
    { state: 'learning', isCurrent: true },
    { state: 'learning', isCurrent: false },
    { state: 'learned', isCurrent: false },
    { state: 'mastered', isCurrent: false },
    { state: 'locked', isCurrent: false },
    { state: 'coming_soon', isCurrent: false },
  ];
  const expected: Record<StarState, string> = {
    current: 'current',
    learning: 'current',
    learned: 'learned',
    mastered: 'mastered',
    locked: 'locked',
    coming_soon: 'coming-soon',
  };
  for (const node of nodes) {
    const state = starState(node);
    const img = starImages(state);
    assert.equal(img.base, `/path/star-${expected[state]}-base.png`);
    assert.equal(img.face, `/path/star-${expected[state]}-face.png`);
    for (const f of [img.base, img.face]) assert.ok(existsSync(here(`../../public${f}`)), `${f} exists`);
  }
});
