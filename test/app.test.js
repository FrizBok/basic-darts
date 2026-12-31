import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import http from 'node:http';
import { createApp, cleanPublicUrl } from '../src/app.js';
import { openStore } from '../src/store.js';
import { isLanHost, createTls } from '../src/tls.js';

async function boot(t, dir = mkdtempSync(join(tmpdir(), 'darts-')), options = {}) {
  const app = createApp({ store: openStore(dir), ports: { http: 8080, https: 8443 }, ...options });
  const server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { app.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true }); });
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { base, call, dir };
}
const setup = async (call) => {
  const a = (await call('POST', '/api/players', { name: 'Anna' })).body.id;
  const b = (await call('POST', '/api/players', { name: 'Ben' })).body.id;
  await call('POST', '/api/boards/1/match', { type: 'x01', players: [a, b], config: { start: 101 } });
  return [a, b];
};

test('Spieler anlegen, umbenennen, entfernen; doppelte und leere Namen ablehnen', async (t) => {
  const { call } = await boot(t);
  const { body } = await call('POST', '/api/players', { name: '  Anna ' });
  assert.equal(body.name, 'Anna');
  assert.equal((await call('POST', '/api/players', { name: 'anna' })).status, 400);
  assert.equal((await call('POST', '/api/players', { name: ' ' })).status, 400);
  await call('PATCH', `/api/players/${body.id}`, { name: 'Anne' });
  assert.equal((await call('GET', '/api/state')).body.players[0].name, 'Anne');
  await call('DELETE', `/api/players/${body.id}`);
  assert.equal((await call('GET', '/api/state')).body.players.length, 0);
});

test('Ein Match läuft über die API und überlebt einen Neustart', async (t) => {
  const { call, dir } = await boot(t);
  await setup(call);
  await call('POST', '/api/boards/1/match/dart', { n: 17, m: 3 });
  let s = (await call('GET', '/api/state')).body.boards[0].match;
  assert.equal(s.players[0].remaining, 50);
  assert.equal(s.players[0].name, 'Anna');
  const again = createApp({ store: openStore(dir), ports: { http: 1, https: 2 } });
  assert.equal(again.snapshot().boards[0].match.players[0].remaining, 50);
  again.close();
  await call('POST', '/api/boards/1/match/dart', { n: 25, m: 2 });
  s = (await call('GET', '/api/state')).body.boards[0].match;
  assert.equal(s.finished, true);
  const stats = (await call('GET', '/api/stats')).body;
  assert.equal(stats.players.find((p) => p.name === 'Anna').stats.wins, 1);
  assert.equal(stats.matches[0].winner, 'Anna');
});

test('Zweites Match wird abgelehnt, solange eines läuft; Revanche startet mit Tausch', async (t) => {
  const { call } = await boot(t);
  const [a, b] = await setup(call);
  assert.equal((await call('POST', '/api/boards/1/match', { type: 'cricket', players: [a, b] })).status, 409);
  await call('POST', '/api/boards/1/match/dart', { n: 17, m: 3 });
  assert.equal((await call('POST', '/api/boards/1/match/rematch')).status, 409);
  await call('POST', '/api/boards/1/match/dart', { n: 25, m: 2 });
  await call('POST', '/api/boards/1/match/rematch');
  const { match } = (await call('GET', '/api/state')).body.boards[0];
  assert.deepEqual(match.players.map((p) => p.id), [b, a]);
});

test('Leeres Match hinterlässt beim Beenden keine Spuren', async (t) => {
  const { call } = await boot(t);
  await setup(call);
  await call('POST', '/api/boards/1/match/end');
  assert.equal((await call('GET', '/api/state')).body.boards[0].match, null);
  assert.equal((await call('GET', '/api/stats')).body.matches.length, 0);
});

