import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORENSIC_HEADER_BYTES,
  FORENSIC_TAIL_BYTES,
  bytesToHex,
  computeTargetDimensions,
  extractForensicSlices,
  uint8ArrayToBase64,
} from './documentImageOptimizer';

test('computeTargetDimensions scales large landscape and portrait images proportionally without upscaling small ones', () => {
  const landscape = computeTargetDimensions(4000, 3000, 1024);
  assert.equal(landscape.scaled, true);
  assert.equal(landscape.width, 1024);
  assert.equal(landscape.height, 768);

  const portrait = computeTargetDimensions(1500, 3000, 1024);
  assert.equal(portrait.scaled, true);
  assert.equal(portrait.width, 512);
  assert.equal(portrait.height, 1024);

  const small = computeTargetDimensions(800, 600, 1024);
  assert.equal(small.scaled, false);
  assert.equal(small.width, 800);
  assert.equal(small.height, 600);
});

test('extractForensicSlices caps header to 128 KB and tail to 64 bytes while preserving exact original length', () => {
  const large = new Uint8Array(FORENSIC_HEADER_BYTES + 10_000);
  large[0] = 0xff;
  large[1] = 0xd8;
  large[large.length - 2] = 0xff;
  large[large.length - 1] = 0xd9;

  const slices = extractForensicSlices(large);
  assert.equal(slices.originalByteLength, large.length);
  assert.equal(slices.headerBytes.length, FORENSIC_HEADER_BYTES);
  assert.equal(slices.tailBytes.length, FORENSIC_TAIL_BYTES);
  assert.equal(slices.headerBytes[0], 0xff);
  assert.equal(slices.tailBytes[slices.tailBytes.length - 1], 0xd9);
});

test('bytesToHex and uint8ArrayToBase64 encode accurately', () => {
  const sample = new Uint8Array([0x00, 0x0f, 0xa5, 0xff]);
  assert.equal(bytesToHex(sample), '000fa5ff');
  assert.equal(uint8ArrayToBase64(sample), Buffer.from(sample).toString('base64'));
});
