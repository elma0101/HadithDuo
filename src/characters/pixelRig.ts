/**
 * Siraj al-Hadith pixel characters: a tiny layered pixel rig, ported from the approved prototype
 * (`docs/prompts/characters/characters.js`). Each character is redrawn on a 56 × 56 grid
 * from a pose, so an animation is a few numbers and needs no image files.
 *
 * `frame(who, state, tick)` returns the 56 × 56 colours (`null` = transparent) and
 * `draw(ctx, who, state, tick)` paints one frame. The clock runs at 8 frames per second.
 *
 * The drawing code is kept as approved; `characters.golden.test.ts` proves the port draws
 * exactly the prototype's pixels. Do not change a number here without the owner's approval.
 */

export const SIZE = 56;
const S = SIZE;
const INK = '#1a141b';

export type CharacterId = 'teacher' | 'student' | 'lantern';
export type CharacterState =
  | 'idle'
  | 'listen'
  | 'think'
  | 'happy'
  | 'encourage'
  | 'cover'
  | 'hear'
  | 'celebrate'
  | 'sleep';

export const CHARACTER_IDS: readonly CharacterId[] = ['teacher', 'student', 'lantern'];

export interface StateInfo {
  /** Arabic label (for tools and tests; never shown as a character name). */
  ar: string;
  loop: boolean;
  /** Length of a one-shot, in frames at 8 fps. */
  ticks?: number;
}

export const STATES: Readonly<Record<CharacterState, StateInfo>> = {
  idle: { ar: 'حاضر', loop: true },
  listen: { ar: 'يستمع', loop: true },
  think: { ar: 'يفكّر', loop: true },
  happy: { ar: 'إجابة صحيحة', loop: false, ticks: 14 },
  encourage: { ar: 'تشجيع', loop: false, ticks: 22 },
  cover: { ar: 'يغمض عينيه', loop: true },
  hear: { ar: 'ينصت إليك', loop: true },
  celebrate: { ar: 'احتفال', loop: false, ticks: 28 },
  sleep: { ar: 'نائم', loop: true },
};

export const STATE_IDS = Object.keys(STATES) as CharacterState[];

/** One frame: SIZE × SIZE colours, row by row; `null` is transparent. */
export type Grid = (string | null)[];

interface Palette {
  base: string;
  light: string;
  dark: string;
  deep: string;
  skin: string;
  skinD: string;
}

const PAL: Readonly<Record<CharacterId, Palette>> = {
  teacher: { base: '#e2c086', light: '#fbe6b4', dark: '#c08f5e', deep: '#8d6048', skin: '#c48a5c', skinD: '#9a6545' },
  student: { base: '#2f6c72', light: '#4d9a98', dark: '#23505b', deep: '#1a3a46', skin: '#dba673', skinD: '#b87e55' },
  lantern: { base: '#c98f45', light: '#f6cf7a', dark: '#8f5d34', deep: '#5a3830', skin: '#c98f45', skinD: '#8f5d34' },
};

// ---- pixel primitives -------------------------------------------------------

/** A colour, or a function of the normalised position (oval: nx, ny in -1..1; shape: nx, y). */
type Fill = string | ((nx: number, ny: number) => string);
type Point = [number, number];

const layer = (): Grid => new Array<string | null>(S * S).fill(null);

const put = (g: Grid, x: number, y: number, c: string): void => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < S && y < S) g[y * S + x] = c;
};

const rect = (g: Grid, x: number, y: number, w: number, h: number, c: string): void => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c);
};

const oval = (g: Grid, cx: number, cy: number, rx: number, ry: number, c: Fill): void => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1.02) put(g, x, y, typeof c === 'function' ? c(nx, ny) : c);
    }
  }
};

/** rows: [y, xLeft, xRight]; the edges are interpolated between them. */
const shape = (g: Grid, rows: [number, number, number][], c: Fill): void => {
  for (let k = 0; k < rows.length - 1; k++) {
    const [y0, l0, r0] = rows[k];
    const [y1, l1, r1] = rows[k + 1];
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0) / Math.max(1, y1 - y0);
      const l = Math.round(l0 + (l1 - l0) * t);
      const r = Math.round(r0 + (r1 - r0) * t);
      for (let x = l; x <= r; x++) {
        put(g, x, y, typeof c === 'function' ? c(((x - l) / Math.max(1, r - l)) * 2 - 1, y) : c);
      }
    }
  }
};

