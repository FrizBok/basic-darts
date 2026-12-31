// Board- und Darterkennung ohne Bibliotheken. Läuft im Browser und in den Tests.
// Boardkoordinaten: Millimeter, Ursprung im Bull, x nach rechts, y nach unten.
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const RAD = Math.PI / 180;
const polar = (deg, r) => [Math.sin(deg * RAD) * r, -Math.cos(deg * RAD) * r];
// Außenkante des Doppelrings an den Drähten 20|1, 6|10, 3|19 und 11|14.
export const ANCHORS = [9, 99, 189, 279].map((a) => polar(a, 170));
export const ANCHOR_NAMES = ['20 | 1', '6 | 10', '3 | 19', '11 | 14'];

export function segmentAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 6.35) return { n: 25, m: 2 };
  if (r <= 15.9) return { n: 25, m: 1 };
  if (r > 170) return { n: 0, m: 0 };
  const n = ORDER[Math.floor(((Math.atan2(x, -y) / RAD + 369) % 360) / 18)];
  return { n, m: r >= 162 ? 2 : r >= 99 && r <= 107 ? 3 : 1 };
}

export function homography(src, dst) {
  const A = [];
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = A[r][c] / A[c][c];
      if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}
export const project = (H, [x, y]) => {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
export function invert([a, b, c, d, e, f, g, h, i]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** Kameraposition relativ zum Board, geschätzt mit typischer Handy-Brennweite. */
function cameraFoot(H, w, h) {
  const f = 0.8 * Math.max(w, h);
  const col = (j) => [(H[j] - w / 2 * H[6 + j]) / f, (H[3 + j] - h / 2 * H[6 + j]) / f, H[6 + j]];
  const a = col(0), b = col(1), t = col(2);
  const k = 2 / (Math.hypot(...a) + Math.hypot(...b)) * Math.sign(t[2] || 1);
  const r1 = a.map((v) => v * k), r2 = b.map((v) => v * k), T = t.map((v) => v * k);
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  return [r1, r2, r3].map((r) => -(r[0] * T[0] + r[1] * T[1] + r[2] * T[2]));
}
/** Grad zwischen Kamera und Boardachse. Unter etwa 15 verdeckt der Dart seine eigene Spitze. */
export function viewAngle(H, w, h) {
  const [x, y, z] = cameraFoot(H, w, h);
  return Math.atan2(Math.hypot(x, y), Math.abs(z)) / RAD;
}

function shrink(img, long) {
  const s = Math.max(1, Math.max(img.width, img.height) / long);
  const w = Math.round(img.width / s), h = Math.round(img.height / s), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * s), x1 = Math.max(x0 + 1, Math.min(img.width, Math.floor((x + 1) * s)));
    const y0 = Math.floor(y * s), y1 = Math.max(y0 + 1, Math.min(img.height, Math.floor((y + 1) * s)));
    let r = 0, g = 0, b = 0, n = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * img.width + u) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
    const o = (y * w + x) * 4;
    data[o] = r / n; data[o + 1] = g / n; data[o + 2] = b / n; data[o + 3] = 255;
  }
  return { width: w, height: h, data, scale: s };
}

