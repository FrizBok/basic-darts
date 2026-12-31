import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { join } from 'node:path';
import { generate } from 'selfsigned';

const DAY = 86400000;

export function isLanHost(host) {
  if (isIPv4(host)) {
    const [a, b] = host.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128);
  }
  return /^[a-z0-9-]{1,63}$/i.test(host) ? !/^\d+$/.test(host) : /^([a-z0-9-]{1,63}\.)+(local|lan|home|internal|fritz\.box|home\.arpa)$/i.test(host);
}

/**
 * Safari gibt die Kamera nur über HTTPS frei. Wir erzeugen einmalig eine eigene
 * Zertifizierungsstelle und stellen damit ein Zertifikat für die Heimnetz-Adresse aus.
 * Die Adresse lernt der Server aus den Aufrufen, weil ein Container sie nicht kennt.
 */
export async function createTls(dir, initialHosts = []) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'tls.json');
  let state;
  if (existsSync(file)) state = JSON.parse(readFileSync(file, 'utf8'));
  else {
    const ca = await generate([{ name: 'commonName', value: 'Basic Darts Heimnetz' }], {
      keySize: 2048, algorithm: 'sha256', notAfterDate: new Date(Date.now() + 3650 * DAY),
      extensions: [{ name: 'basicConstraints', cA: true, critical: true }, { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true }],
    });
    state = { ca: { key: ca.private, cert: ca.cert }, hosts: ['localhost', '127.0.0.1'] };
  }
  let onChange = () => {};
  const issue = async () => {
    const leaf = await generate([{ name: 'commonName', value: 'Basic Darts' }], {
      keySize: 2048, algorithm: 'sha256', ca: state.ca,
      notBeforeDate: new Date(Date.now() - DAY), notAfterDate: new Date(Date.now() + 390 * DAY),
      extensions: [
        { name: 'basicConstraints', cA: false, critical: true },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
        { name: 'extKeyUsage', serverAuth: true },
        { name: 'subjectAltName', altNames: state.hosts.map((h) => (isIPv4(h) ? { type: 7, ip: h } : { type: 2, value: h })) },
      ],
    });
    tls.options = { key: leaf.private, cert: leaf.cert };
    writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
    onChange(tls.options);
  };
  let queue = Promise.resolve();
  const tls = {
    ca: state.ca.cert,
    options: null,
    get lanHost() { return state.hosts.findLast((h) => h !== 'localhost' && !h.startsWith('127.')) ?? null; },
    onChange(fn) { onChange = fn; },
    learn(host) {
      if (!isLanHost(host) || state.hosts.at(-1) === host || (state.hosts.includes(host) && (host === 'localhost' || host.startsWith('127.')))) return queue;
      const known = state.hosts.includes(host);
      state.hosts = [...state.hosts.filter((h) => h !== host), host];
      if (state.hosts.length > 10) state.hosts.splice(2, 1);
      if (!known) queue = queue.then(issue);
      return queue;
    },
  };
  for (const h of initialHosts) if (isLanHost(h) && !state.hosts.includes(h)) state.hosts.push(h);
  await issue(); // bei jedem Start frisch, damit es nie abläuft
  return tls;
}
