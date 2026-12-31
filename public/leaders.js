// Bestenliste und direkter Vergleich zweier Spieler
import { el, num } from './common.js';

const whole = (v) => String(v);
// value: Wert eines Spielers, null = noch keiner. low: der kleinste Wert ist der beste.
const BOARDS = {
  siege: { label: 'Siege', title: 'Meiste Siege', value: (s) => s.wins || null, text: whole },
  average: { label: 'Average', title: 'Bester 3-Dart-Average', value: (s) => s.x01.average, text: num },
  s180: { label: '180er', title: 'Meiste 180er', value: (s) => s.x01.s180 || null, text: whole },
  checkout: { label: 'Checkout', title: 'Höchster Checkout', value: (s) => s.x01.highestCheckout, text: whole },
  leg: { label: 'Bestes Leg', title: 'Wenigste Darts für ein Leg', value: (s) => s.x01.bestLeg, text: whole, low: true },
  training: { label: 'Training', title: 'Beste Quote im Checkout-Training', value: (s) => s.training.rate, text: (v) => `${num(v)} %` },
};
let board = 'siege', left = null, right = null;

export function leaders(stats, redraw) {
  const b = BOARDS[board];
  const list = stats.players.map((p) => ({ name: p.name, v: b.value(p.stats) })).filter((p) => p.v !== null).sort((x, y) => (b.low ? x.v - y.v : y.v - x.v));
  return el('div', { class: 'sheet' },
    el('div', { class: 'options three' }, Object.entries(BOARDS).map(([id, { label }]) => el('button', { type: 'button', 'aria-pressed': String(id === board), onclick: () => { board = id; redraw(); } }, label))),
    el('section', {}, el('h2', {}, b.title),
      // Gleiche Werte teilen sich einen Platz.
      list.length ? el('ol', { class: 'leaders' }, list.map((p) => el('li', {}, el('b', {}, `${list.findIndex((q) => q.v === p.v) + 1}.`), el('span', {}, p.name), el('strong', {}, b.text(p.v)))))
        : el('p', {}, 'Hier steht noch niemand.')));
}

export function compare(stats, redraw) {
  const find = (id) => stats.players.find((p) => p.id === id);
  const a = find(left) ?? stats.players.find((p) => p.id !== right), b = find(right) && right !== a.id ? find(right) : stats.players.find((p) => p !== a);
  left = a.id; right = b.id;
  // Wählt man links den, der rechts steht, tauschen beide die Seiten.
  const pick = (own, label, set) => el('select', { 'aria-label': label, onchange: (e) => { set(e.target.value); redraw(); } },
    stats.players.map((p) => el('option', { value: p.id, selected: p === own }, p.name)));
  const pair = stats.duels[[a.id, b.id].sort().join(' ')] ?? [0, 0], [x, y] = a.id < b.id ? pair : [pair[1], pair[0]];
  return el('div', { class: 'sheet' },
    el('div', { class: 'versus' }, pick(a, 'Erster Spieler', (id) => { if (id === right) right = left; left = id; }),
      el('span', {}, 'gegen'), pick(b, 'Zweiter Spieler', (id) => { if (id === left) left = right; right = id; })),
    el('div', { class: 'score' }, el('strong', {}, `${x} : ${y}`), el('p', {}, x + y ? `aus ${x + y} ${x + y === 1 ? 'gemeinsamen Spiel' : 'gemeinsamen Spielen'}` : 'Noch kein gemeinsames Spiel beendet.')),
    el('table', { class: 'duel' }, el('tbody', {}, Object.values(BOARDS).map((c) => {
      const va = c.value(a.stats), vb = c.value(b.stats), ahead = (v, w) => v !== null && (w === null || (c.low ? v < w : v > w));
      const cell = (v, w) => el('td', { class: ahead(v, w) ? 'ahead' : '' }, v === null ? '–' : c.text(v));
      return el('tr', {}, cell(va, vb), el('th', { scope: 'row' }, c.label), cell(vb, va));
    }))));
}