// Messpunkte mit der erwarteten Farbe: Ringe rot (+1) oder grün (-1), Felder dunkel (-1) oder hell (+1).
const RING = [], FIELD = [];
for (let s = 0; s < 20; s++) for (const da of [-6, -2, 2, 6]) {
  const sign = s % 2 ? -1 : 1;
  for (const r of [100.5, 103, 105.5, 163.5, 166, 168.5]) RING.push([...polar(s * 18 + da, r), sign]);
  for (const r of [45, 75, 92, 114, 135, 155]) FIELD.push([...polar(s * 18 + da, r), -sign]);
  FIELD.push([...polar(s * 18 + da, 175), -1]);
}
function rate(img, points) {
  const H = homography(ANCHORS, points);
  if (!H) return { total: -1, ring: -1 };
  const { width: w, height: h, data } = img;
  const at = (p) => { const [u, v] = project(H, p); return u < 0 || v < 0 || u >= w || v >= h ? -1 : (Math.floor(v) * w + Math.floor(u)) * 4; };
  let ring = 0;
  for (const p of RING) {
    const i = at(p);
    if (i < 0) continue;
    const r = data[i], g = data[i + 1], sum = r + g + data[i + 2] + 30;
    ring += p[2] * Math.max(-1, Math.min(1, (r - g) / sum * 4));
  }
  let n = 0, a = 0, b = 0, c = 0;
  for (const p of FIELD) {
    const i = at(p);
    if (i < 0) continue;
    const l = data[i] + data[i + 1] + data[i + 2];
    n++; a += l; b += l * l; c += l * p[2];
  }
  const mean = a / n, sd = Math.sqrt(Math.max(1, b / n - mean * mean));
  let field = 0;
  if (n > FIELD.length / 2) { const signs = FIELD.reduce((s, p) => s + p[2], 0) / FIELD.length; field = (c / n - mean * signs) / sd; }
  ring /= RING.length;
  return { total: ring + 0.6 * field, ring, field };
}

// Acht unabhängige Arten, das Viereck zu verformen.
const MOVES = [
  () => [1, 0], () => [0, 1], (x, y) => [x, y], (x, y) => [-y, x], (x, y) => [x, -y], (x, y) => [y, x],
  (x, y, i) => (i % 2 ? [0, 0] : [x * (1 - i), y * (1 - i)]), (x, y, i) => (i % 2 ? [x * (2 - i), y * (2 - i)] : [0, 0]),
];
function climb(img, start, steps) {
  let points = start, best = rate(img, points).total;
  const size = Math.hypot(points[0][0] - points[2][0], points[0][1] - points[2][1]) / 2;
  for (const step of steps) for (let round = 0, better = true; better && round < 40; round++) {
    better = false;
    for (const move of MOVES) for (const dir of [step, -step]) {
      const cx = points.reduce((s, p) => s + p[0], 0) / 4, cy = points.reduce((s, p) => s + p[1], 0) / 4;
      const tryout = points.map(([x, y], i) => {
        const [dx, dy] = move((x - cx) / size, (y - cy) / size, i);
        return [x + dx * dir, y + dy * dir];
      });
      const score = rate(img, tryout).total;
      if (score > best) { best = score; points = tryout; better = true; }
    }
  }
  return { points, score: best };
}

/** Findet das Board über seine roten und grünen Ringe. Gibt die vier Ankerpunkte im Bild zurück. */
export function findBoard(img) {
  const small = shrink(img, 480);
  const { width: w, height: h, data } = small;
  let pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const red = r > 60 && r > 1.7 * g && r > 1.5 * b, green = g > 40 && g > 1.35 * r && g > 1.08 * b;
    if (red || green) pts.push([x, y]);
  }
  if (pts.length < 150) return null;
  let fit;
  // Punkte außerhalb der geschätzten Ellipse gehören zur Umgebung und fallen Runde für Runde weg.
  for (let round = 0; round < 12; round++) {
    const n = pts.length;
    if (n < 150) return null;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    let a = 0, b = 0, d = 0;
    for (const [x, y] of pts) { a += (x - mx) ** 2; b += (x - mx) * (y - my); d += (y - my) ** 2; }
    a /= n; b /= n; d /= n;
    const det = a * d - b * b;
    if (det < 1) return null;
    fit = { mx, my, a, b, d };
    const kept = pts.filter(([x, y]) => { const u = x - mx, v = y - my; return (d * u * u - 2 * b * u * v + a * v * v) / det < 4.4; });
    if (kept.length === n) break;
    pts = kept;
  }
  // Wurzel der Streuung ergibt die Abbildung mm -> Bild, geteilt durch die Streuung eines idealen Boards.
  const { mx, my, a, b, d } = fit, s = Math.sqrt(a * d - b * b), t = Math.sqrt(a + d + 2 * s) * 99.8;
  const M = [(a + s) / t, b / t, b / t, (d + s) / t];
  let best = null;
  for (const turn of [0, -7, 7, -14, 14]) for (const zoom of [1, 0.92, 1.1]) {
    const start = [9, 99, 189, 279].map((q) => { const [x, y] = polar(q + turn, 170 * zoom); return [mx + M[0] * x + M[1] * y, my + M[2] * x + M[3] * y]; });
    const got = climb(small, start, [8, 4, 2]);
    if (!best || got.score > best.score) best = got;
  }
  const up = (list, k) => list.map(([x, y]) => [x * k, y * k]);
  const mid = shrink(img, 960);
  best = climb(mid, up(climb(small, best.points, [1, 0.5]).points, small.scale / mid.scale), [2, 1, 0.5, 0.25]);
  const quality = rate(mid, best.points);
  if (quality.ring < 0.45 || quality.field < 0.4) return null;
  return { points: up(best.points, mid.scale), quality: quality.ring };
}

