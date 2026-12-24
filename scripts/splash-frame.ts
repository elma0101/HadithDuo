/**
 * Draws a splash frame in Node, the way LivingSplashScene draws it on the canvas (same layers,
 * same order), for the launch images and the tests.
 *
 *   npx tsx scripts/splash-frame.ts   → public/splash/splash-still.png and splash-still-wide.png
 *   (then python3 scripts/splash-images.py for the Android and iOS launch images)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng, type Rgba } from './png';
import {
  CLOUDS,
  LAYERS,
  PORTRAIT_LAYOUT,
  WIDE_LAYOUT,
  cloudX,
  keepFreeBoxes,
  lanternLight,
  restingEvents,
  rowShift,
  splashPixels,
  splashPose,
  type Box,
  type Px,
  type SplashEvents,
  type SplashLayout,
} from '../src/logic/splashAnimation';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const readPublicPng = (src: string): Rgba => decodePng(readFileSync(`${ROOT}public${src}`));

/** Copies opaque pixels of `img` (rows `sy`.., `rows` of them) to (dx, dy). The layers' alpha is 0 or 255. */
function blit(dst: Rgba, img: Rgba, dx: number, dy: number, sy = 0, rows = img.height) {
  for (let y = 0; y < rows; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < img.width; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.width) continue;
      const s = ((sy + y) * img.width + x) * 4;
      if (img.data[s + 3] < 128) continue;
      const d = (ty * dst.width + tx) * 4;
      dst.data[d] = img.data[s];
      dst.data[d + 1] = img.data[s + 1];
      dst.data[d + 2] = img.data[s + 2];
      dst.data[d + 3] = 255;
    }
  }
}
function blend(dst: Rgba, x: number, y: number, r: number, g: number, b: number, a: number) {
  const d = (y * dst.width + x) * 4;
  dst.data[d] = Math.round(r * a + dst.data[d] * (1 - a));
  dst.data[d + 1] = Math.round(g * a + dst.data[d + 1] * (1 - a));
  dst.data[d + 2] = Math.round(b * a + dst.data[d + 2] * (1 - a));
}
const dots = (dst: Rgba, list: Px[]) => list.forEach((p) => blend(dst, p.x, p.y, p.r, p.g, p.b, p.a));

export interface FrameParts {
  /** The picture without stars, light or fireflies. */
  layers: Rgba;
  frame: Rgba;
  /** Pixels the small things (stars, page, light, fireflies) touched. */
  touched: Set<number>;
}

export function renderFrame(layout: SplashLayout, t: number, ev: SplashEvents = restingEvents(), titleArt: Box | null = null): FrameParts {
  const W = layout.width;
  const H = layout.height;
  const pose = splashPose(layout, t, ev);
  const px = splashPixels(layout, t, ev, pose, keepFreeBoxes(layout, pose, titleArt));
  const make = (): Rgba => {
    const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
    for (let i = 0; i < W * H; i++) img.data.set([20, 23, 43, 255], i * 4);
    return img;
  };
  const touched = new Set<number>();
  const mark = (list: Px[]) => list.forEach((p) => touched.add(p.y * W + p.x));
  const gx = layout.sceneX;
  const gy = layout.sceneY + pose.cam + pose.bob;
  const student = readPublicPng(LAYERS.student.src);

  const draw = (withSmall: boolean): Rgba => {
    const img = make();
    blit(img, readPublicPng(layout.back), 0, pose.cam);
    if (withSmall) dots(img, px.sky);
    blit(img, readPublicPng(LAYERS.mat.src), LAYERS.mat.x + gx, LAYERS.mat.y + gy);
    blit(img, readPublicPng(LAYERS.head.src), LAYERS.head.x + gx + pose.nodX, LAYERS.head.y + gy + pose.nodY);
    for (let r = 0; r < LAYERS.student.height; r++) {
      const y = LAYERS.student.y + r;
      blit(img, student, LAYERS.student.x + gx + rowShift(y, pose.lean), y + gy + (y < 100 ? pose.drop : 0), r, 1);
    }
    if (withSmall) {
      dots(img, px.page);
      const buf = new Uint8ClampedArray(W * H * 4);
      if (lanternLight(layout, pose, buf)) {
        for (let i = 0; i < W * H; i++) {
          if (!buf[i * 4 + 3]) continue;
          touched.add(i);
          blend(img, i % W, Math.floor(i / W), buf[i * 4], buf[i * 4 + 1], buf[i * 4 + 2], buf[i * 4 + 3] / 255);
        }
      }
    }
    if (layout.clouds) {
      for (const c of [CLOUDS.far, CLOUDS.near]) {
        const cloud = readPublicPng(c.src);
        const x = cloudX(c.width, t * c.speed + c.offset);
        const y = c.y + Math.round(pose.cam * c.fall);
        blit(img, cloud, x, y);
        blit(img, cloud, x + c.width, y);
      }
    }
    if (withSmall) dots(img, px.front);
    return img;
  };
  mark(px.sky);
  mark(px.page);
  mark(px.front);
  return { layers: draw(false), frame: draw(true), touched };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const layout of [PORTRAIT_LAYOUT, WIDE_LAYOUT]) {
    const { frame } = renderFrame(layout, 0);
    writeFileSync(`${ROOT}public${layout.still}`, encodePng(frame));
    console.log(`public${layout.still}`, `${frame.width} x ${frame.height}`);
  }
}
