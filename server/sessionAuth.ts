import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface SessionPayload {
  uid: string;
  email: string;
  displayName: string;
  authProvider: 'email_otp';
  exp: number;
}

export const OTP_COOKIE_NAME = 'solargen_otp_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function resolveSessionSecret(): string {
  const envSecret = process.env.OTP_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;

  const secretPath = path.join(os.tmpdir(), 'solargen-dev-session-secret.txt');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

export function signSessionToken(payload: SessionPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs = Date.now()
): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.email || typeof parsed.exp !== 'number' || parsed.exp < nowMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^\s*Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

export function resolveSessionFromHeaders(
  headers: { cookie?: string; authorization?: string },
  secret: string,
  nowMs = Date.now()
): SessionPayload | null {
  const bearer = extractBearerToken(headers.authorization);
  if (bearer) {
    const verifiedBearer = verifySessionToken(bearer, secret, nowMs);
    if (verifiedBearer) return verifiedBearer;
  }
  const cookies = parseCookieHeader(headers.cookie);
  return verifySessionToken(cookies[OTP_COOKIE_NAME], secret, nowMs);
}

export function isHttpsRequest(req: {
  secure?: boolean;
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
}): boolean {
  if (req.secure || req.protocol === 'https') return true;
  const proto = req.headers?.['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.toLowerCase().includes('https')) return true;
  if (Array.isArray(proto) && proto.some((p) => p.toLowerCase().includes('https'))) return true;
  const host = req.headers?.host;
  if (typeof host === 'string' && host.includes('.run.app')) return true;
  return false;
}

export function buildSessionCookieHeader(
  token: string,
  maxAgeSeconds: number,
  httpsContext: boolean
): string {
  const encoded = encodeURIComponent(token);
  if (httpsContext) {
    // SameSite=None; Secure; Partitioned allows cross-site iframe session persistence on Cloud Run / AI Studio
    return `${OTP_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${maxAgeSeconds}`;
  }
  return `${OTP_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}
