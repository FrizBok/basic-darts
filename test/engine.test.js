import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyDart, undo, next, fix, goOn, derive, checkout } from '../src/engine.js';

const D = (n) => ({ n, m: 2 }), T = (n) => ({ n, m: 3 }), S = (n) => ({ n, m: 1 }), X = { n: 0, m: 0 };
const x01 = (config = {}, players = ['a', 'b']) => createMatch({ type: 'x01', players, config });
const cricket = (config = {}, players = ['a', 'b']) => createMatch({ type: 'cricket', players, config });
const play = (m, ...darts) => { darts.forEach((d) => applyDart(m, d)); return derive(m); };

test('x01 zieht Punkte ab und wechselt nach drei Darts', () => {
  const s = play(x01(), T(20), T(20), T(20));
  assert.equal(s.players[0].remaining, 321);
  assert.equal(s.current, 1);
  assert.equal(s.players[0].lastVisit.score, 180);
});

test('Überwerfen setzt den Rest auf den Stand vor der Aufnahme zurück', () => {
  const s = play(x01({ start: 101 }), S(20), S(20), S(20), X, X, X, T(20));
  assert.equal(s.players[0].remaining, 41);
  assert.equal(s.players[0].lastVisit.bust, true);
  assert.equal(s.current, 1);
});

test('Double out: Rest 1 und Null ohne Doppel sind überworfen', () => {
  let s = play(x01({ start: 101 }), T(20), S(20), S(20));
  assert.equal(s.players[0].remaining, 101, 'Rest 1');
  s = play(x01({ start: 101 }), T(20), S(20), S(1), X, X, X, S(20));
  assert.equal(s.players[0].remaining, 20, 'Null ohne Doppel');
});

test('Checkout auf Doppel gewinnt das Match, Bull zählt als Doppel', () => {
  const s = play(x01({ start: 101 }), S(1), X, S(10), X, X, X, S(20), S(20), { n: 25, m: 2 });
  assert.equal(s.finished, true);
  assert.equal(s.winner, 0);
});

test('Single out erlaubt Ende auf einem Single, Master out auf Triple', () => {
  assert.equal(play(x01({ start: 101, out: 'single' }), T(20), S(20), S(20)).players[0].remaining, 1);
  assert.equal(play(x01({ start: 101, out: 'single' }), T(20), S(20), S(20), X, X, X, S(1)).winner, 0);
  assert.equal(play(x01({ start: 101, out: 'master' }), T(20), S(11), T(10)).winner, 0);
});

test('Double in: erst ein Doppel eröffnet', () => {
  const s = play(x01({ start: 101, in: 'double' }), S(20), D(20), S(5));
  assert.equal(s.players[0].remaining, 56);
});

test('Legs: Anwurf wechselt und der Rest beginnt neu', () => {
  const m = x01({ start: 101, legs: 2 });
  let s = play(m, T(17), { n: 25, m: 2 });
  assert.equal(s.finished, false);
  assert.equal(s.players[0].legs, 1);
  assert.equal(s.current, 1);
  assert.equal(s.players[0].remaining, 101);
  s = play(m, X, X, X, T(17), { n: 25, m: 2 });
  assert.equal(s.winner, 0);
});

test('Nach Spielende werden keine Darts mehr angenommen', () => {
  const m = x01({ start: 101 });
  play(m, T(17), { n: 25, m: 2 });
  assert.throws(() => applyDart(m, S(1)), /beendet/);
});

test('Ungültige Würfe werden abgelehnt', () => {
  const m = x01();
  for (const d of [{ n: 21, m: 1 }, { n: 25, m: 3 }, { n: 20, m: 0 }, { n: 0, m: 1 }, { n: '20', m: 1 }, null]) {
    assert.throws(() => applyDart(m, d), /Ungültig/);
  }
});

test('Weiter füllt die Aufnahme mit Fehlwürfen, Zurück entfernt sie gemeinsam', () => {
  const m = x01();
  applyDart(m, S(20)); next(m);
  assert.equal(derive(m).current, 1);
  assert.equal(derive(m).players[0].darts, 3);
  undo(m);
  const s = derive(m);
  assert.equal(s.current, 0);
  assert.equal(s.visit.length, 1);
});

test('Zurück holt auch einen Matchgewinn zurück', () => {
  const m = x01({ start: 101 });
  play(m, T(17), { n: 25, m: 2 });
  undo(m);
  assert.equal(derive(m).finished, false);
  assert.equal(derive(m).players[0].remaining, 50);
});

test('Korrigieren ersetzt den letzten Dart', () => {
  const m = x01();
  play(m, S(20)); fix(m, T(20));
  assert.equal(derive(m).players[0].remaining, 441);
});