const limb = (g: Grid, pts: Point[], r: number, c: Fill): void => {
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) || 1;
    for (let i = 0; i <= n; i++) oval(g, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, r, c);
  }
};

const outline = (g: Grid): Grid => {
  const o = g.slice();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (g[y * S + x]) continue;
      if (
        (x > 0 && g[y * S + x - 1]) ||
        (x < S - 1 && g[y * S + x + 1]) ||
        (y > 0 && g[(y - 1) * S + x]) ||
        (y < S - 1 && g[(y + 1) * S + x])
      ) {
        o[y * S + x] = INK;
      }
    }
  }
  return o;
};

const over = (a: Grid, b: Grid): void => {
  for (let i = 0; i < a.length; i++) if (b[i]) a[i] = b[i];
};

// The light comes from the right, as in the cloud scene.
const cloth = (p: Palette) => (nx: number): string => (nx > 0.62 ? p.light : nx < -0.5 ? p.dark : p.base);
const ball = (p: Palette) => (nx: number, ny: number): string =>
  nx * 0.8 - ny * 0.6 > 0.62 ? p.light : nx * 0.8 - ny * 0.5 < -0.55 ? p.dark : p.base;

// ---- poses ----------------------------------------------------------------------

type Eyes = 'open' | 'up' | 'side' | 'shut' | 'rest' | 'happy';
type Mouth = 'calm' | 'smile' | 'flat' | 'open';
type Effect = 'waves' | 'dots' | 'spark' | 'burst' | 'input' | 'zzz' | null;

/** l / r: hand positions relative to the body centre; eyes, mouth: named shapes. */
interface Pose {
  y: number;
  head: number;
  hx: number;
  l: Point;
  r: Point;
  eyes: Eyes;
  mouth: Mouth;
  fx: Effect;
  front: boolean;
  elbow?: number;
}

function pose(state: CharacterState, t: number): Pose {
  const breathe = Math.floor(t / 5) % 2;
  const p: Pose = {
    y: 0,
    head: breathe,
    hx: 0,
    l: [-9, -7],
    r: [9, -7],
    eyes: t % 26 === 0 ? 'shut' : 'open',
    mouth: 'calm',
    fx: null,
    front: false,
  };
  if (state === 'listen') {
    p.eyes = 'rest';
    p.hx = [0, 1, 1, 0, -1, -1][Math.floor(t / 5) % 6];
    p.mouth = 'smile';
    p.fx = 'waves';
  }
  if (state === 'think') {
    p.r = [5, -19 + breathe];
    p.l = [-4, -9];
    p.eyes = t % 26 === 0 ? 'shut' : 'up';
    p.hx = -1;
    p.mouth = 'flat';
    p.fx = 'dots';
    p.front = true;
  }
  if (state === 'happy') {
    const j = [0, -2, -4, -5, -4, -2, 0, 0][t % 8];
    p.y = j;
    p.head = 0;
    p.l = [-15, -28];
    p.r = [15, -28];
    p.eyes = 'happy';
    p.mouth = 'open';
    p.fx = 'spark';
  }
  if (state === 'encourage') {
    p.head = [0, 1, 2, 1][Math.floor(t / 3) % 4];
    p.r = [14, -23 + [0, 1][Math.floor(t / 3) % 2]];
    p.eyes = t % 14 === 6 ? 'shut' : 'open';
    p.mouth = 'smile';
  }
  if (state === 'cover') {
    p.l = [-4, -29 + breathe];
    p.r = [4, -29 + breathe];
    p.eyes = 'shut';
    p.mouth = 'smile';
    p.front = true;
    p.elbow = 4;
  }
  if (state === 'hear') {
    p.r = [13, -28];
    p.hx = 2;
    p.eyes = t % 22 === 0 ? 'shut' : 'side';
    p.mouth = 'calm';
    p.fx = 'input';
    p.front = true;
  }
  if (state === 'celebrate') {
    const j = [0, -3, -6, -7, -6, -3, 0][t % 7];
    const s = Math.floor(t / 3) % 2;
    p.y = j;
    p.head = 0;
    p.l = [-14 - s, -29 + s * 3];
    p.r = [14 + s, -26 - s * 3];
    p.eyes = 'happy';
    p.mouth = 'open';
    p.fx = 'burst';
  }
  if (state === 'sleep') {
    p.head = 2 + breathe;
    p.eyes = 'rest';
    p.mouth = 'flat';
    p.fx = 'zzz';
  }
  return p;
}

