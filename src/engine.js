// Spielregeln. Ein Match speichert nur seine Würfe; der Spielstand wird
// daraus jedes Mal neu berechnet. Dadurch ist "Zurück" immer exakt.
export const CRICKET = [20, 19, 18, 17, 16, 15, 25];
const STARTS = [101, 201, 301, 501, 701, 1001];

const pick = (value, allowed, fallback, label) => {
  if (value === undefined) return fallback;
  if (!allowed.includes(value)) throw new Error(`Ungültige Einstellung: ${label}`);
  return value;
};

export function createMatch({ type, players, config = {} }) {
  if (!Array.isArray(players) || players.length < 1 || players.length > 8) throw new Error('Wähle 1 bis 8 Spieler');
  if (new Set(players).size !== players.length) throw new Error('Jeder Spieler darf nur einmal mitspielen');
  const legs = pick(config.legs, [1, 2, 3, 4, 5, 6, 7], 1, 'Legs');
  let clean;
  if (type === 'x01') {
    clean = {
      start: pick(config.start, STARTS, 501, 'Startpunkte'),
      in: pick(config.in, ['single', 'double'], 'single', 'Check-in'),
      out: pick(config.out, ['single', 'double', 'master'], 'double', 'Check-out'),
      legs,
    };
  } else if (type === 'cricket') {
    clean = { mode: pick(config.mode, ['standard', 'cutthroat'], 'standard', 'Variante'), legs };
  } else throw new Error('Unbekannte Spielart');
  return { type, config: clean, players: [...players], darts: [] };
}

function cleanDart(d) {
  const ok = d && Number.isInteger(d.n) && Number.isInteger(d.m)
    && ((d.n === 0 && d.m === 0) || (d.n >= 1 && d.n <= 20 && d.m >= 1 && d.m <= 3) || (d.n === 25 && (d.m === 1 || d.m === 2)));
  if (!ok) throw new Error('Ungültiger Wurf');
  return { n: d.n, m: d.m };
}

export function applyDart(match, dart) {
  const clean = cleanDart(dart);
  if (derive(match).finished) throw new Error('Das Spiel ist beendet');
  match.darts.push(clean);
}

export function next(match) {
  const s = derive(match);
  if (s.finished) throw new Error('Das Spiel ist beendet');
  for (let i = s.visit.length; i < 3; i++) match.darts.push({ n: 0, m: 0, pad: true });
}

export function undo(match) {
  if (match.darts.at(-1)?.pad) while (match.darts.at(-1)?.pad) match.darts.pop();
  else match.darts.pop();
}

export function fix(match, dart) {
  const clean = cleanDart(dart);
  if (!match.darts.length) throw new Error('Es gibt noch keinen Wurf zum Korrigieren');
  undo(match);
  match.darts.push(clean);
}

const value = (d) => d.n * d.m;
const closes = (d, out) => out === 'single' ? d.m > 0 : out === 'double' ? d.m === 2 : d.m >= 2;

