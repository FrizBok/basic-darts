import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentAt, homography, project, ANCHORS, findBoard, detectChange, Tracker, viewAngle } from '../public/vision.js';
import { camera, render, person, random } from './scene.js';

const pol = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, -Math.cos(deg * Math.PI / 180) * r];
const truth = (cam) => ANCHORS.map(([x, y]) => cam.project([x, y, 0]).slice(0, 2));
const calib = (cam) => homography(ANCHORS, truth(cam));

test('Feld aus Position in Millimetern', () => {
  const at = (deg, r) => { const { n, m } = segmentAt(...pol(deg, r)); return [n, m]; };
  assert.deepEqual(at(0, 103), [20, 3]); assert.deepEqual(at(0, 166), [20, 2]); assert.deepEqual(at(0, 130), [20, 1]);
  assert.deepEqual(at(90, 50), [6, 1]); assert.deepEqual(at(180, 103), [3, 3]); assert.deepEqual(at(270, 50), [11, 1]);
  assert.deepEqual(at(350, 50), [5, 1]); assert.deepEqual(at(10, 50), [1, 1]);
  assert.deepEqual(at(0, 3), [25, 2]); assert.deepEqual(at(0, 12), [25, 1]); assert.deepEqual(at(0, 180), [0, 0]);
});

test('Homographie bildet hin und zurück ab', () => {
  const cam = camera(), H = calib(cam), p = project(H, [55, -70]), q = cam.project([55, -70, 0]);
  assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6);
});

const VIEWS = {
  'schräg von links unten': { at: [-500, 500, -1200] },
  'schräg von rechts': { at: [800, 100, -1100], f: 1050 },
  'von oben, leicht verdreht': { at: [100, -700, -1000], roll: 0.08 },
  'Hochformat, nicht mittig': { at: [-400, 500, -1300], w: 720, h: 1280, look: [60, 90, 0] },
};
for (const [name, view] of Object.entries(VIEWS)) test(`Board wird automatisch gefunden: ${name}`, () => {
  const cam = camera(view), found = findBoard(render(cam));
  assert.ok(found, 'gefunden');
  const err = Math.max(...truth(cam).map((p, i) => Math.hypot(p[0] - found.points[i][0], p[1] - found.points[i][1])));
  assert.ok(err < 4, `Abweichung ${err.toFixed(1)} px`);
});

test('Ohne Board wird nichts gefunden', () => {
  assert.equal(findBoard(render(camera({ look: [3000, 0, 0] }))), null);
});

test('Kamerawinkel erkennt zu frontale Aufstellung', () => {
  const a = camera({ at: [0, 60, -1300] }), b = camera({ at: [-700, 500, -1100] });
  assert.ok(viewAngle(calib(a), a.w, a.h) < 8);
  assert.ok(viewAngle(calib(b), b.w, b.h) > 30);
});

test('Trefferlage: mindestens 90 % der Felder stimmen, mittlerer Fehler unter 3 mm', () => {
  const rnd = random(7);
  let good = 0, total = 0, sum = 0; const wrong = [];
  for (const view of Object.values(VIEWS)) {
    const cam = camera(view), H = calib(cam), empty = render(cam, [], { seed: 5 });
    for (let i = 0; i < 12; i++) {
      const [x, y] = pol(rnd() * 360, 10 + rnd() * 155);
      const lean = [(rnd() - 0.5) * 0.25, -0.12 + (rnd() - 0.5) * 0.25];
      const flight = [[225, 120, 30], [20, 20, 22], [235, 235, 235], [30, 90, 200]][i % 4];
      const r = detectChange(empty, render(cam, [{ x, y, lean, flight }], { seed: 9 + i, light: 0.96 }), H);
      total++;
      const want = segmentAt(x, y);
      if (r.kind !== 'dart') { wrong.push(['nicht erkannt', x, y]); continue; }
      const e = Math.hypot(r.x - x, r.y - y); sum += e;
      if (r.n === want.n && r.m === want.m) good++; else wrong.push([Math.round(x), Math.round(y), `${want.m}x${want.n}`, `${r.m}x${r.n}`, e.toFixed(1)]);
    }
  }
  console.log(`# Trefferquote ${good}/${total}, mittlerer Fehler ${(sum / total).toFixed(1)} mm`);
  assert.ok(good / total >= 0.9 && sum / total < 3, JSON.stringify(wrong));
});

test('Rauschen und Lichtwechsel sind kein Dart, eine Person ist kein Dart', () => {
  const cam = camera(), H = calib(cam), empty = render(cam, [], { seed: 1 });
  assert.equal(detectChange(empty, render(cam, [], { seed: 2, light: 0.85 }), H).kind, 'none');
  assert.equal(detectChange(empty, render(cam, [], { seed: 2, extra: person() }), H).kind, 'blocked');
});

test('Ablauf: drei Darts nacheinander, Ziehen, leeres Board', () => {
  const cam = camera(), tr = new Tracker(calib(cam));
  const darts = [{ x: 0, y: -103 }, { x: 14, y: -125 }, { x: -100, y: 30 }];
  const events = []; let seed = 1;
  const show = (list, frames = 4, opt = {}) => { for (let i = 0; i < frames; i++) events.push(...tr.feed(render(cam, list, { seed: seed++, ...opt }))); };
  show([]);
  for (let i = 1; i <= 3; i++) show(darts.slice(0, i));
  assert.deepEqual(events.map((e) => e.type === 'dart' ? `${e.m}x${e.n}` : e.type), ['ready', '3x20', '1x20', '3x8']);
  events.length = 0;
  show(darts, 2, { extra: person() }); show(darts.slice(0, 1), 2, { extra: person(0.4, 0.8) });
  show(darts.slice(0, 1)); show([]);
  assert.deepEqual(events.map((e) => e.type), ['empty']);
});
