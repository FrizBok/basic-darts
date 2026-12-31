import { derive } from './engine.js';

const round = (v, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;
const ratio = (a, b, factor = 1) => (b ? round((a / b) * factor) : null);

/** Direkter Vergleich: Wer war in gemeinsamen Spielen vor wem fertig? Schlüssel sind beide Spieler, sortiert. */
export function duels(matches) {
  const all = {};
  for (const match of matches) {
    if (match.type === 'checkout' || match.players.length < 2 || !match.darts.length) continue;
    const { places } = derive(match), rank = (i) => (places.includes(i) ? places.indexOf(i) : Infinity);
    match.players.forEach((a, i) => match.players.forEach((b, j) => {
      if (a >= b || rank(i) === rank(j)) return;
      const pair = all[`${a} ${b}`] ??= [0, 0];
      pair[rank(i) < rank(j) ? 0 : 1] += 1;
    }));
  }
  return all;
}

/** matches: gespeicherte Matches in zeitlicher Reihenfolge */
export function playerStats(id, matches) {
  const x = { darts: 0, scored: 0, f9darts: 0, f9scored: 0, legs: 0, s180: 0, s140: 0, s100: 0, s60: 0, best: 0,
    attempts: 0, hits: 0, bestLeg: null, highestCheckout: null };
  const c = { darts: 0, marks: 0, bestVisit: 0 };
  const hits = Object.fromEntries([...Array(20).keys()].map((i) => [i + 1, { s: 0, d: 0, t: 0 }]));
  hits[25] = { s: 0, d: 0 };
  const t = { tries: 0, hits: 0, highest: null };
  let played = 0, wins = 0, decided = 0, misses = 0;
  const history = [];

  for (const match of matches) {
    const seat = match.players.indexOf(id);
    if (seat < 0 || !match.darts.length) continue;
    const s = derive(match);
    if (match.type === 'checkout') {
      t.tries += s.players[seat].tries; t.hits += s.players[seat].hits;
      for (const v of s.log) if (v.player === seat && v.won) t.highest = Math.max(t.highest ?? 0, v.before);
      continue;
    }
    played += 1;
    if (s.winner !== null && match.players.length > 1) { decided += 1; if (s.winner === seat) wins += 1; }
    const own = s.log.filter((v) => v.player === seat);
    if (!s.finished && s.current === seat && s.visit.length) {
      own.push({ darts: s.visit, score: s.visitScore, useful: 0, leg: s.leg, partial: true });
    }
    for (const v of own) for (const d of v.darts) {
      if (d.m === 0) misses += 1; else hits[d.n]['sdt'[d.m - 1]] += 1;
    }
    if (match.type === 'cricket') {
      for (const v of own.filter((o) => !o.partial)) {
        c.darts += v.darts.length; c.marks += v.useful; c.bestVisit = Math.max(c.bestVisit, v.useful);
      }
      continue;
    }
    const legDarts = {};
    for (const v of own) {
      const before = legDarts[v.leg] ?? 0;
      legDarts[v.leg] = before + v.darts.length;
      x.darts += v.darts.length;
      x.scored += v.score;
      if (before < 9) { x.f9darts += v.darts.length; x.f9scored += v.score; }
      if (v.partial) continue;
      x.best = Math.max(x.best, v.score);
      if (v.score === 180) x.s180 += 1;
      else if (v.score >= 140) x.s140 += 1;
      else if (v.score >= 100) x.s100 += 1;
      else if (v.score >= 60) x.s60 += 1;
      if (v.won) {
        x.highestCheckout = Math.max(x.highestCheckout ?? 0, v.score);
        if (!v.late) x.legs += 1;
        if (!v.late) x.bestLeg = Math.min(x.bestLeg ?? Infinity, legDarts[v.leg]);
      }
      if (match.config.out === 'double' && v.open) {
        let rest = v.before;
        for (const d of v.darts) {
          if (rest === 50 || (rest <= 40 && rest % 2 === 0)) x.attempts += 1;
          rest -= d.n * d.m;
        }
        if (v.won) x.hits += 1;
      }
    }
    const p = s.players[seat];
    if (p.darts >= 3) history.push({ at: match.startedAt ?? null, average: round(p.average), won: s.winner === seat, start: match.config.start });
  }

  return {
    matches: played, decided, wins, winRate: ratio(wins, decided, 100), hits, misses, history: history.slice(-20),
    x01: {
      darts: x.darts, average: ratio(x.scored, x.darts, 3), first9: ratio(x.f9scored, x.f9darts, 3),
      legsWon: x.legs, bestLeg: x.bestLeg, highestCheckout: x.highestCheckout, highestVisit: x.best || null,
      checkoutAttempts: x.attempts, checkoutRate: ratio(x.hits, x.attempts, 100),
      s180: x.s180, s140: x.s140, s100: x.s100, s60: x.s60,
    },
    training: { tries: t.tries, hits: t.hits, rate: ratio(t.hits, t.tries, 100), highest: t.highest },
    cricket: { darts: c.darts, mpr: ratio(c.marks, c.darts, 3), bestVisit: c.bestVisit || null },
  };
}
