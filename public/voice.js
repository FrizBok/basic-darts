// Ansagen: phrase() entscheidet, was gesagt wird, speak() spricht es über die Stimme des Geräts.
export const SOUNDS = { aus: 'Aus', punkte: 'Punkte', rest: 'Punkte und Rest' };

/** Text zur gerade beendeten Aufnahme, sonst null. */
export function phrase(m, old, mode) {
  if (!mode || mode === 'aus' || !old || old.id !== m.id || old.finished || m.throws <= old.throws) return null;
  const v = m.last;
  if (!v || (m.visit.length && !m.finished)) return null;
  const name = m.players[v.player].name;
  if (m.type === 'checkout') {
    const text = v.won ? 'Geschafft' : 'Nicht geschafft';
    return mode === 'rest' && !m.finished ? `${text}. ${m.players.length > 1 ? `${m.players[m.current].name}, ` : ''}Rest ${m.players[m.current].remaining}` : text;
  }
  if (m.finished) { const place = m.places.indexOf(v.player) + 1; return place > 1 ? `${name}, Platz ${place}` : `${name} gewinnt`; }
  if (v.won) return `Leg für ${name}`;
  if (m.type === 'cricket') return v.score ? `${v.score} Punkte` : v.useful ? `${v.useful} Treffer` : 'Kein Treffer';
  const text = v.bust ? 'Überworfen' : String(v.score), p = m.players[m.current];
  return mode === 'rest' && p.checkout ? `${text}. ${p.name} braucht ${p.remaining}` : text;
}

export const canSpeak = () => 'speechSynthesis' in globalThis;
let line; // Safari bricht ab, wenn niemand mehr auf den laufenden Satz verweist
export function speak(text) {
  if (!canSpeak()) return;
  hush();
  line = new SpeechSynthesisUtterance(text);
  line.lang = 'de-DE';
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'de-DE');
  if (voice) line.voice = voice;
  speechSynthesis.speak(line);
}
export function hush() { if (canSpeak() && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); }
