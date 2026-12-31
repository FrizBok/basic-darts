import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const HOUR = 3600000, YEAR = 365 * 24 * HOUR, SHORT = 12 * HOUR;
const TRIES = 20, WINDOW = 10 * 60000;
const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * Ein gemeinsames Passwort für alle, ohne Konten. Das Cookie trägt Ablauf und Unterschrift,
 * der Server muss sich also keine Sitzungen merken. Das Passwort steckt im Schlüssel:
 * Ein neues Passwort macht alle alten Cookies ungültig.
 */
export function createAuth({ dir, password = '', now = Date.now }) {
  if (!password) return null;
  if (password.length < 6) throw new Error('DARTS_PASSWORD ist zu kurz: Nimm mindestens 6 Zeichen.');
  const file = join(dir, 'secret');
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  const key = createHmac('sha256', readFileSync(file, 'utf8')).update(password).digest();
  const sign = (text) => createHmac('sha256', key).update(text).digest('base64url');

  // Http und https brauchen eigene Namen: Safari lässt ein Secure-Cookie nicht von http überschreiben.
  const build = (secure, value, age) => `darts${secure ? '_s' : ''}=${value}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${age === null ? '' : `; Max-Age=${age}`}`;
  const issue = (stay, secure) => {
    const body = `${now() + (stay ? YEAR : SHORT)}.${stay ? 1 : 0}`;
    return build(secure, `${body}.${sign(body)}`, stay ? YEAR / 1000 : null);
  };
  const session = (req) => {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const [, secure, until, stay, mark] = /^\s*darts(_s)?=(\d{1,16})\.([01])\.([\w-]+)\s*$/.exec(part) ?? [];
      if (mark && same(mark, sign(`${until}.${stay}`)) && Number(until) > now()) return { until: Number(until), stay: stay === '1', secure: Boolean(secure) };
    }
    return null;
  };

  // Bewusst für alle zusammen gezählt: Absenderadressen hinter einem Proxy lassen sich fälschen.
  let failures = [];
  return {
    session,
    login(given, stay, secure) {
      failures = failures.filter((t) => t > now() - WINDOW);
      if (failures.length >= TRIES) return { status: 429, error: 'Zu viele Fehlversuche. Warte zehn Minuten.' };
      if (typeof given !== 'string' || !same(given, password)) {
        failures.push(now());
        return { status: 401, error: 'Das Passwort stimmt nicht' };
      }
      return { status: 200, cookie: issue(stay, secure) };
    },
    /** Wer die App regelmäßig öffnet, bleibt dauerhaft angemeldet. */
    renew: (s) => (s.stay && s.until - now() < YEAR - 24 * HOUR ? issue(true, s.secure) : null),
    clear: () => [build(false, '', 0), build(true, '', 0)],
  };
}
