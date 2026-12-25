import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodePng } from '../../scripts/png';
import { readPublicPng, renderFrame } from '../../scripts/splash-frame';
import {
  ARRIVE_AT,
  CAMERA_RISE,
  CLOUDS,
  LAYERS,
  PORTRAIT_LAYOUT,
  STUDENT_HIPS_Y,
  SWAY_SET,
  WIDE_LAYOUT,
  camera,
  hitTest,
  keepFreeBoxes,
  lantern,
  lean,
  nod,
  pageTurn,
  restingEvents,
  resting,
  rowShift,
  rugBob,
  sceneTop,
  splashGeometry,
  splashImages,
  splashPixels,
  splashPose,
  touchScene,
  type SplashLayout,
} from './splashAnimation';

const layouts: [string, SplashLayout][] = [
  ['portrait', PORTRAIT_LAYOUT],
  ['wide', WIDE_LAYOUT],
];
const pngSize = (src: string): [number, number] => {
  const b = readFileSync(new URL(`../../public${src}`, import.meta.url));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
const times = (to: number, step: number) => Array.from({ length: Math.floor(to / step) }, (_, i) => i * step);

test('splash pictures: sizes match the layouts, every layer exists', () => {
  for (const [name, layout] of layouts) {
    assert.deepEqual(pngSize(layout.back), [layout.width, layout.height], name);
    assert.deepEqual(pngSize(layout.still), [layout.width, layout.height], name);
    for (const src of splashImages(layout)) assert.ok(pngSize(src)[0] > 0, src);
  }
  assert.deepEqual(pngSize(LAYERS.student.src), [LAYERS.student.width, LAYERS.student.height]);
  assert.deepEqual(pngSize(CLOUDS.far.src)[0], CLOUDS.far.width);
  assert.deepEqual(pngSize(CLOUDS.near.src)[0], CLOUDS.near.width);
  assert.equal(PORTRAIT_LAYOUT.clouds, true);
  assert.equal(WIDE_LAYOUT.clouds, false, 'no front clouds on wide screens');
});

test('lean: 0 at the start, within 6 forward and 3 back, back to 0 in each rest', () => {
  assert.equal(lean(0), 0);
  for (const t of times(60, 0.01)) {
    const l = lean(t);
    assert.ok(l <= 6 && l >= -3, `lean ${l} at ${t}`);
    if (resting(t)) assert.equal(l, 0, `rest at ${t}`);
  }
  // Five sways of 2.5 s, then a 1.5 s rest.
  assert.equal(SWAY_SET, 14);
  for (let set = 0; set < 3; set++) {
    const rest = 1.2 + set * SWAY_SET + 12.5;
    assert.ok(resting(rest + 0.1) && resting(rest + 1.4));
    assert.ok(!resting(rest - 1));
  }
  assert.ok(Math.max(...times(15, 0.01).map(lean)) > 5, 'he does sway');
});

test('student rows: the hips never move, neighbouring rows differ by at most 1 px, whole pixels only', () => {
  for (const t of times(30, 0.05)) {
    for (const look of [-9, t - 0.4]) {
      const pose = splashPose(PORTRAIT_LAYOUT, t, { ...restingEvents(), lookAt: look });
      assert.equal(rowShift(STUDENT_HIPS_Y, pose.lean), 0);
      let prev = rowShift(LAYERS.student.y, pose.lean);
      for (let y = LAYERS.student.y; y <= STUDENT_HIPS_Y; y++) {
        const s = rowShift(y, pose.lean);
        assert.ok(Number.isInteger(s));
        assert.ok(Math.abs(s - prev) <= 1, `rows ${y - 1}/${y} at ${t}`);
        assert.ok(s >= -6 && s <= 3, `shift ${s}`);
        prev = s;
      }
    }
  }
});

test('rhythm: the teacher nods 1–2 px about every 7 s, the rug floats 2 px, pages turn in the rests', () => {
  assert.equal(nod(0), 0);
  assert.equal(rugBob(0), 0);
  const nods = times(30, 0.02).map(nod);
  assert.ok(nods.every((n) => n >= 0 && n <= 2) && nods.includes(2));
  const starts = times(30, 0.02).filter((t, i, all) => nod(t) > 0 && (i === 0 || nod(all[i - 1]) === 0));
  assert.ok(starts.length >= 3);
  starts.slice(1).forEach((t, i) => assert.ok(Math.abs(t - starts[i] - 7.25) < 0.05));
  const bobs = times(20, 0.02).map(rugBob);
  assert.deepEqual([...new Set(bobs)].sort(), [0, 1, 2]);
  const turns = times(60, 0.02).filter((t) => pageTurn(t, -9) !== null);
  assert.ok(turns.length > 0);
  assert.ok(turns.every(resting), 'a page turns only during a rest');
  assert.equal(pageTurn(0, -9), null);
});

test('the first frame is the still picture (layers exactly; apart from stars, light and fireflies)', () => {
  for (const [name, layout] of layouts) {
    const still = readPublicPng(layout.still);
    const { layers, frame, touched } = renderFrame(layout, 0);
    let small = 0;
    for (let i = 0; i < layout.width * layout.height; i++) {
      const same = [0, 1, 2].every((c) => still.data[i * 4 + c] === layers.data[i * 4 + c]);
      if (!same) {
        assert.ok(touched.has(i), `${name}: pixel ${i % layout.width},${Math.floor(i / layout.width)} differs outside the small things`);
        small++;
      }
      // The committed still is today's first frame (run scripts/splash-frame.ts after a change).
      for (let c = 0; c < 3; c++) assert.equal(still.data[i * 4 + c], frame.data[i * 4 + c], `${name}: still is up to date`);
    }
    assert.ok(small > 0 && small < 2000, `${name}: ${small} small pixels`);
  }
  // The wide scene is the original one, but for the stars painted out around the title.
  const original = decodePng(readFileSync(new URL('../../public/cloud-scene.png', import.meta.url)));
  const { layers } = renderFrame(WIDE_LAYOUT, 0);
  for (let i = 0; i < original.width * original.height; i++) {
    const [x, y] = [i % original.width, Math.floor(i / original.width)];
    if (x >= 98 && x <= 248 && y >= 2 && y <= 68) continue;
    for (let c = 0; c < 3; c++) assert.equal(layers.data[i * 4 + c], original.data[i * 4 + c], `${x},${y}`);
  }
});

test('the press: camera and light at the start, middle and end; skipping lands on the final state', () => {
  assert.equal(camera(PORTRAIT_LAYOUT, -1), 0);
  assert.equal(camera(PORTRAIT_LAYOUT, 0), 0);
  assert.equal(camera(PORTRAIT_LAYOUT, 0.55), 0);
  assert.equal(camera(PORTRAIT_LAYOUT, 1.175), CAMERA_RISE / 2);
  assert.equal(camera(PORTRAIT_LAYOUT, 1.8), CAMERA_RISE);
  assert.equal(camera(PORTRAIT_LAYOUT, 99), CAMERA_RISE, 'skipped: the top of the climb');
  assert.equal(camera(WIDE_LAYOUT, 1.2), 0, 'wide screens fade instead');
  assert.deepEqual(lantern(-1, -9), { radius: 13, power: 0 });
  assert.deepEqual(lantern(0.35, -9), { radius: 88, power: 0.5 });
  assert.deepEqual(lantern(0.7, -9), { radius: 163, power: 1 });
  assert.deepEqual(lantern(99, -9), { radius: 163, power: 1 });
  assert.equal(lantern(-1, 0.7).radius, 47, 'a touch flares it');
  // The rug lifts, the student stops and looks up.
  const ev = { ...restingEvents(), pressAt: 10 };
  const after = splashPose(PORTRAIT_LAYOUT, 11, ev);
  assert.ok(after.bob <= rugBob(11) - 4);
  assert.equal(Math.round(after.lean), -2);
  assert.equal(after.page, null);
});

test('no character is in view when the welcome hadith appears', () => {
  const ev = { ...restingEvents(), pressAt: 0 };
  for (const t of times(4, 0.05).map((x) => x + ARRIVE_AT)) {
    const pose = splashPose(PORTRAIT_LAYOUT, t, ev);
    assert.ok(sceneTop(PORTRAIT_LAYOUT, pose) >= PORTRAIT_LAYOUT.height, `scene top ${sceneTop(PORTRAIT_LAYOUT, pose)} at ${t}`);
    assert.ok(pose.light.y - pose.light.radius * 0.4 > PORTRAIT_LAYOUT.height * 0.6, 'the lantern is gone too');
  }
});

const SCREENS: [number, number][] = [
  [390, 844],
  [360, 640],
  [430, 932],
  [1280, 800],
  [844, 390],
  [768, 1024],
];

test('no star, shooting star or firefly inside the title box, on each screen size', () => {
  for (const [w, h] of SCREENS) {
    const layout = w / h <= 1 ? PORTRAIT_LAYOUT : WIDE_LAYOUT;
    const geo = splashGeometry(layout, w, h);
    const box = geo.titleArt;
    assert.ok(geo.title.width <= 480 && geo.title.width <= w - 32, `${w}x${h} title width ${geo.title.width}`);
    if (w === 390) assert.ok(Math.abs(geo.title.width - 324) < 0.5);
    // On phones the title sits where the picture was cleared of stars.
    if (layout === PORTRAIT_LAYOUT) {
      const c = layout.clearBox;
      assert.ok(box.x0 + 6 >= c.x0 && box.x1 - 6 <= c.x1 && box.y0 + 6 >= c.y0 && box.y1 - 6 <= c.y1, `${w}x${h} title inside the cleared sky`);
    }
    let ev = restingEvents();
    ev = touchScene(ev, 'sky', (box.x0 + box.x1) / 2, box.y0 - 2, 3, layout.width); // a finger's shooting star crossing it
    for (const t of times(20, 0.05)) {
      const pose = splashPose(layout, t, ev);
      const px = splashPixels(layout, t, ev, pose, keepFreeBoxes(layout, pose, box));
      for (const p of [...px.sky, ...px.front]) {
        assert.ok(p.x < box.x0 || p.x > box.x1 || p.y < box.y0 || p.y > box.y1, `${w}x${h}: ${p.x},${p.y} at ${t}s`);
      }
    }
  }
});

test('what a touch hits, portrait and wide', () => {
  const at = (layout: SplashLayout, sx: number, sy: number) => hitTest(layout, sx + layout.sceneX, sy + layout.sceneY);
  for (const layout of [PORTRAIT_LAYOUT, WIDE_LAYOUT]) {
    assert.equal(at(layout, 118, 104), 'lantern');
    assert.equal(at(layout, 160, 100), 'student');
    assert.equal(at(layout, 75, 70), 'teacher');
    assert.equal(at(layout, 200, 20), 'sky');
    assert.equal(at(layout, 300, 170), null);
  }
  assert.equal(hitTest(PORTRAIT_LAYOUT, 110, 40), 'sky', 'the tall sky above the scene');
  // Each answer, with sparks.
  const ev = restingEvents();
  assert.equal(touchScene(ev, 'lantern', 1, 1, 5, 216).flareAt, 5);
  assert.equal(touchScene(ev, 'teacher', 1, 1, 5, 216).nodAt, 5);
  const s = touchScene(ev, 'student', 1, 1, 5, 216);
  assert.equal(s.lookAt, 5);
  assert.equal(s.pageAt, 5.5);
  assert.equal(touchScene(ev, 'sky', 100, 30, 5, 216).shots.length, 1);
  assert.equal(touchScene(ev, 'sky', 100, 30, 5, 216).sparks.length, 1);
  assert.equal(touchScene(ev, null, 100, 30, 5, 216), ev);
  // The teacher nods twice when touched.
  const nodded = times(1.3, 0.02).map((d) => splashPose(PORTRAIT_LAYOUT, 20 + d, { ...ev, nodAt: 20 }).nodY);
  const downs = nodded.filter((n, i) => n === 2 && nodded[i - 1] !== 2).length;
  assert.equal(downs, 2);
});

test('frames are deterministic and every small pixel is inside the picture', () => {
  for (const [name, layout] of layouts) {
    for (const t of times(16, 0.5)) {
      const ev = { ...restingEvents(), pressAt: t > 8 ? 8 : null };
      const pose = splashPose(layout, t, ev);
      const px = splashPixels(layout, t, ev, pose, []);
      for (const p of [...px.sky, ...px.page, ...px.front]) assert.ok(p.x >= 0 && p.y >= 0 && p.x < layout.width && p.y < layout.height && p.a > 0 && p.a <= 1);
      assert.deepEqual(splashPixels(layout, t, ev, pose, []), px, name);
    }
  }
});