export function derive(match) {
  const { type, config } = match;
  const x01 = type === 'x01';
  const players = match.players.map((id) => ({ id, legs: 0, darts: 0, scored: 0 }));
  const log = [];
  let starter = 0, current = 0, leg = 1, winner = null, visit;

  const resetLeg = () => players.forEach((p) => {
    p.legDarts = 0;
    if (x01) { p.remaining = config.start; p.open = config.in === 'single'; }
    else { p.points = 0; p.marks = Object.fromEntries(CRICKET.map((n) => [n, 0])); }
  });
  const openVisit = () => {
    const p = players[current];
    visit = { player: current, leg, darts: [], score: 0, useful: 0, bust: false, won: false, before: p.remaining, open: p.open };
  };
  const closeVisit = () => {
    const p = players[current];
    p.lastVisit = visit;
    log.push(visit);
    if (visit.won) {
      p.legs += 1;
      if (p.legs >= config.legs) { winner = current; return; }
      leg += 1;
      starter = (starter + 1) % players.length;
      current = starter;
      resetLeg();
    } else current = (current + 1) % players.length;
    openVisit();
  };

  resetLeg();
  openVisit();
  for (const d of match.darts) {
    if (winner !== null) break;
    const p = players[current];
    visit.darts.push(d);
    p.darts += 1;
    p.legDarts += 1;
    if (x01) {
      if (!p.open && d.m === 2) p.open = true;
      if (p.open) {
        const rest = p.remaining - value(d);
        const bust = rest < 0 || (rest === 0 && !closes(d, config.out)) || (rest === 1 && config.out !== 'single');
        if (bust) {
          p.scored -= visit.score;
          p.remaining = visit.before;
          p.open = visit.open;
          visit.score = 0;
          visit.bust = true;
        } else {
          p.remaining = rest;
          p.scored += value(d);
          visit.score += value(d);
          if (rest === 0) visit.won = true;
        }
      }
    } else {
      if (CRICKET.includes(d.n)) {
        const had = p.marks[d.n];
        const extra = Math.max(0, had + d.m - 3);
        p.marks[d.n] = Math.min(3, had + d.m);
        const openRivals = players.filter((o) => o !== p && o.marks[d.n] < 3);
        const useful = d.m - extra + (openRivals.length ? extra : 0);
        visit.useful += useful;
        p.scored += useful;
        if (extra && openRivals.length) {
          visit.score += extra * d.n;
          if (config.mode === 'cutthroat') openRivals.forEach((o) => { o.points += extra * d.n; });
          else p.points += extra * d.n;
        }
      }
      if (CRICKET.every((n) => p.marks[n] === 3)) {
        visit.won = players.every((o) => config.mode === 'cutthroat' ? p.points <= o.points : p.points >= o.points);
      }
    }
    if (visit.won || visit.bust || visit.darts.length === 3) closeVisit();
  }

  const finished = winner !== null;
  players.forEach((p, i) => {
    p.average = p.darts ? (p.scored / p.darts) * 3 : null;
    // Wer wartet, sieht schon den Weg für seine nächste volle Aufnahme.
    p.checkout = x01 && !finished && p.open
      ? checkout(p.remaining, i === current ? 3 - visit.darts.length : 3, config.out) ?? null : null;
  });
  return {
    type, config, players, log, leg, finished, winner,
    current: finished ? winner : current,
    visit: finished ? [] : visit.darts,
    visitScore: finished ? 0 : visit.score,
  };
}

// Reihenfolge = Vorliebe: hohe Triples zuerst, dann Singles, Bull und Doppel zum Schluss.
const down = Array.from({ length: 20 }, (_, i) => 20 - i);
const SETUP = [...down.map((n) => ({ n, m: 3 })), ...down.map((n) => ({ n, m: 1 })),
  { n: 25, m: 1 }, { n: 25, m: 2 }, ...down.map((n) => ({ n, m: 2 }))];
const DOUBLES = [20, 16, 18, 12, 8, 10, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map((n) => ({ n, m: 2 }));
const FINISH = {
  double: [...DOUBLES, { n: 25, m: 2 }],
  master: [...DOUBLES, { n: 25, m: 2 }, ...down.map((n) => ({ n, m: 3 }))],
  single: [...down.map((n) => ({ n, m: 1 })), { n: 25, m: 1 }, ...DOUBLES, { n: 25, m: 2 }, ...down.map((n) => ({ n, m: 3 }))],
};

export function checkout(rest, darts, out) {
  if (rest < 1 || rest > 180 || darts < 1) return undefined;
  for (let count = 1; count <= darts; count++) {
    const found = route(rest, count, out);
    if (found) return [...found];
  }
  return undefined;
}

// Aufwand eines Wurfs: Singles sind leicht, hohe Triples geübt, niedrige Triples unbeliebt.
const effort = (d) => d.m === 1 ? (d.n === 25 ? 5 : 1 + (20 - d.n) / 10) : d.m === 3 ? 4 + (20 - d.n) / 2 : d.n === 25 ? 7 : 12;

function route(rest, count, out) {
  if (count === 1) {
    const index = FINISH[out].findIndex((d) => value(d) === rest);
    if (index < 0) return undefined;
    const path = [FINISH[out][index]];
    path.cost = index * 1.2;
    return path;
  }
  if (rest > 60 * count) return undefined;
  let best;
  for (const d of SETUP) {
    if (value(d) >= rest) continue;
    const tail = route(rest - value(d), count - 1, out);
    if (!tail) continue;
    const cost = effort(d) + tail.cost;
    if (!best || cost < best.cost) { best = [d, ...tail]; best.cost = cost; }
  }
  return best;
}
