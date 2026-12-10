export interface ForensicProbePayload {
  headerBase64: string;
  tailBase64: string;
  originalByteLength: number;
  originalSha256: string;
}

export interface PreparedDocumentPayload {
  previewDataUrl: string;
  visionImageBase64: string;
  visionMimeType: string;
  originalByteLength: number;
  optimizedByteLength: number;
  wasCompressed: boolean;
  forensicProbe: ForensicProbePayload;
}

export const FORENSIC_HEADER_BYTES = 131072; // 128 KB covers JPEG EXIF/XMP/8BIM & PNG metadata chunks
export const FORENSIC_TAIL_BYTES = 64;
export const OPTIMIZE_THRESHOLD_BYTES = 160 * 1024; // Optimize images > 160 KB
export const MAX_VISION_DIMENSION = 1024;
export const VISION_JPEG_QUALITY = 0.78;

export function computeTargetDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_VISION_DIMENSION
): { width: number; height: number; scaled: boolean } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, scaled: false };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height), scaled: false };
  }
  const ratio = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    scaled: true,
  };
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function extractForensicSlices(bytes: Uint8Array): {
  headerBytes: Uint8Array;
  tailBytes: Uint8Array;
  originalByteLength: number;
} {
  const headerBytes = bytes.subarray(0, Math.min(bytes.length, FORENSIC_HEADER_BYTES));
  const tailStart = Math.max(0, bytes.length - FORENSIC_TAIL_BYTES);
  const tailBytes = bytes.subarray(tailStart);
  return {
    headerBytes,
    tailBytes,
    originalByteLength: bytes.length,
  };
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return bytesToHex(new Uint8Array(digest));
  }
  // Fallback deterministic fingerprint only if subtle crypto is unavailable in a non-secure context
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
    h2 = Math.imul(h2 ^ (bytes[i] + i), 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).repeat(4);
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for optimization.'));
    img.src = objectUrl;
  });
}

async function compressImageForVision(
  file: File,
  maxEdge: number = MAX_VISION_DIMENSION
): Promise<{ dataUrl: string; mimeType: string; byteLength: number } | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const { width, height } = computeTargetDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxEdge
    );
    if (width <= 0 || height <= 0) return null;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // White matte ensures transparent PNGs convert cleanly to JPEG without dark halos
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', VISION_JPEG_QUALITY);
    const commaIdx = dataUrl.indexOf(',');
    const rawB64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const estimatedBytes = Math.floor((rawB64.length * 3) / 4);

    return {
      dataUrl,
      mimeType: 'image/jpeg',
      byteLength: estimatedBytes,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareDocumentForVerification(
  file: File
): Promise<PreparedDocumentPayload> {
  const arrayBuffer = await file.arrayBuffer();
  const originalBytes = new Uint8Array(arrayBuffer);
  const originalSha256 = await computeSha256Hex(arrayBuffer);
  const { headerBytes, tailBytes, originalByteLength } = extractForensicSlices(originalBytes);

  const forensicProbe: ForensicProbePayload = {
    headerBase64: uint8ArrayToBase64(headerBytes),
    tailBase64: uint8ArrayToBase64(tailBytes),
    originalByteLength,
    originalSha256,
  };

  const originalMime = file.type || 'image/jpeg';

  // Compress large camera photos/scans so Gemini Vision gets a crisp ~80-140KB image instead of 4-6MB
  if (originalByteLength > OPTIMIZE_THRESHOLD_BYTES) {
    const compressed = await compressImageForVision(file);
    if (compressed && compressed.byteLength < originalByteLength * 0.9) {
      return {
        previewDataUrl: compressed.dataUrl,
        visionImageBase64: compressed.dataUrl,
        visionMimeType: compressed.mimeType,
        originalByteLength,
        optimizedByteLength: compressed.byteLength,
        wasCompressed: true,
        forensicProbe,
      };
    }
  }

  const originalDataUrl = `data:${originalMime};base64,${uint8ArrayToBase64(originalBytes)}`;
  return {
    previewDataUrl: originalDataUrl,
    visionImageBase64: originalDataUrl,
    visionMimeType: originalMime,
    originalByteLength,
    optimizedByteLength: originalByteLength,
    wasCompressed: false,
    forensicProbe,
  };
}
