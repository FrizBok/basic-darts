import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyDart, goOn } from '../src/engine.js';
import { duels, playerStats } from '../src/stats.js';

const X = { n: 0, m: 0 }, B = { n: 25, m: 2 };
const mk = (type, config, darts, players = ['a', 'b']) => {
  const m = createMatch({ type, players, config });
  darts.forEach((d) => applyDart(m, d));
  return m;
};

test('x01-Werte: Average, First 9, Checkout, Bestes Leg, Doppelquote', () => {
  const m = mk('x01', { start: 101 }, [{ n: 17, m: 3 }, X, X, X, X, X, X, B]);
  const s = playerStats('a', [m]);
  assert.equal(s.matches, 1); assert.equal(s.wins, 1);
  assert.equal(s.x01.darts, 5);
  assert.equal(s.x01.average, 60.6);
  assert.equal(s.x01.bestLeg, 5);
  assert.equal(s.x01.highestCheckout, 50);
  assert.equal(s.x01.checkoutAttempts, 4); // zweimal Rest 50, dann Fehlwurf und Treffer
  assert.equal(s.x01.checkoutRate, 25);
  assert.equal(playerStats('b', [m]).wins, 0);
});

test('Überworfene Aufnahmen zählen null Punkte, aber drei Darts zählen real', () => {
  const m = mk('x01', { start: 101 }, [{ n: 20, m: 3 }, { n: 20, m: 3 }]);
  const s = playerStats('a', [m]);
  assert.equal(s.x01.darts, 2);
  assert.equal(s.x01.average, 0);
});

test('180er und Bereiche', () => {
  const T = { n: 20, m: 3 };
  const s = playerStats('a', [mk('x01', { start: 501 }, [T, T, T, X, X, X, T, T, { n: 20, m: 1 }])]);
  assert.equal(s.x01.s180, 1); assert.equal(s.x01.s140, 1); assert.equal(s.x01.s100, 0);
  assert.equal(s.matches, 1); assert.equal(s.wins, 0); assert.equal(s.decided, 0);
  assert.equal(s.hits['20'].t, 5); assert.equal(s.hits['20'].s, 1);
});

test('Cricket: Treffer pro Runde zählen nur nützliche Treffer', () => {
  const s = playerStats('a', [mk('cricket', {}, [{ n: 20, m: 3 }, { n: 5, m: 3 }, { n: 19, m: 2 }])]);
  assert.equal(s.cricket.mpr, 5);
});

test('Spieler ohne Spiele hat leere Werte statt NaN', () => {
  const s = playerStats('z', []);
  assert.equal(s.x01.average, null); assert.equal(s.cricket.mpr, null); assert.equal(s.winRate, null);
});

test('Weiterspielen: Platz 2 ist kein Sieg und kein gewonnenes Leg, der Sieg zählt auch ohne Ende', () => {
  const m = mk('x01', { start: 101 }, [{ n: 17, m: 3 }, B], ['a', 'b', 'c']);
  goOn(m);
  assert.equal(playerStats('a', [m]).wins, 1);
  assert.equal(playerStats('b', [m]).decided, 1);
  [{ n: 17, m: 3 }, B].forEach((d) => applyDart(m, d));
  const s = playerStats('b', [m]);
  assert.equal(s.wins, 0); assert.equal(s.x01.legsWon, 0); assert.equal(s.x01.bestLeg, null);
  assert.equal(s.x01.highestCheckout, 101); assert.equal(s.x01.checkoutRate, 100);
});

test('Training zählt nur in der Trainingsstatistik', () => {
  const m = createMatch({ type: 'checkout', players: ['a', 'b'], config: { level: 'leicht', rounds: 5 } });
  m.config.targets = [40, 40, 40, 40, 40];
  [{ n: 20, m: 2 }, X, X, X].forEach((d) => applyDart(m, d));
  const s = playerStats('a', [m]);
  assert.deepEqual(s.training, { tries: 1, hits: 1, rate: 100, highest: 40 });
  assert.equal(s.matches, 0); assert.equal(s.x01.highestCheckout, null);
  assert.deepEqual(playerStats('b', [m]).training, { tries: 1, hits: 0, rate: 0, highest: null });
  assert.equal(playerStats('z', []).training.rate, null);
});

test('Direkter Vergleich zählt, wer vor wem fertig war', () => {
  const win = [{ n: 17, m: 3 }, B];
  const two = mk('x01', { start: 101 }, win);
  const three = mk('x01', { start: 101 }, win, ['c', 'b', 'a']);
  goOn(three); win.forEach((d) => applyDart(three, d));
  const open = mk('x01', { start: 101 }, [X]);
  assert.deepEqual(duels([two, three, open]), { 'a b': [1, 1], 'a c': [0, 1], 'b c': [0, 1] });
});