// ---- shared parts -----------------------------------------------------------------

function face(g: Grid, cx: number, y: number, p: Pose, ink: string, gap: number): void {
  for (const s of [-1, 1]) {
    const x = cx + s * gap - (s > 0 ? 1 : 0);
    if (p.eyes === 'open') {
      rect(g, x, y, 2, 3, ink);
      put(g, x + 1, y, '#fff6d8');
    }
    if (p.eyes === 'up') {
      rect(g, x, y - 1, 2, 3, ink);
      put(g, x + 1, y - 1, '#fff6d8');
    }
    if (p.eyes === 'side') {
      rect(g, x + 1, y, 2, 3, ink);
      put(g, x + 2, y, '#fff6d8');
    }
    if (p.eyes === 'shut') rect(g, x, y + 1, 2, 1, ink);
    if (p.eyes === 'rest') {
      put(g, x - 1, y + 1, ink);
      rect(g, x, y + 2, 2, 1, ink);
      put(g, x + 2, y + 1, ink);
    }
    if (p.eyes === 'happy') {
      put(g, x - 1, y + 2, ink);
      rect(g, x, y + 1, 2, 1, ink);
      put(g, x + 2, y + 2, ink);
    }
  }
}

/** The mouth is a fixed shape per pose: it never moves with audio (no lip-sync). */
function mouth(g: Grid, cx: number, y: number, p: Pose, ink: string, inside: string): void {
  if (p.mouth === 'smile') {
    put(g, cx - 2, y, ink);
    rect(g, cx - 1, y + 1, 3, 1, ink);
    put(g, cx + 2, y, ink);
  }
  if (p.mouth === 'calm') rect(g, cx - 1, y + 1, 3, 1, ink);
  if (p.mouth === 'flat') rect(g, cx - 1, y + 1, 2, 1, ink);
  if (p.mouth === 'open') {
    rect(g, cx - 2, y, 5, 1, ink);
    rect(g, cx - 1, y + 1, 3, 1, inside);
    rect(g, cx - 1, y + 2, 3, 1, ink);
  }
}

function arm(cx: number, by: number, side: number, hand: Point, pal: Palette, r: number, elbowOut?: number): Grid {
  const g = layer();
  const sh: Point = [cx + side * 8, by - 17];
  const h: Point = [cx + hand[0], by + hand[1]];
  const up = hand[1] < -17;
  const el: Point = [(sh[0] + h[0]) / 2 + side * (elbowOut || (up ? 3 : 4)), (sh[1] + h[1]) / 2 + (up ? 3 : 1)];
  limb(g, [sh, el, h], r, side > 0 ? pal.base : pal.dark);
  const skin = layer();
  oval(skin, h[0], h[1], 2.2, 2.2, side > 0 ? pal.skin : pal.skinD);
  const o = outline(g);
  over(o, outline(skin));
  return o;
}

// ---- characters -------------------------------------------------------------------

