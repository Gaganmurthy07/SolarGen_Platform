import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  inspectDocumentBufferForensics,
  inspectDocumentProbeForensics,
  isValidAadhaarNumber,
  isValidIndianMobile,
} from './docForensics';

test('Verhoeff Aadhaar checksum validates valid 12-digit numbers and rejects tampered ones', () => {
  assert.equal(isValidAadhaarNumber('234567890126'), false);
  // Known valid Verhoeff number starting >=2: construct or test known Verhoeff invariant
  // Check digit for '99999999001' -> let's test invalid patterns first:
  assert.equal(isValidAadhaarNumber('123456789012'), false); // starts with 1
  assert.equal(isValidAadhaarNumber('23456'), false);

  // Brute verify single-digit check invariant: for prefix 23456789012, exactly 1 last digit passes
  let validCount = 0;
  for (let d = 0; d <= 9; d += 1) {
    if (isValidAadhaarNumber(`23456789012${d}`)) validCount += 1;
  }
  assert.equal(validCount, 1);
});

test('Indian mobile validator accepts valid 10-digit numbers and rejects invalid prefixes', () => {
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('1234567890'), false);
  assert.equal(isValidIndianMobile('98765432'), false);
});

test('in-memory forensics passes raw valid PNG and rejects Photoshop/Canva/GIMP edited images', () => {
  // Minimal valid >2KB PNG buffer without editing headers
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cleanBody = Buffer.alloc(2400, 0x20);
  const iend = Buffer.from('IEND');
  const cleanPng = Buffer.concat([pngHeader, cleanBody, iend]);

  const cleanResult = inspectDocumentBufferForensics(cleanPng);
  assert.equal(cleanResult.passed, true);
  assert.equal(cleanResult.detectedFormat, 'png');
  assert.equal(cleanResult.softwareTagsDetected.length, 0);
  assert.equal(cleanResult.sha256.length, 64);

  // Inject Photoshop editing tag into PNG tEXt metadata
  const forgedPng = Buffer.concat([
    pngHeader,
    Buffer.from('tEXtSoftware\0Adobe Photoshop CC 2025 Windows\0'),
    cleanBody,
    iend,
  ]);
  const forgedResult = inspectDocumentBufferForensics(forgedPng);
  assert.equal(forgedResult.passed, false);
  assert.ok(forgedResult.softwareTagsDetected.some((t) => /Photoshop/i.test(t)));
});

test('dual-stream forensic probe validates clean JPEG and catches Photoshop header or truncated EOI', () => {
  const jpegStart = Buffer.from([0xff, 0xd8, 0xff, 0xe1]);
  const jpegBody = Buffer.alloc(3000, 0x11);
  const jpegEnd = Buffer.from([0xff, 0xd9]);
  const fullCleanJpeg = Buffer.concat([jpegStart, jpegBody, jpegEnd]);
  const sha = crypto.createHash('sha256').update(fullCleanJpeg).digest('hex');

  const cleanProbe = inspectDocumentProbeForensics({
    headerBuffer: fullCleanJpeg.subarray(0, 1024),
    tailBuffer: fullCleanJpeg.subarray(fullCleanJpeg.length - 64),
    originalByteLength: fullCleanJpeg.length,
    originalSha256: sha,
  });
  assert.equal(cleanProbe.passed, true);
  assert.equal(cleanProbe.detectedFormat, 'jpeg');
  assert.equal(cleanProbe.sha256, sha);

  // Tampered header in probe (Canva signature)
  const forgedHeader = Buffer.concat([jpegStart, Buffer.from('Canva Export v2'), jpegBody.subarray(0, 512)]);
  const forgedProbe = inspectDocumentProbeForensics({
    headerBuffer: forgedHeader,
    tailBuffer: jpegEnd,
    originalByteLength: 4_500_000,
    originalSha256: sha,
  });
  assert.equal(forgedProbe.passed, false);
  assert.ok(forgedProbe.softwareTagsDetected.some((t) => /Canva/i.test(t)));

  // Truncated JPEG tail (missing FF D9)
  const truncatedProbe = inspectDocumentProbeForensics({
    headerBuffer: fullCleanJpeg.subarray(0, 1024),
    tailBuffer: Buffer.from([0x00, 0x01, 0x02, 0x03]),
    originalByteLength: 50_000,
    originalSha256: sha,
  });
  assert.equal(truncatedProbe.passed, false);
  assert.ok(truncatedProbe.findings.some((f) => /Truncated JPEG/i.test(f)));
});
