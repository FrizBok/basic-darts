import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { EN, translate } from '../public/i18n.js';

const read = (dir, end) => readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith(end)).map((f) => [f, readFileSync(new URL(`${dir}/${f}`, import.meta.url), 'utf8')]);

test('Jeder Text der Oberfläche ist übersetzt', () => {
  const missing = [];
  for (const [file, text] of read('../public', '.js')) for (const [, key] of text.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) if (!Object.hasOwn(EN, key)) missing.push(`${file}: ${key}`);
  for (const [file, text] of read('../public', '.html')) for (const [, key] of text.matchAll(/data-t(?: hidden)?>([^<]+)</g)) if (!Object.hasOwn(EN, key)) missing.push(`${file}: ${key}`);
  assert.deepEqual(missing, []);
});
test('Kein deutscher Text steht ohne Übersetzung im Code der Oberfläche', () => {
  const loose = [];
  for (const [file, text] of read('../public', '.js')) {
    if (['i18n.js', 'words.js', 'voice.js', 'vision.js'].includes(file)) continue;
    for (const m of text.replace(/^\s*(\/\/|\/?\*).*$/gm, '').matchAll(/(t\(|translate\([^)]*\?\? )?'((?:[^'\\\n]|\\.)*)'/g)) if (!m[1] && (/[äöüß„]/.test(m[2]) || (/^[A-ZÄÖÜ]\w+/.test(m[2]) && Object.hasOwn(EN, m[2])))) loose.push(`${file}: ${m[2]}`);
  }
  assert.deepEqual(loose, []);
});
test('Meldungen des Servers sind übersetzt, auch mit Namen', () => {
  const missing = [];
  for (const [file, text] of read('../src', '.js')) for (const m of text.matchAll(/(?:fail\(\d+, |new Error\(|error: )(['`])(.*?)\1/g)) {
    const message = m[2].replace(/\$\{[^}]*\}/g, 'Lena');
    if (/DARTS_PASSWORD|PUBLIC_URL|Zu viele Ansagen/.test(message)) continue;
    if (translate(message, 'en') === message) missing.push(`${file}: ${message}`);
  }
  assert.deepEqual(missing, []);
  assert.equal(translate('Lena spielt gerade an Board 2', 'en'), 'Lena is playing on Board 2');
  assert.equal(translate('Lena gibt es schon', 'en'), 'Lena already exists');
  assert.equal(translate('Lena gibt es schon', 'de'), 'Lena gibt es schon');
});