function teacher(out: Grid, p: Pose): void {
  const c = 28;
  const b = 54 + p.y;
  const pal = PAL.teacher;
  const legs = layer();
  shape(legs, [[b - 9, c - 13, c + 13], [b - 5, c - 18, c + 18], [b - 1, c - 18, c + 18], [b, c - 15, c + 15]], cloth(pal));
  for (let i = 0; i < 9; i++) {
    put(legs, c - 9 + i, b - 6 + Math.floor(i / 3), pal.dark);
    put(legs, c + 9 - i, b - 6 + Math.floor(i / 3), pal.dark);
  }
  over(out, outline(legs));
  const body = layer();
  shape(body, [[b - 22, c - 8, c + 8], [b - 18, c - 11, c + 11], [b - 8, c - 12, c + 12]], cloth(pal));
  for (let y = b - 18; y < b - 8; y++) put(body, c, y, y % 3 ? pal.dark : pal.deep);
  for (let y = b - 13; y < b - 8; y++) {
    put(body, c - 6, y, pal.dark);
    put(body, c + 6, y, pal.dark);
  }
  over(out, outline(body));
  if (!p.front) {
    over(out, arm(c, b, -1, p.l, pal, 3));
    over(out, arm(c, b, 1, p.r, pal, 3));
  }
  const h = layer();
  const hx = c + p.hx;
  const hy = b - 30 + p.head;
  shape(h, [[hy - 15, hx - 1, hx + 1], [hy - 12, hx - 4, hx + 4], [hy - 7, hx - 9, hx + 9]], cloth(pal));
  oval(h, hx, hy, 12, 11, ball(pal));
  oval(h, hx, hy + 1, 8.6, 8.6, pal.deep);
  oval(h, hx, hy + 1, 7.4, 7.4, (nx, ny) => (ny < -0.55 ? pal.skinD : nx > 0.5 ? '#d69c6c' : pal.skin));
  // beard and brows
  shape(
    h,
    [[hy + 3, hx - 7, hx + 7], [hy + 6, hx - 7, hx + 7], [hy + 9, hx - 5, hx + 5], [hy + 12, hx - 2, hx + 2]],
    (nx) => (nx > 0.4 ? '#fbf6e6' : nx < -0.55 ? '#b9b3bd' : '#e6e1dd')
  );
  rect(h, hx - 1, hy + 2, 3, 2, pal.skinD);
  const lift = p.eyes === 'up' || p.eyes === 'happy' ? 1 : 0;
  rect(h, hx - 5, hy - 4 - lift, 4, 1, '#e6e1dd');
  rect(h, hx + 2, hy - 4 - lift, 4, 1, '#fbf6e6');
  face(h, hx, hy - 2, p, INK, 3);
  mouth(h, hx, hy + 5, p, '#6d4a44', '#8c3f3c');
  over(out, outline(h));
  if (p.front) {
    over(out, arm(c, b, -1, p.l, pal, 3, p.elbow));
    over(out, arm(c, b, 1, p.r, pal, 3, p.elbow));
  }
}

