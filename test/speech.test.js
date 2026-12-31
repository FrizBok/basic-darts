import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSpeech, toWav } from '../src/speech.js';
import { FIXED } from '../public/voice.js';
import { words } from '../public/words.js';

const tone = (n = 100) => ({ samples: Float32Array.from({ length: n }, () => 0.4), sampleRate: 1000 });
const boot = (t, make) => {
  const dir = mkdtempSync(join(tmpdir(), 'stimme-')), calls = [];
  const speech = createSpeech({ dir, model: dir, load: async () => async (...args) => { calls.push(args); return make ? make(...args) : tone(); } });
  t.after(() => { speech.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); });
  return { dir, speech, calls };
};

test('Zahlen als Wörter', () => {
  assert.deepEqual([0, 1, 16, 17, 21, 30, 53, 66, 100, 101, 121, 180].map((n) => words(n, 'de')), ['null', 'eins', 'sechzehn', 'siebzehn', 'einundzwanzig', 'dreißig', 'dreiundfümfzig', 'sechsundsechzig', 'hundert', 'hundert eins', 'hundert einundzwanzig', 'hundert achtzig']);
  assert.deepEqual([0, 13, 40, 85, 100, 101, 180].map((n) => words(n, 'en')), ['zero', 'thirteen', 'forty', 'eighty-five', 'one hundred', 'one hundred and one', 'one hundred and eighty']);
});

test('WAV: Stille am Rand fällt weg, Lautstärke wird angeglichen', () => {
  const samples = new Float32Array(1000); samples.fill(0.3, 400, 600);
  const wav = toWav({ samples, sampleRate: 1000 });
  assert.equal(wav.toString('latin1', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(40), (200 + 60) * 2);
  assert.equal(wav.readInt16LE(44 + 100 * 2), Math.round(0.9 * 32767));
});

test('Ansagen mit Namen haben Vorrang, feste Texte bleiben auf der Platte, Namen nicht', async (t) => {
  const { speech, calls, dir } = boot(t);
  const [score, name] = await Promise.all([speech.get('Sechzig!', 'mann', 'de'), speech.get('Lena braucht vierzig.', 'mann', 'de')]);
  assert.ok(score.length > 44 && name.length > 44);
  assert.deepEqual(calls.slice(0, 2).map(([text, sid, lang]) => [text, sid, lang]), [['Sechzig!', 6, 'de'], ['Lena braucht vierzig.', 6, 'de']]);
  while (calls.length < FIXED.de.length + 1) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(readdirSync(join(dir, 'stimmen')).length, FIXED.de.length);
  await speech.get('Lena braucht vierzig.', 'mann', 'de'); await speech.get('Sechzig!', 'mann', 'de');
  assert.equal(calls.length, FIXED.de.length + 1, 'nichts doppelt gerechnet');
});

test('Fehler des Modells kommen an und blockieren die nächste Ansage nicht', async (t) => {
  let broken = true;
  const { speech } = boot(t, () => { if (broken) throw new Error('kaputt'); return tone(); });
  await assert.rejects(speech.get('Lena!', 'frau', 'en'), /kaputt/);
  broken = false;
  assert.ok((await speech.get('Lena!', 'frau', 'en')).length > 44);
});

test('Ohne Modell gibt es keine Sprachausgabe, unbekannte Stimmen und lange Texte sind ungültig', (t) => {
  assert.equal(createSpeech({ dir: '/tmp', model: '/gibt/es/nicht' }), null);
  const { speech } = boot(t);
  assert.equal(speech.valid('Hallo', 'mann', 'de'), true);
  for (const args of [['Hallo', 'kind', 'de'], ['Hallo', 'mann', 'fr'], ['x'.repeat(81), 'mann', 'de'], ['', 'mann', 'de'], [null, 'mann', 'de'], ['a', 'toString', 'de']]) assert.equal(speech.valid(...args), false);
});
