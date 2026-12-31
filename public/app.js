import { act, boardList, chooseBoard, COLORS, confirmButton, current, el, fold, gameName, LEVELS, live, num, play, stayAwake, svg, toast } from './common.js';
import { pad } from './pad.js';
import { compare, leaders } from './leaders.js';
import { SOUNDS } from './voice.js';
import { hitMap } from './board.js';

const view = document.querySelector('main'), nav = document.querySelector('nav');
let tab = 'spiel', stats = null, chosen = null, sight = 'spieler';
const setup = { type: 'x01', players: null, start: 501, out: 'double', in: 'single', mode: 'standard', legs: 1, level: 'mittel', rounds: 10, ...JSON.parse(localStorage.setup ?? '{}') };

// Tablets fragen einmal, ob sie Anzeige oder Eingabe sein sollen.
if (!localStorage.role && Math.min(innerWidth, innerHeight) >= 700) tab = 'geraet';

const go = (id) => { tab = id; if (id === 'statistik') loadStats(); draw(); scrollTo(0, 0); };
const draw = () => {
  const state = current();
  if (!state) return;
  if (tab === 'spiel' && !state.board) tab = 'board';
  document.body.dataset.tab = tab;
  const playing = tab === 'spiel' && state.match;
  document.body.classList.toggle('playing', Boolean(playing));
  nav.replaceChildren(...[['spiel', 'Spiel'], ['spieler', 'Spieler'], ['statistik', 'Statistik'], ['mehr', 'Mehr']].map(([id, label]) =>
    el('button', { type: 'button', 'aria-current': (tab === 'board' ? 'spiel' : tab) === id ? 'page' : null, onclick: () => go(id) }, label)));
  view.replaceChildren(...[{ spiel: () => (state.match ? pad(state, draw, [state.boards.length > 1 && ['Board wechseln', () => go('board')], ['Statistik', () => go('statistik')], ['Einstellungen', () => go('mehr')]].filter(Boolean)) : newGame(state)), spieler, statistik, mehr, geraet, board }[tab](state)].flat());
};

const choice = (label, key, options) => el('fieldset', { class: 'choice' }, el('legend', {}, label),
  el('div', { class: 'options' }, options.map(([value, text]) => el('button', { type: 'button', 'aria-pressed': String(setup[key] === value),
    onclick: () => { setup[key] = value; remember(); draw(); } }, text))));
const remember = () => { localStorage.setup = JSON.stringify(setup); };

function board(state) {
  return [el('h1', {}, 'An welchem Board spielt ihr?'), boardList(state, (id) => { chooseBoard(id); go('spiel'); })];
}
function newGame(state) {
  if (!state.players.length) return [el('h1', {}, 'Wer spielt mit?'), el('p', {}, 'Lege zuerst mindestens einen Spieler an.'), playerForm()];
  const known = new Set(state.players.map((p) => p.id));
  setup.players = [...new Set(setup.players ?? state.players.slice(0, 2).map((p) => p.id))].filter((id) => known.has(id));
  const busy = new Set(state.boards.flatMap((b) => b.taken));
  setup.players = setup.players.filter((id) => !busy.has(id));
  const x01 = setup.type === 'x01', training = setup.type === 'checkout';
  return [
    el('div', { class: 'title' }, el('h1', {}, 'Neues Spiel'),
      state.boards.length > 1 && el('button', { type: 'button', class: 'plain', onclick: () => go('board') }, state.board.name)),
    choice('Spielart', 'type', [['x01', 'X01'], ['cricket', 'Cricket'], ['checkout', 'Checkout-Training']]),
    training && el('p', {}, 'Ihr bekommt jede Runde einen Rest und habt drei Darts, um ihn auszumachen.'),
    el('fieldset', { class: 'choice' }, el('legend', {}, 'Wer spielt?'),
      el('div', { class: 'people' }, state.players.map((p) => {
        const at = setup.players.indexOf(p.id);
        return el('button', { type: 'button', 'aria-pressed': String(at >= 0), disabled: busy.has(p.id), onclick: () => {
          if (at >= 0) setup.players.splice(at, 1); else if (setup.players.length < 8) setup.players.push(p.id); else toast('Höchstens 8 Spieler');
          remember(); draw();
        } }, el('span', {}, p.name), busy.has(p.id) ? el('small', {}, 'spielt gerade') : at >= 0 && el('b', {}, `${at + 1}.`));
      }))),
    fold('regeln', el('span', {}, 'Regeln ', el('strong', {}, gameName({ type: setup.type, config: setup }))),
      x01 && choice('Startpunkte', 'start', [101, 301, 501, 701].map((v) => [v, String(v)])),
      x01 && choice('Ende', 'out', [['double', 'Double'], ['single', 'Single'], ['master', 'Master']]),
      x01 && choice('Anfang', 'in', [['single', 'Single'], ['double', 'Double']]),
      training && choice('Stufe', 'level', Object.entries(LEVELS)),
      training && choice('Runden', 'rounds', [5, 10, 20].map((v) => [v, String(v)])),
      !x01 && !training && choice('Punkte', 'mode', [['standard', 'Für mich'], ['cutthroat', 'Gegen die anderen']]),
      !training && choice('Legs zum Sieg', 'legs', [1, 2, 3, 4, 5].map((v) => [v, String(v)]))),
    el('button', { type: 'button', class: 'main', disabled: !setup.players.length, onclick: () => {
      const { type, players, start, out, legs, mode, level, rounds } = setup;
      play('', { type, players, config: x01 ? { start, out, in: setup.in, legs } : training ? { level, rounds } : { mode, legs } });
      scrollTo(0, 0);
    } }, 'Spiel starten'),
  ].filter(Boolean);
}

