/**
 * The living splash (docs/design/splash): the teacher and the student on their rug above the
 * clouds, cut into layers from the original art and moved by whole art pixels only. Pure
 * functions, no DOM: `LivingSplashScene` draws what they return.
 *
 * Scene coordinates are those of public/cloud-scene.png (344 × 192). The portrait picture
 * (216 × 468) holds the scene at (−6, +172).
 *
 * - The student sways over his book (2.5 s a sway, five sways, a 1.5 s rest) and turns a page
 *   in each rest. Each of his rows slides by a whole number of pixels: none at the hips.
 * - The teacher nods 1–2 px about every 7 s. The rug floats 2 px up and down.
 * - Stars twinkle, a shooting star crosses the sky now and then, the lantern glows, fireflies
 *   rise; two layers of front clouds drift (portrait only).
 * - The button lights the lantern, lifts the rug and the view climbs into the night sky
 *   (portrait); the wide picture simply fades.
 * - Nothing is drawn behind or beside the title.
 * Everything starts from rest, so the first frame is the still picture (public/splash/splash-still*.png).
 */
import { LANTERN_ANCHOR, SCENE_HEIGHT, SCENE_WIDTH, TWINKLE_STARS } from './pixelHeroScene';
import { PORTRAIT_HEIGHT, PORTRAIT_SCENE_X, PORTRAIT_SCENE_Y, PORTRAIT_STARS, PORTRAIT_WIDTH } from './splashPortrait.generated';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Star {
  x: number;
  y: number;
  bright: boolean;
}

export interface SplashLayout {
  kind: 'portrait' | 'wide';
  /** Sky picture without the rug and the people. */
  back: string;
  /** The first frame, also the launch image. */
  still: string;
  width: number;
  height: number;
  /** Where the 344 × 192 scene sits in the picture. */
  sceneX: number;
  sceneY: number;
  /** Two layers of drifting front clouds (portrait only). */
  clouds: boolean;
  /** The view climbs this far into the night sky on the press (0: a simple fade). */
  rise: number;
  stars: readonly Star[];
  /** Shooting stars stay above this row. */
  skyBottom: number;
  /** Kept free of stars on every screen: where the title can sit (the picture is cleared there). */
  clearBox: Box;
}

/** Layer positions in scene coordinates (docs/design/splash/source/layers.py). */
export const LAYERS = {
  // layers.py cut the rug at x 19 (the kit notes and the prototype say 22: 3 px off the original art).
  mat: { src: '/splash/splash-mat.png', x: 19, y: 76 },
  head: { src: '/splash/splash-teacher-head.png', x: 59, y: 50 },
  student: { src: '/splash/splash-student.png', x: 126, y: 75, width: 56, height: 55 },
} as const;
export const CLOUDS = {
  far: { src: '/splash/splash-cloud-far.png', y: 345, width: 432, speed: 3.2, offset: 60, fall: 1.15 },
  near: { src: '/splash/splash-cloud-near.png', y: 396, width: 432, speed: 6.5, offset: 0, fall: 1.4 },
} as const;
/** The student's hips row (scene y): it never moves. */
export const STUDENT_HIPS_Y = 129;
const STUDENT_TALL = 54;

