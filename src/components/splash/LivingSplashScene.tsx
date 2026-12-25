/**
 * The living splash scene: one canvas in art pixels (216 × 468 or 344 × 192), shown pixelated
 * and covering the screen like the still picture under it. The still (the launch image) shows
 * until the layers are loaded; the first drawn frame is the same picture, so nothing jumps.
 *
 * Layer order: sky picture, stars, rug, teacher's head, student, page, lantern light, front
 * clouds, fireflies. 24 frames a second; nothing is drawn while the page is hidden. With
 * reduced motion only the still picture shows.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  CLOUDS,
  LAYERS,
  cloudX,
  hitTest,
  keepFreeBoxes,
  lanternLight,
  restingEvents,
  rowShift,
  splashImages,
  splashPixels,
  sceneTop,
  splashPose,
  toArt,
  touchScene,
  type Box,
  type Px,
  type SplashEvents,
  type SplashGeometry,
  type SplashLayout,
} from '../../logic/splashAnimation';

const FPS = 24;
const NAVY = '#14172b';

export interface LivingSplashHandle {
  /** The button: light, lift, climb. Once only. */
  press: () => void;
  /** A touch at a screen point (CSS px); answered only before the press. */
  touch: (x: number, y: number) => void;
  /** Draws this moment now, even if frames are late; true when no character is left in view. */
  settle: () => boolean;
}

interface Props {
  layout: SplashLayout;
  geometry: SplashGeometry;
  /** Reduced motion: the still picture only. */
  still: boolean;
  /** Text shown over the sky (art px): no star behind it. */
  textBox?: Box | null;
}

