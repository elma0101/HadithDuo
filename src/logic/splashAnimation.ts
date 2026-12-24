/**
 * The splash's animation, drawn over the picture in its own art pixels (pure, no DOM).
 *
 * - Stars twinkle; the bright ones flash a small cross.
 * - A shooting star crosses the sky every few seconds.
 * - The lantern's warm glow breathes and flickers (dithered, like the art).
 * - Fireflies rise around the teacher and the student.
 * - Cloud wisps drift slowly below them.
 *
 * `splashFrame(layout, t)` returns every pixel to draw at time `t` (seconds). With reduced
 * motion the caller draws one frame at a fixed time.
 */
import { LANTERN_ANCHOR, SCENE_HEIGHT, SCENE_WIDTH, SKY_STAR_MAX_Y, TWINKLE_STARS } from './pixelHeroScene';
import {
  PORTRAIT_HEIGHT,
  PORTRAIT_SCENE_X,
  PORTRAIT_SCENE_Y,
  PORTRAIT_STARS,
  PORTRAIT_WIDTH,
} from './splashPortrait.generated';

export interface SplashLayout {
  image: string;
  width: number;
  height: number;
  /** Where the original 344 × 192 scene sits in the picture. */
  sceneX: number;
  sceneY: number;
  stars: readonly { x: number; y: number; bright: boolean }[];
  /** Shooting stars stay above this row. */
  skyBottom: number;
}

const inside = (w: number, h: number) => (s: { x: number; y: number }) => s.x >= 1 && s.x < w - 1 && s.y >= 1 && s.y < h - 1;

export const LANDSCAPE_LAYOUT: SplashLayout = {
  image: '/cloud-scene.png',
  width: SCENE_WIDTH,
  height: SCENE_HEIGHT,
  sceneX: 0,
  sceneY: 0,
  stars: TWINKLE_STARS.map((s, i) => ({ x: s.x, y: s.y, bright: i % 2 === 0 })),
  skyBottom: SKY_STAR_MAX_Y,
};

export const PORTRAIT_LAYOUT: SplashLayout = {
  image: '/splash-portrait.png',
  width: PORTRAIT_WIDTH,
  height: PORTRAIT_HEIGHT,
  sceneX: PORTRAIT_SCENE_X,
  sceneY: PORTRAIT_SCENE_Y,
  stars: [
    ...PORTRAIT_STARS,
    ...TWINKLE_STARS.map((s) => ({ x: s.x + PORTRAIT_SCENE_X, y: s.y + PORTRAIT_SCENE_Y, bright: false })),
  ].filter(inside(PORTRAIT_WIDTH, PORTRAIT_HEIGHT)),
  skyBottom: PORTRAIT_SCENE_Y + 30,
};