/** A stable pseudo-random number in [0, 1) for a seed. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Ease in and out (cubic), clamped to [0, 1]. */
export function ease(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const insideOf = (w: number, h: number) => (s: { x: number; y: number }) => s.x >= 1 && s.x < w - 1 && s.y >= 1 && s.y < h - 1;
const outside = (b: Box) => (s: { x: number; y: number }) => s.x < b.x0 || s.x > b.x1 || s.y < b.y0 || s.y > b.y1;

/** The portrait picture is cleared of stars here (layers.py `TITLE`). */
const PORTRAIT_CLEAR: Box = { x0: 6, y0: 74, x1: 210, y1: 178 };
/** The wide title's room in the upper sky. */
const WIDE_CLEAR: Box = { x0: 60, y0: 4, x1: 284, y1: 66 };

export const CAMERA_RISE = 350;

/** Stars of the night sky above the portrait picture, revealed as the view climbs. */
const UPPER_STARS: Star[] = Array.from({ length: 46 }, (_, i) => ({
  x: Math.floor(hash(i + 90) * PORTRAIT_WIDTH),
  y: -1 - Math.floor(hash(i + 3) * (CAMERA_RISE - 2)),
  bright: i % 4 === 0,
}));

export const PORTRAIT_LAYOUT: SplashLayout = {
  kind: 'portrait',
  back: '/splash/splash-back.png',
  still: '/splash/splash-still.png',
  width: PORTRAIT_WIDTH,
  height: PORTRAIT_HEIGHT,
  sceneX: PORTRAIT_SCENE_X,
  sceneY: PORTRAIT_SCENE_Y,
  clouds: true,
  rise: CAMERA_RISE,
  stars: [
    ...[
      ...PORTRAIT_STARS,
      ...TWINKLE_STARS.map((s) => ({ x: s.x + PORTRAIT_SCENE_X, y: s.y + PORTRAIT_SCENE_Y, bright: false })),
    ]
      .filter(insideOf(PORTRAIT_WIDTH, PORTRAIT_HEIGHT))
      .filter(outside(PORTRAIT_CLEAR)),
    ...UPPER_STARS,
  ],
  skyBottom: PORTRAIT_SCENE_Y + 30,
  clearBox: PORTRAIT_CLEAR,
};

export const WIDE_LAYOUT: SplashLayout = {
  kind: 'wide',
  back: '/splash/splash-back-wide.png',
  still: '/splash/splash-still-wide.png',
  width: SCENE_WIDTH,
  height: SCENE_HEIGHT,
  sceneX: 0,
  sceneY: 0,
  clouds: false,
  rise: 0,
  stars: TWINKLE_STARS.map((s, i) => ({ x: s.x, y: s.y, bright: i % 2 === 0 })).filter(outside(WIDE_CLEAR)),
  skyBottom: 67,
  clearBox: WIDE_CLEAR,
};

// ---------------------------------------------------------------------------
// Geometry: how the picture covers the screen, and where the title sits
// ---------------------------------------------------------------------------

/** The title's drawn outlines (public/splash/title.svg), width : height. */
export const TITLE_RATIO = 5156 / 1679;
/** Room kept free around the title, in art pixels. */
const TITLE_MARGIN = 6;

export interface SplashGeometry {
  /** CSS px per art pixel, and where the picture's top-left corner lands (object-fit: cover). */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** object-position x, as a fraction. */
  objectX: number;
  /** The title, in CSS px. */
  title: { left: number; top: number; width: number; height: number };
  /** The title with its margin, in art pixels (no star there). */
  titleArt: Box;
}

export function splashGeometry(layout: SplashLayout, viewW: number, viewH: number): SplashGeometry {
  const scale = Math.max(viewW / layout.width, viewH / layout.height);
  const objectX = layout.kind === 'wide' && viewW < 640 ? 0.28 : 0.5;
  const offsetX = (viewW - layout.width * scale) * objectX;
  const offsetY = (viewH - layout.height * scale) * 0.5;
  // At most 324 px wide on a 390 px screen, 16 px margins on small ones, 480 px on wide ones.
  let width = Math.min(viewW - 32, (324 * viewW) / 390, 480);
  if (layout.kind === 'wide') width = Math.min(width, viewH * 0.22 * TITLE_RATIO);
  const height = width / TITLE_RATIO;
  const centreY = offsetY + (layout.kind === 'portrait' ? 120 : 34) * scale;
  const title = { left: (viewW - width) / 2, top: centreY - height / 2, width, height };
  const titleArt = {
    x0: Math.floor((title.left - offsetX) / scale) - TITLE_MARGIN,
    y0: Math.floor((title.top - offsetY) / scale) - TITLE_MARGIN,
    x1: Math.ceil((title.left + width - offsetX) / scale) + TITLE_MARGIN,
    y1: Math.ceil((title.top + height - offsetY) / scale) + TITLE_MARGIN,
  };
  return { scale, offsetX, offsetY, objectX, title, titleArt };
}

/** A screen point (CSS px) in art pixels. */
export function toArt(geo: SplashGeometry, x: number, y: number): { x: number; y: number } {
  return { x: (x - geo.offsetX) / geo.scale, y: (y - geo.offsetY) / geo.scale };
}

// ---------------------------------------------------------------------------
// Rhythm
// ---------------------------------------------------------------------------

const SWAY = 2.5;
const SWAYS = 5;
const REST = 1.5;
/** One set: five sways and a rest. */
export const SWAY_SET = SWAY * SWAYS + REST;
const SWAY_DELAY = 1.2;

/**
 * The student's lean at his head, in art pixels (+ forward, towards the book): sways of
 * 2.5 s, five in a row, then a 1.5 s rest. Starts from rest.
 */
export function lean(t: number): number {
  const local = t - SWAY_DELAY;
  if (local < 0) return 0;
  const u = local % SWAY_SET;
  if (u > SWAY * SWAYS) return 0;
  const start = clamp01(u / 1.2);
  const stop = clamp01((SWAY * SWAYS - u) / 1.2);
  return (1.8 - 4.2 * Math.cos((u / SWAY) * Math.PI * 2 + 1.13)) * start * stop;
}

/** Whether `t` falls in the student's rest. */
export function resting(t: number): boolean {
  const local = t - SWAY_DELAY;
  return local < 0 || local % SWAY_SET > SWAY * SWAYS;
}

/** How far a student row (scene y) slides, in whole art pixels, for a lean (− is forward). */
export function rowShift(y: number, leanPx: number): number {
  const r = -Math.round(leanPx * Math.pow(Math.max(0, STUDENT_HIPS_Y - y) / STUDENT_TALL, 1.3));
  return r === 0 ? 0 : r; // no −0
}

const NOD_EVERY = 7.25;
/** The teacher's nod, 0–2 px down, about every 7 s, a moment after the student starts. */
export function nod(t: number): number {
  const local = t - 3;
  if (local < 0) return 0;
  const u = local % NOD_EVERY;
  return u < 0.9 ? Math.round(Math.sin((u / 0.9) * Math.PI) * 2) : 0;
}

/** The rug floats 0–2 px up and down, about every 4.7 s. */
export function rugBob(t: number): number {
  return Math.round(1 - Math.cos(t * 1.35));
}

/** Page turns: in the middle of each rest, and when the student is touched. */
const PAGE_FOR = 0.6;
export function pageTurn(t: number, pageAt: number): number | null {
  const local = t - SWAY_DELAY;
  const own = local >= 0 ? (local % SWAY_SET) - (SWAY * SWAYS + 0.3) : -1;
  const touched = t - pageAt;
  if (touched >= 0 && touched < PAGE_FOR) return touched / PAGE_FOR;
  if (own >= 0 && own < PAGE_FOR) return own / PAGE_FOR;
  return null;
}

// ---------------------------------------------------------------------------
// The press: light, lift, the view climbs
// ---------------------------------------------------------------------------

/** Seconds after the press: the title and the button leave. */
export const TITLE_LEAVES_AT = 0.42;
/** Title faded out: from here stars may cross its place. */
export const TITLE_GONE_AT = 0.82;
/** Portrait: the people are out of view and the sky is empty; the hadith or the path comes. */
export const ARRIVE_AT = 1.5;
/** Wide: the light spreads, then the scene fades. */
export const WIDE_FADE_AT = 0.9;

/** How far the view has climbed (art px), seconds after the press. */
export function camera(layout: SplashLayout, go: number): number {
  if (go < 0 || layout.rise === 0) return 0;
  return Math.round(ease((go - 0.55) / 1.25) * layout.rise);
}

/** The lantern light's radius (art px) and its power on the press (0–1). */
export function lantern(go: number, flareAge: number): { radius: number; power: number } {
  const flare = flareAge >= 0 && flareAge < 1.4 ? Math.sin((flareAge / 1.4) * Math.PI) : 0;
  const power = go > 0 ? ease(go / 0.7) : 0;
  return { radius: Math.round(13 + flare * 34 + power * 150), power };
}

/** Moments set by the press and by touches (scene seconds; −9 = never). */
export interface SplashEvents {
  pressAt: number | null;
  flareAt: number;
  nodAt: number;
  lookAt: number;
  pageAt: number;
  shots: { x: number; y: number; at: number }[];
  sparks: { x: number; y: number; at: number }[];
}
export const restingEvents = (): SplashEvents => ({ pressAt: null, flareAt: -9, nodAt: -9, lookAt: -9, pageAt: -9, shots: [], sparks: [] });

export interface SplashPose {
  /** Seconds since the press (−1 before). */
  go: number;
  cam: number;
  bob: number;
  /** Teacher's head offset. */
  nodX: number;
  nodY: number;
  /** Student's lean at the head (+ forward) and the head's dip. */
  lean: number;
  drop: number;
  /** Page turn progress, or null. */
  page: number | null;
  light: { x: number; y: number; radius: number; power: number; flicker: number };
}

export function splashPose(layout: SplashLayout, t: number, ev: SplashEvents): SplashPose {
  const go = ev.pressAt === null ? -1 : t - ev.pressAt;
  const cam = camera(layout, go);
  const bob = rugBob(t) - (go > 0 ? Math.round(ease(go / 0.9) * 5) : 0);
  let n = nod(t);
  const nodAge = t - ev.nodAt;
  if (nodAge >= 0 && nodAge < 1.3) n = Math.round(2 * Math.abs(Math.sin((nodAge / 1.3) * Math.PI * 2)));
  let L = lean(t);
  const look = t - ev.lookAt;
  if (look >= 0 && look < 1.6) {
    const s = Math.sin(clamp01(look / 1.6) * Math.PI);
    L = L * (1 - s) - 2 * s;
  }
  if (go > 0) {
    const e = ease(go / 0.4);
    L = L * (1 - e) - 2 * e;
  }
  const { radius, power } = lantern(go, t - ev.flareAt);
  return {
    go,
    cam,
    bob,
    nodX: n > 0 ? 1 : 0,
    nodY: n,
    lean: L,
    drop: L > 4.4 ? 1 : 0,
    page: go > 0 ? null : pageTurn(t, ev.pageAt),
    light: {
      x: Math.round(LANTERN_ANCHOR.x + layout.sceneX),
      y: Math.round(LANTERN_ANCHOR.y + layout.sceneY + cam + bob),
      radius,
      power,
      flicker: 0.74 + 0.16 * Math.sin(t * 6.4) + 0.1 * Math.sin(t * 10.7 + 1.1),
    },
  };
}

/** The scene's top row on screen (art px): the people are out of view once it passes the bottom. */
export function sceneTop(layout: SplashLayout, pose: SplashPose): number {
  return LAYERS.head.y + layout.sceneY + pose.cam + pose.bob;
}

// ---------------------------------------------------------------------------
// Pixels
// ---------------------------------------------------------------------------

export interface Px {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface SplashPixels {
  /** Stars and shooting stars: behind the rug. */
  sky: Px[];
  /** The turning page: over the student. */
  page: Px[];
  /** Fireflies and sparks: over everything. */
  front: Px[];
}

/** Fireflies, in scene coordinates (around the lantern, the teacher and the student). */
const FIREFLIES = Array.from({ length: 12 }, (_, i) => ({
  x: 52 + hash(i + 1) * 150,
  y: 92 + hash(i + 21) * 34,
  rise: 26 + hash(i + 41) * 22,
  sway: 1.5 + hash(i + 61) * 2.5,
  period: 4.5 + hash(i + 81) * 3.5,
  phase: hash(i + 101),
  lift: 120 + 260 * hash(i + 5),
}));
const SHOOTING_EVERY = 6.5;
const SHOOTING_FOR = 0.75;

/**
 * Where no star, shooting star or firefly may be drawn (art px): the title's room (the
 * picture's clear box and the title's real box on this screen) while the title shows, and any
 * text shown over the sky (the welcome hadith).
 */
export function keepFreeBoxes(layout: SplashLayout, pose: SplashPose, titleArt: Box | null, text: Box | null = null): Box[] {
  const boxes = pose.go < TITLE_GONE_AT ? [layout.clearBox, ...(titleArt ? [titleArt] : [])] : [];
  return text ? [...boxes, text] : boxes;
}

/** Every small pixel of a frame; nothing small lands in `keepFree` (see keepFreeBoxes). */
export function splashPixels(layout: SplashLayout, t: number, ev: SplashEvents, pose: SplashPose, keepFree: readonly Box[]): SplashPixels {
  const W = layout.width;
  const H = layout.height;
  const blocked = (x: number, y: number) => keepFree.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
  const make = (list: Px[], guard: boolean) => (x: number, y: number, r: number, g: number, b: number, a: number) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (a <= 0.004 || px < 0 || py < 0 || px >= W || py >= H) return;
    if (guard && blocked(px, py)) return;
    list.push({ x: px, y: py, r, g, b, a: a > 1 ? 1 : a });
  };
  const sky: Px[] = [];
  const page: Px[] = [];
  const front: Px[] = [];
  const putSky = make(sky, true);
  const putPage = make(page, false);
  const putFront = make(front, true);
  const cam = pose.cam;

  // Stars twinkle; the bright ones flash a small cross at their peak.
  layout.stars.forEach((star, i) => {
    const period = 3.2 + hash(i + 7) * 3;
    const wave = 0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + hash(i + 13) * 6.283);
    const y = star.y + cam;
    putSky(star.x, y, 255, 248, 220, 0.2 + 0.8 * wave);
    if (star.bright && wave > 0.72) {
      const a = (wave - 0.72) / 0.28;
      const arm = wave > 0.93 ? 2 : 1;
      for (let k = 1; k <= arm; k++) {
        const f = k === 1 ? a * 0.8 : a * 0.4;
        putSky(star.x + k, y, 255, 240, 200, f);
        putSky(star.x - k, y, 255, 240, 200, f);
        putSky(star.x, y + k, 255, 240, 200, f);
        putSky(star.x, y - k, 255, 240, 200, f);
      }
    }
  });

  // A shooting star now and then, high in the sky (not in the first seconds).
  const cycle = Math.floor(t / SHOOTING_EVERY);
  const local = t - cycle * SHOOTING_EVERY;
  if (cycle > 0 && local < SHOOTING_FOR) {
    const startX = W * (0.55 + hash(cycle + 200) * 0.4);
    const startY = 6 + hash(cycle + 300) * Math.max(8, layout.skyBottom * 0.45);
    const fade = local > SHOOTING_FOR - 0.2 ? (SHOOTING_FOR - local) / 0.2 : 1;
    for (let k = 0; k < 10; k++) {
      const d = local * 140 - k * 1.4;
      if (d < 0) break;
      const y = startY + d * 0.42;
      if (y > layout.skyBottom) continue;
      putSky(startX - d * 0.9, y + cam, 255, 246, 214, (1 - k / 10) * fade * (k === 0 ? 1 : 0.75));
    }
  }
  // Shooting stars sent by a finger.
  for (const s of ev.shots) {
    const age = t - s.at;
    if (age < 0 || age >= 0.8) continue;
    for (let k = 0; k < 14; k++) {
      const d = age * 150 - k * 1.5;
      if (d > 0) putSky(s.x - d * 0.9, s.y + d * 0.42 + cam, 255, 246, 214, (1 - k / 14) * clamp01((0.8 - age) / 0.25));
    }
  }

  // The page: a leaf of the book swinging over, on the student's rows.
  if (pose.page !== null) {
    const a = pose.page * Math.PI;
    const gx = layout.sceneX;
    const gy = layout.sceneY + cam + pose.bob;
    const tx = 139 + Math.cos(a) * 9;
    const ty = 112 - Math.sin(a) * 9;
    for (let k = 0; k <= 9; k++) {
      const sx = 138 + k * 0.25;
      const sy = 110 + k * 0.9;
      for (let m = 0; m <= 10; m++) {
        const x = sx + ((tx - sx) * m) / 10;
        const y = sy + ((ty + k * 0.8 - sy) * m) / 10;
        const edge = k === 0 || m === 10;
        const [r, g, b] = edge ? [141, 95, 67] : a < 1.57 ? [230, 196, 142] : [251, 230, 180];
        putPage(x + gx + rowShift(y, pose.lean), y + gy, r, g, b, 1);
      }
    }
  }

  // Fireflies rise around the people; on the press they fly up and join the stars.
  FIREFLIES.forEach((f, i) => {
    const c = (t / f.period + f.phase) % 1;
    const glow = Math.sin(c * Math.PI);
    const up = pose.go > 0 ? ease(pose.go / 1.6) * f.lift : 0;
    const g = pose.go > 0 ? 1 : glow;
    if (g < 0.08) return;
    const x = f.x + layout.sceneX + Math.sin(t * 1.3 + i) * f.sway;
    const y = f.y + layout.sceneY - c * f.rise - up + cam * 0.8;
    putFront(x, y, 255, 222, 130, 0.35 + 0.6 * g);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      putFront(x + dx, y + dy, 255, 200, 100, 0.22 * g);
  });

  // Sparks where a finger touched.
  for (const s of ev.sparks) {
    const u = (t - s.at) / 0.9;
    if (u < 0 || u >= 1) continue;
    for (let i = 0; i < 7; i++) {
      const an = (i / 7) * 6.28 + s.at;
      putFront(s.x + Math.cos(an) * u * 13, s.y + Math.sin(an) * u * 10 - u * 6, 255, 240, 189, 1 - u);
    }
  }
  return { sky, page, front };
}

