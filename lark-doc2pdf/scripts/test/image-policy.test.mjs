import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMissingImagePlaceholder,
  replaceMissingImageReferences,
} from '../image-policy.mjs';

test('replaces inaccessible image references with an explicit placeholder', () => {
  const source = '前文\n![截图](missing-token)\n后文';
  const result = replaceMissingImageReferences(source, [
    { fullMatch: '![截图](missing-token)', alt: '截图' },
  ]);

  assert.match(result, /前文/);
  assert.match(result, /后文/);
  assert.match(result, /data:image\/svg\+xml;base64/);
  assert.doesNotMatch(result, /missing-token/);
});

test('creates a deterministic data placeholder without exposing the file token', () => {
  const placeholder = createMissingImagePlaceholder();

  assert.match(placeholder, /^data:image\/svg\+xml;base64,/);
  assert.doesNotMatch(placeholder, /token|secret/i);
});
