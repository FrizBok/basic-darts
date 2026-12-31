import { checkoutTiles } from './checkout.js';
import { boardList, chooseBoard, dartName, el, gameName, installButton, live, markSymbol, num, onInstall, placeOf, ranking, stayAwake, toast, trainingResult } from './common.js';
import { counting, follow, shownScore } from './countdown.js';
import { chooseLang, lang, LANGS, t } from './i18n.js';
import { createPlayer, line, phrase, upcoming } from './voice.js';

const root = document.querySelector('main'), call = document.querySelector('.call');
let before = null, callTimer, choosing = false;

const slots = (m, darts = m.visit) => el('ol', { class: 'slots' }, [0, 1, 2].map((i) =>
  el('li', { class: darts[i] ? 'thrown' : '' }, darts[i] ? dartName(darts[i]) : '')));
const legs = (m, p) => m.config.legs > 1 && el('p', { class: 'legs', 'aria-label': t('{n} Legs', { n: p.legs }) }, Array.from({ length: m.config.legs }, (_, l) => el('i', { class: l < p.legs ? 'won' : '' })));
const facts = (p) => el('p', { class: 'facts' }, `${t('Average {v}', { v: num(p.average) })}${p.lastVisit ? t(', zuletzt {v}', { v: p.lastVisit.bust ? t('überworfen') : p.lastVisit.score || 'Miss' }) : ''}`);
const panel = (m, p, on, place = null, past = null) => el('section', { class: `player ${on ? 'on' : ''}` },
  el('header', {}, el('h2', {}, p.name), legs(m, p)),
  el('p', { class: `rest ${place ? 'placed' : ''}`, 'data-count': m.players.indexOf(p) }, place ?? shownScore(m, m.players.indexOf(p))),
  checkoutTiles(p.checkout ?? p.later, !on || past || !p.checkout),
  on && !m.finished ? slots(m, past ?? undefined) : facts(p));

function x01(m) {
  if (m.players.length < 3) return el('div', { class: 'boards', style: `--n:${m.players.length}` }, m.players.map((p, i) => panel(m, p, i === m.current, placeOf(m, i))));
  // Ab drei Spielern: wer wirft groß, alle zusammen als ruhige Liste in fester Reihenfolge.
  // Der Werfer bleibt groß stehen, bis seine Punkte heruntergezählt sind oder der Nächste wirft.
  const done = counting(m);
  return el('div', { class: 'boards crowd' }, done === null ? panel(m, m.players[m.current], true) : panel(m, m.players[done], true, null, m.last.darts),
    el('ol', { class: 'line-up' }, m.players.map((p, i) => el('li', { class: i === m.current ? 'on' : '' }, el('span', {}, p.name, i !== m.current && p.checkout && checkoutTiles(p.checkout, true)), legs(m, p), el('strong', { class: placeOf(m, i) ? 'placed' : '', 'data-count': i }, placeOf(m, i) ?? shownScore(m, i))))));
}
function training(m) {
  const p = m.players[m.current];
  return el('div', { class: 'boards crowd' },
    el('section', { class: 'player on' }, el('header', {}, el('h2', {}, p.name)), el('p', { class: 'rest' }, String(p.standing)), checkoutTiles(p.checkout ?? p.later, !p.checkout), slots(m)),
    el('div', { class: 'line-up' }, el('p', { class: 'round' }, t('Runde {n} von {total}', { n: m.leg, total: m.config.rounds })),
      el('p', {}, t('Geschafft')),
      el('ol', {}, m.players.map((o, i) => el('li', { class: i === m.current ? 'on' : '' }, el('span', {}, o.name), el('strong', {}, String(o.hits)))))));
}
function cricket(m) {
  return el('table', { class: 'chalk' },
    el('thead', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('th', { class: i === m.current ? 'on' : '', scope: 'col' }, el('span', {}, p.name), el('strong', {}, String(p.points)), legs(m, p), placeOf(m, i) && el('small', {}, placeOf(m, i)))))),
    el('tbody', {}, [20, 19, 18, 17, 16, 15, 25].map((n) => el('tr', { class: m.players.every((p) => p.marks[n] >= 3) ? 'dead' : '' },
      el('th', { scope: 'row' }, n === 25 ? 'Bull' : String(n)),
      m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '', 'aria-label': t('{n} Treffer', { n: p.marks[n] }) }, markSymbol(p.marks[n])))))),
    el('tfoot', {}, el('tr', {}, el('td', {}), m.players.map((p, i) => el('td', { class: i === m.current ? 'on' : '' }, i === m.current && !m.finished ? slots(m) : '')))));
}

async function idle(state) {
  let ranked = [];
  try { ranked = (await (await fetch('/api/stats')).json()).players.filter((p) => p.stats.x01.average !== null).sort((a, b) => b.stats.x01.average - a.stats.x01.average).slice(0, 6); } catch { /* Rangliste ist entbehrlich */ }
  if (before !== state || state.match || choosing) return;
  const known = !/^(localhost|127\.)/.test(location.hostname) || state.info.host || state.info.url;
  root.replaceChildren(el('div', { class: 'idle' },
    el('section', {}, el('h1', {}, state.boards.length > 1 ? t('{name} ist bereit', { name: state.board.name }) : t('Bereit für das nächste Spiel')),
      known ? [el('p', {}, t('Scanne den Code mit dem Handy und starte dort ein Spiel.')), el('img', { src: `/api/qr.svg?board=${state.board.id}`, alt: t('QR-Code zur Eingabe'), class: 'qr' })]
        : el('p', {}, t('Öffne diese Seite über die Heimnetz-Adresse des Computers, zum Beispiel http://192.168.178.20:{port}, dann erscheint hier ein QR-Code.', { port: state.info.http })),
      el('div', { class: 'idle-links' }, el('button', { type: 'button', class: 'plain', onclick: () => chooseLang(lang === 'de' ? 'en' : 'de') }, LANGS[lang === 'de' ? 'en' : 'de']), installButton('plain'))),
    ranked.length > 0 && el('section', { class: 'rank' }, el('h2', {}, t('Bester Average')), el('ol', {}, ranked.map((p) => el('li', {}, el('span', {}, p.name), el('strong', {}, num(p.stats.x01.average))))))));
}

