// Ansagen. phrase() entscheidet, was gesagt wird, und braucht dafür keinen Browser. createPlayer() spielt es ab.
import { words } from './words.js';

export const SOUNDS = { aus: 'Aus', punkte: 'Punkte', rest: 'Punkte und Rest' };
export const VOICE_NAMES = { frau: 'Frau', mann: 'Mann' };

const big = (n, lang) => { const w = words(n, lang); return w[0].toUpperCase() + w.slice(1); };
const LINES = {
  de: {
    score: (n) => (n ? `${big(n, 'de')}!` : 'Miss!'), bust: 'Überworfen!', none: 'Kein Treffer.', hit: 'Geschafft!', miss: 'Nicht geschafft.', ready: 'Die Ansagen sind an.',
    needs: (name, n) => `${name} braucht ${words(n, 'de')}.`, left: (n) => `Rest ${words(n, 'de')}.`, leg: (name) => `Leg für ${name}!`,
    wins: (name) => `${name} gewinnt!`, place: (name, n) => `${name}, Platz ${words(n, 'de')}.`,
    points: (n) => `${big(n, 'de')} Punkte.`, marks: (n) => (n === 1 ? 'Ein Treffer.' : `${big(n, 'de')} Treffer.`),
  },
  en: {
    score: (n) => (n ? `${big(n, 'en')}!` : 'Miss!'), bust: 'Bust!', none: 'No hit.', hit: 'Checked out!', miss: 'Missed.', ready: 'The caller is on.',
    needs: (name, n) => `${name} requires ${words(n, 'en')}.`, left: (n) => `${big(n, 'en')} left.`, leg: (name) => `Leg to ${name}!`,
    wins: (name) => `${name} wins!`, place: (name, n) => `${name}, place ${words(n, 'en')}.`,
    points: (n) => `${big(n, 'en')} points.`, marks: (n) => (n === 1 ? 'One mark.' : `${big(n, 'en')} marks.`),
  },
};
// Häufige Aufnahmen zuerst, damit sie auch kurz nach dem Einschalten schon bereitliegen
const COMMON = [60, 26, 41, 45, 0, 100, 140, 180, 81, 85, 43, 40, 20, 25, 30, 35, 21, 22, 24, 28, 36, 38, 42, 44, 46, 50, 55, 57, 58, 59, 61, 62, 65, 66, 76, 80, 83, 95, 96, 97, 121, 125, 135];
const upTo = (n) => Array.from({ length: n + 1 }, (_, i) => i);
/** Texte ohne Namen, die jederzeit kommen können. Der Server bereitet sie vor, damit sie ohne Wartezeit da sind. */
export const FIXED = Object.fromEntries(Object.entries(LINES).map(([lang, l]) => [lang, [...new Set([
  l.ready, l.bust, l.none, l.hit, l.miss, ...COMMON.map(l.score), ...upTo(9).slice(1).map(l.marks), ...upTo(180).map(l.score)])]]));

const nextUp = (m) => { let i = m.current; do i = (i + 1) % m.players.length; while (m.places.includes(i) && i !== m.current); return m.players[i]; };

/** Sätze zur gerade beendeten Aufnahme in Sprechreihenfolge, sonst null. */
export function phrase(m, old, mode, lang) {
  if (!mode || mode === 'aus' || !old || old.id !== m.id || old.finished || m.throws <= old.throws) return null;
  const v = m.last, l = LINES[lang];
  if (!v || (m.visit.length && !m.finished)) return null;
  const name = m.players[v.player].name, now = m.players[m.current], rest = mode === 'rest' && !m.finished;
  if (m.type === 'checkout') return [v.won ? l.hit : l.miss, ...(rest ? [m.players.length > 1 ? l.needs(now.name, now.remaining) : l.left(now.remaining)] : [])];
  if (m.finished) { const place = m.places.indexOf(v.player) + 1; return [place > 1 ? l.place(name, place) : l.wins(name)]; }
  if (v.won) return [l.leg(name)];
  if (m.type === 'cricket') return [v.score ? l.points(v.score) : v.useful ? l.marks(v.useful) : l.none];
  return [v.bust ? l.bust : l.score(v.score), ...(rest && now.checkout ? [l.needs(now.name, now.remaining)] : [])];
}