test('Unbekannte Spieler, falsche Farben, falscher Inhaltstyp und Pfad-Tricks werden abgelehnt', async (t) => {
  const { call, base } = await boot(t);
  assert.equal((await call('POST', '/api/boards/1/match', { type: 'x01', players: ['nope'] })).status, 400);
  assert.equal((await call('PATCH', '/api/boards/1', { color: 'pink' })).status, 400);
  assert.equal((await call('PATCH', '/api/boards/1', { color: 'gold' })).status, 200);
  assert.equal((await fetch(base + '/api/players', { method: 'POST', body: '{"name":"x"}' })).status, 415);
  const raw = await new Promise((r) => http.get(base + '/%2e%2e/package.json', (res) => { res.resume(); r(res.statusCode); }));
  assert.equal(raw, 404);
});

test('Live-Verbindung liefert Änderungen sofort', async (t) => {
  const { call, base } = await boot(t);
  const res = await fetch(base + '/api/events');
  const reader = res.body.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await read(), /"color":"rot"/);
  await call('PATCH', '/api/boards/1', { color: 'lila' });
  assert.match(await read(), /"color":"lila"/);
  await setup(call);
  for (let i = 0; i < 3; i++) await read();
  await call('POST', '/api/boards/1/match/dart', { n: 20, m: 3 });
  assert.match(await read(), /"remaining":41/);
  await call('POST', '/api/boards/1/match/undo');
  assert.doesNotMatch(await read(), /"remaining":41/, 'Zurück erscheint ebenfalls sofort');
  await reader.cancel();
});

test('Nur Heimnetz-Adressen kommen ins Zertifikat', async (t) => {
  for (const h of ['192.168.1.20', '10.0.0.4', '172.20.1.1', 'nas.local', 'laptop', 'nas.fritz.box']) assert.ok(isLanHost(h), h);
  for (const h of ['8.8.8.8', 'evil.com', '172.32.0.1', '999.168.1.1', '', 'a b']) assert.ok(!isLanHost(h), h);
  const dir = mkdtempSync(join(tmpdir(), 'darts-tls-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tls = await createTls(dir);
  await tls.learn('192.168.1.20');
  const cert = new X509Certificate(tls.options.cert), ca = new X509Certificate(tls.ca);
  assert.equal(cert.checkIP('192.168.1.20'), '192.168.1.20');
  assert.ok(cert.verify(ca.publicKey));
  assert.ok(ca.ca && !cert.ca);
  assert.ok(cert.checkIssued(ca));
  assert.equal((await createTls(dir)).ca, tls.ca, 'CA bleibt nach Neustart gleich');
});

test('Hinter einem Proxy zählt die eigene Domain, auch wenn der Host-Header fehlt', async (t) => {
  const { base, call } = await boot(t, undefined, { publicUrl: 'https://darts.example.de' });
  const post = (origin) => fetch(base + '/api/players', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ name: 'Anna' }) });
  assert.equal((await post('https://fremd.example.de')).status, 403);
  assert.equal((await post('https://darts.example.de')).status, 200);
  assert.equal((await call('GET', '/api/state')).body.info.url, 'https://darts.example.de');
  assert.equal((await fetch(base + '/api/qr.svg')).status, 200);
});

test('Öffentliche Adresse wird vereinheitlicht und geprüft', () => {
  assert.equal(cleanPublicUrl(' https://darts.example.de/ '), 'https://darts.example.de');
  assert.equal(cleanPublicUrl('darts.example.de'), 'https://darts.example.de');
  assert.equal(cleanPublicUrl(''), '');
  assert.throws(() => cleanPublicUrl('https://darts.example.de/unterordner'), /PUBLIC_URL/);
  assert.throws(() => cleanPublicUrl('ftp://x'), /PUBLIC_URL/);
});

