/* HadithDuo launch scene: layers cut from the original art, moved on whole art pixels.
   Scene coordinates are those of cloud-scene.png (344 x 192); the portrait picture is 216 x 468. */
(function (root) {
  const W = 216, H = 468, SX = -6, SY = 172;
  const AT = { mat: [22, 76], student: [126, 75], head: [59, 50], lamp: [118.5, 110] };
  const HIPS = 129, TALL = 54;
  const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const th = (x, y) => (B[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + .5) / 16;
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const clamp = (v) => Math.max(0, Math.min(1, v));

  /** The student's lean in art pixels at his head: + is forward, towards the book. Rocks of 2.5 s, a short rest every fifth. */
  function lean(t) {
    const P = 2.5, SET = P * 5 + 1.5, u = t % SET;
    if (t < 0 || u > P * 5) return 0;
    const start = clamp(u / 1.2), stop = clamp((P * 5 - u) / 1.2);
    return (1.8 - 4.2 * Math.cos((u / P) * Math.PI * 2 + 1.13)) * start * stop;
  }
  /** The teacher's nod: 0, 1 or 2 pixels down, twice per set, a little after the student. */
  function nod(t) { if (t < 0) return 0; const u = t % 7.25; const k = u < .9 ? Math.sin((u / .9) * Math.PI) : 0; return Math.round(k * 2); }

  function Scene(canvas, img) {
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    canvas.width = W; canvas.height = H;
    const s = { t: 0, page: -9, nodAt: -9, flare: -9, press: -1, shots: [], lookAt: -9, sparks: [] };
    const px = (x, y, c, a) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const strip = (im, y, off) => { const x = -((Math.floor(off) % 432) + 432) % 432; ctx.drawImage(im, x, y); ctx.drawImage(im, x + 432, y); };

    s.draw = (t) => {
      s.t = t; ctx.globalAlpha = 1;
      const go = s.press >= 0 ? t - s.press : -1;                // seconds since the button
      const cam = Math.round(ease((go - .55) / 1.25) * 350); // the view rises into the night sky
      ctx.fillStyle = '#14172b'; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(img.back, 0, cam);
      for (let i = 0; i < 46; i++) { const y = cam - 350 + hash(i + 3) * 350; if (y > -2 && y < H) px(hash(i + 90) * W, y, '#fff8dc', .35 + .6 * hash(i + 7 + Math.floor(t * 2))); }
      for (let i = 0; i < 26; i++) { const w = .5 + .5 * Math.sin(t * (1 + hash(i)) + i * 2.1), x = Math.floor(hash(i + 40) * W), y = Math.floor(hash(i + 60) * 165) + cam; if (y - cam > 72 && y - cam < 180 && x > 4 && x < 212) continue; px(x, y, '#fff8dc', .15 + .85 * w); if (i % 3 === 0 && w > .8) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) px(x + a, y + b, '#fff0c8', (w - .8) * 4); }
      s.shots = s.shots.filter((q) => t - q.at < .8);
      for (const q of s.shots) for (let k = 0; k < 14; k++) { const d = (t - q.at) * 150 - k * 1.5; if (d > 0) px(q.x - d * .9, q.y + d * .42 + cam, '#fff6d6', (1 - k / 14) * clamp((.8 - (t - q.at)) / .25)); }

      const bob = Math.round(1 - Math.cos(t * 1.35)) - (go > 0 ? Math.round(ease(go / .9) * 5) : 0); // the rug floats, and lifts on the press
      const gx = SX, gy = SY + cam + bob; ctx.globalAlpha = 1;
      ctx.drawImage(img.mat, AT.mat[0] + gx, AT.mat[1] + gy);
      // teacher
      let n = nod(t - 3); if (t - s.nodAt < 1.3) n = Math.round(2 * Math.abs(Math.sin(((t - s.nodAt) / 1.3) * Math.PI * 2)));
      ctx.drawImage(img.head, AT.head[0] + gx + (n > 0 ? 1 : 0), AT.head[1] + gy + n);
      // student: each row slides by a whole number of pixels, more towards the head
      let L = lean(t - 1.2); const look = t - s.lookAt; if (look < 1.6) L = L * (1 - Math.sin(clamp(look / 1.6) * Math.PI)) - 2 * Math.sin(clamp(look / 1.6) * Math.PI);
      if (go > 0) L = L * (1 - ease(go / .4)) - 2 * ease(go / .4);
      const drop = L > 4.4 ? 1 : 0, shift = (y) => -Math.round(L * Math.pow(Math.max(0, HIPS - y) / TALL, 1.3));
      for (let r = 0; r < img.student.height; r++) { const y = AT.student[1] + r; ctx.drawImage(img.student, 0, r, img.student.width, 1, AT.student[0] + gx + shift(y), y + gy + (y < 100 ? drop : 0), img.student.width, 1); }
      // a page turns
      const set = 14.5, own = (t - 1.2) % set, turn = Math.min(t - s.page, own > 13 ? own - 13.1 : 9);
      if (turn >= 0 && turn < .6) { const a = (turn / .6) * Math.PI, tx = 139 + Math.cos(a) * 9, ty = 112 - Math.sin(a) * 9; for (let k = 0; k <= 9; k++) { const sx = 138 + k * .25, sy = 110 + k * .9; for (let m = 0; m <= 10; m++) { const x = sx + (tx - sx) * m / 10, y = sy + (ty + k * .8 - sy) * m / 10; px(x + gx + shift(y), y + gy, k === 0 || m === 10 ? '#8d5f43' : a < 1.57 ? '#e6c48e' : '#fbe6b4', 1); } } }
      // lantern light, dithered; it floods the scene on the press
      const lx = Math.round(AT.lamp[0] + gx), ly = Math.round(AT.lamp[1] + gy), tapF = t - s.flare < 1.4 ? Math.sin(((t - s.flare) / 1.4) * Math.PI) : 0;
      const power = go > 0 ? ease(go / .7) : 0, R = Math.round(13 + tapF * 34 + power * 150), fl = .74 + .16 * Math.sin(t * 6.4) + .1 * Math.sin(t * 10.7 + 1.1);
      ctx.fillStyle = '#ffc45c';
      for (let y = Math.max(0, ly - R); y <= Math.min(H - 1, ly + R); y++) for (let x = Math.max(0, lx - R); x <= Math.min(W - 1, lx + R); x++) { const d = Math.hypot(x - lx, y - ly) / R; if (d > 1) continue; const v = (1 - d) * fl * (1 - .35 * power); if (v > th(x, y)) { ctx.globalAlpha = .12 + .32 * v; ctx.fillRect(x, y, 1, 1); } }
      // clouds in front drift, and fall away faster than the scene
      ctx.globalAlpha = 1; strip(img.far, 345 + Math.round(cam * 1.15), t * 3.2 + 60); strip(img.near, 396 + Math.round(cam * 1.4), t * 6.5);
      // fireflies; on the press they fly up and join the stars
      for (let i = 0; i < 14; i++) { const p = 4.5 + hash(i + 81) * 3.5, c = (t / p + hash(i + 101)) % 1, a = Math.sin(c * Math.PI), up = go > 0 ? ease(go / 1.6) * (120 + 260 * hash(i + 5)) : 0; const x = 46 + hash(i + 1) * 150 + Math.sin(t * 1.3 + i) * 3, y = SY + 94 + hash(i + 21) * 34 - c * 34 - up + cam * .8, g = go > 0 ? 1 : a; px(x, y, '#ffe9a0', .3 + .7 * g); for (const [q, r] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) px(x + q, y + r, '#ffc864', .28 * g); }
      s.sparks = s.sparks.filter((q) => t - q.at < .9); for (const q of s.sparks) for (let i = 0; i < 7; i++) { const u = (t - q.at) / .9, an = i / 7 * 6.28 + q.at; px(q.x + Math.cos(an) * u * 13, q.y + Math.sin(an) * u * 10 - u * 6, '#fff0bd', 1 - u); }
      ctx.globalAlpha = 1; return go;
    };
    s.hit = (x, y) => { // art pixels -> what was touched
      const sx = x - SX, sy = y - SY;
      if (sx > 108 && sx < 127 && sy > 88 && sy < 121) return 'lantern';
      if (sx > 126 && sx < 184 && sy > 72 && sy < 148) return 'student';
      if (sx > 46 && sx < 112 && sy > 46 && sy < 132) return 'teacher';
      return sy < 40 ? 'sky' : null;
    };
    s.touch = (what, x, y) => {
      const t = s.t; if (what) s.sparks.push({ x, y, at: t });
      if (what === 'lantern') s.flare = t; if (what === 'teacher') s.nodAt = t; if (what === 'student') { s.lookAt = t; s.page = t + .5; }
      if (what === 'sky') s.shots.push({ x: Math.min(W, x + 20), y, at: t });
    };
    return s;
  }
  root.HadithSplash = { W, H, Scene, lean, nod };
})(typeof window !== 'undefined' ? window : globalThis);