export interface SplashPixel {
  x: number;
  y: number;
  /** CSS colour with alpha. */
  color: string;
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** A stable pseudo-random number in [0, 1) for an integer seed. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const rgba = (r: number, g: number, b: number, a: number) =>
  `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(2)})`;

/** Fireflies, in scene coordinates (around the lantern, the teacher and the student). */
const FIREFLIES = Array.from({ length: 12 }, (_, i) => ({
  x: 52 + hash(i + 1) * 150,
  y: 92 + hash(i + 21) * 34,
  rise: 26 + hash(i + 41) * 22,
  sway: 1.5 + hash(i + 61) * 2.5,
  period: 4.5 + hash(i + 81) * 3.5,
  phase: hash(i + 101),
}));

/** Cloud wisps, in scene coordinates (lower clouds). */
const WISPS = [
  { y: 158, w: 30, speed: 3.2, offset: 0 },
  { y: 172, w: 24, speed: 4.6, offset: 140 },
  { y: 184, w: 34, speed: 2.6, offset: 260 },
];

const SHOOTING_EVERY = 6.5;
const SHOOTING_FOR = 0.75;

export function splashFrame(layout: SplashLayout, t: number): SplashPixel[] {
  const out: SplashPixel[] = [];
  const put = (x: number, y: number, color: string) => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px >= 0 && py >= 0 && px < layout.width && py < layout.height) out.push({ x: px, y: py, color });
  };

  // Cloud wisps drifting from right to left, dithered so they stay pixel art.
  const span = layout.width + 60;
  for (const wisp of WISPS) {
    const cx = span - (((t * wisp.speed + wisp.offset) % span) + span) % span - 30;
    const cy = wisp.y + layout.sceneY;
    for (let dx = -wisp.w / 2; dx <= wisp.w / 2; dx++) {
      const edge = 1 - Math.abs(dx) / (wisp.w / 2);
      for (let dy = -2; dy <= 2; dy++) {
        const v = edge * (1 - Math.abs(dy) / 3);
        const x = Math.round(cx + dx);
        const y = cy + dy;
        if (v * 16 > BAYER4[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 3) put(x, y, rgba(186, 176, 220, 0.22));
      }
    }
  }

  // Stars: twinkle; bright ones flash a cross at their peak.
  layout.stars.forEach((star, i) => {
    const period = 3.2 + hash(i + 7) * 3;
    const wave = 0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + hash(i + 13) * 6.283);
    put(star.x, star.y, rgba(255, 248, 220, 0.2 + 0.8 * wave));
    if (star.bright && wave > 0.72) {
      const a = (wave - 0.72) / 0.28;
      const arm = wave > 0.93 ? 2 : 1;
      for (let k = 1; k <= arm; k++) {
        const fade = k === 1 ? a * 0.8 : a * 0.4;
        put(star.x + k, star.y, rgba(255, 240, 200, fade));
        put(star.x - k, star.y, rgba(255, 240, 200, fade));
        put(star.x, star.y + k, rgba(255, 240, 200, fade));
        put(star.x, star.y - k, rgba(255, 240, 200, fade));
      }
    }
  });

  // Shooting star: head and fading trail, moving down and to the left.
  const cycle = Math.floor(t / SHOOTING_EVERY);
  const local = t - cycle * SHOOTING_EVERY;
  if (local < SHOOTING_FOR) {
    const startX = layout.width * (0.55 + hash(cycle + 200) * 0.4);
    const startY = 6 + hash(cycle + 300) * Math.max(8, layout.skyBottom * 0.45);
    const travel = local * 140;
    const fadeOut = local > SHOOTING_FOR - 0.2 ? (SHOOTING_FOR - local) / 0.2 : 1;
    for (let k = 0; k < 10; k++) {
      const d = travel - k * 1.4;
      if (d < 0) break;
      const x = startX - d * 0.9;
      const y = startY + d * 0.42;
      if (y > layout.skyBottom) continue;
      put(x, y, rgba(255, 246, 214, (1 - k / 10) * fadeOut * (k === 0 ? 1 : 0.75)));
    }
  }

  // Lantern: a breathing, flickering glow around the flame.
  const lx = LANTERN_ANCHOR.x + layout.sceneX;
  const ly = LANTERN_ANCHOR.y + layout.sceneY;
  const flicker = 0.74 + 0.16 * Math.sin(t * 6.4) + 0.1 * Math.sin(t * 10.7 + 1.1);
  const breath = 0.7 + 0.3 * Math.sin(t * 1.6);
  const radius = 12;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 1.5) continue;
      const v = (1 - d / radius) * flicker * breath;
      const x = lx + dx;
      const y = ly + dy;
      if (v * 16 > BAYER4[((y % 4) + 4) % 4][((x % 4) + 4) % 4]) put(x, y, rgba(255, 196, 92, 0.14 + 0.3 * v));
    }
  }
  put(lx, ly, rgba(255, 236, 158, 0.55 + 0.35 * flicker));
  put(lx + 1, ly, rgba(255, 210, 110, 0.35 * flicker));
  put(lx, ly - 1, rgba(255, 210, 110, 0.35 * flicker));

  // Fireflies rising, with a faint halo.
  for (const f of FIREFLIES) {
    const c = (t / f.period + f.phase) % 1;
    const x = f.x + layout.sceneX + Math.sin(t * 1.3 + f.phase * 6.283) * f.sway;
    const y = f.y + layout.sceneY - c * f.rise;
    const a = Math.sin(c * Math.PI);
    if (a < 0.08) continue;
    put(x, y, rgba(255, 222, 130, 0.35 + 0.6 * a));
    put(x + 1, y, rgba(255, 200, 100, 0.22 * a));
    put(x - 1, y, rgba(255, 200, 100, 0.22 * a));
    put(x, y + 1, rgba(255, 200, 100, 0.22 * a));
    put(x, y - 1, rgba(255, 200, 100, 0.22 * a));
  }
  return out;
}