/**
 * The lantern's light, dithered like the art, into an RGBA buffer the size of the picture
 * (cleared by the caller). It floods the scene on the press. Returns the box it touched, or null.
 */
export function lanternLight(layout: SplashLayout, pose: SplashPose, buf: Uint8ClampedArray): Box | null {
  const { x: lx, y: ly, radius: R, power, flicker } = pose.light;
  const W = layout.width;
  const H = layout.height;
  const x0 = Math.max(0, lx - R);
  const x1 = Math.min(W - 1, lx + R);
  const y0 = Math.max(0, ly - R);
  const y1 = Math.min(H - 1, ly + R);
  if (x0 > x1 || y0 > y1) return null;
  const strength = flicker * (1 - 0.35 * power);
  const inv = 1 / R;
  for (let y = y0; y <= y1; y++) {
    const dy = y - ly;
    const row = BAYER4[((y % 4) + 4) % 4];
    for (let x = x0; x <= x1; x++) {
      const dx = x - lx;
      const d = Math.sqrt(dx * dx + dy * dy) * inv;
      if (d > 1) continue;
      const v = (1 - d) * strength;
      if (v <= (row[x & 3] + 0.5) / 16) continue;
      const o = (y * W + x) * 4;
      buf[o] = 255;
      buf[o + 1] = 196;
      buf[o + 2] = 92;
      buf[o + 3] = Math.round((0.12 + 0.32 * v) * 255);
    }
  }
  return { x0, y0, x1, y1 };
}

