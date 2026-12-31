import http from 'node:http';
import https from 'node:https';
import { cleanPublicUrl, createApp } from './app.js';
import { createAuth } from './auth.js';
import { createSpeech } from './speech.js';
import { openStore } from './store.js';
import { createTls } from './tls.js';

const dir = process.env.DATA_DIR ?? './data';
const ports = { http: Number(process.env.HTTP_PORT || 8080), https: Number(process.env.HTTPS_PORT || 8443) };
const publicHost = process.env.HOST_ADDRESS?.trim() ?? '';

const publicUrl = cleanPublicUrl(process.env.PUBLIC_URL);

const tls = await createTls(dir, publicHost ? [publicHost] : []);
const auth = createAuth({ dir, password: process.env.DARTS_PASSWORD ?? '' });
if (!auth && publicUrl) console.warn('Achtung: PUBLIC_URL ist gesetzt, aber kein DARTS_PASSWORD. Jeder, der die Adresse kennt, kann mitschreiben.');
const speech = createSpeech({ dir, model: process.env.VOICE_DIR });
if (!speech) console.warn('Die Stimmen fehlen (VOICE_DIR). Ansagen spricht dann das Tablet selbst.');
const app = createApp({ store: openStore(dir), ports, tls, publicHost, publicUrl, auth, speech });
const plain = http.createServer(app.handle).listen(Number(process.env.LISTEN_HTTP || 8080));
const secure = https.createServer(tls.options, app.handle).listen(Number(process.env.LISTEN_HTTPS || 8443));
tls.onChange((o) => secure.setSecureContext(o));
console.log(`Basic Darts läuft: ${publicUrl || `http://${publicHost || 'localhost'}:${ports.http}`} (Kamera über https, Port ${ports.https})`);

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
  app.close();
  for (const s of [plain, secure]) { s.close(); s.closeAllConnections(); }
});