function student(out: Grid, p: Pose, state: CharacterState): void {
  const c = 28;
  const b = 54 + p.y;
  const pal = PAL.student;
  const legs = layer();
  shape(
    legs,
    [[b - 8, c - 11, c + 11], [b - 4, c - 16, c + 16], [b - 1, c - 16, c + 16], [b, c - 13, c + 13]],
    (nx) => (nx > 0.65 ? pal.base : nx < -0.4 ? pal.deep : pal.dark)
  );
  for (let i = 0; i < 8; i++) {
    put(legs, c - 8 + i, b - 5 + Math.floor(i / 3), pal.deep);
    put(legs, c + 8 - i, b - 5 + Math.floor(i / 3), pal.deep);
  }
  over(out, outline(legs));
  const body = layer();
  shape(body, [[b - 20, c - 7, c + 7], [b - 17, c - 10, c + 10], [b - 7, c - 10, c + 10]], cloth(pal));
  rect(body, c - 5, b - 12, 11, 1, pal.dark);
  put(body, c - 2, b - 17, '#f3dfb0');
  put(body, c - 2, b - 16, '#f3dfb0');
  put(body, c - 2, b - 15, '#f3dfb0');
  put(body, c + 2, b - 17, '#f3dfb0');
  put(body, c + 2, b - 16, '#f3dfb0');
  over(out, outline(body));
  const hood = layer();
  oval(hood, c, b - 20, 10, 4, cloth(pal));
  over(out, outline(hood));
  if (!p.front) {
    over(out, arm(c, b, -1, p.l, pal, 2.4));
    over(out, arm(c, b, 1, p.r, pal, 2.4));
  }
  if (state === 'idle' || state === 'listen' || state === 'sleep') {
    // an open book on the lap
    const k = layer();
    shape(k, [[b - 11, c - 9, c - 1], [b - 5, c - 8, c - 1]], '#f3dfb0');
    shape(k, [[b - 11, c + 1, c + 9], [b - 5, c + 1, c + 8]], '#fff3cf');
    rect(k, c, b - 10, 1, 7, '#8d6048');
    rect(k, c - 9, b - 5, 19, 1, '#9a5a3a');
    for (const y of [b - 9, b - 7]) {
      rect(k, c - 7, y, 5, 1, '#c3a478');
      rect(k, c + 3, y, 5, 1, '#cfb384');
    }
    over(out, outline(k));
  }
  const h = layer();
  const hx = c + p.hx;
  const hy = b - 29 + p.head;
  oval(h, hx, hy, 10.5, 10, (nx, ny) => (nx * 0.8 - ny * 0.4 < -0.6 ? pal.skinD : nx > 0.62 ? '#efc08c' : pal.skin));
  // hair: a cap with a side-swept fringe, so the whole face stays clear
  shape(h, [[hy - 12, hx - 4, hx + 5], [hy - 10, hx - 8, hx + 8], [hy - 7, hx - 10, hx + 10], [hy - 4, hx - 11, hx + 11]], '#2c1c26');
  rect(h, hx - 11, hy - 3, 3, 4, '#2c1c26');
  rect(h, hx + 9, hy - 3, 3, 3, '#2c1c26');
  for (const [x, n] of [[-8, 2], [-7, 1], [-4, 1], [1, 1], [2, 2], [3, 2], [4, 1], [8, 1]] as const) {
    rect(h, hx + x, hy - 3, 1, n, '#2c1c26');
  }
  rect(h, hx + 2, hy - 10, 4, 1, '#5b3a44');
  rect(h, hx + 4, hy - 9, 4, 1, '#5b3a44');
  face(h, hx, hy - 1, p, INK, 4);
  put(h, hx - 7, hy + 3, '#e88f77');
  put(h, hx - 6, hy + 3, '#e88f77');
  put(h, hx + 6, hy + 3, '#f0a07f');
  put(h, hx + 7, hy + 3, '#f0a07f');
  mouth(h, hx, hy + 4, p, '#6d3a34', '#c25a4c');
  over(out, outline(h));
  if (p.front) {
    over(out, arm(c, b, -1, p.l, pal, 2.4, p.elbow));
    over(out, arm(c, b, 1, p.r, pal, 2.4, p.elbow));
  }
}

function lantern(out: Grid, p: Pose, state: CharacterState, t: number): void {
  const c = 28;
  const b = 54 + p.y;
  const pal = PAL.lantern;
  const hx = c + p.hx;
  const lit = state !== 'sleep';
  const thin = (side: number, hand: Point): Grid => {
    const g = layer();
    const s: Point = [c + side * 10, b - 17];
    const h: Point = [c + side * Math.max(6, Math.abs(hand[0])), b + hand[1]];
    limb(g, [s, [(s[0] + h[0]) / 2 + side * 3, (s[1] + h[1]) / 2 + 2], h], 0.8, side > 0 ? pal.base : pal.dark);
    oval(g, h[0], h[1], 1.8, 1.8, pal.light);
    return outline(g);
  };
  if (!p.front) {
    over(out, thin(-1, p.l));
    over(out, thin(1, p.r));
  }
  const g = layer();
  // foot, glass body, cap, ring
  shape(g, [[b - 5, c - 9, c + 9], [b - 3, c - 9, c + 9], [b, c - 12, c + 12]], cloth(pal));
  const glow: [string, number][] = lit
    ? [['#fff3b8', 0.45], ['#fbd163', 0.8], ['#e79a45', 9]]
    : [['#6f6e80', 0.6], ['#585978', 9]];
  shape(g, [[b - 27, hx - 8, hx + 8], [b - 20, hx - 11, hx + 11], [b - 10, hx - 11, hx + 11], [b - 6, c - 8, c + 8]], (nx, y) => {
    const d = Math.hypot(nx, (y - (b - 16)) / 12) + (lit && Math.floor(t / 2) % 2 ? 0.05 : 0);
    return (glow.find((k) => d < k[1]) as [string, number])[0];
  });
  for (let y = b - 26; y < b - 5; y++) {
    const w =
      y < b - 20 ? 8 + Math.round((y - (b - 27)) * 0.43) : y > b - 10 ? 11 - Math.round((y - (b - 10)) * 0.75) : 11;
    put(g, hx - w, y, pal.dark);
    put(g, hx + w, y, pal.light);
  }
  const hy = b - 28 + Math.min(1, p.head);
  shape(g, [[hy - 9, hx - 2, hx + 2], [hy - 5, hx - 5, hx + 5], [hy, hx - 11, hx + 11], [hy + 2, hx - 11, hx + 11]], cloth(pal));
  rect(g, hx - 9, hy + 1, 19, 1, pal.deep);
  for (const [x, y] of [[-2, -10], [-3, -11], [-3, -12], [-2, -13], [-1, -14], [0, -14], [1, -14], [2, -13], [3, -12], [3, -11], [2, -10]] as const) {
    put(g, hx + x, hy + y, x > 0 ? pal.light : pal.base);
  }
  face(g, hx, b - 19 + Math.min(1, p.head), p, '#4a2a24', 5);
  mouth(g, hx, b - 13 + Math.min(1, p.head), p, '#4a2a24', '#c0503c');
  over(out, outline(g));
  if (p.front) {
    over(out, thin(-1, p.l));
    over(out, thin(1, p.r));
  }
}

