import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import {
  isValidAadhaarNumber,
  isValidIndianMobile,
  normalizeIndianMobile,
  type GovernmentDocType,
} from './server/docForensics.ts';
import {
  MissingGeminiKeyError,
  VerificationTimeoutError,
  runAgenticDocumentVerification,
  runSolarPlanRagRecommendation,
  type DocumentForensicProbePayload,
} from './server/investorAiService.ts';
import { verifyFirebaseIdToken } from './server/firebaseTokenVerifier.ts';
import {
  buildSessionCookieHeader,
  isHttpsRequest,
  resolveSessionFromHeaders,
  resolveSessionSecret,
  SESSION_TTL_MS,
  signSessionToken,
  type SessionPayload,
} from './server/sessionAuth.ts';
import type { ConsumptionModeId } from './src/data/solarEconomics.ts';

type UserRole = 'investor' | 'renter' | 'buyer' | 'vendor' | 'admin';
type RegistrationStatus = 'active' | 'pending_review' | 'suspended';
type InvestorHousingStatus = 'own_house' | 'no_own_house' | 'not_applicable';
type OnboardingStageState = 'stage_tracking' | 'completed';
type RegistrationSubOption =
  | 'greenfield_investment'
  | 'rooftop_own_house'
  | 'rooftop_rented_house'
  | 'rooftop_rental'
  | 'greenfield_rental'
  | 'government_buyer'
  | 'private_buyer'
  | 'vendor_partner'
  | 'admin_ops';

interface OtpChallenge {
  email: string;
  role: UserRole;
  salt: string;
  hash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

interface KycOtpChallenge {
  key: string;
  salt: string;
  hash: string;
  maskedLast4: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

interface SignedProofPayload {
  kind: 'phone' | 'aadhaar' | 'doc';
  subject: string;
  extra: string;
  exp: number;
}

interface StoredRegistration {
  id: string;
  uid: string;
  email: string;
  role: UserRole;
  housingStatus: InvestorHousingStatus;
  subOption: RegistrationSubOption;
  status: RegistrationStatus;
  planTitle: string;
  capacityKw: number;
  payoutSummary: string;
  onboardingStage?: OnboardingStageState;
  workStageIndex?: number;
  applianceSummary?: string;
  estimatedMonthlyKwh?: number;
  recommendedPlanMode?: ConsumptionModeId;
  kycFullName?: string;
  kycPhoneLast4?: string;
  kycAadhaarLast4?: string;
  kycAddress?: string;
  kycDocType?: GovernmentDocType;
  kycDocSha256?: string;
  kycVerified?: boolean;
}

const PORT = Number(process.env.PORT) || 3000;
const VALID_ROLES: UserRole[] = ['investor', 'renter', 'buyer', 'vendor', 'admin'];
const VALID_STATUSES: RegistrationStatus[] = ['active', 'pending_review', 'suspended'];
const VALID_DOC_TYPES: GovernmentDocType[] = [
  'aadhaar',
  'pan',
  'electricity_bill',
  'voter_id',
  'passport',
];
const BOOTSTRAPPED_ADMIN_EMAIL = 'solargen0007@gmail.com';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 10 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const KYC_PROOF_TTL_MS = 30 * 60 * 1000;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const REGISTRATIONS_FILE = path.join(DATA_DIR, 'registrations.json');

const SESSION_SECRET = resolveSessionSecret();

const otpChallenges = new Map<string, OtpChallenge>();
const kycOtpChallenges = new Map<string, KycOtpChallenge>();

const SUB_OPTION_DEFAULTS: Record<
  RegistrationSubOption,
  { label: string; defaultKw: number; payoutSummary: string }
> = {
  greenfield_investment: {
    label: 'Greenfield investment',
    defaultKw: 5,
    payoutSummary: 'Quarterly dividend payouts or power credits',
  },
  rooftop_own_house: {
    label: 'Rooftop investment of own house',
    defaultKw: 2,
    payoutSummary: 'Monthly electricity bill savings + surplus payout',
  },
  rooftop_rented_house: {
    label: 'Rooftop investment of rented house',
    defaultKw: 5,
    payoutSummary: 'Quarterly payouts after rent share',
  },
  rooftop_rental: {
    label: 'Rooftop rental',
    defaultKw: 5,
    payoutSummary: 'Fixed monthly rental · Payments-Only',
  },
  greenfield_rental: {
    label: 'Greenfield rental',
    defaultKw: 50,
    payoutSummary: 'Fixed long-term land rental · Payments-Only',
  },
  government_buyer: {
    label: 'Government buyer',
    defaultKw: 25,
    payoutSummary: 'Scheduled government tariff supply agreement',
  },
  private_buyer: {
    label: 'Private buyer',
    defaultKw: 15,
    payoutSummary: 'Lower monthly commercial power tariff',
  },
  vendor_partner: {
    label: 'Verified Vendor',
    defaultKw: 0,
    payoutSummary: 'Milestone payout on installation verification',
  },
  admin_ops: {
    label: 'Platform Operations',
    defaultKw: 0,
    payoutSummary: 'Full operations & registration management',
  },
};

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && VALID_ROLES.includes(role as UserRole);
}

function isValidCustomerChoice(
  role: unknown,
  housingStatus: unknown,
  subOption: unknown
): subOption is RegistrationSubOption {
  if (role === 'investor') {
    if (housingStatus === 'own_house') {
      return (
        subOption === 'greenfield_investment' ||
        subOption === 'rooftop_own_house' ||
        subOption === 'rooftop_rented_house'
      );
    }
    if (housingStatus === 'no_own_house') {
      return subOption === 'greenfield_investment' || subOption === 'rooftop_rented_house';
    }
    return false;
  }
  if (role === 'renter' && housingStatus === 'not_applicable') {
    return subOption === 'rooftop_rental' || subOption === 'greenfield_rental';
  }
  if (role === 'buyer' && housingStatus === 'not_applicable') {
    return subOption === 'government_buyer' || subOption === 'private_buyer';
  }
  if (role === 'vendor' && housingStatus === 'not_applicable') {
    return subOption === 'vendor_partner';
  }
  return false;
}

function hashOtp(salt: string, code: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`${salt}:${code}`).digest('hex');
}