const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
const LIMIT = 30;

/**
 * Vergleicht zwei Bilder. kind: none | dart | removed | blocked.
 * empty (leeres Board) ist optional und unterscheidet neue von gezogenen Darts.
 */
export function detectChange(ref, cur, H, empty = null) {
  const { width: w, height: h } = ref, A = ref.data, B = cur.data;
  const rim = []; for (let q = 0; q < 360; q += 10) rim.push(project(H, polar(q, 226)));
  const xs = rim.map((p) => p[0]), ys = rim.map((p) => p[1]);
  const [bx0, bx1, by0, by1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const px = Math.sqrt((bx1 - bx0) * (by1 - by0)) / 452; // Pixel pro mm
  const mx = (bx1 - bx0) * 0.2, my = (by1 - by0) * 0.2;
  const x0 = Math.max(0, Math.floor(bx0 - mx)), x1 = Math.min(w, Math.ceil(bx1 + mx));
  const y0 = Math.max(0, Math.floor(by0 - my)), y1 = Math.min(h, Math.ceil(by1 + my));
  const inv = invert(H);

  // Automatische Belichtung ausgleichen.
  const ratios = [[], [], []];
  for (let y = y0; y < y1; y += 7) for (let x = x0; x < x1; x += 7) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) if (A[i + c] > 40 && A[i + c] < 245) ratios[c].push((B[i + c] + 1) / (A[i + c] + 1));
  }
  const gain = ratios.map((r) => (r.length > 20 ? 1 / Math.max(0.3, median(r)) : 1));
  const diffAt = (i) => Math.max(Math.abs(B[i] * gain[0] - A[i]), Math.abs(B[i + 1] * gain[1] - A[i + 1]), Math.abs(B[i + 2] * gain[2] - A[i + 2]));
  const isShadow = (i) => {
    let lo = 9, hi = 0;
    for (let c = 0; c < 3; c++) { const q = (B[i + c] * gain[c] + 4) / (A[i + c] + 4); lo = Math.min(lo, q); hi = Math.max(hi, q); }
    return hi < 0.95 && lo > 0.3 && hi - lo < 0.12;
  };

  const cell = Math.max(3, Math.round(px * 4)), gw = Math.ceil((x1 - x0) / cell), gh = Math.ceil((y1 - y0) / cell);
  const count = new Uint16Array(gw * gh);
  let changed = 0, area = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4;
    area++;
    if (diffAt(i) <= LIMIT) continue;
    changed++;
    if (!isShadow(i)) count[Math.floor((y - y0) / cell) * gw + Math.floor((x - x0) / cell)]++;
  }
  if (changed / area > 0.16) return { kind: 'blocked' };

  // Größter zusammenhängender Fleck, kleine Lücken erlaubt.
  const label = new Int32Array(gw * gh); let top = null, id = 0;
  for (let k = 0; k < count.length; k++) {
    if (label[k] || count[k] < 2) continue;
    const stack = [k]; label[k] = ++id; let mass = 0;
    while (stack.length) {
      const q = stack.pop(), qx = q % gw, qy = (q / gw) | 0; mass += count[q];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = qx + dx, ny = qy + dy, j = ny * gw + nx;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && !label[j] && count[j] >= 2) { label[j] = id; stack.push(j); }
      }
    }
    if (!top || mass > top.mass) top = { id, mass };
  }
  if (!top || top.mass < 70 * px * px) return { kind: 'none' };

  const blob = [], loose = []; let gone = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * w + x) * 4;
    if (diffAt(i) <= LIMIT || isShadow(i)) continue;
    if (label[Math.floor((y - y0) / cell) * gw + Math.floor((x - x0) / cell)] !== top.id) { loose.push([x + 0.5, y + 0.5]); continue; }
    blob.push([x + 0.5, y + 0.5]);
    if (empty) { const E = empty.data; if (Math.max(Math.abs(B[i] - E[i]), Math.abs(B[i + 1] - E[i + 1]), Math.abs(B[i + 2] - E[i + 2])) < LIMIT) gone++; }
  }
  if (empty && gone > blob.length * 0.6) return { kind: 'removed' };

  // Achse des Darts; das Vorzeichen zeigt von der Spitze zum Flight.
  const n = blob.length, cx = blob.reduce((s, p) => s + p[0], 0) / n, cy = blob.reduce((s, p) => s + p[1], 0) / n;
  let a = 0, b = 0, d = 0;
  for (const [x, y] of blob) { a += (x - cx) ** 2; b += (x - cx) * (y - cy); d += (y - cy) ** 2; }
  const angle = Math.atan2(2 * b, a - d) / 2;
  let ux = Math.cos(angle), uy = Math.sin(angle);
  const here = project(inv, [cx, cy]), foot = cameraFoot(H, w, h);
  const out = project(H, [here[0] + (here[0] - foot[0]) * 0.02, here[1] + (here[1] - foot[1]) * 0.02]), base = project(H, here);
  const ox = out[0] - base[0], oy = out[1] - base[1], along = (ox * ux + oy * uy) / (Math.hypot(ox, oy) || 1);
  let lo = Infinity, hi = -Infinity;
  for (const p of blob) { const q = (p[0] - cx) * ux + (p[1] - cy) * uy; lo = Math.min(lo, q); hi = Math.max(hi, q); }
  const spread = (from, to) => { let s = 0; for (const p of blob) { const q = (p[0] - cx) * ux + (p[1] - cy) * uy; if (q >= from && q <= to) s++; } return s; };
  const third = (hi - lo) / 3, wa = spread(lo, lo + third), wb = spread(hi - third, hi);
  const slim = (wb - wa) / (wa + wb + 1); // > 0: dickes Ende liegt bei hi
  const oblique = Math.min(1, Math.hypot(here[0] - foot[0], here[1] - foot[1]) / Math.abs(foot[2]) * 2);
  if (along * oblique + slim < 0) { ux = -ux; uy = -uy; [lo, hi] = [-hi, -lo]; }

  // Gerade durch Spitze und Barrel, damit der Flight das Ergebnis nicht verzieht.
  let ax = cx, ay = cy;
  for (let round = 0; round < 10; round++) {
    const reach = lo + (hi - lo) * 0.62, near = (round < 2 ? 14 : round < 4 ? 8 : 5) * px + 1;
    let s = 0, st = 0, sv = 0, stt = 0, stv = 0;
    for (const [x, y] of blob) {
      const t = (x - ax) * ux + (y - ay) * uy, v = -(x - ax) * uy + (y - ay) * ux;
      if (t > reach || Math.abs(v) > near) continue;
      s++; st += t; sv += v; stt += t * t; stv += t * v;
    }
    const det = s * stt - st * st;
    if (s < 12 || det < 1e-6) break;
    const slope = Math.max(-0.5, Math.min(0.5, (s * stv - st * sv) / det)), off = (sv - slope * st) / s;
    ax -= uy * off; ay += ux * off;
    const len = Math.hypot(1, slope), nx = (ux - uy * slope) / len, ny = (uy + ux * slope) / len;
    ux = nx; uy = ny;
    lo = Infinity; hi = -Infinity;
    for (const [x, y] of blob) {
      const t = (x - ax) * ux + (y - ay) * uy, v = -(x - ax) * uy + (y - ay) * ux;
      hi = Math.max(hi, t);
      if (Math.abs(v) <= 4 * px + 1) lo = Math.min(lo, t);
    }
    // Vor Drähten oder gleichfarbigem Grund reißt der Dart ab: Bruchstücke auf der Geraden gehören dazu.
    if (round >= 3) {
      const near = loose.map((p, i) => [i, (p[0] - ax) * ux + (p[1] - ay) * uy, Math.abs(-(p[0] - ax) * uy + (p[1] - ay) * ux)])
        .filter(([, t, v]) => v <= 2.5 * px + 1 && t < lo && t > lo - 24 * px);
      if (near.length >= 3) {
        lo = Math.min(...near.map((q) => q[1]));
        for (const [i] of near.reverse()) blob.push(...loose.splice(i, 1));
      }
    }
  }
  // Die dünne Spitze ist kontrastarm: mit halber Schwelle weiter an der Geraden entlang.
  let tip = lo, gap = 0;
  for (let t = lo; gap <= 3 * px + 1 && t > lo - 30 * px; t -= 0.5) {
    let hit = false;
    for (const v of [-1, 0, 1]) {
      const x = Math.floor(ax + ux * t - uy * v), y = Math.floor(ay + uy * t + ux * v);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      if (diffAt(i) > LIMIT * 0.6 && !isShadow(i)) hit = true;
    }
    if (hit) { tip = t; gap = 0; } else gap += 0.5;
  }
  const image = [ax + ux * tip, ay + uy * tip], [x, y] = project(inv, image);
  if (Math.hypot(x, y) > 240 || (hi - lo) < 12 * px) return { kind: 'none' };
  return { kind: 'dart', x, y, image, ...segmentAt(x, y) };
}