// ---- small effects ------------------------------------------------------------------

function effects(g: Grid, fx: Effect, t: number): void {
  const gold = '#fbe08a';
  const pale = '#fff6d0';
  const star = (x: number, yy: number, big: boolean) => {
    put(g, x, yy, pale);
    if (big) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(g, x + a, yy + b, gold);
  };
  if (fx === 'spark') {
    ([[7, 14], [49, 11], [12, 5], [45, 22]] as const).forEach(([x, yy], i) => {
      if ((t + i * 2) % 6 < 4) star(x, yy, (t + i) % 4 < 2);
    });
  }
  if (fx === 'burst') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const r = 14 + ((t * 1.7 + i * 5) % 14);
      star(28 + Math.cos(a) * r, 24 + Math.sin(a) * r * 0.85, (i + t) % 3 === 0);
    }
  }
  if (fx === 'dots') {
    for (let i = 0; i < 3; i++) if (Math.floor(t / 3) % 4 > i) rect(g, 43 + i * 4, 9 - i, 2, 2, pale);
  }
  if (fx === 'zzz') {
    for (let i = 0; i < 2; i++) {
      const k = (Math.floor(t / 2) + i * 5) % 10;
      const x = 41 + Math.floor(k / 2);
      const yy = 16 - k;
      rect(g, x, yy, 4, 1, '#b4bad6');
      put(g, x + 2, yy + 1, '#b4bad6');
      put(g, x + 1, yy + 2, '#b4bad6');
      rect(g, x, yy + 3, 4, 1, '#b4bad6');
    }
  }
  if (fx === 'waves' || fx === 'input') {
    const side = fx === 'input' ? 1 : -1;
    for (let i = 0; i < 2; i++) {
      if ((Math.floor(t / 3) + (fx === 'input' ? -i : i)) % 3 === 0) continue;
      const x = 28 + side * (20 + i * 4);
      const h = 3 + i * 2;
      for (let k = -h; k <= h; k++) put(g, x + side * (Math.abs(k) > h - 2 ? -1 : 0), 24 + k, i ? '#e2a94f' : gold);
    }
  }
}

// ---- public API ---------------------------------------------------------------------

/** The colours of one frame (SIZE × SIZE, `null` = transparent). */
export function frame(who: CharacterId, state: CharacterState, tick: number): Grid {
  const g = layer();
  const p = pose(state, tick);
  if (who === 'lantern' && state === 'cover') {
    p.l = [-6, -18];
    p.r = [6, -18];
  }
  if (who === 'teacher') teacher(g, p);
  else if (who === 'student') student(g, p, state);
  else lantern(g, p, state, tick);
  effects(g, p.fx, tick);
  return g;
}

/** Paints one frame on a SIZE × SIZE canvas context. */
export function draw(ctx: CanvasRenderingContext2D, who: CharacterId, state: CharacterState, tick: number): void {
  paintGrid(ctx, frame(who, state, tick));
}

/** Paints an already computed frame. */
export function paintGrid(ctx: CanvasRenderingContext2D, g: Grid): void {
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c) {
      ctx.fillStyle = c;
      ctx.fillRect(i % S, Math.floor(i / S), 1, 1);
    }
  }
}
