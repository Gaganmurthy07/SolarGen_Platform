import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface VerifiedFirebaseUserClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

function readConfiguredProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 300;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 300;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public keys (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as Record<string, string>;
  const maxAge = parseMaxAgeSeconds(res.headers.get('cache-control'));
  cachedCerts = json;
  certsExpiresAt = Date.now() + maxAge * 1000;
  return json;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

export function verifyFirebaseIdTokenWithCerts(params: {
  idToken: string;
  certsByKid: Record<string, string>;
  expectedProjectId: string;
  nowSeconds?: number;
}): VerifiedFirebaseUserClaims | null {
  const { idToken, certsByKid, expectedProjectId } = params;
  if (typeof idToken !== 'string' || !expectedProjectId) return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  try {
    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
      return null;
    }

    const publicKeyPem = certsByKid[header.kid];
    if (!publicKeyPem) {
      return null;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuffer = Buffer.from(signatureB64, 'base64url');
    if (!verifier.verify(publicKeyPem, sigBuffer)) {
      return null;
    }

    const claims = decodeBase64UrlJson<{
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    }>(payloadB64);

    const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${expectedProjectId}`;

    if (claims.aud !== expectedProjectId || claims.iss !== expectedIss) {
      return null;
    }
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) {
      return null;
    }
    if (typeof claims.exp !== 'number' || claims.exp <= now) {
      return null;
    }
    if (typeof claims.iat !== 'number' || claims.iat > now + 300) {
      return null;
    }
    if (claims.email_verified !== true || typeof claims.email !== 'string' || !claims.email.includes('@')) {
      return null;
    }

    return {
      uid: claims.sub,
      email: claims.email.trim().toLowerCase(),
      emailVerified: true,
      name: typeof claims.name === 'string' ? claims.name.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUserClaims | null> {
  const projectId = readConfiguredProjectId();
  if (!projectId) return null;

  let certs = await fetchGooglePublicCerts();
  let verified = verifyFirebaseIdTokenWithCerts({
    idToken,
    certsByKid: certs,
    expectedProjectId: projectId,
  });

  if (!verified) {
    // Retry once in case Google rotated keys before cache TTL elapsed
    certsExpiresAt = 0;
    certs = await fetchGooglePublicCerts();
    verified = verifyFirebaseIdTokenWithCerts({
      idToken,
      certsByKid: certs,
      expectedProjectId: projectId,
    });
  }

  return verified;
}