function playerForm() {
  const input = el('input', { name: 'name', maxlength: 20, placeholder: 'Name', 'aria-label': 'Name', autocomplete: 'off', enterkeyhint: 'done' });
  return el('form', { class: 'add', onsubmit: async (e) => {
    e.preventDefault();
    const res = await act('POST', '/api/players', { name: input.value });
    if (res) { if (setup.players && setup.players.length < 8 && !setup.players.includes(res.id)) setup.players.push(res.id); remember(); draw(); if (tab === 'spieler') view.querySelector('.add input')?.focus(); }
  } }, input, el('button', { class: 'second' }, 'Hinzufügen'));
}
function spieler(state) {
  return [el('h1', {}, 'Spieler'), playerForm(),
    state.players.length ? el('ul', { class: 'roster' }, state.players.map((p) => {
      const input = el('input', { value: p.name, maxlength: 20, 'aria-label': `Name von ${p.name}`, autocomplete: 'off', enterkeyhint: 'done',
        onchange: async () => { if (!await act('PATCH', `/api/players/${p.id}`, { name: input.value })) input.value = p.name; },
        onkeydown: (e) => { if (e.key === 'Enter') input.blur(); } });
      return el('li', {}, input, confirmButton('Entfernen', 'Wirklich?', () => act('DELETE', `/api/players/${p.id}`)));
    })) : el('p', {}, 'Noch niemand angelegt.')];
}