/** The left edge of a seamless cloud strip drifted by `offset` px (draw it again one width further). */
export function cloudX(width: number, offset: number): number {
  const r = -(((Math.floor(offset) % width) + width) % width);
  return r === 0 ? 0 : r;
}

// ---------------------------------------------------------------------------
// Touch
// ---------------------------------------------------------------------------

export type SplashTouch = 'lantern' | 'student' | 'teacher' | 'sky' | null;

/** What a touch at an art pixel hits (before the press). */
export function hitTest(layout: SplashLayout, x: number, y: number): SplashTouch {
  const sx = x - layout.sceneX;
  const sy = y - layout.sceneY;
  if (sx > 108 && sx < 127 && sy > 88 && sy < 121) return 'lantern';
  if (sx > 126 && sx < 184 && sy > 72 && sy < 148) return 'student';
  if (sx > 46 && sx < 112 && sy > 46 && sy < 132) return 'teacher';
  return sy < 40 ? 'sky' : null;
}

/** The answer to a touch, added to the events (a few sparks each). */
export function touchScene(ev: SplashEvents, what: SplashTouch, x: number, y: number, t: number, width: number): SplashEvents {
  if (!what) return ev;
  const next: SplashEvents = { ...ev, sparks: [...ev.sparks.filter((s) => t - s.at < 0.9), { x, y, at: t }] };
  if (what === 'lantern') next.flareAt = t;
  if (what === 'teacher') next.nodAt = t;
  if (what === 'student') {
    next.lookAt = t;
    next.pageAt = t + 0.5;
  }
  if (what === 'sky') next.shots = [...ev.shots.filter((s) => t - s.at < 0.8), { x: Math.min(width, x + 20), y, at: t }];
  return next;
}

/** The images a layout draws. */
export function splashImages(layout: SplashLayout): string[] {
  return [layout.back, LAYERS.mat.src, LAYERS.head.src, LAYERS.student.src, ...(layout.clouds ? [CLOUDS.far.src, CLOUDS.near.src] : [])];
}
