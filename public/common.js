// Gemeinsames für Eingabe, Anzeige und Kamera.
import { locale, t, translate } from './i18n.js';

export function el(tag, props = {}, ...children) {
  const node = document.createElementNS(props.svg ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xhtml', tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'svg' || v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
export const svg = (tag, props, ...children) => el(tag, { ...props, svg: true }, ...children);
export const num = (v, digits = 1) => (v === null || v === undefined ? '–' : v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
export const dartName = (d) => !d ? '' : d.m === 0 ? 'Miss' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : `${['', 'D', 'T'][d.m - 1]}${d.n}`;
export const COLORS = { rot: t('Rot'), blau: t('Blau'), gruen: t('Grün'), lila: t('Lila'), orange: t('Orange'), gold: t('Gold') };
export const LEVELS = { leicht: t('Leicht'), mittel: t('Mittel'), schwer: t('Schwer') };
export function gameName({ type, config }) {
  if (type === 'checkout') return t('Training {level}, {n} Runden', { level: LEVELS[config.level], n: config.rounds });
  const legs = config.legs > 1 ? t(', {n} Legs zum Sieg', { n: config.legs }) : '';
  return type === 'x01' ? `${config.start} ${{ single: 'Single', double: 'Double', master: 'Master' }[config.out]} out${legs}`
    : `Cricket${config.mode === 'cutthroat' ? ' Cut-throat' : ''}${legs}`;
}

/** Anmeldung abgelaufen: zur Anmeldeseite und danach hierher zurück. */
const toLogin = () => { location.href = `/anmelden?ziel=${encodeURIComponent(location.pathname + location.search)}`; };

// Jedes Gerät gehört zu einem Board. Der QR-Code auf dem Tablet bringt es als ?board=2 mit.
const asked = new URLSearchParams(location.search).get('board');
if (asked) { localStorage.board = asked; history.replaceState(null, '', location.pathname); }

let raw = null, state = null, shown = '';
const listeners = new Set();
/** Sicht dieses Geräts: das eigene Board mit seinem Spiel, von den anderen nur, wer dort spielt. */
function build() {
  const { rev, boards, ...rest } = raw;
  if (boards.length === 1) localStorage.board = boards[0].id;
  const own = boards.find((b) => b.id === localStorage.board) ?? null;
  return { ...rest, color: own?.color ?? rest.color, board: own && { id: own.id, name: own.name, sound: own.sound, voice: own.voice }, match: own?.match ?? null,
    boards: boards.map(({ id, name, color, sound, voice, match }) => {
      const busy = match && !match.finished ? match.players.filter((p, i) => !match.places.includes(i)) : null;
      return { id, name, color, sound, voice, playing: busy?.map((p) => p.name) ?? null, taken: busy?.map((p) => p.id) ?? [] };
    }) };
}
function refresh() {
  const next = build(), print = JSON.stringify(next);
  // Würfe an anderen Boards ändern hier nichts und dürfen nichts neu zeichnen.
  if (print === shown) return;
  shown = print; state = next;
  document.documentElement.dataset.color = localStorage.color = next.color;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  for (const fn of listeners) fn(next);
}
function accept(next) {
  if (raw && next.rev < raw.rev) return;
  if (raw && raw.info.version !== next.info.version) { location.reload(); return; }
  raw = next;
  refresh();
}
export function chooseBoard(id) { localStorage.board = id; refresh(); }
export const current = () => state;

/** Live-Verbindung: Der Server schickt jede Änderung sofort. Bleibt es zu lange still, wird neu verbunden. */
export function live(fn) {
  listeners.add(fn);
  let source, lastSign = 0;
  const offline = (on) => { document.body.classList.toggle('offline', on); };
  const connect = () => {
    source?.close();
    lastSign = Date.now();
    source = new EventSource('/api/events');
    source.onmessage = (e) => { lastSign = Date.now(); offline(false); accept(JSON.parse(e.data)); };
    source.addEventListener('da', () => { lastSign = Date.now(); offline(false); });
    source.onerror = () => {
      offline(true);
      // Die Live-Verbindung nennt keinen Grund, deshalb kurz nachfragen.
      fetch('/api/state', { cache: 'no-store' }).then((r) => { if (r.status === 401) toLogin(); }).catch(() => {});
    };
  };
  connect();
  setInterval(() => { if (Date.now() - lastSign > 12000) { offline(true); connect(); } }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) connect(); });
  document.body.append(el('p', { class: 'offline-note', role: 'status' }, t('Keine Verbindung zum Server. Neuer Versuch läuft.')));
}

// Anfragen laufen streng nacheinander, damit schnelle Tipper die Reihenfolge behalten.
let queue = Promise.resolve();
export function send(method, path, body = {}) {
  const run = queue.then(async () => {
    const res = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => { throw new Error(t('Der Server ist nicht erreichbar')); });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) toLogin();
    if (!res.ok) throw new Error(translate(data.error ?? t('Das hat nicht geklappt')));
    accept(data.state);
    return data;
  });
  queue = run.catch(() => {});
  return run;
}
let toastTimer;
export function toast(message) {
  document.querySelector('.toast')?.remove();
  document.body.append(el('p', { class: 'toast', role: 'alert' }, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => document.querySelector('.toast')?.remove(), 3500);
}
/** Aktion im Spiel am eigenen Board */
export const play = (action = '', body) => act('POST', `/api/boards/${state.board.id}/match${action}`, body);
export const act = (...args) => send(...args).catch((e) => { toast(e.message); return null; });

/** Liste aller Boards zum Antippen */
export const boardList = (s, pick) => el('div', { class: 'board-list' }, s.boards.map((b) => el('button', { type: 'button', 'aria-pressed': String(b.id === s.board?.id),
  onclick: () => pick(b.id) }, el('strong', {}, b.name), el('span', {}, b.playing ? b.playing.join(', ') : t('frei')))));

// Chrome auf Android bietet die Installation als App an. Safari kennt das nicht, dort bleibt der Knopf weg.
let offer = null;
const offered = new Set();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; for (const fn of offered) fn(); });
addEventListener('appinstalled', () => { offer = null; for (const fn of offered) fn(); });
export const onInstall = (fn) => offered.add(fn);
export const installButton = (cls) => offer && el('button', { type: 'button', class: cls, onclick: async (e) => {
  const now = offer;
  offer = null; e.currentTarget.remove();
  await now.prompt();
} }, t('Als App installieren'));

