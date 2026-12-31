import http from 'node:http';
import https from 'node:https';
import { createApp } from './app.js';
import { openStore } from './store.js';
import { createTls } from './tls.js';

const dir = process.env.DATA_DIR ?? './data';
const ports = { http: Number(process.env.HTTP_PORT || 8080), https: Number(process.env.HTTPS_PORT || 8443) };
const publicHost = process.env.HOST_ADDRESS?.trim() ?? '';

const tls = await createTls(dir, publicHost ? [publicHost] : []);
const app = createApp({ store: openStore(dir), ports, tls, publicHost });
const plain = http.createServer(app.handle).listen(Number(process.env.LISTEN_HTTP || 8080));
const secure = https.createServer(tls.options, app.handle).listen(Number(process.env.LISTEN_HTTPS || 8443));
tls.onChange((o) => secure.setSecureContext(o));
console.log(`Basic Darts läuft: http://${publicHost || 'localhost'}:${ports.http} (Kamera über https, Port ${ports.https})`);

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
  app.close();
  for (const s of [plain, secure]) { s.close(); s.closeAllConnections(); }
});
