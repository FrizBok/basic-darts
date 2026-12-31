// Gemeinsames für Eingabe, Anzeige und Kamera.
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
export const num = (v, digits = 1) => (v === null || v === undefined ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
export const dartName = (d) => !d ? '' : d.m === 0 ? '0' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : `${['', 'D', 'T'][d.m - 1]}${d.n}`;
/** Zeile mit den Darts, die zum Ausmachen nötig sind. Leer, wenn es noch keinen Weg gibt. */
export const checkoutLine = (p) => el('p', { class: 'checkout' }, p.checkout && ['Checkout ', el('strong', {}, p.checkout.map(dartName).join('  '))]);
export const COLORS = { rot: 'Rot', blau: 'Blau', gruen: 'Grün', lila: 'Lila', orange: 'Orange', gold: 'Gold' };
export function gameName({ type, config }) {
  const legs = config.legs > 1 ? `, ${config.legs} Legs zum Sieg` : '';
  return type === 'x01' ? `${config.start} ${{ single: 'Single', double: 'Double', master: 'Master' }[config.out]} out${legs}`
    : `Cricket${config.mode === 'cutthroat' ? ' Cut-throat' : ''}${legs}`;
}

/** Anmeldung abgelaufen: zur Anmeldeseite und danach hierher zurück. */
const toLogin = () => { location.href = `/anmelden?ziel=${encodeURIComponent(location.pathname)}`; };

let state = null;
const listeners = new Set();
function accept(next) {
  if (state && next.rev < state.rev) return;
  state = next;
  document.documentElement.dataset.color = localStorage.color = next.color;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  for (const fn of listeners) fn(next);
}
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
  document.body.append(el('p', { class: 'offline-note', role: 'status' }, 'Keine Verbindung zum Server. Neuer Versuch läuft.'));
}

// Anfragen laufen streng nacheinander, damit schnelle Tipper die Reihenfolge behalten.
let queue = Promise.resolve();
export function send(method, path, body = {}) {
  const run = queue.then(async () => {
    const res = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .catch(() => { throw new Error('Der Server ist nicht erreichbar'); });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) toLogin();
    if (!res.ok) throw new Error(data.error ?? 'Das hat nicht geklappt');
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
export const act = (...args) => send(...args).catch((e) => { toast(e.message); return null; });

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
export function markSymbol(count) {
  const g = svg('svg', { viewBox: '0 0 40 40', class: 'mark', 'aria-hidden': 'true' });
  if (count >= 1) g.append(svg('path', { d: 'M9 31 31 9' }));
  if (count >= 2) g.append(svg('path', { d: 'M9 9 31 31' }));
  if (count >= 3) g.append(svg('circle', { cx: 20, cy: 20, r: 17 }));
  return g;
}
