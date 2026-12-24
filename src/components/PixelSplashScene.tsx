import React, { useEffect, useRef } from 'react';
import { splashFrame, type SplashLayout } from '../logic/splashAnimation';

const FPS = 24;
const STILL_AT = 2.4; // reduced motion: one calm frame

/**
 * The splash picture with its animation on top, both in art pixels and covering the screen
 * the same way, so every animated pixel lands on the picture's own grid.
 */
export const PixelSplashScene: React.FC<{ layout: SplashLayout }> = ({ layout }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const draw = (t: number) => {
      ctx.clearRect(0, 0, layout.width, layout.height);
      for (const p of splashFrame(layout, t)) {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 1, 1);
      }
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      draw(STILL_AT);
      return;
    }
    let raf = 0;
    let lastFrame = -1;
    const start = performance.now();
    const tick = (now: number) => {
      const frame = Math.floor(((now - start) / 1000) * FPS);
      if (frame !== lastFrame) {
        lastFrame = frame;
        draw(frame / FPS);
      }
      raf = requestAnimationFrame(tick);
    };
    draw(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [layout]);

  const fit = `absolute inset-0 w-full h-full object-cover select-none pointer-events-none ${
    layout.width > layout.height ? 'object-[28%_50%] sm:object-center' : ''
  }`;
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#14172b]" aria-hidden="true">
      <img src={layout.image} alt="" draggable={false} data-testid="splash-image" className={fit} style={{ imageRendering: 'pixelated' }} />
      <canvas
        ref={canvasRef}
        width={layout.width}
        height={layout.height}
        data-testid="splash-animation"
        className={fit}
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
};