async function loadStats() {
  try { stats = await (await fetch('/api/stats', { cache: 'no-store' })).json(); } catch { toast('Statistik konnte nicht geladen werden'); }
  if (tab === 'statistik') draw();
}
function statistik() {
  if (!stats) return [el('h1', {}, 'Statistik'), el('p', {}, 'Wird geladen.')];
  if (!stats.players.length) return [el('h1', {}, 'Statistik'), el('p', {}, 'Lege Spieler an und spiel ein Match, dann stehen hier Werte.')];
  const head = [el('h1', {}, 'Statistik'), stats.players.length > 1 && el('div', { class: 'options' }, [['spieler', 'Spieler'], ['beste', 'Bestenliste'], ['vergleich', 'Vergleich']].map(([id, label]) =>
    el('button', { type: 'button', 'aria-pressed': String(sight === id), onclick: () => { sight = id; draw(); } }, label)))].filter(Boolean);
  if (stats.players.length > 1 && sight !== 'spieler') return [...head, sight === 'beste' ? leaders(stats, draw) : compare(stats, draw)];
  const p = stats.players.find((q) => q.id === chosen) ?? stats.players[0], s = p.stats;
  const row = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value ?? '–'));
  const thrown = Object.values(s.hits).some((h) => Object.values(h).some(Boolean));
  return [
    ...head,
    el('div', { class: 'options who' }, stats.players.map((q) => el('button', { type: 'button', 'aria-pressed': String(q === p), onclick: () => { chosen = q.id; draw(); } }, q.name))),
    !s.matches ? el('p', {}, `${p.name} hat noch kein Spiel gemacht.`) : el('div', { class: 'sheet' },
      el('dl', { class: 'figures lead' }, row('3-Dart-Average', num(s.x01.average)), row('Siege', `${s.wins} von ${s.decided}`), row('Doppelquote', s.x01.checkoutRate === null ? '–' : `${num(s.x01.checkoutRate)} %`)),
      thrown && hitMap(s.hits),
      s.history.length > 1 && trend(s.history),
      fold('x01', 'Alle X01-Werte', el('dl', { class: 'figures' }, row('Erste 9 Darts', num(s.x01.first9)), row('Höchste Aufnahme', s.x01.highestVisit), row('Höchster Checkout', s.x01.highestCheckout),
        row('Bestes Leg', s.x01.bestLeg && `${s.x01.bestLeg} Darts`), row('180er', String(s.x01.s180)), row('140 und mehr', String(s.x01.s140)), row('100 und mehr', String(s.x01.s100)), row('60 und mehr', String(s.x01.s60)))),
      fold('cricket', 'Cricket-Werte', el('dl', { class: 'figures' }, row('Treffer pro Runde', num(s.cricket.mpr, 2)), row('Beste Runde', s.cricket.bestVisit && `${s.cricket.bestVisit} Treffer`)))),
    s.training.tries > 0 && fold('training', 'Checkout-Training', el('dl', { class: 'figures' }, row('Quote', `${num(s.training.rate)} %`), row('Geschafft', `${s.training.hits} von ${s.training.tries}`), row('Höchster Rest', s.training.highest))),
    fold('spiele', 'Letzte Spiele', stats.matches.length ? el('ul', { class: 'log' }, stats.matches.map((g) => el('li', {},
      el('div', {}, el('strong', {}, g.players.map((q) => q.name).join(' gegen ')),
        el('p', {}, g.type === 'checkout' ? `${gameName(g)}: ${g.players.map((q) => (g.players.length > 1 ? `${q.name} ${q.hits}` : `${q.hits} geschafft`)).join(', ')}` : `${g.winner ? `${g.winner} gewinnt` : g.running ? 'Läuft gerade' : 'Abgebrochen'}, ${gameName(g)}`),
        el('p', {}, new Date(g.startedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))),
      !g.running && confirmButton('Löschen', 'Wirklich?', async () => { if (await act('DELETE', `/api/matches/${g.id}`)) loadStats(); })))) : el('p', {}, 'Noch keine Spiele.')),
  ].filter(Boolean);
}

/** Average je Spiel als Linie, ältestes links. */
function trend(history) {
  const W = 340, H = 130, L = 30, top = Math.max(10, Math.ceil(Math.max(...history.map((h) => h.average)) / 20) * 20);
  const x = (i) => L + 8 + i * (W - L - 20) / (history.length - 1), y = (v) => 110 - v / top * 95;
  const note = el('p', { class: 'map-note', role: 'status' }, 'Tippe einen Punkt an, um das Spiel zu sehen.');
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'img', 'aria-label': `Average je Spiel: ${history.map((h) => num(h.average)).join(', ')}` },
    [0, top / 2, top].map((v) => [svg('line', { x1: L, x2: W, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 6, y: y(v) + 4, class: 'tick' }, String(v))]),
    svg('polyline', { points: history.map((h, i) => `${x(i)},${y(h.average)}`).join(' '), class: 'line' }),
    history.map((h, i) => {
      const show = () => { note.textContent = `${new Date(h.at).toLocaleDateString('de-DE')}: ${num(h.average)} bei ${h.start}${h.won ? ', gewonnen' : ''}`; };
      return svg('g', { onclick: show, onpointerenter: show }, svg('circle', { cx: x(i), cy: y(h.average), r: 14, fill: 'transparent' }), svg('circle', { cx: x(i), cy: y(h.average), r: 4.5, class: 'dot' }));
    }));
  return el('figure', { class: 'map' }, el('figcaption', {}, `Average der letzten ${history.length} X01-Spiele`), root, note);
}

