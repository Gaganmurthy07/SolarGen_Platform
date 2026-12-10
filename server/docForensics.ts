import crypto from 'node:crypto';

export type GovernmentDocType =
  | 'aadhaar'
  | 'pan'
  | 'electricity_bill'
  | 'voter_id'
  | 'passport';

export interface BinaryForensicResult {
  passed: boolean;
  detectedFormat: 'jpeg' | 'png' | 'webp' | 'unknown';
  byteLength: number;
  sha256: string;
  softwareTagsDetected: string[];
  findings: string[];
}

const VERHOEFF_D: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

const EDITOR_SIGNATURES: { pattern: RegExp; label: string }[] = [
  { pattern: /adobe\s*photoshop/i, label: 'Adobe Photoshop metadata' },
  { pattern: /photoshop\s*icc|8bim/i, label: 'Photoshop 8BIM editing header' },
  { pattern: /adobe\s*illustrator/i, label: 'Adobe Illustrator metadata' },
  { pattern: /adobe\s*lightroom/i, label: 'Adobe Lightroom export' },
  { pattern: /canva/i, label: 'Canva design editor signature' },
  { pattern: /\bgimp\b/i, label: 'GIMP image editor signature' },
  { pattern: /\bfigma\b/i, label: 'Figma design export signature' },
  { pattern: /photopea/i, label: 'Photopea online editor signature' },
  { pattern: /snapseed|picsart|pixlr|coreldraw|paint\.net|affinity\s*photo/i, label: 'Photo editing suite marker' },
  { pattern: /midjourney|dall-e|stable\s*diffusion|adobe\s*firefly|trainedalgorithmicmedia/i, label: 'AI image generation / synthetic media marker' },
];

export function isValidIndianMobile(rawPhone: string): boolean {
  const digits = rawPhone.replace(/\D/g, '');
  return /^[6-9]\d{9}$/.test(digits);
}

export function normalizeIndianMobile(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidAadhaarNumber(rawAadhaar: string): boolean {
  const digits = rawAadhaar.replace(/\D/g, '');
  if (!/^[2-9]\d{11}$/.test(digits)) return false;

  let checksum = 0;
  const reversed = digits.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i += 1) {
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[i % 8][reversed[i]]];
  }
  return checksum === 0;
}

export function detectImageFormat(buffer: Buffer): 'jpeg' | 'png' | 'webp' | 'unknown' {
  if (buffer.length < 12) return 'unknown';
  // JPEG FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  // PNG 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return 'unknown';
}

export interface DocumentForensicProbeInput {
  headerBuffer: Buffer;
  tailBuffer: Buffer;
  originalByteLength: number;
  originalSha256: string;
}

function scanEditorSignatures(headerBuffer: Buffer): {
  softwareTagsDetected: string[];
  findings: string[];
} {
  const softwareTagsDetected: string[] = [];
  const findings: string[] = [];
  const asciiHeaderSlice = headerBuffer
    .subarray(0, Math.min(headerBuffer.length, 262144))
    .toString('latin1');
  for (const sig of EDITOR_SIGNATURES) {
    if (sig.pattern.test(asciiHeaderSlice)) {
      softwareTagsDetected.push(sig.label);
      findings.push(`Detected image-editing or synthesis signature: ${sig.label}.`);
    }
  }
  return { softwareTagsDetected, findings };
}

function validateFormatAndSize(
  detectedFormat: 'jpeg' | 'png' | 'webp' | 'unknown',
  byteLength: number,
  tailBuffer: Buffer
): string[] {
  const findings: string[] = [];

  if (detectedFormat === 'unknown') {
    findings.push('Uploaded binary does not match a genuine JPEG, PNG, or WebP image signature.');
  }

  if (byteLength < 2048) {
    findings.push('Image file is suspiciously small (< 2 KB) and unsuitable for KYC verification.');
  } else if (byteLength > 6 * 1024 * 1024) {
    findings.push('Image exceeds 6 MB maximum limit.');
  }

  if (detectedFormat === 'png' && !tailBuffer.includes(Buffer.from('IEND', 'ascii'))) {
    findings.push('Malformed PNG structure (missing IEND terminator).');
  }

  if (
    detectedFormat === 'jpeg' &&
    !tailBuffer.includes(Buffer.from([0xff, 0xd9]))
  ) {
    findings.push('Truncated JPEG stream (missing EOI end marker).');
  }

  return findings;
}

export function inspectDocumentBufferForensics(buffer: Buffer): BinaryForensicResult {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const detectedFormat = detectImageFormat(buffer);
  const tailSlice = buffer.subarray(Math.max(0, buffer.length - 64));
  const baseFindings = validateFormatAndSize(detectedFormat, buffer.length, tailSlice);
  const { softwareTagsDetected, findings: sigFindings } = scanEditorSignatures(buffer);
  const findings = [...baseFindings, ...sigFindings];

  return {
    passed: findings.length === 0,
    detectedFormat,
    byteLength: buffer.length,
    sha256,
    softwareTagsDetected,
    findings,
  };
}

export function inspectDocumentProbeForensics(
  probe: DocumentForensicProbeInput
): BinaryForensicResult {
  const detectedFormat = detectImageFormat(probe.headerBuffer);
  const safeSha256 = /^[a-f0-9]{64}$/i.test(probe.originalSha256)
    ? probe.originalSha256.toLowerCase()
    : crypto.createHash('sha256').update(probe.headerBuffer).digest('hex');

  const baseFindings = validateFormatAndSize(
    detectedFormat,
    probe.originalByteLength,
    probe.tailBuffer
  );
  const { softwareTagsDetected, findings: sigFindings } = scanEditorSignatures(probe.headerBuffer);
  const findings = [...baseFindings, ...sigFindings];

  return {
    passed: findings.length === 0,
    detectedFormat,
    byteLength: probe.originalByteLength,
    sha256: safeSha256,
    softwareTagsDetected,
    findings,
  };
}
