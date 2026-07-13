import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseAdaptiveBreak, A4_PAGE_HEIGHT_PX } from '../layout-engine.mjs';

test('moves a semantic group when it would split across the page', () => {
  const result = chooseAdaptiveBreak({
    remainingHeight: 280,
    blockHeight: 520,
    pageHeight: 970,
  });

  assert.deepEqual(result, { breakBefore: true, reason: 'avoid-split' });
});

test('moves a substantial semantic group away from a sparse page tail', () => {
  const result = chooseAdaptiveBreak({
    remainingHeight: 240,
    blockHeight: 220,
    pageHeight: 970,
  });

  assert.deepEqual(result, { breakBefore: true, reason: 'avoid-sparse-tail' });
});

test('keeps a group when it fits with enough page space', () => {
  const result = chooseAdaptiveBreak({
    remainingHeight: 700,
    blockHeight: 520,
    pageHeight: 970,
  });

  assert.deepEqual(result, { breakBefore: false, reason: 'fits-comfortably' });
});

test('does not apply semantic breaks to ordinary prose', () => {
  const result = chooseAdaptiveBreak({
    remainingHeight: 100,
    blockHeight: 520,
    pageHeight: A4_PAGE_HEIGHT_PX,
    role: 'prose',
  });

  assert.deepEqual(result, { breakBefore: false, reason: 'non-semantic-block' });
});