const role = (value, go) => () => { localStorage.role = value; if (go) location.href = go; else { tab = 'spiel'; draw(); } };
function geraet() {
  return [el('h1', {}, 'Wofür nutzt du dieses Gerät?'),
    el('button', { type: 'button', class: 'main', onclick: role('anzeige', '/anzeige') }, 'Als Punkteanzeige'),
    el('button', { type: 'button', class: 'second', onclick: role('eingabe') }, 'Zum Eingeben')];
}
let painting = null; // Board, das gerade eingestellt wird, sonst das eigene
function mehr(state) {
  const find = (id) => state.boards.find((b) => b.id === id), paint = find(painting) ?? find(state.board?.id) ?? state.boards[0];
  const { host, https, url } = state.info, trusted = Boolean(url?.startsWith('https:'));
  const camera = trusted ? `${url}/kamera?board=${state.board?.id ?? ''}` : `https://${/^(localhost|127\.)/.test(location.hostname) ? 'localhost' : location.hostname || host}:${https}/kamera?board=${state.board?.id ?? ''}`;
  return [
    el('h1', {}, 'Einstellungen'),
    state.boards.length > 1 && el('div', { class: 'options' }, state.boards.map((b) => el('button', { type: 'button', 'aria-pressed': String(b === paint),
      onclick: () => { painting = b.id; draw(); } }, b.name))),
    el('h2', {}, 'Farbe'),
    el('div', { class: 'swatches' }, Object.entries(COLORS).map(([id, label]) => el('button', { type: 'button', 'data-color': id, 'aria-pressed': String(paint.color === id),
      onclick: () => act('PATCH', `/api/boards/${paint.id}`, { color: id }) }, label))),
    el('h2', {}, 'Ansagen auf dem iPad'),
    el('div', {}, el('div', { class: 'options' }, Object.entries(SOUNDS).map(([id, label]) => el('button', { type: 'button', 'aria-pressed': String(paint.sound === id),
      onclick: () => act('PATCH', `/api/boards/${paint.id}`, { sound: id }) }, label))),
      paint.sound !== 'aus' && el('p', { class: 'note' }, 'Tippe auf dem iPad einmal auf „Ansagen einschalten“, vorher erlaubt Safari keinen Ton.')),
    el('h2', {}, 'Boards'),
    el('div', {}, el('ul', { class: 'roster' }, state.boards.map((b) => {
      const input = el('input', { value: b.name, maxlength: 20, 'aria-label': `Name von ${b.name}`, autocomplete: 'off', enterkeyhint: 'done',
        onchange: async () => { if (!await act('PATCH', `/api/boards/${b.id}`, { name: input.value })) input.value = b.name; },
        onkeydown: (e) => { if (e.key === 'Enter') input.blur(); } });
      return el('li', {}, input, state.boards.length > 1 && confirmButton('Entfernen', 'Wirklich?', () => act('DELETE', `/api/boards/${b.id}`)));
    })), el('p', { class: 'note' }, 'An jedem Board läuft ein eigenes Spiel. Jedes iPad zeigt ein Board.')),
    el('button', { type: 'button', class: 'second', onclick: () => act('POST', '/api/boards') }, 'Board hinzufügen'),
    el('h2', {}, 'Geräte'),
    el('div', { class: 'links' }, el('a', { href: '/anzeige' }, 'Punkteanzeige für das iPad'), el('a', { href: camera }, 'Kamera am Board (experimentell)')),
    !trusted && fold('zertifikat', 'Safari warnt bei der Kamera?', el('p', {}, 'Tippe auf „Details einblenden“ und dann auf „diese Website öffnen“.'),
      el('p', {}, el('a', { href: '/zertifikat' }, 'Zertifikat laden'), ', um die Warnung dauerhaft loszuwerden. Die Schritte stehen in der README.')),
    state.info.login && confirmButton('Auf diesem Gerät abmelden', 'Wirklich abmelden?', async () => {
      const res = await fetch('/api/logout', { method: 'POST' }).catch(() => null);
      if (res) location.href = '/anmelden'; else toast('Der Server ist nicht erreichbar');
    }),
  ].filter(Boolean);
}

let wasPlaying = null;
live((state) => {
  // Nicht neu zeichnen, während jemand tippt; sonst verliert das Feld den Fokus.
  if (document.activeElement?.tagName === 'INPUT' && ['spieler', 'mehr'].includes(tab) && document.activeElement.value) return;
  if (tab === 'statistik' && wasPlaying !== state.match?.throws) loadStats();
  wasPlaying = state.match?.throws;
  draw();
});
stayAwake();
