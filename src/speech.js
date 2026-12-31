import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { FIXED } from '../public/voice.js';

// Sprecher im Supertonic-Modell
export const VOICES = { frau: 3, mann: 6 };
const LANGS = ['de', 'en'];
const MAX_WAITING = 40, KEEP = 200;

/** Lädt das Sprachmodell erst bei der ersten Ansage, es braucht rund 300 MB Arbeitsspeicher. */
async function loadModel(dir) {
  const { OfflineTts, GenerationConfig } = createRequire(import.meta.url)('sherpa-onnx-node');
  const file = (name) => join(dir, name);
  const tts = await OfflineTts.createAsync({ model: { numThreads: 2, provider: 'cpu', supertonic: {
    durationPredictor: file('duration_predictor.int8.onnx'), textEncoder: file('text_encoder.int8.onnx'),
    vectorEstimator: file('vector_estimator.int8.onnx'), vocoder: file('vocoder.int8.onnx'),
    ttsJson: file('tts.json'), unicodeIndexer: file('unicode_indexer.bin'), voiceStyle: file('voice.bin') } } });
  return (text, sid, lang) => tts.generateAsync({ text, enableExternalBuffer: false,
    generationConfig: new GenerationConfig({ sid, numSteps: 16, speed: 0.95, extra: { lang } }) });
}

/** WAV mit 16 Bit, ohne Stille am Rand und mit gleicher Lautstärke für alle Stimmen */
export function toWav({ samples, sampleRate }) {
  let from = 0, to = samples.length - 1, peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const quiet = peak * 0.02;
  while (from < to && Math.abs(samples[from]) < quiet) from += 1;
  while (to > from && Math.abs(samples[to]) < quiet) to -= 1;
  const pad = Math.round(sampleRate * 0.03);
  from = Math.max(0, from - pad); to = Math.min(samples.length - 1, to + pad);
  const count = to - from + 1, gain = peak ? 0.9 / peak : 0, wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(samples[from + i] * gain * 32767), 44 + i * 2);
  return wav;
}

/**
 * Ansagen als WAV. Feste Texte (Zahlen, "Überworfen") liegen dauerhaft auf der Platte und werden
 * vorab erzeugt, Texte mit Namen bleiben nur im Speicher. Es wird immer nur eine Ansage gerechnet.
 */
export function createSpeech({ dir, model, load = loadModel }) {
  if (!model || !existsSync(model)) return null;
  const store = join(dir, 'stimmen');
  mkdirSync(store, { recursive: true });
  const recent = new Map(), pending = new Map(), urgent = [], spare = [], warmed = new Set();
  const fixed = Object.fromEntries(LANGS.map((l) => [l, new Set(FIXED[l])]));
  let make = null, busy = false, closed = false;

  const pathOf = (key) => join(store, `${createHash('sha256').update(key).digest('hex').slice(0, 24)}.wav`);
  const find = (job) => {
    if (recent.has(job.key)) return recent.get(job.key);
    return job.fixed && existsSync(pathOf(job.key)) ? readFileSync(pathOf(job.key)) : null;
  };
  async function work() {
    if (busy) return;
    busy = true;
    for (let job; !closed && (job = urgent.shift() ?? spare.shift());) {
      try {
        let wav = find(job);
        if (!wav) {
          make ??= load(model);
          wav = toWav(await (await make)(job.text, VOICES[job.voice], job.lang));
          if (job.fixed) { const to = pathOf(job.key); writeFileSync(`${to}.tmp`, wav); renameSync(`${to}.tmp`, to); }
          else { recent.set(job.key, wav); if (recent.size > KEEP) recent.delete(recent.keys().next().value); }
        }
        job.done?.(wav);
      } catch (e) {
        make = null;
        if (job.failed) job.failed(e); else { console.error('Ansage:', e.message); spare.length = 0; }
      }
    }
    busy = false;
  }
  const jobFor = (text, voice, lang) => ({ key: `${voice}|${lang}|${text}`, text, voice, lang, fixed: fixed[lang].has(text) });

  return {
    valid: (text, voice, lang) => typeof text === 'string' && text.length > 0 && text.length <= 80 && Object.hasOwn(VOICES, voice) && LANGS.includes(lang),
    get(text, voice, lang) {
      const job = jobFor(text, voice, lang);
      // Die erste Ansage einer Stimme stößt an, dass alle festen Texte dieser Sprache vorbereitet werden.
      if (!warmed.has(`${voice}|${lang}`)) {
        warmed.add(`${voice}|${lang}`);
        for (const t of FIXED[lang]) { const j = jobFor(t, voice, lang); if (!existsSync(pathOf(j.key))) spare.push(j); }
        setImmediate(work);
      }
      const known = find(job);
      if (known) return Promise.resolve(known);
      if (pending.has(job.key)) return pending.get(job.key);
      if (urgent.length >= MAX_WAITING) return Promise.reject(new Error('Zu viele Ansagen auf einmal'));
      const result = new Promise((done, failed) => { urgent.push({ ...job, done, failed }); }).finally(() => pending.delete(job.key));
      pending.set(job.key, result);
      work();
      return result;
    },
    close() { closed = true; },
  };
}
