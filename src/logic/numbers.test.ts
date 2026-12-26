import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { formatNumber, percentText, plusText } from './numbers';

test('numbers use Western digits; signs stay on their side in Arabic text', () => {
  assert.equal(formatNumber(1024), '1024');
  assert.equal(percentText(90), '\u200e90%');
  assert.equal(plusText(15), '\u200e+15');
});

test('no Arabic-Indic digit is written in the interface', () => {
  // These read digits typed by the learner or check source texts; they never show them.
  const readers = ['arabicText.ts', 'useDigitChoice.ts', 'LampRating.tsx', 'textChecks.ts'];
  const root = path.resolve(import.meta.dirname, '..');
  const found = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts') && !readers.includes(path.basename(f)))
    .filter((f) => /[٠-٩۰-۹]/.test(readFileSync(path.join(root, f), 'utf8').replace(/^\s*'[١-٤]': \d,$/gm, '')));
  assert.deepEqual(found, []);
});