/** Frame times are recorded when a measuring tool defines this array (see the PR notes). */
type Timed = Window & { __splashFrameMs?: { t: number; ms: number; go: number }[] };

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export const LivingSplashScene = forwardRef<LivingSplashHandle, Props>(({ layout, geometry, still, textBox = null }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const events = useRef<SplashEvents>(restingEvents());
  const clock = useRef<{ start: number }>({ start: 0 });
  const geo = useRef(geometry);
  geo.current = geometry;
  const text = useRef(textBox);
  text.current = textBox;

  const drawNow = useRef<((t: number) => void) | null>(null);

  const now = () => (clock.current.start ? (performance.now() - clock.current.start) / 1000 : 0);

  useImperativeHandle(ref, () => ({
    press: () => {
      if (events.current.pressAt === null) events.current = { ...events.current, pressAt: Math.floor(now() * FPS) / FPS };
    },
    touch: (x, y) => {
      if (still || events.current.pressAt !== null || !clock.current.start) return;
      const p = toArt(geo.current, x, y);
      const t = now();
      events.current = touchScene(events.current, hitTest(layout, p.x, p.y), p.x, p.y, t, layout.width);
    },
    settle: () => {
      if (!drawNow.current) return false;
      const t = now();
      drawNow.current(t);
      return sceneTop(layout, splashPose(layout, t, events.current)) >= layout.height;
    },
  }));

  useEffect(() => {
    if (still) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.imageSmoothingEnabled = false;
    let alive = true;
    let raf = 0;
    let images: HTMLImageElement[] = [];
    const W = layout.width;
    const H = layout.height;
    const light = document.createElement('canvas');
    light.width = W;
    light.height = H;
    const lightCtx = light.getContext('2d');
    const lightData = lightCtx?.createImageData(W, H) ?? null;
    let lastLight: Box | null = null;
    const styles = new Map<number, string>();
    const style = (p: Px) => {
      const key = (p.r << 16) | (p.g << 8) | p.b;
      let s = styles.get(key);
      if (!s) styles.set(key, (s = `rgb(${p.r},${p.g},${p.b})`));
      return s;
    };
    const dots = (list: Px[]) => {
      for (const p of list) {
        ctx.globalAlpha = p.a;
        ctx.fillStyle = style(p);
        ctx.fillRect(p.x, p.y, 1, 1);
      }
      ctx.globalAlpha = 1;
    };

    const draw = (t: number, back: HTMLImageElement, mat: HTMLImageElement, head: HTMLImageElement, student: HTMLImageElement, far?: HTMLImageElement, near?: HTMLImageElement) => {
      const started = performance.now();
      const ev = events.current;
      const pose = splashPose(layout, t, ev);
      const px = splashPixels(layout, t, ev, pose, keepFreeBoxes(layout, pose, geo.current.titleArt, text.current));
      const gx = layout.sceneX;
      const gy = layout.sceneY + pose.cam + pose.bob;

      ctx.globalAlpha = 1;
      ctx.fillStyle = NAVY;
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(back, 0, pose.cam);
      dots(px.sky);
      ctx.drawImage(mat, LAYERS.mat.x + gx, LAYERS.mat.y + gy);
      ctx.drawImage(head, LAYERS.head.x + gx + pose.nodX, LAYERS.head.y + gy + pose.nodY);
      // The student: each row slides by a whole number of pixels, more towards the head.
      for (let r = 0; r < LAYERS.student.height; r++) {
        const y = LAYERS.student.y + r;
        const dip = y < 100 ? pose.drop : 0;
        ctx.drawImage(student, 0, r, LAYERS.student.width, 1, LAYERS.student.x + gx + rowShift(y, pose.lean), y + gy + dip, LAYERS.student.width, 1);
      }
      dots(px.page);
      // The lantern light, prepared as pixels and laid over in one draw.
      if (lightCtx && lightData) {
        const buf = lightData.data;
        if (lastLight) for (let y = lastLight.y0; y <= lastLight.y1; y++) buf.fill(0, (y * W + lastLight.x0) * 4, (y * W + lastLight.x1 + 1) * 4);
        const box = lanternLight(layout, pose, buf);
        const dirty = [lastLight, box].filter((b): b is Box => b !== null);
        if (dirty.length) {
          const x0 = Math.min(...dirty.map((b) => b.x0));
          const y0 = Math.min(...dirty.map((b) => b.y0));
          const x1 = Math.max(...dirty.map((b) => b.x1));
          const y1 = Math.max(...dirty.map((b) => b.y1));
          lightCtx.putImageData(lightData, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
        }
        lastLight = box;
        if (box) ctx.drawImage(light, box.x0, box.y0, box.x1 - box.x0 + 1, box.y1 - box.y0 + 1, box.x0, box.y0, box.x1 - box.x0 + 1, box.y1 - box.y0 + 1);
      }
      // Front clouds drift, and fall away faster than the scene.
      if (far && near) {
        for (const [img, c] of [[far, CLOUDS.far], [near, CLOUDS.near]] as const) {
          const x = cloudX(c.width, t * c.speed + c.offset);
          const y = c.y + Math.round(pose.cam * c.fall);
          if (y < H) {
            ctx.drawImage(img, x, y);
            ctx.drawImage(img, x + c.width, y);
          }
        }
      }
      dots(px.front);
      const timings = (window as Timed).__splashFrameMs;
      if (timings) timings.push({ t, ms: performance.now() - started, go: pose.go });
    };

    Promise.all(splashImages(layout).map(load))
      .then((loaded) => {
        if (!alive) return;
        images = loaded;
        const [back, mat, head, student, far, near] = loaded;
        clock.current.start = performance.now();
        drawNow.current = (t) => draw(t, back, mat, head, student, far, near);
        draw(0, back, mat, head, student, far, near);
        canvas.dataset.ready = 'true';
        let lastFrame = 0;
        const tick = (ms: number) => {
          raf = requestAnimationFrame(tick);
          if (document.hidden) return;
          const frame = Math.floor(((ms - clock.current.start) / 1000) * FPS);
          if (frame <= lastFrame) return;
          lastFrame = frame;
          draw(frame / FPS, back, mat, head, student, far, near);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {
        // Offline without the layers (should not happen: they are bundled): the still stays.
      });

    return () => {
      alive = false;
      drawNow.current = null;
      cancelAnimationFrame(raf);
      // Free the images and the light buffer.
      for (const img of images) img.src = '';
      images = [];
      light.width = 0;
      light.height = 0;
    };
  }, [layout, still]);

  const fit: React.CSSProperties = {
    imageRendering: 'pixelated',
    objectPosition: `${geometry.objectX * 100}% 50%`,
  };
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#14172b]" aria-hidden="true">
      <img
        src={layout.still}
        alt=""
        draggable={false}
        data-testid="splash-image"
        className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
        style={fit}
      />
      {!still && (
        <canvas
          ref={canvasRef}
          width={layout.width}
          height={layout.height}
          data-testid="splash-animation"
          className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
          style={fit}
        />
      )}
    </div>
  );
});
LivingSplashScene.displayName = 'LivingSplashScene';
