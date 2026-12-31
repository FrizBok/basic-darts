import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import { openStore } from '../src/store.js';

const DAY = 86400000;
async function boot(t, { password = 'dartabend', dir = mkdtempSync(join(tmpdir(), 'darts-auth-')) } = {}) {
  const clock = { now: Date.now() };
  const app = createApp({ store: openStore(dir), ports: { http: 8080, https: 8443 }, auth: createAuth({ dir, password, now: () => clock.now }) });
  const server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { app.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true }); });
  const get = (path, cookie = '') => fetch(base + path, { headers: { cookie }, redirect: 'manual' });
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const login = async (stay = true, headers) => {
    const res = await post('/api/login', { password, stay }, headers);
    const set = res.headers.get('set-cookie') ?? '';
    return { res, set, cookie: set.split(';')[0] };
  };
  return { get, post, login, clock, dir, base };
}

test('Ohne Anmeldung sind Seiten, Daten und Live-Verbindung zu', async (t) => {
  const { get, post } = await boot(t);
  const page = await get('/anzeige');
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/anmelden?ziel=%2Fanzeige');
  assert.equal((await get('/anzeige?board=2&x=1')).headers.get('location'), '/anmelden?ziel=%2Fanzeige%3Fboard%3D2');
  for (const path of ['/api/state', '/api/stats', '/api/events', '/api/qr.svg']) assert.equal((await get(path)).status, 401, path);
  assert.equal((await post('/api/players', { name: 'X' })).status, 401);
  for (const path of ['/anmelden', '/anmelden.js', '/style.css', '/api/gesund']) assert.equal((await get(path)).status, 200, path);
});

test('Richtiges Passwort öffnet alles, falsches nicht', async (t) => {
  const { get, post, login } = await boot(t);
  const bad = await post('/api/login', { password: 'falsch' });
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get('set-cookie'), null);
  const { cookie } = await login();
  assert.equal((await get('/', cookie)).status, 200);
  assert.equal((await get('/api/state', cookie)).status, 200);
});

test('Angemeldet bleiben hält ein Jahr und verlängert sich beim Öffnen', async (t) => {
  const { get, login, clock } = await boot(t);
  const { cookie, set } = await login(true);
  assert.match(set, /Max-Age=31536000/); assert.match(set, /HttpOnly/); assert.match(set, /SameSite=Lax/);
  clock.now += 300 * DAY;
  const page = await get('/', cookie);
  assert.equal(page.status, 200);
  const renewed = page.headers.get('set-cookie').split(';')[0];
  clock.now += 100 * DAY;
  assert.equal((await get('/api/state', renewed)).status, 200);
  assert.equal((await get('/api/state', cookie)).status, 401);
});

test('Ohne Angemeldet bleiben endet die Anmeldung spätestens nach zwölf Stunden', async (t) => {
  const { get, login, clock } = await boot(t);
  const { cookie, set } = await login(false);
  assert.doesNotMatch(set, /Max-Age/);
  assert.equal((await get('/', cookie)).headers.get('set-cookie'), null);
  clock.now += DAY / 2 + 1000;
  assert.equal((await get('/api/state', cookie)).status, 401);
});

test('Manipulierte Cookies gelten nicht', async (t) => {
  const { get, login } = await boot(t);
  const { cookie } = await login();
  for (const bad of [cookie.slice(0, -2) + 'xx', cookie.replace(/=\d/, '=9'), 'darts=', 'darts=a.b.c']) assert.equal((await get('/api/state', bad)).status, 401, bad);
});

test('Anmeldung übersteht einen Neustart, ein neues Passwort meldet alle ab', async (t) => {
  const first = await boot(t);
  const { cookie } = await first.login();
  const second = await boot(t, { dir: first.dir });
  assert.equal((await second.get('/api/state', cookie)).status, 200);
  const third = await boot(t, { dir: first.dir, password: 'neues-wort' });
  assert.equal((await third.get('/api/state', cookie)).status, 401);
});

test('HTTPS bekommt ein eigenes Secure-Cookie', async (t) => {
  const { get, login, base } = await boot(t);
  const { set, cookie } = await login(true, { origin: base.replace('http:', 'https:') });
  assert.match(set, /; Secure/);
  assert.equal((await get('/api/state', cookie)).status, 200);
});

test('Nach vielen Fehlversuchen ist Raten gesperrt, Angemeldete bleiben drin', async (t) => {
  const { get, post, login, clock } = await boot(t);
  const { cookie } = await login();
  for (let i = 0; i < 20; i++) assert.equal((await post('/api/login', { password: `x${i}` })).status, 401);
  assert.equal((await post('/api/login', { password: 'dartabend' })).status, 429);
  assert.equal((await get('/api/state', cookie)).status, 200);
  clock.now += 11 * 60000;
  assert.equal((await login()).res.status, 200);
});

test('Abmelden löscht das Cookie', async (t) => {
  const { post, login } = await boot(t);
  const { cookie } = await login();
  const res = await post('/api/logout', {}, { cookie });
  assert.match(res.headers.getSetCookie().join('\n'), /darts=; Path=\/; HttpOnly; SameSite=Lax; Max-Age=0/);
});

test('Ohne Passwort bleibt alles offen, zu kurze werden abgelehnt', async (t) => {
  const { get } = await boot(t, { password: '' });
  assert.equal((await get('/api/state')).status, 200);
  assert.throws(() => createAuth({ dir: tmpdir(), password: '1234' }), /mindestens 6/);
});

test('Installierte Apps finden Beschreibung und Symbole ohne Anmeldung, Eingabe und Anzeige starten getrennt', async (t) => {
  const { get } = await boot(t), ids = [];
  for (const [file, start] of [['/manifest.webmanifest', '/'], ['/anzeige.webmanifest', '/anzeige']]) {
    const res = await get(file);
    assert.equal(res.status, 200, file);
    const app = await res.json();
    assert.equal(app.start_url, start); ids.push(app.id);
    assert.ok(app.icons.some((i) => i.purpose === 'maskable'));
    for (const icon of app.icons) assert.equal((await get(icon.src)).status, 200, icon.src);
  }
  assert.notEqual(ids[0], ids[1]);
});
