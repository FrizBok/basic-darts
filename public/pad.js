// Punkteingabe: aktueller Spieler, drei Darts und das Tastenfeld.
import { checkoutTiles } from './checkout.js';
import { confirmButton, dartName, el, fold, gameName, markSymbol, placeOf, play, ranking, trainingResult, unfold } from './common.js';

let factor = 1, fixing = false, stopped = null;

export function pad(state, refresh, links = []) {
  const m = state.match, p = m.players[m.current], x01 = m.type !== 'cricket', training = m.type === 'checkout';
  if (m.finished) return result(m, refresh);
  stopped = null;

  const hit = (n, f = factor) => {
    const path = fixing ? '/fix' : '/dart';
    factor = 1; fixing = false;
    navigator.vibrate?.(8);
    if (n === 25 && f === 3) f = 2;
    play(path, n === 0 ? { n: 0, m: 0 } : { n, m: f });
    refresh();
  };
  // pointerdown statt click: der Wurf zählt beim Berühren, nicht erst beim Loslassen.
  const key = (label, run, cls = '', extra = {}) => el('button', { type: 'button', class: `key ${cls}`, ...extra,
    onpointerdown: (e) => { e.preventDefault(); run(); }, onclick: (e) => { if (e.detail === 0) run(); } }, label);
  const toggle = (f, label) => key(label, () => { factor = factor === f ? 1 : f; refresh(); }, 'factor', { 'aria-pressed': String(factor === f) });

  const startFix = () => { fixing = !fixing; unfold('menu', false); refresh(); };
  const slots = [0, 1, 2].map((i) => el('li', { class: m.visit[i] ? 'thrown' : '' }, m.visit[i] ? dartName(m.visit[i]) : ''));

  const bar = el('div', { class: 'bar' }, el('span', {}, state.boards.length > 1 ? `${state.board.name}, ${gameName(m)}` : gameName(m)),
    fold('menu', 'Menü',
      m.throws > 0 && el('button', { type: 'button', onclick: startFix }, fixing ? 'Korrektur abbrechen' : 'Letzten Dart korrigieren'),
      links.map(([label, run]) => el('button', { type: 'button', onclick: () => { unfold('menu', false); run(); } }, label)),
      confirmButton('Spiel beenden', 'Wirklich beenden?', () => { unfold('menu', false); play('/end'); }, '')));
  const head = el('section', { class: `turn ${x01 ? '' : 'plain-turn'}` },
    el('div', { class: 'turn-top' }, el('h1', {}, p.name), el('ol', { class: 'slots', 'aria-label': 'Darts dieser Aufnahme' }, slots)),
    el('p', { class: 'turn-score' }, String(x01 ? p.remaining : p.points)),
    x01 && checkoutTiles(p.checkout));
  const others = training ? el('ul', { class: 'others' }, el('li', {}, `Runde ${m.leg} von ${m.config.rounds}`),
    m.players.map((o) => el('li', {}, el('span', {}, m.players.length > 1 ? o.name : 'Geschafft'), el('strong', {}, String(o.hits))))) : m.players.length > 1 && el('ul', { class: 'others' }, m.players.map((o, i) => i !== m.current && el('li', {},
    el('span', {}, o.name), el('strong', {}, placeOf(m, i) ?? String(x01 ? o.remaining : o.points)), m.config.legs > 1 && el('small', {}, `${o.legs} Legs`))));

  const keys = x01
    ? el('div', { class: 'keys' }, Array.from({ length: 20 }, (_, i) => key(String(i + 1), () => hit(i + 1))),
      toggle(2, 'Double'), toggle(3, 'Triple'), key('25', () => hit(25, 1)), key('Bull', () => hit(25, 2)), key('0', () => hit(0), '', { 'aria-label': 'Kein Treffer' }))
    : el('div', { class: 'keys cricket-keys' }, [20, 19, 18, 17, 16, 15, 25].map((n) => [
      el('span', { class: 'row-mark' }, markSymbol(p.marks[n])),
      key(n === 25 ? '25' : String(n), () => hit(n, 1), p.marks[n] >= 3 ? 'closed' : ''),
      key(n === 25 ? 'Bull' : `D${n}`, () => hit(n, 2), p.marks[n] >= 3 ? 'closed' : ''),
      n === 25 ? key('0', () => hit(0), '', { 'aria-label': 'Kein Treffer' }) : key(`T${n}`, () => hit(n, 3), p.marks[n] >= 3 ? 'closed' : ''),
    ]));

  return el('div', { class: `pad ${fixing ? 'fixing' : ''}` }, bar, head,
    fixing ? el('p', { class: 'fix-note', role: 'status' }, 'Tippe den richtigen Wert für den letzten Dart.') : others || el('span'),
    keys,
    el('div', { class: 'actions' },
      key('Zurück', () => { fixing = false; play('/undo'); }, 'action', { disabled: !m.throws }),
      key('Weiter', () => { fixing = false; play('/next'); }, 'action go')));
}

function result(m, refresh) {
  if (m.type === 'checkout') return trained(m);
  const button = (label, run, cls = 'second') => el('button', { type: 'button', class: cls, onclick: run }, label);
  const open = m.players.filter((p, i) => !m.places.includes(i)), mark = `${m.id} ${m.throws}`;
  const asking = m.canGoOn && stopped !== mark;
  // Beim Cricket können zwei gleichzeitig fertig werden, dann nennt die Rangliste beide.
  const title = m.places.length === 1 ? `${m.players[m.winner].name} gewinnt` : asking ? `${m.players[m.current].name} ist fertig` : `${m.players[m.winner].name} gewinnt`;
  return el('div', { class: 'result' },
    el('h1', {}, title),
    m.places.length > 1 ? ranking(m) : el('p', {}, gameName(m)),
    asking ? [
      el('p', {}, open.length === 1 ? `${open[0].name} ist noch nicht fertig.` : `${open.map((p) => p.name).join(', ').replace(/, ([^,]*)$/, ' und $1')} sind noch nicht fertig.`),
      button(open.length === 1 ? 'Zu Ende spielen' : `Um Platz ${m.places.length + 1} weiterspielen`, () => play('/weiter'), 'main'),
      button('Aufhören', () => { stopped = mark; refresh(); }),
    ] : [
      button('Revanche starten', () => play('/rematch'), 'main'),
      button('Neues Spiel wählen', () => play('/end')),
    ],
    m.canGoOn && !asking ? button('Doch weiterspielen', () => { stopped = null; refresh(); }) : button('Letzten Dart zurücknehmen', () => play('/undo')));
}

function trained(m) {
  const button = (label, run, cls = 'second') => el('button', { type: 'button', class: cls, onclick: run }, label);
  return el('div', { class: 'result' },
    el('h1', {}, trainingResult(m)),
    m.players.length > 1 && ranking(m),
    el('p', {}, gameName(m)),
    button('Noch einmal', () => play('/rematch'), 'main'),
    button('Neues Spiel wählen', () => play('/end')),
    button('Letzten Dart zurücknehmen', () => play('/undo')));
}
