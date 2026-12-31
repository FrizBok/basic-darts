import { dartName, el, gameName, live, markSymbol, num, stayAwake } from './common.js';

const root = document.querySelector('main'), call = document.querySelector('.call');
let before = null, callTimer;

const slots = (m) => el('ol', { class: 'slots' }, [0, 1, 2].map((i) => {
  const way = m.checkout?.[i - m.visit.length];
  return el('li', { class: m.visit[i] ? 'thrown' : '' }, m.visit[i] ? dartName(m.visit[i]) : way ? el('span', { class: 'hint' }, dartName(way)) : '');
}));
const lastVisit = (p) => !p.lastVisit ? '' : p.lastVisit.bust ? 'Überworfen' : `Zuletzt ${p.lastVisit.score}`;

function x01(m) {
  return el('div', { class: 'boards', style: `--n:${m.players.length > 4 ? Math.ceil(m.players.length / 2) : m.players.length}`, 'data-many': m.players.length > 4 }, m.players.map((p, i) => {
    const on = i === m.current;
    return el('section', { class: `player ${on ? 'on' : ''}` },
      el('header', {}, el('h2', {}, p.name), m.config.legs > 1 && el('p', { class: 'legs', 'aria-label': `${p.legs} Legs` }, Array.from({ length: m.config.legs }, (_, l) => el('i', { class: l < p.legs ? 'won' : '' })))),
      el('p', { class: 'rest' }, String(p.remaining)),
      on && !m.finished ? slots(m) : el('p', { class: 'last' }, lastVisit(p)),
      el('p', { class: 'avg' }, `Average ${num(p.average)}`));
  }));
}
function cricket(m) {
  return el('table', { class: 'chalk' },
    el('thead', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('th', { class: i === m.current ? 'on' : '', scope: 'col' }, el('span', {}, p.name), el('strong', {}, String(p.points)), m.config.legs > 1 && el('small', {}, `${p.legs} von ${m.config.legs} Legs`))))),
    el('tbody', {}, [20, 19, 18, 17, 16, 15, 25].map((n) => el('tr', { class: m.players.every((p) => p.marks[n] >= 3) ? 'dead' : '' },
      el('th', { scope: 'row' }, n === 25 ? 'Bull' : String(n)),
      m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '', 'aria-label': `${p.marks[n]} Treffer` }, markSymbol(p.marks[n])))))),
    el('tfoot', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '' }, i === m.current && !m.finished ? slots(m) : el('p', { class: 'last' }, p.lastVisit ? p.lastVisit.darts.map(dartName).join(' ') : ''))))));
}

async function idle(state) {
  let ranked = [];
  try { ranked = (await (await fetch('/api/stats')).json()).players.filter((p) => p.stats.x01.average !== null).sort((a, b) => b.stats.x01.average - a.stats.x01.average).slice(0, 6); } catch { /* Rangliste ist entbehrlich */ }
  if (before?.match) return;
  const known = !/^(localhost|127\.)/.test(location.hostname) || state.info.host || state.info.url;
  root.replaceChildren(el('div', { class: 'idle' },
    el('section', {}, el('h1', {}, 'Bereit für das nächste Spiel'),
      known ? [el('p', {}, 'Scanne den Code mit dem iPhone und starte dort ein Spiel.'), el('img', { src: '/api/qr.svg', alt: 'QR-Code zur Eingabe', class: 'qr' })]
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
  if (!old || old.id !== m.id || m.throws <= old.throws) { call.classList.remove('show'); return; }
  const v = m.last;
  if (!v || m.finished || m.visit.length || m.leg !== old.leg && !v.won) return;
  const name = m.players[v.player].name;
  if (v.won) shout('Leg', name);
  else if (v.bust) shout('Überworfen', name);
  else if (m.type === 'x01' && v.score >= 100) shout(String(v.score), name);
}

live((state) => {
  const m = state.match, old = before?.match;
  before = state;
  root.dataset.mode = m ? m.type : 'idle';
  if (!m) { call.classList.remove('show'); idle(state); return; }
  root.replaceChildren(m.type === 'x01' ? x01(m) : cricket(m),
    m.finished ? el('div', { class: 'winner' }, el('h1', {}, m.players[m.winner].name), el('p', {}, 'gewinnt das Spiel')) : '',
    el('footer', {}, el('span', {}, gameName(m)), m.config.legs > 1 && el('span', {}, `Leg ${m.leg}`)));
  announce(m, old);
});
stayAwake();
