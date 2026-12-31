// Künstliche Kamerabilder: Lochkamera, Dartboard an der Wand, Darts als 3D-Körper.
import { segmentAt } from '../public/vision.js';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
export function random(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

export function camera({ at = [-500, 500, -1200], look = [0, 0, 0], roll = 0, w = 1280, h = 720, f = 1000 } = {}) {
  const z = unit(sub(look, at));
  let x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  const c = Math.cos(roll), s = Math.sin(roll);
  [x, y] = [x.map((v, i) => c * v + s * y[i]), y.map((v, i) => c * v - s * x[i])];
  return {
    w, h, at,
    project: (p) => { const d = sub(p, at), k = f / dot(d, z); return [w / 2 + dot(d, x) * k, h / 2 + dot(d, y) * k, k]; },
    ground: (u, v) => { const d = x.map((_, i) => x[i] * (u - w / 2) / f + y[i] * (v - h / 2) / f + z[i]); const k = -at[2] / d[2]; return [at[0] + d[0] * k, at[1] + d[1] * k]; },
  };
}

function boardColor(x, y) {
  const r = Math.hypot(x, y);
  if (r > 225) return [172, 160, 145];
  const { n, m } = segmentAt(x, y);
  if (n === 25) return m === 2 ? [170, 32, 38] : [24, 98, 58];
  const a = (Math.atan2(x, -y) * 180 / Math.PI + 369) % 18;
  const wire = Math.min(a, 18 - a) * Math.PI / 180 * r < 0.8 || [99, 107, 162, 170].some((q) => Math.abs(r - q) < 0.8);
  if (wire && r < 171) return [150, 150, 150];
  if (r > 170) { // Zahlenring
    const near = Math.abs(a - 9) < 3 && r > 185 && r < 207;
    return near ? [205, 205, 205] : [24, 23, 23];
  }
  const dark = Math.floor(((Math.atan2(x, -y) * 180 / Math.PI + 369) % 360) / 18) % 2 === 0;
  if (m > 1) return dark ? [172, 34, 40] : [26, 104, 62];
  return dark ? [30, 28, 27] : [208, 190, 152];
}

const PARTS = [[0, 30, 1.1, [165, 165, 170]], [30, 80, 3.3, [120, 118, 122]], [80, 115, 2.4, [35, 60, 150]]];

export function render(cam, darts = [], { light = 1, noise = 3, seed = 1, shadow = [0.35, 0.5], shift = [0, 0], extra } = {}) {
  const { w, h } = cam, rnd = random(seed), buf = new Float32Array(w * h * 3);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    let c = [0, 0, 0];
    for (const [du, dv] of [[0.25, 0.25], [0.75, 0.75]]) {
      const g = cam.ground(u + du + shift[0], v + dv + shift[1]), q = boardColor(g[0], g[1]);
      c = c.map((x, i) => x + q[i] / 2);
    }
    buf.set(c, (v * w + u) * 3);
  }
  const disc = (cx, cy, r, paint) => {
    for (let v = Math.floor(cy - r); v <= cy + r; v++) for (let u = Math.floor(cx - r); u <= cx + r; u++) {
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const a = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(u + 0.5 - cx, v + 0.5 - cy)));
      if (a > 0) paint((v * w + u) * 3, a);
    }
  };
  const body = (d, visit) => {
    const dir = unit([d.lean?.[0] ?? 0, d.lean?.[1] ?? -0.12, -1]);
    const side = unit(cross(dir, [0.3, 1, 0])), up = cross(dir, side);
    const p = (l, a = 0, b = 0) => dir.map((q, i) => (i < 2 ? [d.x, d.y][i] : 0) + q * l + side[i] * a + up[i] * b);
    for (const [from, to, r, col] of PARTS) for (let l = from; l < to; l += 0.5) visit(p(l), r, col);
    for (let l = 112; l < 150; l += 1) for (let s = -18; s <= 18; s += 1) { visit(p(l, s), 0.9, d.flight ?? [225, 120, 30]); visit(p(l, 0, s), 0.9, d.flight ?? [225, 120, 30]); }
  };
  for (const d of darts) if (shadow) {
    const seen = new Float32Array(w * h);
    body(d, (q, r) => { const s = cam.project([q[0] - q[2] * shadow[0], q[1] - q[2] * shadow[1], 0]); disc(s[0], s[1], r * s[2], (i, a) => { seen[i / 3] = Math.max(seen[i / 3], a); }); });
    for (let i = 0; i < seen.length; i++) if (seen[i]) for (let c = 0; c < 3; c++) buf[i * 3 + c] *= 1 - 0.45 * seen[i];
  }
  for (const d of darts) body(d, (q, r, col) => { const s = cam.project(q); disc(s[0], s[1], r * s[2], (i, a) => { for (let c = 0; c < 3; c++) buf[i + c] += (col[c] - buf[i + c]) * a; }); });
  extra?.(buf, w, h);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = buf[i * 3 + c] * light + (rnd() + rnd() - 1) * noise * 2;
    data[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data };
}
/** Verdeckt die Bildmitte wie eine Person beim Ziehen der Darts. */
export const person = (x0 = 0.3, x1 = 0.7) => (buf, w, h) => {
  for (let v = 0; v < h; v++) for (let u = Math.floor(w * x0); u < w * x1; u++) buf.set([90, 70, 110], (v * w + u) * 3);
};
