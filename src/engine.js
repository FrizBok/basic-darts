// Spielregeln. Ein Match speichert nur seine Würfe; der Spielstand wird
// daraus jedes Mal neu berechnet. Dadurch ist "Zurück" immer exakt.
export const CRICKET = [20, 19, 18, 17, 16, 15, 25];
const STARTS = [101, 201, 301, 501, 701, 1001];

const pick = (value, allowed, fallback, label) => {
  if (value === undefined) return fallback;
  if (!allowed.includes(value)) throw new Error(`Ungültige Einstellung: ${label}`);
  return value;
};

// Stufen im Checkout-Training: kleinster und größter Rest
const LEVELS = { leicht: [2, 60], mittel: [61, 100], schwer: [101, 170] };
function drawTargets(level, rounds) {
  const [lo, hi] = LEVELS[level], pool = [], targets = [];
  for (let rest = lo; rest <= hi; rest++) if (checkout(rest, 3, 'double')) pool.push(rest);
  while (targets.length < rounds) {
    const rest = pool[Math.floor(Math.random() * pool.length)];
    if (rest !== targets.at(-1)) targets.push(rest);
  }
  return targets;
}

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
  } else if (type === 'checkout') {
    const level = pick(config.level, Object.keys(LEVELS), 'mittel', 'Stufe'), rounds = pick(config.rounds, [5, 10, 20], 10, 'Runden');
    clean = { level, rounds, targets: drawTargets(level, rounds) };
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

/** Nach einem Sieg spielen die übrigen weiter. Als Marke zwischen den Würfen bleibt auch das zurücknehmbar. */
export function goOn(match) {
  const s = derive(match);
  if (!s.finished) throw new Error('Das Spiel läuft noch');
  if (!s.canGoOn) throw new Error('Es ist niemand mehr übrig');
  match.darts.push({ go: true });
}

export function fix(match, dart) {
  const clean = cleanDart(dart);
  if (match.darts.at(-1)?.go) match.darts.pop();
  if (!match.darts.length) throw new Error('Es gibt noch keinen Wurf zum Korrigieren');
  undo(match);
  match.darts.push(clean);
}

const value = (d) => d.n * d.m;
const closes = (d, out) => out === 'single' ? d.m > 0 : out === 'double' ? d.m === 2 : d.m >= 2;

/** Checkout-Training: je Runde ein vorgegebener Rest, eine Aufnahme pro Spieler, Double out. */
function deriveTraining({ type, config, players: ids, darts }) {
  const players = ids.map((id) => ({ id, legs: 0, darts: 0, hits: 0, hitDarts: 0, tries: 0, average: null }));
  const log = [];
  let turn = 0, visit;
  const total = config.rounds * players.length, round = () => Math.min(Math.floor(turn / players.length), config.rounds - 1);
  const openVisit = () => {
    const before = config.targets[round()];
    visit = { player: turn % players.length, leg: round() + 1, darts: [], score: 0, bust: false, won: false, before };
  };
  openVisit();
  for (const d of darts) {
    if (turn >= total) break;
    const p = players[visit.player];
    visit.darts.push(d);
    p.darts += 1;
    const rest = visit.before - visit.score - value(d);
    if (rest < 0 || rest === 1 || (rest === 0 && !closes(d, 'double'))) visit.bust = true;
    else { visit.score += value(d); visit.won = rest === 0; }
    if (!visit.won && !visit.bust && visit.darts.length < 3) continue;
    p.tries += 1;
    if (visit.won) { p.hits += 1; p.hitDarts += visit.darts.length; }
    p.lastVisit = visit;
    log.push(visit);
    turn += 1;
    openVisit();
  }
  const finished = turn >= total, current = finished ? log.at(-1).player : visit.player;
  // Bei gleich vielen Treffern liegt vorn, wer dafür weniger Darts gebraucht hat.
  const order = (a, b) => players[b].hits - players[a].hits || players[a].hitDarts - players[b].hitDarts;
  const places = finished ? players.map((p, i) => i).sort(order) : [];
  const winner = finished && (places.length === 1 || order(places[0], places[1]) < 0) ? places[0] : null;
  players.forEach((p, i) => {
    const on = i === current && !finished;
    p.remaining = on ? visit.before - visit.score : config.targets[round()];
    p.standing = on ? visit.before : p.remaining;
    p.checkout = on ? inVisit(visit, p.remaining, 'double') : null;
    p.later = on && !p.checkout ? checkout(p.remaining, 3, 'double') ?? null : null;
  });
  return { type, config, players, log, leg: round() + 1, finished, places, canGoOn: false, winner, current,
    visit: finished ? [] : visit.darts, visitScore: finished ? 0 : visit.score };
}

export function derive(match) {
  if (match.type === 'checkout') return deriveTraining(match);
  const { type, config } = match;
  const x01 = type === 'x01';
  const players = match.players.map((id) => ({ id, legs: 0, darts: 0, scored: 0 }));
  const log = [];
  // places: Plätze in der Reihenfolge des Fertigwerdens. finished: Es wird gerade nicht geworfen.
  const places = [], done = (i) => places.includes(i), active = () => players.filter((p, i) => !done(i));
  let starter = 0, current = 0, leg = 1, finished = false, visit;
  const after = (i) => { do i = (i + 1) % players.length; while (done(i)); return i; };
  const cricketDone = (p) => CRICKET.every((n) => p.marks[n] === 3)
    && active().every((o) => config.mode === 'cutthroat' ? p.points <= o.points : p.points >= o.points);
  // In einem einzelnen Leg spielt jeder von seinem Stand aus weiter, auch der Letzte. Bei mehreren Legs braucht es dafür zwei.
  const canGoOn = () => finished && active().length >= (config.legs === 1 ? 1 : 2);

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
      visit.late = config.legs === 1 && places.length > 0; // Platz 2 und weiter, kein gewonnenes Leg
      if (!visit.late) p.legs += 1;
      if (p.legs >= config.legs || visit.late) {
        places.push(current);
        // Wer beim Cricket schon alles zu hat und nun vorn liegt, müsste nichts mehr treffen.
        if (!x01 && config.legs === 1) for (let i; (i = players.findIndex((o, k) => !done(k) && cricketDone(o))) >= 0;) places.push(i);
        finished = true;
        return;
      }
      nextLeg();
    } else current = after(current);
    openVisit();
  };
  const nextLeg = () => { leg += 1; starter = after(starter); current = starter; resetLeg(); };

  resetLeg();
  openVisit();
  for (const d of match.darts) {
    if (d.go) {
      finished = false;
      if (config.legs === 1) current = after(current); else nextLeg();
      openVisit();
      continue;
    }
    if (finished) break;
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
        const openRivals = active().filter((o) => o !== p && o.marks[d.n] < 3);
        const useful = d.m - extra + (openRivals.length ? extra : 0);
        visit.useful += useful;
        p.scored += useful;
        if (extra && openRivals.length) {
          visit.score += extra * d.n;
          if (config.mode === 'cutthroat') openRivals.forEach((o) => { o.points += extra * d.n; });
          else p.points += extra * d.n;
        }
      }
      visit.won = cricketDone(p);
    }
    if (visit.won || visit.bust || visit.darts.length === 3) closeVisit();
  }

  players.forEach((p, i) => {
    p.average = p.darts ? (p.scored / p.darts) * 3 : null;
    // Wer wartet, sieht schon den Weg für seine nächste volle Aufnahme.
    // Die große Zahl bleibt während der Aufnahme stehen, erst danach zählt sie herunter.
    p.standing = x01 && !finished && i === current ? visit.before : p.remaining;
    const on = x01 && !finished && !done(i) && p.open;
    p.checkout = !on ? null : i === current ? inVisit(visit, p.remaining, config.out) : checkout(p.remaining, 3, config.out) ?? null;
    // Reichen die Darts dieser Aufnahme nicht mehr, bleibt der Weg für die nächste sichtbar.
    p.later = on && !p.checkout ? checkout(p.remaining, 3, config.out) ?? null : null;
  });
  return {
    type, config, players, log, leg, finished, places, canGoOn: canGoOn(), winner: places[0] ?? null,
    current,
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

// Gängige Wege für Double out, wie sie die meisten veröffentlichten Tabellen nennen. Bis 40 und mit wenigen Darts wird gerechnet.
const USUAL = Object.fromEntries(`170 T20 T20 Bull,167 T20 T19 Bull,164 T20 T18 Bull,161 T20 T17 Bull,160 T20 T20 D20,158 T20 T20 D19,157 T20 T19 D20,156 T20 T20 D18,
155 T20 T19 D19,154 T20 T18 D20,153 T20 T19 D18,152 T20 T20 D16,151 T20 T17 D20,150 T20 T18 D18,149 T20 T19 D16,148 T20 T20 D14,147 T20 T17 D18,146 T20 T18 D16,
145 T20 T19 D14,144 T20 T20 D12,143 T20 T17 D16,142 T20 T14 D20,141 T20 T19 D12,140 T20 T20 D10,139 T20 T13 D20,138 T20 T18 D12,137 T20 T19 D10,136 T20 T20 D8,
135 T20 T17 D12,134 T20 T16 D13,133 T20 T19 D8,132 T20 T16 D12,131 T20 T13 D16,130 T20 T20 D5,129 T19 T16 D12,128 T18 T14 D16,127 T20 T17 D8,126 T19 T19 D6,
125 T18 T19 D7,124 T20 T14 D11,123 T19 T16 D9,122 T18 T18 D7,121 T20 T11 D14,120 T20 20 D20,119 T19 T12 D13,118 T20 18 D20,117 T20 17 D20,116 T19 19 D20,
115 T20 15 D20,114 T20 14 D20,113 T19 16 D20,112 T20 T12 D8,111 T20 11 D20,110 T20 T10 D10,109 T20 9 D20,108 T20 16 D16,107 T19 T10 D10,106 T20 T10 D8,
105 T20 13 D16,104 T19 15 D16,103 T19 10 D18,102 T20 10 D16,101 T20 9 D16,100 T20 D20,99 T19 10 D16,98 T20 D19,97 T19 D20,96 T20 D18,95 T19 D19,94 T18 D20,
93 T19 D18,92 T20 D16,91 T17 D20,90 T20 D15,89 T19 D16,88 T20 D14,87 T17 D18,86 T18 D16,85 T15 D20,84 T20 D12,83 T17 D16,82 Bull D16,81 T19 D12,80 T20 D10,
79 T19 D11,78 T18 D12,77 T19 D10,76 T20 D8,75 T17 D12,74 T14 D16,73 T19 D8,72 T16 D12,71 T13 D16,70 T18 D8,69 T19 D6,68 T20 D4,67 T17 D8,66 T10 D18,65 T11 D16,
64 T16 D8,63 T13 D12,62 T10 D16,61 T15 D8,60 20 D20,59 19 D20,58 18 D20,57 17 D20,56 T16 D4,55 15 D20,54 14 D20,53 13 D20,52 12 D20,51 11 D20,50 10 D20,49 9 D20,
48 16 D16,47 7 D20,46 6 D20,45 13 D16,44 12 D16,43 3 D20,42 10 D16,41 9 D16`.split(',').map((line) => {
  const [rest, ...way] = line.trim().split(' ');
  return [rest, way.map((d) => (d === 'Bull' ? { n: 25, m: 2 } : { n: Number(d.replace(/\D/, '')), m: { D: 2, T: 3 }[d[0]] ?? 1 }))];
}));

/** Weg für den Werfer. Hat er bisher den Vorschlag getroffen, geht es genau so weiter. */
function inVisit(visit, rest, out) {
  const thrown = visit.darts, plan = checkout(visit.before, 3, out);
  if (plan && plan.length > thrown.length && thrown.every((d, i) => d.n === plan[i].n && d.m === plan[i].m)) return plan.slice(thrown.length);
  return checkout(rest, 3 - thrown.length, out) ?? null;
}

export function checkout(rest, darts, out) {
  if (rest < 1 || rest > 180 || darts < 1) return undefined;
  if (out === 'double' && USUAL[rest]?.length <= darts) return USUAL[rest].map((d) => ({ ...d }));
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
