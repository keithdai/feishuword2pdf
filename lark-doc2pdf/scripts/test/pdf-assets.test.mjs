import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractImageReferences, toDataUrl } from '../pdf-assets.mjs';

test('converts local image files into embeddable data URLs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pdf-assets-test-'));
  const imagePath = join(dir, 'sample.png');
  writeFileSync(imagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  try {
    assert.equal(toDataUrl(imagePath), 'data:image/png;base64,iVBORw==');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('detects JPEG bytes even when the downloaded file has a png extension', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pdf-assets-jpeg-test-'));
  const imagePath = join(dir, 'sample.png');
  writeFileSync(imagePath, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));

  try {
    assert.match(toDataUrl(imagePath), /^data:image\/jpeg;base64,/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('extracts raw Feishu image tokens as image references', () => {
  const references = extractImageReferences(
    '前文 ![截图](token-md)\n<img name="image.png" src="token-raw"/>',
  );

  assert.deepEqual(references.map(({ src, alt }) => ({ src, alt })), [
    { src: 'token-md', alt: '截图' },
    { src: 'token-raw', alt: '' },
  ]);
});