test('Checkout-Vorschläge', () => {
  const v = (r, d, o) => checkout(r, d, o)?.map((x) => 'SDT'[x.m - 1] + x.n).join(' ');
  assert.equal(v(170, 3, 'double'), 'T20 T20 D25');
  assert.equal(v(40, 3, 'double'), 'D20');
  assert.equal(v(169, 3, 'double'), undefined);
  assert.equal(v(100, 1, 'double'), undefined);
  assert.equal(v(20, 1, 'single'), 'S20');
  assert.equal(v(100, 2, 'double'), 'T20 D20');
});

test('Jeder Spieler sieht seinen Checkout: am Zug mit den restlichen Darts, sonst mit drei', () => {
  const way = (p) => p.checkout?.map((d) => 'SDT'[d.m - 1] + d.n).join(' ') ?? null;
  const m = x01({ start: 301 });
  let s = play(m, T(20), T(20), T(20), T(20), T(20), S(11));
  assert.deepEqual(s.players.map((p) => p.checkout.reduce((sum, d) => sum + d.n * d.m, 0)), [121, 170]);
  assert.equal(way(s.players[1]), 'T20 T20 D25');
  s = play(m, S(1));
  assert.equal(s.players[0].remaining, 120);
  assert.equal(s.players[0].checkout, null, '120 geht nicht mit zwei Darts');
  assert.equal(way({ checkout: s.players[0].later }), 'T20 S20 D20', 'der Weg für später bleibt sichtbar');
  s = play(m, T(20));
  assert.equal(way(s.players[0]), null, '60 geht nicht mit einem Dart');
  assert.equal(way({ checkout: s.players[0].later }), 'S20 D20');
  assert.equal(s.players[1].later, null, 'wer wartet, hat seinen Weg schon');
  assert.equal(play(x01({ start: 501 })).players[0].later, null, 'ohne Weg auch später keiner');
  assert.equal(play(x01({ start: 101, in: 'double' })).players[0].checkout, null, 'erst eröffnen');
  assert.equal(play(cricket()).players[0].checkout, null);
});

test('Cricket: Treffer schließen, Überschuss punktet solange der Gegner offen ist', () => {
  const m = cricket();
  let s = play(m, T(20), S(20), S(5));
  assert.equal(s.players[0].marks[20], 3);
  assert.equal(s.players[0].points, 20);
  s = play(m, T(20), X, X, T(20));
  assert.equal(s.players[0].points, 20);
});

test('Cricket: Sieg nur mit allen Feldern zu und mindestens gleich vielen Punkten', () => {
  const m = cricket();
  play(m, T(20), T(20), X, X, X, X); // a: 60
  const B = { n: 25, m: 2 };
  let s = play(m, X, X, X, T(20), T(19), T(18), X, X, X, T(17), T(16), T(15), X, X, X, B, B);
  assert.equal(s.finished, false, 'b liegt nach Punkten zurück');
  s = play(m, B);
  assert.equal(s.players[1].points, 75);
  assert.equal(s.winner, 1);
});

test('Cut-throat: Punkte gehen an offene Gegner', () => {
  const s = play(cricket({ mode: 'cutthroat' }, ['a', 'b', 'c']), T(20), S(20), X);
  assert.deepEqual(s.players.map((p) => p.points), [0, 20, 20]);
});

test('Einstellungen werden geprüft', () => {
  assert.throws(() => x01({ start: 100 }));
  assert.throws(() => x01({ legs: 0 }));
  assert.throws(() => x01({}, []));
  assert.throws(() => x01({}, ['a', 'a']));
  assert.throws(() => createMatch({ type: 'golf', players: ['a'] }));
});

test('Jeder Rest bis 170 hat einen gültigen Checkout, außer den sieben unmöglichen', () => {
  const none = [];
  for (let rest = 2; rest <= 170; rest++) {
    const way = checkout(rest, 3, 'double');
    if (!way) { none.push(rest); continue; }
    assert.equal(way.reduce((sum, d) => sum + d.n * d.m, 0), rest);
    assert.equal(way.at(-1).m, 2, `Rest ${rest} endet auf Doppel`);
  }
  assert.deepEqual(none, [159, 162, 163, 165, 166, 168, 169]);
});

const B50 = { n: 25, m: 2 };
const win101 = [T(17), B50];

