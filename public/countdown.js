// Nach der Aufnahme zählt die Punktzahl sichtbar herunter. Die Eingabe wartet nie darauf:
// Jeder neue Stand zeichnet sofort, nur die laufende Zahl holt noch auf.
const HOLD = 500, CALL = 1600;

/** Was nach diesem Wurf herunterzählt, sonst null. */
export function countdown(m, old) {
  if (!old || m.type !== 'x01' || m.id !== old.id || m.finished || m.throws <= old.throws || m.leg !== old.leg || m.visit.length || !m.last) return null;
  const { player } = m.last, from = old.players[player].standing, to = m.players[player].standing;
  return from > to ? { player, from, to } : null;
}
export const valueAt = (from, to, p) => Math.round(to + (from - to) * (1 - p) ** 2);

let run = null, last = null;
const phase = () => Math.min(1, Math.max(0, (performance.now() - run.start) / run.time));

/** Neuen Stand melden, vor dem Zeichnen. Große Aufnahmen warten auf Wunsch, bis der Ausruf vorbei ist. */
export function follow(m, { afterCall = false, done } = {}) {
  const next = m && countdown(m, last);
  // Zurück, Korrigieren, neues Leg oder anderes Spiel: Die Zahl stimmt nicht mehr, also sofort den echten Stand zeigen.
  if (run && (!m || m.id !== last?.id || m.finished || m.players[run.player]?.standing !== run.to)) run = null;
  last = m;
  if (!next || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const points = next.from - next.to, own = run = { ...next, time: 500 + points * 4, start: performance.now() + (afterCall && points >= 100 ? CALL : 0) };
  const tick = () => {
    if (run !== own) return;
    for (const node of document.querySelectorAll(`[data-count="${own.player}"]`)) node.textContent = valueAt(own.from, own.to, phase());
    if (phase() < 1) requestAnimationFrame(tick);
    else setTimeout(() => { if (run === own) { run = null; done?.(); } }, HOLD);
  };
  requestAnimationFrame(tick);
}
/** Zahl, die gerade für diesen Spieler zu sehen sein soll */
export const shownScore = (m, i) => String(run?.player === i ? valueAt(run.from, run.to, phase()) : m.players[i].standing);
/** Wer noch herunterzählt, solange der Nächste nicht geworfen hat, sonst null */
export const counting = (m) => (run && !m.visit.length ? run.player : null);