const thumb = (img) => {
  const s = shrink(img, 160), out = new Float32Array(s.width * s.height);
  for (let i = 0; i < out.length; i++) out[i] = s.data[i * 4] + s.data[i * 4 + 1] + s.data[i * 4 + 2];
  return out;
};

/** Verfolgt eine Aufnahme. feed(bild) liefert ready, dart, empty oder lost. */
export class Tracker {
  constructor(H) { this.H = H; this.reset(); }
  reset() { this.empty = null; this.last = null; this.prev = this.checked = null; this.still = 0; this.darts = 0; this.blocked = 0; this.waiting = false; this.moving = false; }
  /** Bis zum Ziehen der Darts nichts mehr zählen, etwa nach einem Bust. */
  waitForEmpty() { this.waiting = true; }

  feed(img) {
    const now = thumb(img), before = this.prev;
    this.prev = now;
    if (!before || before.length !== now.length) return [];
    const differs = (other) => { let c = 0; for (let i = 0; i < now.length; i++) if (Math.abs(now[i] - other[i]) > 36) c++; return c; };
    this.moving = differs(before) > 5;
    if (this.moving) { this.still = 0; return []; }
    this.still++;
    // Genau hinsehen, sobald sich etwas getan hat; sonst nur ab und zu, um langsamem Lichtwechsel zu folgen.
    if (this.still !== 1 && this.still % 8 && !(this.checked && differs(this.checked) > 2 && this.still < 8)) return [];
    this.checked = now;
    if (!this.empty) { this.empty = this.last = img; return [{ type: 'ready' }]; }

    const events = [];
    if (this.darts || this.waiting) {
      if (detectChange(this.empty, img, this.H).kind === 'none') {
        events.push({ type: 'empty', darts: this.darts });
        this.last = this.empty = img; this.darts = 0; this.waiting = false; this.blocked = 0;
        return events;
      }
    }
    const got = detectChange(this.last, img, this.H, this.empty);
    if (got.kind === 'blocked') {
      if (++this.blocked === 5) events.push({ type: 'lost' });
      return events;
    }
    this.blocked = 0;
    if (got.kind === 'none') { if (!this.darts && !this.waiting) this.empty = this.last = img; return events; }
    this.last = img;
    if (got.kind === 'dart' && !this.waiting && this.darts < 3) { this.darts++; events.push({ type: 'dart', ...got }); }
    return events;
  }
}