function signProofToken(payload: SignedProofPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`proof:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyProofToken(token: unknown, expectedKind: SignedProofPayload['kind']): SignedProofPayload | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`proof:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedProofPayload;
    if (parsed.kind !== expectedKind || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readStoredRegistrations(): StoredRegistration[] {
  try {
    if (!fs.existsSync(REGISTRATIONS_FILE)) return [];
    const raw = fs.readFileSync(REGISTRATIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredRegistration[]) : [];
  } catch {
    return [];
  }
}

function writeStoredRegistrations(items: StoredRegistration[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(REGISTRATIONS_FILE, JSON.stringify(items, null, 2), 'utf8');
}

function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendOtpEmail(email: string, code: string): Promise<void> {
  const port = Number(process.env.SMTP_PORT || '587');
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'SolarGen <no-reply@solargen.local>',
    to: email,
    subject: 'Your SolarGen Verification Code',
    text: `Your SolarGen 6-digit login verification code is ${code}. It expires in 5 minutes.`,
    html: `<p>Your SolarGen 6-digit verification code is <strong style="font-size:20px;letter-spacing:2px;">${code}</strong>.</p><p>This code expires in 5 minutes.</p>`,
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  const standardJson = express.json({ limit: '64kb' });
  const documentJson = express.json({ limit: '8mb' });

  app.post('/api/auth/send-otp', standardJson, async (req: Request, res: Response) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const role = req.body?.role;
    const email = normalizeEmail(rawEmail);

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!isValidRole(role)) {
      res.status(400).json({ error: 'Please select a valid account role.' });
      return;
    }

    const now = Date.now();
    const existing = otpChallenges.get(email);
    if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new code.` });
      return;
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashOtp(salt, code);

    otpChallenges.set(email, {
      email,
      role,
      salt,
      hash,
      expiresAt: now + OTP_TTL_MS,
      lastSentAt: now,
      attempts: 0,
    });

    if (isSmtpConfigured()) {
      try {
        await sendOtpEmail(email, code);
        res.json({ ok: true, delivery: 'email', expiresInSeconds: 300 });
        return;
      } catch (error) {
        console.error('Failed to send OTP email:', error);
        res.status(502).json({ error: 'Unable to deliver verification email. Check SMTP settings.' });
        return;
      }
    }

    res.json({
      ok: true,
      delivery: 'preview',
      expiresInSeconds: 300,
      previewCode: code,
    });
  });

  app.post('/api/auth/verify-otp', standardJson, (req: Request, res: Response) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const rawOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    const email = normalizeEmail(rawEmail);

    if (!isValidEmail(email) || !/^\d{6}$/.test(rawOtp)) {
      res.status(400).json({ error: 'Enter a valid email and 6-digit verification code.' });
      return;
    }

    const challenge = otpChallenges.get(email);
    if (!challenge) {
      res.status(400).json({ error: 'No active verification code found. Please request a new OTP.' });
      return;
    }

    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(email);
      res.status(400).json({ error: 'Verification code expired. Please request a new OTP.' });
      return;
    }

    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      otpChallenges.delete(email);
      res.status(429).json({ error: 'Too many incorrect attempts. Please request a new OTP.' });
      return;
    }

    const candidateHash = hashOtp(challenge.salt, rawOtp);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(challenge.hash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      challenge.attempts += 1;
      res.status(401).json({ error: 'Incorrect verification code. Please try again.' });
      return;
    }

    otpChallenges.delete(email);

    const uid = `otp_${email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96)}`;
    const displayName = email.split('@')[0] || 'SolarGen User';
    const session: SessionPayload = {
      uid,
      email,
      displayName,
      authProvider: 'email_otp',
      exp: Date.now() + SESSION_TTL_MS,
    };

    const token = signSessionToken(session, SESSION_SECRET);
    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(token, Math.floor(SESSION_TTL_MS / 1000), isHttpsRequest(req))
    );

    const registrations = readStoredRegistrations().filter(
      (r) => normalizeEmail(r.email) === email
    );

    res.json({
      ok: true,
      sessionToken: token,
      user: {
        uid: session.uid,
        email: session.email,
        displayName: session.displayName,
        authProvider: session.authProvider,
      },
      registrations,
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    if (!session) {
      res.json({ authenticated: false, user: null, registrations: [] });
      return;
    }

    const registrations = readStoredRegistrations().filter(
      (r) => normalizeEmail(r.email) === normalizeEmail(session.email)
    );

    res.json({
      authenticated: true,
      user: {
        uid: session.uid,
        email: session.email,
        displayName: session.displayName,
        authProvider: session.authProvider,
      },
      registrations,
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Set-Cookie', buildSessionCookieHeader('', 0, isHttpsRequest(req)));
    res.json({ ok: true });
  });

  // Real Gemini Embedding + Reasoning RAG Plan Agent
  app.post('/api/rag/recommend-plan', standardJson, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const housingStatus = req.body?.housingStatus;
    const subOption = req.body?.subOption;
    if (
      (housingStatus !== 'own_house' && housingStatus !== 'no_own_house') ||
      (subOption !== 'greenfield_investment' &&
        subOption !== 'rooftop_own_house' &&
        subOption !== 'rooftop_rented_house')
    ) {
      res.status(400).json({ error: 'Valid housing status and investment option are required.' });
      return;
    }

    try {
      const recommendation = await runSolarPlanRagRecommendation({
        housingStatus,
        subOption,
        dailyUnitsKwh: Number(req.body?.dailyUnitsKwh) || 0,
        monthlyUnitsKwh: Number(req.body?.monthlyUnitsKwh) || 0,
        annualUnitsKwh: Number(req.body?.annualUnitsKwh) || 0,
        estimatedMonthlyBillInr: Number(req.body?.estimatedMonthlyBillInr) || 0,
        connectedLoadKw: Number(req.body?.connectedLoadKw) || 0,
        baselineRecommendedKw: Number(req.body?.baselineRecommendedKw) || 2,
        applianceSummary: String(req.body?.applianceSummary || '').slice(0, 200),
      });
      res.json({ ok: true, recommendation });
    } catch (error) {
      if (error instanceof MissingGeminiKeyError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('RAG recommendation error:', error);
      res.status(502).json({
        error:
          error instanceof Error
            ? `RAG Agent could not complete recommendation: ${error.message}`
            : 'RAG Agent encountered an upstream error.',
      });
    }
  });

  // Dual KYC OTP: Phone OTP Send & Verify
  app.post('/api/kyc/send-phone-otp', standardJson, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const phone = normalizeIndianMobile(rawPhone);
    if (!isValidIndianMobile(phone)) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' });
      return;
    }

    const key = `phone:${phone}`;
    const now = Date.now();
    const existing = kycOtpChallenges.get(key);
    if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another mobile OTP.` });
      return;
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    kycOtpChallenges.set(key, {
      key,
      salt,
      hash: hashOtp(salt, code),
      maskedLast4: phone.slice(-4),
      expiresAt: now + OTP_TTL_MS,
      lastSentAt: now,
      attempts: 0,
    });

    res.json({
      ok: true,
      maskedTarget: `******${phone.slice(-4)}`,
      delivery: 'preview',
      previewCode: code,
    });
  });

  app.post('/api/kyc/verify-phone-otp', standardJson, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const rawOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    const phone = normalizeIndianMobile(rawPhone);
    if (!isValidIndianMobile(phone) || !/^\d{6}$/.test(rawOtp)) {
      res.status(400).json({ error: 'Enter a valid mobile number and 6-digit OTP.' });
      return;
    }

    const key = `phone:${phone}`;
    const challenge = kycOtpChallenges.get(key);
    if (!challenge || Date.now() > challenge.expiresAt) {
      kycOtpChallenges.delete(key);
      res.status(400).json({ error: 'Mobile OTP expired or not requested. Please resend.' });
      return;
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      kycOtpChallenges.delete(key);
      res.status(429).json({ error: 'Too many mobile OTP attempts. Please request a new code.' });
      return;
    }

    const candidate = Buffer.from(hashOtp(challenge.salt, rawOtp), 'hex');
    const expected = Buffer.from(challenge.hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      challenge.attempts += 1;
      res.status(401).json({ error: 'Incorrect mobile OTP. Please check the code and retry.' });
      return;
    }

    kycOtpChallenges.delete(key);
    const proofToken = signProofToken({
      kind: 'phone',
      subject: phone.slice(-4),
      extra: crypto.createHash('sha256').update(phone).digest('hex').slice(0, 16),
      exp: Date.now() + KYC_PROOF_TTL_MS,
    });

    res.json({ ok: true, last4: phone.slice(-4), phoneProofToken: proofToken });
  });

  // Dual KYC OTP: Aadhaar OTP Send & Verify (never stores full 12-digit Aadhaar)
  app.post('/api/kyc/send-aadhaar-otp', standardJson, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawAadhaar = typeof req.body?.aadhaar === 'string' ? req.body.aadhaar.replace(/\D/g, '') : '';
    if (!isValidAadhaarNumber(rawAadhaar)) {
      res.status(400).json({
        error: 'Enter a valid 12-digit Aadhaar number (checked with Verhoeff UIDAI checksum).',
      });
      return;
    }

    const aadhaarDigest = crypto.createHash('sha256').update(rawAadhaar).digest('hex').slice(0, 20);
    const key = `aadhaar:${aadhaarDigest}`;
    const now = Date.now();
    const existing = kycOtpChallenges.get(key);
    if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another Aadhaar OTP.` });
      return;
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    kycOtpChallenges.set(key, {
      key,
      salt,
      hash: hashOtp(salt, code),
      maskedLast4: rawAadhaar.slice(-4),
      expiresAt: now + OTP_TTL_MS,
      lastSentAt: now,
      attempts: 0,
    });

    res.json({
      ok: true,
      maskedTarget: `XXXX-XXXX-${rawAadhaar.slice(-4)}`,
      delivery: 'preview',
      previewCode: code,
    });
  });

  app.post('/api/kyc/verify-aadhaar-otp', standardJson, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawAadhaar = typeof req.body?.aadhaar === 'string' ? req.body.aadhaar.replace(/\D/g, '') : '';
    const rawOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    if (!isValidAadhaarNumber(rawAadhaar) || !/^\d{6}$/.test(rawOtp)) {
      res.status(400).json({ error: 'Enter a valid 12-digit Aadhaar number and 6-digit OTP.' });
      return;
    }

    const aadhaarDigest = crypto.createHash('sha256').update(rawAadhaar).digest('hex').slice(0, 20);
    const key = `aadhaar:${aadhaarDigest}`;
    const challenge = kycOtpChallenges.get(key);
    if (!challenge || Date.now() > challenge.expiresAt) {
      kycOtpChallenges.delete(key);
      res.status(400).json({ error: 'Aadhaar OTP expired or not requested. Please resend.' });
      return;
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      kycOtpChallenges.delete(key);
      res.status(429).json({ error: 'Too many Aadhaar OTP attempts. Please request a new code.' });
      return;
    }

    const candidate = Buffer.from(hashOtp(challenge.salt, rawOtp), 'hex');
    const expected = Buffer.from(challenge.hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      challenge.attempts += 1;
      res.status(401).json({ error: 'Incorrect Aadhaar OTP. Please check the code and retry.' });
      return;
    }

    kycOtpChallenges.delete(key);
    const proofToken = signProofToken({
      kind: 'aadhaar',
      subject: rawAadhaar.slice(-4),
      extra: aadhaarDigest,
      exp: Date.now() + KYC_PROOF_TTL_MS,
    });

    res.json({ ok: true, last4: rawAadhaar.slice(-4), aadhaarProofToken: proofToken });
  });

  // Enterprise Zero-Cloud-Retention Agentic Document Verification
  app.post('/api/kyc/verify-document', documentJson, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const docType = req.body?.docType as GovernmentDocType;
    const rawFullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const fullName = rawFullName.length >= 2 ? rawFullName.slice(0, 120) : 'Applicant';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
    const rawProbe = req.body?.forensicProbe;

    const forensicProbe: DocumentForensicProbePayload | undefined =
      rawProbe &&
      typeof rawProbe === 'object' &&
      typeof rawProbe.headerBase64 === 'string' &&
      typeof rawProbe.tailBase64 === 'string' &&
      Number.isFinite(Number(rawProbe.originalByteLength)) &&
      Number(rawProbe.originalByteLength) > 0 &&
      typeof rawProbe.originalSha256 === 'string'
        ? {
            headerBase64: rawProbe.headerBase64,
            tailBase64: rawProbe.tailBase64,
            originalByteLength: Math.round(Number(rawProbe.originalByteLength)),
            originalSha256: rawProbe.originalSha256,
          }
        : undefined;

    if (!VALID_DOC_TYPES.includes(docType)) {
      res.status(400).json({ error: 'Select a valid government document category.' });
      return;
    }
    if (!imageBase64 || imageBase64.length < 200) {
      res.status(400).json({ error: 'Upload a valid government document image (PNG, JPEG, or WebP).' });
      return;
    }

    try {
      const report = await runAgenticDocumentVerification({
        imageBase64,
        mimeType,
        docType,
        applicantFullName: fullName,
        forensicProbe,
      });

      if (!report.authentic) {
        res.status(422).json({
          ok: false,
          authentic: false,
          report,
          savedToDatabase: false,
          error:
            'Document failed authenticity verification (detected editing markers or invalid document). Nothing was saved to the SolarGen database.',
        });
        return;
      }

      const docProofToken = signProofToken({
        kind: 'doc',
        subject: report.verifiedSha256,
        extra: docType,
        exp: Date.now() + KYC_PROOF_TTL_MS,
      });

      res.json({
        ok: true,
        authentic: true,
        report,
        docProofToken,
        savedToDatabase: false,
      });
    } catch (error) {
      if (error instanceof MissingGeminiKeyError) {
        res.status(error.statusCode).json({
          ok: false,
          authentic: false,
          savedToDatabase: false,
          error: error.message,
        });
        return;
      }
      if (error instanceof VerificationTimeoutError) {
        res.status(error.statusCode).json({
          ok: false,
          authentic: false,
          savedToDatabase: false,
          error: error.message,
        });
        return;
      }
      console.error('Agentic document verification error:', error);
      res.status(502).json({
        ok: false,
        authentic: false,
        savedToDatabase: false,
        error:
          error instanceof Error
            ? `Document verification service failed: ${error.message}`
            : 'Document verification service unavailable.',
      });
    }
  });

  // Persist Investor Registration strictly AFTER phone OTP + aadhaar OTP + authentic AI doc proof pass
  app.post('/api/registrations/complete-investor', standardJson, (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    if (!session) {
      res.status(401).json({ error: 'Please sign in with verified email before saving registration.' });
      return;
    }

    const phoneProof = verifyProofToken(req.body?.phoneProofToken, 'phone');
    const aadhaarProof = verifyProofToken(req.body?.aadhaarProofToken, 'aadhaar');
    const docProof = verifyProofToken(req.body?.docProofToken, 'doc');

    if (!phoneProof || !aadhaarProof || !docProof) {
      res.status(403).json({
        error:
          'Verified Phone OTP, Aadhaar OTP, and authentic AI document verification tokens are required before saving.',
      });
      return;
    }

    const housingStatus = req.body?.housingStatus;
    const subOption = req.body?.subOption;
    if (!isValidCustomerChoice('investor', housingStatus, subOption)) {
      res.status(400).json({ error: 'Invalid investor property/pathway selection.' });
      return;
    }

    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 120) : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 240) : '';
    const planTitle =
      typeof req.body?.planTitle === 'string' && req.body.planTitle.trim().length >= 2
        ? req.body.planTitle.trim().slice(0, 120)
        : SUB_OPTION_DEFAULTS[subOption].label;
    const capacityKw = Math.max(1, Math.min(100000, Number(req.body?.capacityKw) || 2));
    const payoutSummary =
      typeof req.body?.payoutSummary === 'string' && req.body.payoutSummary.trim().length >= 2
        ? req.body.payoutSummary.trim().slice(0, 160)
        : SUB_OPTION_DEFAULTS[subOption].payoutSummary;

    const email = normalizeEmail(session.email);
    const cleanKey = email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
    const id = `${cleanKey}_investor`;

    const record: StoredRegistration = {
      id,
      uid: session.uid,
      email,
      role: 'investor',
      housingStatus,
      subOption,
      status: 'active',
      planTitle,
      capacityKw,
      payoutSummary,
      onboardingStage: 'stage_tracking',
      workStageIndex: 1,
      applianceSummary:
        typeof req.body?.applianceSummary === 'string'
          ? req.body.applianceSummary.slice(0, 200)
          : undefined,
      estimatedMonthlyKwh: Number.isFinite(Number(req.body?.estimatedMonthlyKwh))
        ? Math.max(0, Math.round(Number(req.body.estimatedMonthlyKwh)))
        : undefined,
      recommendedPlanMode: req.body?.recommendedPlanMode as ConsumptionModeId | undefined,
      kycFullName: fullName,
      kycPhoneLast4: phoneProof.subject,
      kycAadhaarLast4: aadhaarProof.subject,
      kycAddress: address,
      kycDocType: docProof.extra as GovernmentDocType,
      kycDocSha256: docProof.subject,
      kycVerified: true,
    };

    const current = readStoredRegistrations();
    const idx = current.findIndex((item) => item.id === id);
    if (idx >= 0) {
      current[idx] = record;
    } else {
      current.push(record);
    }
    writeStoredRegistrations(current);
    res.json({ ok: true, registration: record });
  });

  app.patch('/api/registrations/:id/stage', standardJson, (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const id = req.params.id;
    const current = readStoredRegistrations();
    const idx = current.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    if (
      normalizeEmail(current[idx].email) !== normalizeEmail(session.email) &&
      normalizeEmail(session.email) !== BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      res.status(403).json({ error: 'Not authorized to update this stage.' });
      return;
    }

    const nextStage = Math.max(1, Math.min(5, Math.round(Number(req.body?.workStageIndex) || 1)));
    const nextOnboarding: OnboardingStageState =
      req.body?.onboardingStage === 'completed' || nextStage >= 5 ? 'completed' : 'stage_tracking';

    current[idx] = {
      ...current[idx],
      workStageIndex: nextStage,
      onboardingStage: nextOnboarding,
    };
    writeStoredRegistrations(current);
    res.json({ ok: true, registration: current[idx] });
  });

  // Self-registration for verified Email OTP customer & vendor accounts
  app.post('/api/registrations/register', standardJson, (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    if (!session) {
      res.status(401).json({ error: 'Please verify your email first.' });
      return;
    }

    const role = req.body?.role;
    const housingStatus = req.body?.housingStatus;
    const subOption = req.body?.subOption;
    const requestedKw = Number(req.body?.capacityKw);

    if (!isValidCustomerChoice(role, housingStatus, subOption)) {
      res.status(400).json({ error: 'Invalid account category or option selection.' });
      return;
    }

    const meta = SUB_OPTION_DEFAULTS[subOption];
    const email = normalizeEmail(session.email);
    const cleanKey = email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
    const id = `${cleanKey}_${role}`;

    const rawPlanTitle = typeof req.body?.planTitle === 'string' ? req.body.planTitle.trim().slice(0, 120) : '';
    const rawPayout = typeof req.body?.payoutSummary === 'string' ? req.body.payoutSummary.trim().slice(0, 160) : '';

    const record: StoredRegistration = {
      id,
      uid: session.uid,
      email,
      role: role as UserRole,
      housingStatus: housingStatus as InvestorHousingStatus,
      subOption,
      status: 'active',
      planTitle: rawPlanTitle.length >= 2 ? rawPlanTitle : meta.label,
      capacityKw:
        Number.isFinite(requestedKw) && requestedKw >= 0 && requestedKw <= 100000
          ? requestedKw
          : meta.defaultKw,
      payoutSummary: rawPayout.length >= 2 ? rawPayout : meta.payoutSummary,
    };

    const current = readStoredRegistrations();
    const idx = current.findIndex((item) => item.id === id);
    if (idx >= 0) {
      current[idx] = record;
    } else {
      current.push(record);
    }
    writeStoredRegistrations(current);
    res.json({ ok: true, registration: record });
  });

  // Cross-provider sync for Google-authenticated Firebase users so Email OTP & Google share unified registration state
  app.post('/api/registrations/sync-google', standardJson, async (req: Request, res: Response) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      res.status(401).json({ error: 'Firebase ID token required.' });
      return;
    }

    let verified;
    try {
      verified = await verifyFirebaseIdToken(idToken);
    } catch (error) {
      console.error('Firebase token verification error:', error);
      res.status(502).json({ error: 'Unable to verify Google session token.' });
      return;
    }

    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired Google session token.' });
      return;
    }

    const incomingRaw = Array.isArray(req.body?.registrations)
      ? (req.body.registrations as Partial<StoredRegistration>[])
      : [];

    const current = readStoredRegistrations();
    const cleanEmail = normalizeEmail(verified.email);
    const byRole = new Map<UserRole, StoredRegistration>();

    for (const existing of current) {
      if (normalizeEmail(existing.email) === cleanEmail) {
        byRole.set(existing.role, existing);
      }
    }

    for (const item of incomingRaw) {
      if (!item || !isValidRole(item.role)) continue;
      if (item.email && normalizeEmail(item.email) !== cleanEmail) continue;
      if (item.uid && item.uid !== verified.uid) continue;

      const subOption = (typeof item.subOption === 'string' && item.subOption in SUB_OPTION_DEFAULTS
        ? item.subOption
        : 'greenfield_investment') as RegistrationSubOption;
      const meta = SUB_OPTION_DEFAULTS[subOption];
      const existing = byRole.get(item.role);

      const merged: StoredRegistration = {
        id: typeof item.id === 'string' && item.id ? item.id.slice(0, 128) : `${verified.uid}_${item.role}`,
        uid: verified.uid,
        email: cleanEmail,
        role: item.role,
        housingStatus:
          item.housingStatus === 'own_house' || item.housingStatus === 'no_own_house'
            ? item.housingStatus
            : 'not_applicable',
        subOption,
        status:
          item.status === 'active' || item.status === 'pending_review' || item.status === 'suspended'
            ? item.status
            : existing?.status ?? 'active',
        planTitle:
          typeof item.planTitle === 'string' && item.planTitle.trim().length >= 2
            ? item.planTitle.trim().slice(0, 120)
            : existing?.planTitle ?? meta.label,
        capacityKw: Number.isFinite(Number(item.capacityKw))
          ? Math.max(0, Math.min(100000, Number(item.capacityKw)))
          : existing?.capacityKw ?? meta.defaultKw,
        payoutSummary:
          typeof item.payoutSummary === 'string' && item.payoutSummary.trim().length >= 2
            ? item.payoutSummary.trim().slice(0, 160)
            : existing?.payoutSummary ?? meta.payoutSummary,
        onboardingStage: item.onboardingStage ?? existing?.onboardingStage,
        workStageIndex: item.workStageIndex ?? existing?.workStageIndex,
        applianceSummary: item.applianceSummary ?? existing?.applianceSummary,
        estimatedMonthlyKwh: item.estimatedMonthlyKwh ?? existing?.estimatedMonthlyKwh,
        recommendedPlanMode: item.recommendedPlanMode ?? existing?.recommendedPlanMode,
        kycFullName: item.kycFullName ?? existing?.kycFullName,
        kycPhoneLast4: item.kycPhoneLast4 ?? existing?.kycPhoneLast4,
        kycAadhaarLast4: item.kycAadhaarLast4 ?? existing?.kycAadhaarLast4,
        kycAddress: item.kycAddress ?? existing?.kycAddress,
        kycDocType: item.kycDocType ?? existing?.kycDocType,
        kycDocSha256: item.kycDocSha256 ?? existing?.kycDocSha256,
        kycVerified: item.kycVerified ?? existing?.kycVerified,
      };
      byRole.set(item.role, merged);
    }

    const others = current.filter((item) => normalizeEmail(item.email) !== cleanEmail);
    const mergedForUser = Array.from(byRole.values());
    writeStoredRegistrations([...mergedForUser, ...others]);

    res.json({ ok: true, registrations: mergedForUser });
  });

  function isAdminSession(session: SessionPayload, allRecords: StoredRegistration[]): boolean {
    const email = normalizeEmail(session.email);
    if (email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
    return allRecords.some(
      (r) => normalizeEmail(r.email) === email && r.role === 'admin' && r.status === 'active'
    );
  }

  app.get('/api/registrations', (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const all = readStoredRegistrations();
    const isAdminUser = isAdminSession(session, all);
    const filtered = isAdminUser
      ? all
      : all.filter((r) => normalizeEmail(r.email) === normalizeEmail(session.email));
    res.json({ registrations: filtered });
  });

  app.post('/api/registrations', standardJson, (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    const current = readStoredRegistrations();
    if (!session || !isAdminSession(session, current)) {
      res.status(403).json({ error: 'Verified Admin session required.' });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const email = normalizeEmail(rawEmail);
    const role = req.body?.role;
    const status = req.body?.status;
    const planTitle = typeof req.body?.planTitle === 'string' ? req.body.planTitle.trim().slice(0, 120) : '';
    const capacityKw = Number(req.body?.capacityKw ?? 0);
    const payoutSummary =
      typeof req.body?.payoutSummary === 'string' ? req.body.payoutSummary.trim().slice(0, 160) : '';

    if (!isValidEmail(email) || !isValidRole(role) || !VALID_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid registration details provided.' });
      return;
    }

    const housingStatus: InvestorHousingStatus =
      role === 'investor' ? 'own_house' : 'not_applicable';
    const subOption: RegistrationSubOption =
      role === 'investor'
        ? 'greenfield_investment'
        : role === 'renter'
        ? 'rooftop_rental'
        : role === 'buyer'
        ? 'private_buyer'
        : role === 'vendor'
        ? 'vendor_partner'
        : 'admin_ops';

    const cleanKey = email.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
    const id = `${cleanKey}_${role}`;
    const record: StoredRegistration = {
      id,
      uid: `otp_${cleanKey}`,
      email,
      role,
      housingStatus,
      subOption,
      status,
      planTitle: planTitle || `${role} account`,
      capacityKw: Number.isFinite(capacityKw) ? Math.max(0, Math.min(100000, capacityKw)) : 0,
      payoutSummary: payoutSummary || 'Standard SolarGen plan',
    };

    const idx = current.findIndex((item) => item.id === id);
    if (idx >= 0) {
      current[idx] = record;
    } else {
      current.push(record);
    }
    writeStoredRegistrations(current);
    res.json({ ok: true, registration: record });
  });

  app.delete('/api/registrations/:id', (req: Request, res: Response) => {
    const session = resolveSessionFromHeaders(req.headers, SESSION_SECRET);
    const current = readStoredRegistrations();
    if (!session || !isAdminSession(session, current)) {
      res.status(403).json({ error: 'Verified Admin session required.' });
      return;
    }

    const id = req.params.id;
    const next = current.filter((item) => item.id !== id);
    writeStoredRegistrations(next);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SolarGen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