test('Weiterspielen: nach dem Sieger spielen die übrigen um Platz 2, der Sieger wird übersprungen', () => {
  const m = x01({ start: 101 }, ['a', 'b', 'c']);
  let s = play(m, ...win101);
  assert.equal(s.finished, true); assert.equal(s.canGoOn, true); assert.deepEqual(s.places, [0]);
  goOn(m);
  s = derive(m);
  assert.equal(s.finished, false); assert.equal(s.winner, 0); assert.equal(s.current, 1);
  s = play(m, X, X, X, S(1), X, X);
  assert.equal(s.current, 1, 'a ist fertig und wird übersprungen');
  s = play(m, ...win101);
  assert.equal(s.finished, true); assert.equal(s.winner, 0); assert.deepEqual(s.places, [0, 1]);
  assert.equal(s.players[2].remaining, 100);
  goOn(m);
  s = play(m, S(20), D(20), D(20));
  assert.deepEqual(s.places, [0, 1, 2]); assert.equal(s.canGoOn, false);
  assert.throws(() => goOn(m), /niemand/);
});

test('Weiterspielen geht nur nach einem Sieg, auch zu zweit, aber nicht allein', () => {
  const two = x01({ start: 101 });
  assert.throws(() => goOn(two), /läuft/);
  assert.equal(play(two, ...win101).canGoOn, true);
  assert.equal(play(x01({ start: 101 }, ['a']), ...win101).canGoOn, false);
});

test('Zurück nach dem Weiterspielen führt zur Auswahl, Korrigieren ändert den Siegwurf', () => {
  const m = x01({ start: 101 }, ['a', 'b', 'c']);
  play(m, ...win101); goOn(m); undo(m);
  assert.equal(derive(m).finished, true); assert.equal(m.darts.length, 2);
  goOn(m); fix(m, S(10));
  const s = derive(m);
  assert.equal(s.winner, null); assert.equal(s.players[0].remaining, 40);
});

test('Weiterspielen mit Legs: neues Leg unter den übrigen, gewonnene Legs bleiben', () => {
  const m = x01({ start: 101, legs: 2 }, ['a', 'b', 'c']);
  play(m, ...win101, ...win101); // Leg 1 a, Leg 2 b
  let s = play(m, X, X, X, ...win101); // Leg 3 beginnt c, dann a
  assert.equal(s.winner, 0); assert.equal(s.canGoOn, true);
  goOn(m); s = derive(m);
  assert.deepEqual(s.players.map((p) => p.legs), [2, 1, 0]);
  assert.equal(s.players[2].remaining, 101); assert.notEqual(s.current, 0);
  while (derive(m).current !== 1) next(m);
  s = play(m, ...win101);
  assert.deepEqual(s.places, [0, 1]);
  assert.equal(s.canGoOn, false, 'allein weitere Legs zu spielen ergibt keinen Sinn');
});

test('Cricket weiterspielen: nur die übrigen zählen, wer schon alles zu hat, bekommt sofort seinen Platz', () => {
  const all = [T(20), T(19), T(18), T(17), T(16), T(15), B50, S(25)];
  const m = cricket({}, ['a', 'b', 'c']);
  play(m, T(20), T(20), T(19), T(20), T(19), T(18), X, X, X); // a 60 Punkte
  play(m, T(18), T(17), T(16), T(17), T(16), T(15), X, X, X);
  play(m, X, X, X, B50, S(25), X, X, X, X); // b alles zu, aber hinten
  let s = play(m, T(15), B50, S(25));
  assert.deepEqual(s.places, [0, 1]); assert.equal(s.canGoOn, true);
  goOn(m); s = derive(m);
  assert.equal(s.current, 2);
  s = play(m, ...all);
  assert.deepEqual(s.places, [0, 1, 2]);
  assert.equal(s.players[2].points, 0, 'alle anderen haben zu');
});

const training = (targets, players = ['a']) => {
  const m = createMatch({ type: 'checkout', players, config: { level: 'leicht', rounds: 5 } });
  targets.forEach((t, i) => { m.config.targets[i] = t; });
  return m;
};

test('Training: Vorgaben passen zur Stufe und sind immer mit drei Darts zu schaffen', () => {
  for (const [level, lo, hi] of [['leicht', 2, 60], ['mittel', 61, 100], ['schwer', 101, 170]]) {
    const m = createMatch({ type: 'checkout', players: ['a'], config: { level, rounds: 20 } });
    assert.equal(m.config.targets.length, 20);
    for (const t of m.config.targets) { assert.ok(t >= lo && t <= hi, `${level}: ${t}`); assert.ok(checkout(t, 3, 'double')); }
  }
  assert.throws(() => createMatch({ type: 'checkout', players: ['a'], config: { level: 'profi' } }));
});