function shout(text, small) {
  clearTimeout(callTimer);
  call.replaceChildren(el('strong', { class: text.length > 4 ? 'long' : '' }, text), small && el('span', {}, small) || '');
  call.classList.remove('show'); void call.offsetWidth; call.classList.add('show');
  callTimer = setTimeout(() => call.classList.remove('show'), 1900);
}
function announce(m, old) {
  if (!old || old.id !== m.id || old.finished || m.finished || m.throws <= old.throws) { call.classList.remove('show'); return; }
  const v = m.last;
  if (!v || m.finished || m.visit.length || m.leg !== old.leg && !v.won && m.type !== 'checkout') return;
  const name = m.players[v.player].name;
  if (m.type === 'checkout') { if (v.won) shout('Geschafft', name); return; }
  if (v.won) shout('Leg', name);
  else if (v.bust) shout('Überworfen', name);
  else if (m.type === 'x01' && v.score >= 100) shout(String(v.score), name);
}

// Safari gibt Ton erst frei, nachdem jemand das Tablet berührt hat. Das gilt nach jedem Laden neu.
const mute = document.querySelector('.sound-tag');
const showMute = () => { mute.hidden = player.ready || (before?.board?.sound ?? 'aus') === 'aus'; };
const player = createPlayer(lang, showMute);
mute.addEventListener('click', () => {
  player.unlock().then(() => {
    showMute();
    if (!player.ready) { toast('Dieses Gerät kann keine Ansagen sprechen'); return; }
    player.say([line(lang, 'ready')], before.board.voice);
    player.prepare(upcoming(before.match, before.board.sound, lang), before.board.voice);
  }, () => toast('Dieses Gerät kann keine Ansagen sprechen'));
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) player.wake(); });

// Vollbild ohne Browserleisten. Ältere iPads kennen nur den Namen mit webkit davor, vom Home-Bildschirm geöffnet ist es nicht nötig.
const page = document.documentElement, full = document.querySelector('.full-tag');
const isFull = () => Boolean(document.fullscreenElement ?? document.webkitFullscreenElement);
const looks = matchMedia('(display-mode: fullscreen)');
const showFull = () => {
  full.hidden = !(page.requestFullscreen ?? page.webkitRequestFullscreen) || navigator.standalone || matchMedia('(display-mode: standalone)').matches || (looks.matches && !isFull());
  document.body.classList.toggle('full', isFull()); full.setAttribute('aria-label', isFull() ? t('Vollbild beenden') : t('Vollbild'));
};
full.addEventListener('click', async () => {
  try { await (isFull() ? (document.exitFullscreen ?? document.webkitExitFullscreen).call(document) : (page.requestFullscreen ?? page.webkitRequestFullscreen).call(page, { navigationUI: 'hide' })); }
  catch { toast(t('Vollbild ist auf diesem Gerät nicht möglich')); }
});
for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, showFull);
looks.addEventListener?.('change', showFull);
showFull();
onInstall(() => { if (before && !before.match) draw(before); });

// Nur bei mehreren Boards: kleiner Name in der Ecke, antippen zum Wechseln.
const tag = document.querySelector('.board-tag');
tag.addEventListener('click', () => { choosing = !choosing; draw(before); });

function draw(state) {
  const m = state.match;
  if (state.boards.length < 2) choosing = false; else if (!state.board) choosing = true;
  tag.hidden = state.boards.length < 2 || !state.board;
  tag.textContent = choosing ? t('Schließen') : state.board?.name ?? '';
  if (choosing) {
    root.replaceChildren(el('div', { class: 'choose' }, el('h1', {}, t('Welches Board zeigt dieses Tablet?')), boardList(state, (id) => { choosing = false; chooseBoard(id); draw(before); })));
    return;
  }
  if (!m) { idle(state); return; }
  root.replaceChildren({ x01, cricket, checkout: training }[m.type](m),
    m.finished ? el('div', { class: 'winner' }, m.type === 'checkout' ? [el('h1', { class: 'long' }, trainingResult(m)), m.players.length > 1 && ranking(m)] : m.places.length > 1 ? ranking(m) : [el('h1', {}, m.players[m.winner].name), el('p', {}, t('gewinnt das Spiel'))]) : '');
}
live((state) => {
  const old = before?.match;
  before = state;
  const sound = state.board?.sound ?? 'aus', voice = state.board?.voice;
  showMute();
  follow(state.match, { afterCall: true, done: () => draw(before) });
  draw(state);
  if (state.match && !choosing) {
    announce(state.match, old);
    const texts = player.ready && phrase(state.match, old, sound, lang);
    if (texts) player.say(texts, voice); else if (sound === 'aus' || (old && state.match.throws < old.throws)) player.hush();
    if (player.ready) player.prepare(upcoming(state.match, sound, lang), voice);
  } else call.classList.remove('show');
});
stayAwake();
