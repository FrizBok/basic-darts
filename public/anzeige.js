import { checkoutTiles } from './checkout.js';
import { boardList, chooseBoard, dartName, el, gameName, live, markSymbol, num, placeOf, ranking, stayAwake } from './common.js';

const root = document.querySelector('main'), call = document.querySelector('.call');
let before = null, callTimer, choosing = false;

const slots = (m) => el('ol', { class: 'slots' }, [0, 1, 2].map((i) =>
  el('li', { class: m.visit[i] ? 'thrown' : '' }, m.visit[i] ? dartName(m.visit[i]) : '')));
const legs = (m, p) => m.config.legs > 1 && el('p', { class: 'legs', 'aria-label': `${p.legs} Legs` }, Array.from({ length: m.config.legs }, (_, l) => el('i', { class: l < p.legs ? 'won' : '' })));
const facts = (p) => el('p', { class: 'facts' }, `Average ${num(p.average)}${p.lastVisit ? `, zuletzt ${p.lastVisit.bust ? 'überworfen' : p.lastVisit.score}` : ''}`);
const panel = (m, p, on, place = null) => el('section', { class: `player ${on ? 'on' : ''}` },
  el('header', {}, el('h2', {}, p.name), legs(m, p)),
  el('p', { class: `rest ${place ? 'placed' : ''}` }, place ?? String(p.remaining)),
  checkoutTiles(on ? p.checkout : null),
  on && !m.finished ? slots(m) : facts(p));

function x01(m) {
  if (m.players.length < 3) return el('div', { class: 'boards', style: `--n:${m.players.length}` }, m.players.map((p, i) => panel(m, p, i === m.current, placeOf(m, i))));
  // Ab drei Spielern: wer wirft groß, alle zusammen als ruhige Liste in fester Reihenfolge.
  return el('div', { class: 'boards crowd' }, panel(m, m.players[m.current], true),
    el('ol', { class: 'line-up' }, m.players.map((p, i) => el('li', { class: i === m.current ? 'on' : '' }, el('span', {}, p.name), legs(m, p), el('strong', { class: placeOf(m, i) ? 'placed' : '' }, placeOf(m, i) ?? String(p.remaining))))));
}
function cricket(m) {
  return el('table', { class: 'chalk' },
    el('thead', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('th', { class: i === m.current ? 'on' : '', scope: 'col' }, el('span', {}, p.name), el('strong', {}, String(p.points)), legs(m, p), placeOf(m, i) && el('small', {}, placeOf(m, i)))))),
    el('tbody', {}, [20, 19, 18, 17, 16, 15, 25].map((n) => el('tr', { class: m.players.every((p) => p.marks[n] >= 3) ? 'dead' : '' },
      el('th', { scope: 'row' }, n === 25 ? 'Bull' : String(n)),
      m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '', 'aria-label': `${p.marks[n]} Treffer` }, markSymbol(p.marks[n])))))),
    el('tfoot', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '' }, i === m.current && !m.finished ? slots(m) : '')))));
}

async function idle(state) {
  let ranked = [];
  try { ranked = (await (await fetch('/api/stats')).json()).players.filter((p) => p.stats.x01.average !== null).sort((a, b) => b.stats.x01.average - a.stats.x01.average).slice(0, 6); } catch { /* Rangliste ist entbehrlich */ }
  if (before !== state || state.match || choosing) return;
  const known = !/^(localhost|127\.)/.test(location.hostname) || state.info.host || state.info.url;
  root.replaceChildren(el('div', { class: 'idle' },
    el('section', {}, el('h1', {}, state.boards.length > 1 ? `${state.board.name} ist bereit` : 'Bereit für das nächste Spiel'),
      known ? [el('p', {}, 'Scanne den Code mit dem iPhone und starte dort ein Spiel.'), el('img', { src: `/api/qr.svg?board=${state.board.id}`, alt: 'QR-Code zur Eingabe', class: 'qr' })]
        : el('p', {}, `Öffne diese Seite über die Heimnetz-Adresse des Computers, zum Beispiel http://192.168.178.20:${state.info.http}, dann erscheint hier ein QR-Code.`)),
    ranked.length > 0 && el('section', { class: 'rank' }, el('h2', {}, 'Bester Average'), el('ol', {}, ranked.map((p) => el('li', {}, el('span', {}, p.name), el('strong', {}, num(p.stats.x01.average))))))));
}

function shout(text, small) {
  clearTimeout(callTimer);
  call.replaceChildren(el('strong', {}, text), small && el('span', {}, small) || '');
  call.classList.remove('show'); void call.offsetWidth; call.classList.add('show');
  callTimer = setTimeout(() => call.classList.remove('show'), 1900);
}
function announce(m, old) {
  if (!old || old.id !== m.id || old.finished || m.throws <= old.throws) { call.classList.remove('show'); return; }
  const v = m.last;
  if (!v || m.finished || m.visit.length || m.leg !== old.leg && !v.won) return;
  const name = m.players[v.player].name;
  if (v.won) shout('Leg', name);
  else if (v.bust) shout('Überworfen', name);
  else if (m.type === 'x01' && v.score >= 100) shout(String(v.score), name);
}

// Nur bei mehreren Boards: kleiner Name in der Ecke, antippen zum Wechseln.
const tag = document.querySelector('.board-tag');
tag.addEventListener('click', () => { choosing = !choosing; draw(before); });

function draw(state) {
  const m = state.match;
  if (state.boards.length < 2) choosing = false; else if (!state.board) choosing = true;
  tag.hidden = state.boards.length < 2 || !state.board;
  tag.textContent = choosing ? 'Schließen' : state.board?.name ?? '';
  if (choosing) {
    root.replaceChildren(el('div', { class: 'choose' }, el('h1', {}, 'Welches Board zeigt dieses iPad?'), boardList(state, (id) => { choosing = false; chooseBoard(id); draw(before); })));
    return;
  }
  if (!m) { idle(state); return; }
  root.replaceChildren(m.type === 'x01' ? x01(m) : cricket(m),
    m.finished ? el('div', { class: 'winner' }, m.places.length > 1 ? ranking(m) : [el('h1', {}, m.players[m.winner].name), el('p', {}, 'gewinnt das Spiel')]) : '');
}
live((state) => {
  const old = before?.match;
  before = state;
  draw(state);
  if (state.match && !choosing) announce(state.match, old); else call.classList.remove('show');
});
stayAwake();
