import test from 'node:test';
import assert from 'node:assert/strict';
import { countdown, valueAt } from '../public/countdown.js';
import { applyDart, createMatch, derive, undo } from '../src/engine.js';

const view = (m) => { const { log, ...s } = derive(m); return { id: '1', ...s, throws: m.darts.length, last: log.at(-1) ?? null }; };
const steps = (m, darts) => darts.map(([n, f]) => { const old = view(m); applyDart(m, { n, m: f }); return countdown(view(m), old); });
const T20 = [20, 3], X = [0, 0], x01 = (config, players = ['a', 'b']) => createMatch({ type: 'x01', players, config });

test('Heruntergezählt wird erst nach dem dritten Dart, vom alten auf den neuen Rest', () => {
  assert.deepEqual(steps(x01({ start: 301 }), [T20, T20, [11, 1]]), [null, null, { player: 0, from: 301, to: 170 }]);
  assert.deepEqual(steps(x01({ start: 301 }, ['a']), [T20, T20, [11, 1]]).at(-1), { player: 0, from: 301, to: 170 });
});
test('Kein Zählen ohne Punkte, beim Überwerfen, beim Leggewinn, beim Zurück, im Training und beim Cricket', () => {
  assert.equal(steps(x01({ start: 301 }), [X, X, X]).at(-1), null);
  assert.equal(steps(x01({ start: 101 }), [T20, T20]).at(-1), null);
  assert.equal(steps(x01({ start: 101, legs: 2 }), [[17, 3], [25, 2]]).at(-1), null);
  const m = x01({ start: 301 }); steps(m, [T20, T20, T20]);
  const old = view(m); undo(m); assert.equal(countdown(view(m), old), null);
  assert.equal(steps(createMatch({ type: 'cricket', players: ['a', 'b'] }), [T20, T20, T20]).at(-1), null);
  const t = createMatch({ type: 'checkout', players: ['a'], config: { level: 'leicht', rounds: 5 } }); t.config.targets = [60, 40, 60, 40, 60];
  assert.equal(steps(t, [[1, 1], [1, 1], [1, 1]]).at(-1), null);
  assert.equal(countdown(view(m), null), null);
});
test('Die Zahl läuft nur abwärts und endet genau auf dem Rest', () => {
  let before = 301;
  for (let p = 0; p <= 1; p += 0.01) { const v = valueAt(301, 170, p); assert.ok(v <= before && v >= 170); before = v; }
  assert.equal(valueAt(301, 170, 0), 301); assert.equal(valueAt(301, 170, 1), 170);
});