test('Zwei Boards spielen unabhängig voneinander', async (t) => {
  const { call } = await boot(t);
  const id = async (name) => (await call('POST', '/api/players', { name })).body.id;
  const [a, b, c, d] = [await id('Anna'), await id('Ben'), await id('Cem'), await id('Dora')];
  const two = (await call('POST', '/api/boards', {})).body;
  assert.equal(two.name, 'Board 2');
  await call('POST', '/api/boards/1/match', { type: 'x01', players: [a, b], config: { start: 301 } });
  assert.equal((await call('POST', `/api/boards/${two.id}/match`, { type: 'x01', players: [a, c], config: { start: 501 } })).status, 409, 'Anna spielt schon');
  assert.equal((await call('POST', `/api/boards/${two.id}/match`, { type: 'x01', players: [c, d], config: { start: 501 } })).status, 200);
  await call('POST', '/api/boards/1/match/dart', { n: 20, m: 3 });
  await call('POST', `/api/boards/${two.id}/match/dart`, { n: 19, m: 1 });
  const rest = async () => (await call('GET', '/api/state')).body.boards.map((x) => x.match?.players[0].remaining ?? null);
  assert.deepEqual(await rest(), [241, 482]);
  await call('POST', `/api/boards/${two.id}/match/undo`);
  assert.deepEqual(await rest(), [241, 501]);
  await call('POST', '/api/boards/1/match/end');
  assert.deepEqual(await rest(), [null, 501]);
});

test('Boards umbenennen und entfernen, aber nie das letzte oder ein bespieltes', async (t) => {
  const { call } = await boot(t);
  await setup(call);
  const two = (await call('POST', '/api/boards', { name: 'Keller' })).body;
  assert.equal((await call('POST', '/api/boards', { name: 'keller' })).status, 400);
  assert.equal((await call('PATCH', `/api/boards/${two.id}`, { name: 'Garage' })).body.name, 'Garage');
  assert.equal((await call('DELETE', '/api/boards/1')).status, 409, 'dort läuft ein Spiel');
  assert.equal((await call('DELETE', `/api/boards/${two.id}`)).status, 200);
  await call('POST', '/api/boards/1/match/end');
  assert.equal((await call('DELETE', '/api/boards/1')).status, 409, 'letztes Board');
  assert.equal((await call('POST', '/api/boards/9/match/undo')).status, 404);
});

test('Ein Spiel aus der Zeit vor den Boards läuft auf Board 1 weiter', async (t) => {
  const { call, dir } = await boot(t);
  await setup(call);
  const store = openStore(dir);
  delete store.matches[0].board; store.saveMatch(store.matches[0]);
  const old = createApp({ store: openStore(dir), ports: { http: 1, https: 2 } });
  assert.equal(old.snapshot().boards[0].match.players.length, 2);
  old.close();
});

test('Nach dem Spielende darf man an einem anderen Board weiterspielen', async (t) => {
  const { call } = await boot(t);
  const [a, b] = await setup(call);
  const two = (await call('POST', '/api/boards', {})).body;
  await call('POST', '/api/boards/1/match/dart', { n: 17, m: 3 });
  await call('POST', '/api/boards/1/match/dart', { n: 25, m: 2 });
  assert.equal((await call('POST', `/api/boards/${two.id}/match`, { type: 'cricket', players: [a, b] })).status, 200);
  assert.equal((await call('POST', '/api/boards/1/match/rematch')).status, 409);
  assert.ok((await call('GET', '/api/state')).body.boards[0].match, 'abgelehnte Revanche lässt das alte Spiel stehen');
});

test('Weiterspielen über die API: Sieger ist frei für ein anderes Board, die übrigen nicht', async (t) => {
  const { call } = await boot(t);
  const ids = [];
  for (const name of ['Anna', 'Ben', 'Cem']) ids.push((await call('POST', '/api/players', { name })).body.id);
  const two = (await call('POST', '/api/boards', {})).body;
  await call('POST', '/api/boards/1/match', { type: 'x01', players: ids, config: { start: 101 } });
  assert.equal((await call('POST', '/api/boards/1/match/weiter')).status, 400);
  await call('POST', '/api/boards/1/match/dart', { n: 17, m: 3 });
  await call('POST', '/api/boards/1/match/dart', { n: 25, m: 2 });
  const { status, body } = await call('POST', '/api/boards/1/match/weiter');
  assert.equal(status, 200);
  assert.equal(body.state.boards[0].match.finished, false);
  assert.equal((await call('GET', '/api/stats')).body.matches[0].winner, 'Anna');
  assert.equal((await call('POST', `/api/boards/${two.id}/match`, { type: 'x01', players: [ids[1]] })).status, 409);
  assert.equal((await call('POST', `/api/boards/${two.id}/match`, { type: 'x01', players: [ids[0]] })).status, 200);
});

