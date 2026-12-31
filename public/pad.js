// Punkteingabe: aktueller Spieler, drei Darts und das Tastenfeld.
import { checkoutTiles } from './checkout.js';
import { shownScore } from './countdown.js';
import { t } from './i18n.js';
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
    fold('menu', t('Menü'),
      m.throws > 0 && el('button', { type: 'button', onclick: startFix }, fixing ? t('Korrektur abbrechen') : t('Letzten Dart korrigieren')),
      links.map(([label, run]) => el('button', { type: 'button', onclick: () => { unfold('menu', false); run(); } }, label)),
      confirmButton(t('Spiel beenden'), t('Wirklich beenden?'), () => { unfold('menu', false); play('/end'); }, '')));
  const head = el('section', { class: `turn ${x01 ? '' : 'plain-turn'}` },
    el('div', { class: 'turn-top' }, el('h1', {}, p.name), el('ol', { class: 'slots', 'aria-label': t('Darts dieser Aufnahme') }, slots)),
    el('p', { class: 'turn-score', 'data-count': m.current }, x01 ? shownScore(m, m.current) : String(p.points)),
    x01 && checkoutTiles(p.checkout ?? p.later, !p.checkout));
  const others = training ? el('ul', { class: 'others' }, el('li', {}, t('Runde {n} von {total}', { n: m.leg, total: m.config.rounds })),
    m.players.map((o) => el('li', {}, el('span', {}, m.players.length > 1 ? o.name : t('Geschafft')), el('strong', {}, String(o.hits))))) : m.players.length > 1 && el('ul', { class: 'others' }, m.players.map((o, i) => i !== m.current && el('li', {},
    el('span', {}, o.name), el('strong', { 'data-count': i }, placeOf(m, i) ?? (x01 ? shownScore(m, i) : String(o.points))), m.config.legs > 1 && el('small', {}, t('{n} Legs', { n: o.legs })))));

  const keys = x01
    ? el('div', { class: 'keys' }, Array.from({ length: 20 }, (_, i) => key(String(i + 1), () => hit(i + 1))),
      toggle(2, 'Double'), toggle(3, 'Triple'), key('25', () => hit(25, 1)), key('Bull', () => hit(25, 2)), key('Miss', () => hit(0)))
    : el('div', { class: 'keys cricket-keys' }, [20, 19, 18, 17, 16, 15, 25].map((n) => [
      el('span', { class: 'row-mark' }, markSymbol(p.marks[n])),
      key(n === 25 ? '25' : String(n), () => hit(n, 1), p.marks[n] >= 3 ? 'closed' : ''),
      key(n === 25 ? 'Bull' : `D${n}`, () => hit(n, 2), p.marks[n] >= 3 ? 'closed' : ''),
      n === 25 ? key('Miss', () => hit(0)) : key(`T${n}`, () => hit(n, 3), p.marks[n] >= 3 ? 'closed' : ''),
    ]));

  return el('div', { class: `pad ${fixing ? 'fixing' : ''}` }, bar, head,
    fixing ? el('p', { class: 'fix-note', role: 'status' }, t('Tippe den richtigen Wert für den letzten Dart.')) : others || el('span'),
    keys,
    el('div', { class: 'actions' },
      key(t('Zurück'), () => { fixing = false; play('/undo'); }, 'action', { disabled: !m.throws }),
      key(t('Weiter'), () => { fixing = false; play('/next'); }, 'action go')));
}

function result(m, refresh) {
  if (m.type === 'checkout') return trained(m);
  const button = (label, run, cls = 'second') => el('button', { type: 'button', class: cls, onclick: run }, label);
  const open = m.players.filter((p, i) => !m.places.includes(i)), mark = `${m.id} ${m.throws}`;
  const asking = m.canGoOn && stopped !== mark;
  // Beim Cricket können zwei gleichzeitig fertig werden, dann nennt die Rangliste beide.
  const title = m.places.length > 1 && asking ? t('{name} ist fertig', { name: m.players[m.current].name }) : t('{name} gewinnt', { name: m.players[m.winner].name });
  return el('div', { class: 'result' },
    el('h1', {}, title),
    m.places.length > 1 ? ranking(m) : el('p', {}, gameName(m)),
    asking ? [
      el('p', {}, open.length === 1 ? t('{name} ist noch nicht fertig.', { name: open[0].name })
        : t('{names} sind noch nicht fertig.', { names: `${open.slice(0, -1).map((p) => p.name).join(', ')}${t(' und ')}${open.at(-1).name}` })),
      button(open.length === 1 ? t('Zu Ende spielen') : t('Um Platz {n} weiterspielen', { n: m.places.length + 1 }), () => play('/weiter'), 'main'),
      button(t('Aufhören'), () => { stopped = mark; refresh(); }),
    ] : [
      button(t('Revanche starten'), () => play('/rematch'), 'main'),
      button(t('Neues Spiel wählen'), () => play('/end')),
    ],
    m.canGoOn && !asking ? button(t('Doch weiterspielen'), () => { stopped = null; refresh(); }) : button(t('Letzten Dart zurücknehmen'), () => play('/undo')));
}

function trained(m) {
  const button = (label, run, cls = 'second') => el('button', { type: 'button', class: cls, onclick: run }, label);
  return el('div', { class: 'result' },
    el('h1', {}, trainingResult(m)),
    m.players.length > 1 && ranking(m),
    el('p', {}, gameName(m)),
    button(t('Noch einmal'), () => play('/rematch'), 'main'),
    button(t('Neues Spiel wählen'), () => play('/end')),
    button(t('Letzten Dart zurücknehmen'), () => play('/undo')));
}
