import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Kleine Dateiablage: base.json (Spieler, Farbe) und eine Datei je Match. */
export function openStore(dir) {
  const matchDir = join(dir, 'matches');
  mkdirSync(matchDir, { recursive: true });
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const write = (file, data) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(data));
    renameSync(`${file}.tmp`, file);
  };

  let base = { color: 'rot', players: [], boards: [{ id: '1', name: 'Board 1' }] };
  try { base = { ...base, ...read(join(dir, 'base.json')) }; } catch (e) { if (e.code !== 'ENOENT') throw e; }

  const matches = [];
  for (const name of readdirSync(matchDir).filter((n) => n.endsWith('.json'))) {
    try { matches.push(read(join(matchDir, name))); } catch (e) { console.error(`Match ${name} ist nicht lesbar und wird übersprungen: ${e.message}`); }
  }
  matches.sort((a, b) => a.startedAt - b.startedAt);

  return {
    base, matches,
    saveBase: () => write(join(dir, 'base.json'), base),
    saveMatch: (m) => write(join(matchDir, `${m.id}.json`), m),
    addMatch(m) { matches.push(m); this.saveMatch(m); },
    removeMatch(m) {
      matches.splice(matches.indexOf(m), 1);
      rmSync(join(matchDir, `${m.id}.json`), { force: true });
    },
  };
}
