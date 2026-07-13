import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(__dirname, '../doc2pdf.mjs'), 'utf8');

test('does not execute lark-cli through a shell command string', () => {
  assert.doesNotMatch(source, /execSync\s*\(/);
  assert.doesNotMatch(source, /\b(?:cd|sh|bash)\s+["'`]/);
  assert.match(source, /execFileSync/);
});