test('Training: Doppel trifft, Überwerfen und drei Darts daneben beenden die Runde', () => {
  const m = training([40, 32, 50, 20, 10]);
  let s = play(m, S(20));
  assert.equal(s.players[0].remaining, 20);
  s = play(m, D(10));
  assert.equal(s.players[0].hits, 1); assert.equal(s.leg, 2); assert.equal(s.players[0].remaining, 32);
  s = play(m, S(20), S(20));
  assert.equal(s.last ?? s.log.at(-1).bust, true); assert.equal(s.players[0].remaining, 50);
  next(m); s = derive(m);
  assert.equal(s.leg, 4);
  s = play(m, S(20)); assert.equal(s.leg, 5, 'Null ohne Doppel zählt nicht');
  s = play(m, D(5));
  assert.equal(s.finished, true); assert.equal(s.players[0].hits, 2); assert.equal(s.canGoOn, false);
  undo(m); assert.equal(derive(m).finished, false);
});

test('Training zu mehreren: gleiche Vorgabe je Runde, meiste Treffer gewinnen, sonst weniger Darts', () => {
  const m = training([40, 40, 40, 40, 40], ['a', 'b']);
  play(m, X, D(20));
  assert.equal(derive(m).players[1].remaining, 40);
  play(m, D(20));
  while (!derive(m).finished) next(m);
  const s = derive(m);
  assert.deepEqual(s.players.map((p) => p.hits), [1, 1]);
  assert.equal(s.winner, 1); assert.deepEqual(s.places, [1, 0]);
  const tie = training([40, 40, 40, 40, 40], ['a', 'b']);
  while (!derive(tie).finished) next(tie);
  assert.equal(derive(tie).winner, null);
});

const route = (rest, darts, out = 'double') => checkout(rest, darts, out)?.map((d) => (d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', 'D', 'T'][d.m - 1] + d.n)).join(' ');
test('Double out folgt den gängigen Profi-Wegen', () => {
  for (const [rest, want] of Object.entries({ 167: 'T20 T19 Bull', 150: 'T20 T18 D18', 140: 'T20 T20 D10', 130: 'T20 T20 D5', 121: 'T20 T11 D14', 110: 'T20 T10 D10',
    101: 'T20 9 D16', 99: 'T19 10 D16', 90: 'T20 D15', 82: 'Bull D16', 80: 'T20 D10', 70: 'T18 D8', 61: 'T15 D8', 50: '10 D20', 48: '16 D16', 40: 'D20', 32: 'D16' })) assert.equal(route(Number(rest), 3), want, rest);
});
test('Mit zwei Darts oder einem bleibt jeder mögliche Checkout erhalten', () => {
  assert.equal(route(110, 2), 'T20 Bull'); assert.equal(route(101, 2), 'T17 Bull'); assert.equal(route(90, 2), 'T20 D15');
  assert.equal(route(50, 2), '10 D20'); assert.equal(route(50, 1), 'Bull'); assert.equal(route(99, 2), undefined);
  for (let rest = 2; rest <= 110; rest++) for (const darts of [1, 2]) {
    const way = checkout(rest, darts, 'double');
    if (!way) continue;
    assert.ok(way.length <= darts && way.at(-1).m === 2); assert.equal(way.reduce((sum, d) => sum + d.n * d.m, 0), rest);
  }
});
test('Wer den Vorschlag trifft, behält den angezeigten Weg', () => {
  const m = x01({ start: 121 - 20 }), t = createMatch({ type: 'checkout', players: ['a'], config: { level: 'schwer', rounds: 5 } });
  t.config.targets = [121, 121, 121, 121, 121];
  const now = (s) => s.players[0].checkout.map((d) => 'SDT'[d.m - 1] + d.n).join(' ');
  assert.equal(now(play(m, T(20))), 'S9 D16');
  assert.equal(now(play(t, T(20))), 'T11 D14');
});
test('Die angezeigte Punktzahl ändert sich erst am Ende der Aufnahme, der Checkout sofort', () => {
  const m = x01({ start: 301 }), shown = (s) => s.players.map((p) => p.standing);
  assert.deepEqual(shown(play(m, T(20), T(20))), [301, 301]);
  assert.deepEqual(shown(play(m, S(11))), [170, 301]);
  play(m, X, X, X);
  let s = play(m, T(20));
  assert.deepEqual(shown(s), [170, 301]); assert.equal(s.players[0].remaining, 110);
  assert.equal(s.players[0].checkout.map((d) => 'SDT'[d.m - 1] + d.n).join(' '), 'T20 D25');
  undo(m); assert.deepEqual(shown(derive(m)), [170, 301]);
  s = play(m, T(20), T(20), { n: 25, m: 2 });
  assert.deepEqual(shown(s), [0, 301], 'Sieg');
  const bust = play(x01({ start: 101 }), T(20), T(20));
  assert.deepEqual(shown(bust), [101, 101]);
  const t = training([40, 32, 40, 40, 40]);
  assert.deepEqual(shown(play(t, S(20))), [40]); assert.deepEqual(shown(play(t, D(10))), [32]);
});
