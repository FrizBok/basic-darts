import test from 'node:test';
import assert from 'node:assert/strict';
import { phrase } from '../public/voice.js';
import { applyDart, createMatch, derive, goOn, undo } from '../src/engine.js';

const NAMES = { a: 'Anna', b: 'Ben', c: 'Cem' };
const view = (m) => { const { log, ...s } = derive(m); return { id: '1', ...s, throws: m.darts.length, last: log.at(-1) ?? null, players: s.players.map((p) => ({ ...p, name: NAMES[p.id] })) }; };
/** Alles, was bei diesen Würfen gesprochen wird */
const said = (m, darts, mode) => darts.map(([n, f]) => { const old = view(m); applyDart(m, { n, m: f }); return phrase(view(m), old, mode); }).filter(Boolean);
const T20 = [20, 3], X = [0, 0], WIN = [[17, 3], [25, 2]];
const x01 = (config, players = ['a', 'b']) => createMatch({ type: 'x01', players, config });

test('Ansage erst am Ende der Aufnahme, nur wenn eingeschaltet', () => {
  assert.deepEqual(said(x01({}), [T20, T20, T20], 'punkte'), ['180']);
  assert.deepEqual(said(x01({}), [T20, T20, T20], 'aus'), []);
});
test('Überworfen, Rest des Nächsten, Leg und Sieg', () => {
  assert.deepEqual(said(x01({ start: 101 }), [T20, T20], 'punkte'), ['Überworfen']);
  assert.deepEqual(said(x01({ start: 101 }), [X, X, X], 'rest'), ['0. Ben braucht 101']);
  assert.deepEqual(said(x01({ start: 501 }), [X, X, X], 'rest'), ['0'], 'ohne möglichen Checkout kein Rest');
  assert.deepEqual(said(x01({ start: 101, legs: 2 }), WIN, 'punkte'), ['Leg für Anna']);
  assert.deepEqual(said(x01({ start: 101 }), WIN, 'rest'), ['Anna gewinnt']);
});
test('Weitere Plätze werden angesagt, Zurück und Weiterspielen bleiben still', () => {
  const m = x01({ start: 101 }, ['a', 'b', 'c']);
  said(m, WIN, 'punkte');
  let old = view(m); goOn(m); assert.equal(phrase(view(m), old, 'rest'), null);
  assert.deepEqual(said(m, WIN, 'punkte'), ['Ben, Platz 2']);
  old = view(m); undo(m); assert.equal(phrase(view(m), old, 'rest'), null);
});
test('Cricket und Training', () => {
  const c = createMatch({ type: 'cricket', players: ['a', 'b'] });
  assert.deepEqual(said(c, [T20, X, X, X, X, X, T20, X, X], 'rest'), ['3 Treffer', 'Kein Treffer', '60 Punkte']);
  const t = createMatch({ type: 'checkout', players: ['a'], config: { level: 'leicht', rounds: 5 } });
  t.config.targets = [40, 32, 40, 40, 40];
  assert.deepEqual(said(t, [[20, 2], X, X, X], 'rest'), ['Geschafft. Rest 32', 'Nicht geschafft. Rest 40']);
});