/** Bildschirm wach halten. Safari erlaubt das nur über HTTPS. */
export function stayAwake() {
  const ask = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); };
  ask();
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('pointerdown', ask, { once: true });
}

const unfolded = new Set();
/** Aufklappbarer Bereich, der beim Neuzeichnen offen bleibt. */
export function fold(id, label, ...content) {
  return el('details', { class: 'fold', open: unfolded.has(id), ontoggle: (e) => { if (e.target.open) unfolded.add(id); else unfolded.delete(id); } },
    el('summary', {}, label), el('div', { class: 'fold-body' }, content));
}
export const unfold = (id, on) => { if (on) unfolded.add(id); else unfolded.delete(id); };

/** Zwei-Schritt-Knopf für endgültige Aktionen, ohne Systemdialog. */
export function confirmButton(label, sure, run, cls = 'plain') {
  let timer;
  const b = el('button', { type: 'button', class: cls, onclick: () => {
    if (b.dataset.armed) { clearTimeout(timer); delete b.dataset.armed; b.textContent = label; run(); return; }
    b.dataset.armed = '1'; b.textContent = sure;
    timer = setTimeout(() => { delete b.dataset.armed; b.textContent = label; }, 3500);
  } }, label);
  return b;
}
export const trainingResult = (m) => (m.players.length === 1 ? t('{n} von {total} geschafft', { n: m.players[0].hits, total: m.config.rounds })
  : m.winner === null ? t('Unentschieden') : t('{name} gewinnt', { name: m.players[m.winner].name }));
/** Platz eines Spielers, der schon fertig ist, sonst null */
export const placeOf = (m, i) => (m.places.includes(i) ? t('{n}. Platz', { n: m.places.indexOf(i) + 1 }) : null);
/** Bisherige Rangliste. Ist nur noch einer übrig, steht auch sein Platz fest. */
export const ranking = (m) => {
  const open = m.players.map((p, i) => i).filter((i) => !m.places.includes(i));
  return el('ol', { class: 'ranking' }, [...m.places, ...(open.length === 1 ? open : [])].map((i, k) => el('li', {}, el('span', {}, `${k + 1}.`), m.players[i].name, m.type === 'checkout' && el('small', {}, t('{n} von {total}', { n: m.players[i].hits, total: m.config.rounds })))));
};
export function markSymbol(count) {
  const g = svg('svg', { viewBox: '0 0 40 40', class: 'mark', 'aria-hidden': 'true' });
  if (count >= 1) g.append(svg('path', { d: 'M9 31 31 9' }));
  if (count >= 2) g.append(svg('path', { d: 'M9 9 31 31' }));
  if (count >= 3) g.append(svg('circle', { cx: 20, cy: 20, r: 17 }));
  return g;
}
