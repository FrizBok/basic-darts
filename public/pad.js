// Punkteingabe: aktueller Spieler, drei Darts und das Tastenfeld.
import { act, confirmButton, dartName, el, gameName, markSymbol } from './common.js';

let factor = 1, fixing = false;

export function pad(state, refresh) {
  const m = state.match, p = m.players[m.current], x01 = m.type === 'x01';
  if (m.finished) return result(m);

  const hit = (n, f = factor) => {
    const path = fixing ? '/api/match/fix' : '/api/match/dart';
    factor = 1; fixing = false;
    navigator.vibrate?.(8);
    if (n === 25 && f === 3) f = 2;
    act('POST', path, n === 0 ? { n: 0, m: 0 } : { n, m: f });
    refresh();
  };
  // pointerdown statt click: der Wurf zählt beim Berühren, nicht erst beim Loslassen.
  const key = (label, run, cls = '', extra = {}) => el('button', { type: 'button', class: `key ${cls}`, ...extra,
    onpointerdown: (e) => { e.preventDefault(); run(); }, onclick: (e) => { if (e.detail === 0) run(); } }, label);
  const toggle = (f, label) => key(label, () => { factor = factor === f ? 1 : f; refresh(); }, 'factor', { 'aria-pressed': String(factor === f) });

  const slots = [0, 1, 2].map((i) => el('li', { class: m.visit[i] ? 'thrown' : '' }, m.visit[i] ? dartName(m.visit[i])
    : m.checkout?.[i - m.visit.length] ? el('span', { class: 'hint' }, dartName(m.checkout[i - m.visit.length])) : ''));

  const head = el('section', { class: 'turn' },
    el('div', { class: 'turn-top' },
      el('h1', {}, p.name),
      el('p', { class: 'turn-score' }, String(x01 ? p.remaining : p.points))),
    el('ol', { class: 'slots', 'aria-label': 'Darts dieser Aufnahme' }, slots));
  const others = m.players.length > 1 && el('ul', { class: 'others' }, m.players.map((o, i) => i !== m.current && el('li', {},
    el('span', {}, o.name), el('strong', {}, String(x01 ? o.remaining : o.points)), m.config.legs > 1 && el('small', {}, `${o.legs} Legs`))));

  const keys = x01
    ? el('div', { class: 'keys' }, Array.from({ length: 20 }, (_, i) => key(String(i + 1), () => hit(i + 1))),
      toggle(2, 'Double'), toggle(3, 'Triple'), key('25', () => hit(25, 1)), key('Bull', () => hit(25, 2)), key('0', () => hit(0), '', { 'aria-label': 'Kein Treffer' }))
    : el('div', { class: 'keys cricket-keys' }, [20, 19, 18, 17, 16, 15, 25].map((n) => [
      el('span', { class: 'row-mark' }, markSymbol(p.marks[n])),
      key(n === 25 ? '25' : String(n), () => hit(n, 1), p.marks[n] >= 3 ? 'closed' : ''),
      key(n === 25 ? 'Bull' : `D${n}`, () => hit(n, 2), p.marks[n] >= 3 ? 'closed' : ''),
      n === 25 ? key('0', () => hit(0), '', { 'aria-label': 'Kein Treffer' }) : key(`T${n}`, () => hit(n, 3), p.marks[n] >= 3 ? 'closed' : ''),
    ]));

  return el('div', { class: `pad ${fixing ? 'fixing' : ''}` }, head, others,
    fixing && el('p', { class: 'fix-note', role: 'status' }, 'Tippe den richtigen Wert für den letzten Dart.'),
    keys,
    el('div', { class: 'actions' },
      key('Zurück', () => { fixing = false; act('POST', '/api/match/undo'); }, 'action', { disabled: !m.throws }),
      key(fixing ? 'Abbrechen' : 'Korrigieren', () => { fixing = !fixing; refresh(); }, 'action', { disabled: !m.throws }),
      key('Weiter', () => { fixing = false; act('POST', '/api/match/next'); }, 'action')),
    el('div', { class: 'pad-foot' }, el('span', {}, gameName(m)),
      confirmButton('Spiel beenden', 'Wirklich beenden?', () => act('POST', '/api/match/end'))));
}

function result(m) {
  return el('div', { class: 'result' },
    el('h1', {}, `${m.players[m.winner].name} gewinnt`),
    el('p', {}, gameName(m)),
    el('button', { type: 'button', class: 'main', onclick: () => act('POST', '/api/match/rematch') }, 'Revanche starten'),
    el('button', { type: 'button', class: 'second', onclick: () => act('POST', '/api/match/end') }, 'Neues Spiel wählen'),
    el('button', { type: 'button', class: 'second', onclick: () => act('POST', '/api/match/undo') }, 'Letzten Dart zurücknehmen'));
}