/** Weitere Sätze, die nach dieser Aufnahme kommen können. So sind sie fertig, bevor sie gebraucht werden. */
export function upcoming(m, mode, lang) {
  if (!m || m.finished || !mode || mode === 'aus') return [];
  const l = LINES[lang], me = m.players[m.current], next = nextUp(m), list = [];
  if (m.type === 'checkout') {
    const last = m.current === m.players.length - 1, target = m.config.targets[last ? m.leg : m.leg - 1];
    if (mode === 'rest' && target) list.push(m.players.length > 1 ? l.needs(next.name, target) : l.left(target));
    return list;
  }
  if (mode === 'rest' && next !== me && next.checkout) list.push(l.needs(next.name, next.remaining));
  if (m.type === 'cricket' || me.checkout) list.push(m.places.length ? l.place(me.name, m.places.length + 1) : me.legs + 1 >= m.config.legs ? l.wins(me.name) : l.leg(me.name));
  return list;
}
export const line = (lang, key, ...args) => { const l = LINES[lang][key]; return typeof l === 'function' ? l(...args) : l; };

/**
 * Spielt die Sätze ab. Safari gibt Ton erst frei, wenn unlock() direkt aus einem Fingertipp kommt.
 * Fehlt die Stimme auf dem Server, spricht ersatzweise die Stimme des Geräts.
 */
export function createPlayer(lang, onChange = () => {}) {
  const clips = new Map(), Context = globalThis.AudioContext ?? globalThis.webkitAudioContext, synth = globalThis.speechSynthesis;
  let context = null, playing = [], turn = 0;

  const clip = (text, voice) => {
    const key = `${voice}|${text}`;
    if (!clips.has(key)) {
      const load = fetch(`/api/voice?${new URLSearchParams({ voice, lang, text })}`)
        .then((res) => { if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); })
        .then((data) => new Promise((ok, no) => { context.decodeAudioData(data, ok, no); }));
      load.catch(() => clips.delete(key));
      clips.set(key, load);
      if (clips.size > 120) clips.delete(clips.keys().next().value);
    }
    return clips.get(key);
  };
  const hush = () => {
    turn += 1;
    for (const s of playing) s.stop();
    playing = [];
    if (synth?.speaking || synth?.pending) synth.cancel();
  };
  const device = (texts) => {
    if (!synth) return;
    const u = new SpeechSynthesisUtterance(texts.join(' '));
    u.lang = lang === 'en' ? 'en-GB' : 'de-DE';
    playing.keep = u; // Safari bricht ab, wenn niemand mehr auf den Satz verweist
    synth.speak(u);
  };
  return {
    get ready() { return context?.state === 'running'; },
    unlock() {
      if (!context && Context) { context = new Context(); context.onstatechange = onChange; }
      return context ? context.resume() : Promise.resolve();
    },
    wake() { if (context && context.state !== 'running') context.resume().catch(() => {}); },
    prepare(texts, voice) { if (context) for (const t of texts) clip(t, voice).catch(() => {}); },
    async say(texts, voice) {
      hush();
      if (!context) return;
      const own = turn;
      let buffers;
      try { buffers = await Promise.all(texts.map((t) => clip(t, voice))); } catch { if (own === turn) device(texts); return; }
      if (own !== turn) return;
      let at = context.currentTime + 0.02;
      for (const buffer of buffers) {
        const source = context.createBufferSource();
        source.buffer = buffer; source.connect(context.destination); source.start(at);
        at += buffer.duration + 0.15;
        playing.push(source);
      }
    },
    hush,
  };
}
