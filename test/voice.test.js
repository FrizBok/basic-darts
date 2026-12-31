import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED, phrase, upcoming } from '../public/voice.js';
import { applyDart, createMatch, derive, goOn, undo } from '../src/engine.js';

const NAMES = { a: 'Anna', b: 'Ben', c: 'Cem' };
const view = (m) => { const { log, ...s } = derive(m); return { id: '1', ...s, throws: m.darts.length, last: log.at(-1) ?? null, players: s.players.map((p) => ({ ...p, name: NAMES[p.id] })) }; };
/** Alles, was bei diesen Würfen gesprochen wird */
const said = (m, darts, mode, lang = 'de') => darts.map(([n, f]) => { const old = view(m); applyDart(m, { n, m: f }); return phrase(view(m), old, mode, lang)?.join(' '); }).filter(Boolean);
const T20 = [20, 3], X = [0, 0], WIN = [[17, 3], [25, 2]];
const x01 = (config, players = ['a', 'b']) => createMatch({ type: 'x01', players, config });

test('Ansage erst am Ende der Aufnahme, nur wenn eingeschaltet', () => {
  assert.deepEqual(said(x01({}), [T20, T20, T20], 'punkte'), ['Hundert achtzig!']);
  assert.deepEqual(said(x01({}), [T20, T20, T20], 'aus'), []);
});
test('Überworfen, Rest des Nächsten, Leg und Sieg', () => {
  assert.deepEqual(said(x01({ start: 101 }), [T20, T20], 'punkte'), ['Überworfen!']);
  assert.deepEqual(said(x01({ start: 101 }), [X, X, X], 'rest'), ['Null! Ben braucht hundert eins.']);
  assert.deepEqual(said(x01({ start: 501 }), [X, X, X], 'rest'), ['Null!'], 'ohne möglichen Checkout kein Rest');
  assert.deepEqual(said(x01({ start: 101, legs: 2 }), WIN, 'punkte'), ['Leg für Anna!']);
  assert.deepEqual(said(x01({ start: 101 }), WIN, 'rest'), ['Anna gewinnt!']);
});
test('Weitere Plätze werden angesagt, Zurück und Weiterspielen bleiben still', () => {
  const m = x01({ start: 101 }, ['a', 'b', 'c']);
  said(m, WIN, 'punkte');
  let old = view(m); goOn(m); assert.equal(phrase(view(m), old, 'rest', 'de'), null);
  assert.deepEqual(said(m, WIN, 'punkte'), ['Ben, Platz zwei.']);
  old = view(m); undo(m); assert.equal(phrase(view(m), old, 'rest', 'de'), null);
});
test('Cricket und Training', () => {
  const c = createMatch({ type: 'cricket', players: ['a', 'b'] });
  assert.deepEqual(said(c, [T20, X, X, X, X, X, T20, X, X], 'rest'), ['Drei Treffer.', 'Kein Treffer.', 'Sechzig Punkte.']);
  const t = createMatch({ type: 'checkout', players: ['a'], config: { level: 'leicht', rounds: 5 } });
  t.config.targets = [40, 32, 40, 40, 40];
  assert.deepEqual(said(t, [[20, 2], X, X, X], 'rest'), ['Geschafft! Rest zweiunddreißig.', 'Nicht geschafft. Rest vierzig.']);
});
test('Englische Ansagen', () => {
  assert.deepEqual(said(x01({}), [T20, T20, [20, 1]], 'punkte', 'en'), ['One hundred and forty!']);
  assert.deepEqual(said(x01({ start: 101 }), [X, X, X], 'rest', 'en'), ['No score. Ben requires one hundred and one.']);
});
test('Alles, was angesagt wird, liegt vorher bereit: feste Texte oder angekündigte Sätze', () => {
  for (const lang of ['de', 'en']) for (const type of ['x01', 'checkout', 'solo']) {
    const m = createMatch({ type: type === 'solo' ? 'checkout' : type, players: type === 'solo' ? ['a'] : ['a', 'b', 'c'], config: type === 'x01' ? { start: 301 } : { level: 'mittel', rounds: 5 } });
    let seed = 7;
    for (let i = 0; i < 60 && !derive(m).finished; i++) {
      const old = view(m), soon = upcoming(old, 'rest', lang);
      seed = (seed * 48271) % 2147483647;
      const way = old.players[old.current].checkout;
      applyDart(m, seed % 3 && way ? way[0] : { n: 1 + (seed % 20), m: 1 + (seed % 3) });
      for (const text of phrase(view(m), old, 'rest', lang) ?? []) assert.ok(FIXED[lang].includes(text) || soon.includes(text), text);
    }
  }
});
