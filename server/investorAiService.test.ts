import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  VerificationTimeoutError,
  clearVerificationCache,
  getCachedVerificationVerdict,
  runAgenticDocumentVerification,
  setCachedVerificationVerdict,
  withTimeout,
  type DocumentVerificationReport,
} from './investorAiService';

test('withTimeout resolves fast promises and rejects hung promises with 504 VerificationTimeoutError', async () => {
  const ok = await withTimeout(Promise.resolve('done'), 200);
  assert.equal(ok, 'done');

  await assert.rejects(
    () =>
      withTimeout(
        new Promise((resolve) => {
          setTimeout(() => resolve('late'), 500);
        }),
        30
      ),
    (err: unknown) =>
      err instanceof VerificationTimeoutError && err.statusCode === 504
  );
});

test('metadata-only verification verdict cache hits before TTL and expires after TTL', () => {
  clearVerificationCache();
  const sha = 'a'.repeat(64);
  const baseReport: DocumentVerificationReport = {
    authentic: true,
    stage: 'agentic_vision',
    confidenceScore: 96,
    tamperRiskLevel: 'low',
    documentMatch: true,
    detectedTypeSummary: 'Authentic Indian Aadhaar Card',
    findings: ['Clean layout and consistent typography'],
    softwareTagsDetected: [],
    verifiedSha256: sha,
    enterpriseProtocol: 'Zero-Cloud-Retention',
    modelUsed: 'gemini-3.1-flash-lite',
    durationMs: 1120,
  };

  const t0 = 1_000_000;
  setCachedVerificationVerdict(sha, 'aadhaar', baseReport, t0);

  const hit = getCachedVerificationVerdict(sha, 'aadhaar', t0 + 5_000);
  assert.ok(hit);
  assert.equal(hit.authentic, true);
  assert.equal(hit.cached, true);
  assert.equal(hit.durationMs, 1);

  // Different docType does not collide
  assert.equal(getCachedVerificationVerdict(sha, 'pan', t0 + 5_000), null);

  // Expired after 10 min TTL
  assert.equal(getCachedVerificationVerdict(sha, 'aadhaar', t0 + 11 * 60 * 1000), null);
});

test('runAgenticDocumentVerification blocks tampered forensicProbe immediately even if compressed vision image is clean', async () => {
  clearVerificationCache();
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cleanBody = Buffer.alloc(2400, 0x20);
  const iend = Buffer.from('IEND');

  // Clean compressed vision image (as produced by canvas re-encoding)
  const cleanVision = Buffer.concat([pngHeader, cleanBody, iend]);

  // Original file header still contains Photoshop editing signature
  const forgedHeader = Buffer.concat([
    pngHeader,
    Buffer.from('tEXtSoftware\0Adobe Photoshop 2025\0'),
    Buffer.alloc(512, 0x33),
  ]);
  const originalSha = crypto.createHash('sha256').update(forgedHeader).digest('hex');

  const report = await runAgenticDocumentVerification({
    imageBase64: cleanVision.toString('base64'),
    mimeType: 'image/png',
    docType: 'aadhaar',
    applicantFullName: 'Aarav Sharma',
    forensicProbe: {
      headerBase64: forgedHeader.toString('base64'),
      tailBase64: iend.toString('base64'),
      originalByteLength: 3_200_000,
      originalSha256: originalSha,
    },
  });

  assert.equal(report.authentic, false);
  assert.equal(report.stage, 'binary_forensics');
  assert.equal(report.verifiedSha256, originalSha);
  assert.ok(report.softwareTagsDetected.some((t) => /Photoshop/i.test(t)));
  assert.ok(report.durationMs >= 1 && report.durationMs < 500);
});
