import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { applyDart, createMatch, derive, fix, goOn, next, undo } from './engine.js';
import { VOICES } from './speech.js';
import { duels, playerStats } from './stats.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
export const COLORS = ['rot', 'blau', 'gruen', 'lila', 'orange', 'gold'];
const SOUNDS = ['aus', 'punkte', 'rest'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };

// Nur Dateien, die beim Start in public/ liegen, sind abrufbar.
function loadPublic(dir = PUBLIC, prefix = '') {
  const files = {};
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(files, loadPublic(full, `${prefix}/${name}`));
    else files[`${prefix}/${name}`] = full;
  }
  return files;
}

/** Adresse hinter einem Reverse Proxy, zum Beispiel https://darts.example.de. Leer = nur Heimnetz. */
export function cleanPublicUrl(raw = '') {
  const text = raw.trim();
  if (!text) return '';
  const wrong = () => { throw new Error(`PUBLIC_URL ist ungültig: ${text}. Erwartet wird zum Beispiel https://darts.example.de ohne Unterordner.`); };
  let url;
  try { url = new URL(text.includes('://') ? text : `https://${text}`); } catch { wrong(); }
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash || url.username) wrong();
  return url.origin;
}

export function createApp({ store, ports, tls = null, publicHost = '', publicUrl = '', auth = null, speech = null }) {
  const { base, matches } = store;
  const files = loadPublic();
  const pages = { '/': '/index.html', '/anzeige': '/anzeige.html', '/kamera': '/kamera.html', '/anmelden': '/anmelden.html' };
  const open = (path) => ['/anmelden', '/anmelden.js', '/i18n.js', '/style.css', '/icon.png', '/icon-maskable.png', '/manifest.webmanifest', '/anzeige.webmanifest'].includes(path) || path.startsWith('/fonts/');
  const clients = new Set();
  const nameOf = (id) => base.players.find((p) => p.id === id)?.name ?? 'Unbekannt';
  // Jedes Board hat höchstens ein laufendes Spiel. Ältere Spiele ohne Angabe gehören zu Board 1.
  const active = (board) => matches.find((m) => !m.closed && (m.board ?? '1') === board) ?? null;
  const running = (board) => active(board) ?? fail(409, 'Es läuft gerade kein Spiel');
  const boardOf = (id) => base.boards.find((b) => b.id === id) ?? fail(404, 'Dieses Board gibt es nicht');
  // base.color stammt aus der Zeit mit einer Farbe für alle und gilt, bis ein Board eine eigene hat.
  const colorOf = (b) => b.color ?? base.color;
  // Ändern sich die Dateien der Oberfläche, laden offene Geräte sich selbst neu.
  const hash = createHash('sha256');
  for (const name of Object.keys(files).sort()) hash.update(name).update(readFileSync(files[name]));
  const version = hash.digest('hex').slice(0, 12);

  const view = (m) => {
    if (!m) return null;
    const { log, ...s } = derive(m);
    return { id: m.id, ...s, throws: m.darts.length, last: log.at(-1) ?? null, players: s.players.map((p) => ({ ...p, name: nameOf(p.id) })) };
  };
  let rev = Date.now(); // steigt auch über Neustarts hinweg, damit Geräte alte Stände verwerfen
  const snapshot = () => ({
    rev,
    color: base.color,
    players: base.players.filter((p) => !p.archived).map(({ id, name }) => ({ id, name })),
    boards: base.boards.map((b) => ({ id: b.id, name: b.name, color: colorOf(b), sound: b.sound ?? 'aus', voice: b.voice ?? 'frau', match: view(active(b.id)) })),
    info: { version, login: Boolean(auth), url: publicUrl || null, host: publicHost || tls?.lanHost || null, http: ports.http, https: ports.https },
  });
  const publish = () => { rev += 1; const data = `data: ${JSON.stringify(snapshot())}\n\n`; for (const c of clients) c.write(data); };
  const beat = setInterval(() => { for (const c of clients) c.write('event: da\ndata: 1\n\n'); }, 5000);
  beat.unref();

  const checkName = (raw, own, list = base.players) => {
    const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
    if (!name) fail(400, 'Gib einen Namen ein');
    if (name.length > 20) fail(400, 'Der Name darf höchstens 20 Zeichen haben');
    if (list.some((p) => !p.archived && p.id !== own && p.name.toLowerCase() === name.toLowerCase())) fail(400, `${name} gibt es schon`);
    return name;
  };
  const player = (id) => base.players.find((p) => p.id === id && !p.archived) ?? fail(404, 'Diesen Spieler gibt es nicht');
  const checkFree = (players, board) => {
    for (const other of base.boards.filter((b) => b.id !== board)) {
      const m = active(other.id), s = m && derive(m);
      const busy = m && !s.finished && players.find((id) => m.players.some((p, i) => p === id && !s.places.includes(i)));
      if (busy) fail(409, `${nameOf(busy)} spielt gerade an ${other.name}`);
    }
  };
  const start = (body, board) => {
    if (active(board)) fail(409, 'An diesem Board läuft schon ein Spiel');
    if (!Array.isArray(body.players) || body.players.some((id) => !base.players.some((p) => p.id === id && !p.archived))) fail(400, 'Diesen Spieler gibt es nicht');
    checkFree(body.players, board);
    const m = { id: randomUUID(), board, startedAt: Date.now(), ...createMatch(body) };
    store.addMatch(m);
    return { id: m.id };
  };
  const change = (fn) => (body, board) => { const m = running(board); fn(m, body); store.saveMatch(m); return { ok: true }; };
  const close = (m) => { if (m.darts.length) { m.closed = true; store.saveMatch(m); } else store.removeMatch(m); };

  const routes = {
    'GET /api/state': () => snapshot(),
    'GET /api/stats': () => ({
      players: snapshot().players.map((p) => ({ ...p, stats: playerStats(p.id, matches) })),
      duels: duels(matches),
      matches: matches.filter((m) => m.darts.length).slice(-15).reverse().map((m) => {
        const s = derive(m);
        return { id: m.id, type: m.type, config: m.config, startedAt: m.startedAt, running: !m.closed,
          winner: s.winner !== null ? nameOf(m.players[s.winner]) : null, players: s.players.map((p) => ({ name: nameOf(p.id), legs: p.legs, hits: p.hits })) };
      }),
    }),
    'POST /api/players': (body) => {
      const p = { id: randomUUID(), name: checkName(body.name) };
      base.players.push(p); store.saveBase();
      return p;
    },
    'PATCH /api/players/:id': (body, id) => { const p = player(id); p.name = checkName(body.name, id); store.saveBase(); return p; },
    'DELETE /api/players/:id': (body, id) => {
      const p = player(id);
      if (base.boards.some((b) => active(b.id)?.players.includes(id))) fail(409, `${p.name} spielt gerade mit. Beende zuerst das Spiel.`);
      p.archived = true; store.saveBase();
      return { ok: true };
    },
    'POST /api/boards': (body) => {
      if (base.boards.length >= 12) fail(400, 'Mehr als 12 Boards gehen nicht');
      const id = String(Math.max(...base.boards.map((b) => Number(b.id)), ...matches.map((m) => Number(m.board ?? 1))) + 1);
      let n = base.boards.length + 1;
      while (base.boards.some((b) => b.name === `Board ${n}`)) n += 1;
      const board = { id, name: checkName(body.name ?? `Board ${n}`, null, base.boards), color: colorOf(base.boards[0]) };
      base.boards.push(board); store.saveBase();
      return board;
    },
    'PATCH /api/boards/:id': (body, id) => {
      const b = boardOf(id);
      const name = body.name === undefined ? b.name : checkName(body.name, id, base.boards);
      if (body.color !== undefined && !COLORS.includes(body.color)) fail(400, 'Diese Farbe gibt es nicht');
      if (body.sound !== undefined && !SOUNDS.includes(body.sound)) fail(400, 'Diese Ansage gibt es nicht');
      if (body.voice !== undefined && !Object.hasOwn(VOICES, body.voice)) fail(400, 'Diese Stimme gibt es nicht');
      if (body.sound) b.sound = body.sound;
      if (body.voice) b.voice = body.voice;
      b.name = name; b.color = body.color ?? colorOf(b); store.saveBase();
      return b;
    },
    'DELETE /api/boards/:id': (body, id) => {
      const b = boardOf(id);
      if (active(id)) fail(409, `An ${b.name} läuft gerade ein Spiel`);
      if (base.boards.length === 1) fail(409, 'Ein Board muss bleiben');
      base.boards.splice(base.boards.indexOf(b), 1); store.saveBase();
      return { ok: true };
    },
    'POST /match': (body, board) => start(body, board),
    'POST /match/dart': change((m, body) => applyDart(m, body)),
    'POST /match/undo': change((m) => undo(m)),
    'POST /match/next': change((m) => next(m)),
    'POST /match/weiter': change((m) => goOn(m)),
    'POST /match/fix': change((m, body) => fix(m, body)),
    'POST /match/end': (body, board) => { close(running(board)); return { ok: true }; },
    'POST /match/rematch': (body, board) => {
      const m = running(board);
      if (!derive(m).finished) fail(409, 'Das Spiel läuft noch');
      const [first, ...rest] = m.players;
      checkFree(m.players, board);
      close(m);
      return start({ type: m.type, config: m.config, players: [...rest, first] }, board);
    },
    'DELETE /api/matches/:id': (body, id) => {
      const m = matches.find((x) => x.id === id && x.closed) ?? fail(404, 'Dieses Spiel gibt es nicht');
      store.removeMatch(m);
      return { ok: true };
    },
  };

  const readBody = async (req) => {
    if (req.method === 'GET') return {};
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 20000) fail(413, 'Anfrage zu groß'); chunks.push(c); }
    if (!size) return {};
    // Erzwingt bei fremden Webseiten eine CORS-Prüfung, die hier immer fehlschlägt.
    if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'JSON erwartet');
    let body;
    try { body = JSON.parse(Buffer.concat(chunks)); } catch { fail(400, 'Ungültiges JSON'); }
    return body && typeof body === 'object' ? body : fail(400, 'Ungültige Anfrage');
  };
  const sameOrigin = (req) => {
    const { origin, host } = req.headers;
    if (origin && origin !== publicUrl && origin !== `http://${host}` && origin !== `https://${host}`) fail(403, 'Fremde Herkunft');
  };

  const boardQuery = (url) => (/^\d{1,6}$/.test(url.searchParams.get('board') ?? '') ? `?board=${url.searchParams.get('board')}` : '');

  async function handle(req, res) {
    const json = (status, data) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
    try {
      const url = new URL(req.url, 'http://x');
      const path = url.pathname;
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      tls?.learn(host)?.catch((e) => console.error('Zertifikat:', e.message));

      if (path === '/api/gesund') return json(200, { ok: true });
      if (path === '/api/login' && req.method === 'POST') {
        sameOrigin(req);
        const body = await readBody(req);
        const result = auth ? auth.login(body.password, body.stay === true, Boolean(req.socket.encrypted) || Boolean(req.headers.origin?.startsWith('https:'))) : { status: 200 };
        if (result.cookie) res.setHeader('set-cookie', result.cookie);
        return json(result.status, result.error ? { error: result.error } : { ok: true });
      }
      if (auth && !open(path)) {
        const session = auth.session(req);
        if (!session) {
          if (!Object.hasOwn(pages, path)) fail(401, 'Bitte melde dich an');
          res.writeHead(302, { location: `/anmelden?ziel=${encodeURIComponent(path + boardQuery(url))}`, 'cache-control': 'no-store' });
          return res.end();
        }
        const renewed = Object.hasOwn(pages, path) && auth.renew(session);
        if (renewed) res.setHeader('set-cookie', renewed);
        if (path === '/api/logout' && req.method === 'POST') {
          sameOrigin(req);
          res.setHeader('set-cookie', auth.clear());
          return json(200, { ok: true });
        }
      }
      if (path === '/api/events') {
        req.socket.setNoDelay(true);
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        res.write(`retry: 1500\ndata: ${JSON.stringify(snapshot())}\n\n`);
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (path === '/api/qr.svg') {
        const local = /^(localhost|127\.)/.test(host);
        const target = publicHost || (local ? tls?.lanHost : host);
        if (!publicUrl && !target) fail(404, 'Heimnetz-Adresse noch unbekannt');
        const svg = await QRCode.toString(`${publicUrl || `http://${target}:${ports.http}`}/${boardQuery(url)}`, { type: 'svg', margin: 2 });
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
        return res.end(svg);
      }
      if (path === '/api/voice') {
        const [text, voice, lang] = ['text', 'voice', 'lang'].map((k) => url.searchParams.get(k));
        if (!speech) fail(503, 'Diese Ansage ist gerade nicht möglich');
        if (!speech.valid(text, voice, lang)) fail(400, 'Ungültige Anfrage');
        const wav = await speech.get(text, voice, lang).catch((e) => { console.error('Ansage:', e.message); return fail(503, 'Diese Ansage ist gerade nicht möglich'); });
        res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'private, max-age=2592000' });
        return res.end(wav);
      }
      if (path === '/zertifikat' && tls) {
        res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="basic-darts.crt"' });
        return res.end(tls.ca);
      }
      if (path.startsWith('/api/')) {
        const direct = `${req.method} ${path}`;
        // /api/boards/2/match/dart wird zur Regel "POST /match/dart" für Board 2
        const [, board, action] = /^\/api\/boards\/([^/]+)(\/match(?:\/\w+)?)$/.exec(path) ?? [];
        const [, , group, single] = path.split('/'), id = board ?? single;
        const key = action ? `${req.method} ${action}` : Object.hasOwn(routes, direct) ? direct : `${req.method} /api/${group}/:id`;
        const route = Object.hasOwn(routes, key) ? routes[key] : null;
        if (action) boardOf(board);
        if (!route) fail(404, 'Nicht gefunden');
        if (req.method !== 'GET') sameOrigin(req);
        const result = route(await readBody(req), id);
        if (req.method === 'GET') return json(200, result);
        publish();
        return json(200, { ...result, state: snapshot() }); // der Auslöser muss nicht auf die Live-Verbindung warten
      }
      const file = req.method === 'GET' && files[Object.hasOwn(pages, path) ? pages[path] : path];
      if (!file) fail(404, 'Nicht gefunden');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': path.startsWith('/fonts/') ? 'max-age=31536000' : 'no-cache' });
      res.end(readFileSync(file));
    } catch (e) {
      // Regelverstöße aus der Spiellogik sind Eingabefehler, keine Serverfehler.
      if (!res.headersSent) json(e.status ?? 400, { error: e.message }); else res.end();
    }
  }
  return { handle, snapshot, close: () => { speech?.close(); clearInterval(beat); for (const c of clients) c.end(); } };
}