test('Jedes Board hat seine eigene Farbe, die alte gemeinsame Farbe bleibt als Vorgabe', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'darts-'));
  writeFileSync(join(dir, 'base.json'), JSON.stringify({ color: 'blau', players: [], boards: [{ id: '1', name: 'Board 1' }] }));
  const { call } = await boot(t, dir);
  const colors = async () => (await call('GET', '/api/state')).body.boards.map((b) => b.color);
  assert.deepEqual(await colors(), ['blau']);
  await call('POST', '/api/boards', {});
  assert.equal((await call('PATCH', '/api/boards/2', { color: 'gold' })).status, 200);
  assert.deepEqual(await colors(), ['blau', 'gold']);
  await call('PATCH', '/api/boards/2', { name: 'Keller' });
  const again = createApp({ store: openStore(dir), ports: { http: 1, https: 2 } });
  t.after(() => again.close());
  assert.deepEqual(again.snapshot().boards.map((b) => [b.name, b.color]), [['Board 1', 'blau'], ['Keller', 'gold']]);
});

test('Ansagen lassen sich pro Board einstellen, Training und Vergleich kommen über die API', async (t) => {
  const { call } = await boot(t);
  const [a, b] = await setup(call);
  await call('POST', '/api/boards', {});
  assert.equal((await call('PATCH', '/api/boards/2', { sound: 'laut' })).status, 400);
  assert.equal((await call('PATCH', '/api/boards/2', { sound: 'rest' })).status, 200);
  assert.deepEqual((await call('GET', '/api/state')).body.boards.map((x) => x.sound), ['aus', 'rest']);
  await call('POST', '/api/boards/1/match/dart', { n: 17, m: 3 });
  await call('POST', '/api/boards/1/match/dart', { n: 25, m: 2 });
  assert.deepEqual((await call('GET', '/api/stats')).body.duels, { [[a, b].sort().join(' ')]: a < b ? [1, 0] : [0, 1] });
  await call('POST', '/api/boards/1/match/end');
  await call('POST', '/api/boards/1/match', { type: 'checkout', players: [a], config: { level: 'leicht', rounds: 5 } });
  for (let i = 0; i < 5; i++) await call('POST', '/api/boards/1/match/next');
  const m = (await call('GET', '/api/state')).body.boards[0].match;
  assert.equal(m.finished, true);
  assert.equal((await call('GET', '/api/stats')).body.matches[0].players[0].hits, 0);
  assert.equal((await call('POST', '/api/boards/1/match/rematch')).status, 200);
});

test('Stimme pro Board, Ansagen als WAV, ohne Modell eine klare Absage', async (t) => {
  const speech = { valid: (text) => text === 'Sechzig!', get: async () => Buffer.from('RIFF'), close() {} };
  const { base, call } = await boot(t, undefined, { speech });
  assert.equal((await call('GET', '/api/state')).body.boards[0].voice, 'frau');
  assert.equal((await call('PATCH', '/api/boards/1', { voice: 'mann' })).status, 200);
  assert.equal((await call('PATCH', '/api/boards/1', { voice: 'constructor' })).status, 400);
  assert.equal((await call('GET', '/api/state')).body.boards[0].voice, 'mann');
  const res = await fetch(`${base}/api/voice?voice=mann&lang=de&text=Sechzig!`);
  assert.equal(res.headers.get('content-type'), 'audio/wav'); assert.equal(await res.text(), 'RIFF');
  assert.equal((await fetch(`${base}/api/voice?voice=mann&lang=de&text=x`)).status, 400);
  assert.equal((await fetch(`${(await boot(t)).base}/api/voice?voice=mann&lang=de&text=Sechzig!`)).status, 503);
});
