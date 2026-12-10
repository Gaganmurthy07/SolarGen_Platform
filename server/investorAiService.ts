import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { cosineSimilarity, rankChunksByScore, SOLARGEN_RAG_CORPUS } from './ragCorpus.ts';
import {
  detectImageFormat,
  inspectDocumentBufferForensics,
  inspectDocumentProbeForensics,
  type BinaryForensicResult,
  type GovernmentDocType,
} from './docForensics.ts';
import {
  calculateTicketMetrics,
  TICKET_SIZES_KW,
  type ConsumptionModeId,
} from '../src/data/solarEconomics.ts';

export class MissingGeminiKeyError extends Error {
  statusCode = 503;
  constructor(featureName: string) {
    super(
      `${featureName} requires GEMINI_API_KEY in environment secrets. No unverified or simulated result was used.`
    );
  }
}

export class VerificationTimeoutError extends Error {
  statusCode = 504;
  constructor(timeoutMs: number) {
    super(
      `Agentic AI verification timed out after ${Math.round(timeoutMs / 1000)}s. Please retry — your optimized document is ready.`
    );
  }
}

export interface RagPlanRecommendation {
  recommendedKw: number;
  recommendedMode: ConsumptionModeId;
  planTitle: string;
  headlineSavings: string;
  expectedPaybackYears: string;
  rationale: string;
  agentProtectionsHighlight: string;
  citations: Array<{
    id: string;
    title: string;
    source: string;
    similarity: number;
  }>;
  alternativeTiers: Array<{
    kw: number;
    shareCostLakhs: number;
    annualUnitsKwh: number;
    annualBenefitInr: number;
  }>;
  modelUsed: string;
}

export interface DocumentForensicProbePayload {
  headerBase64: string;
  tailBase64: string;
  originalByteLength: number;
  originalSha256: string;
}

export interface DocumentVerificationReport {
  authentic: boolean;
  stage: 'binary_forensics' | 'agentic_vision';
  confidenceScore: number;
  tamperRiskLevel: 'low' | 'medium' | 'high';
  documentMatch: boolean;
  detectedTypeSummary: string;
  findings: string[];
  softwareTagsDetected: string[];
  verifiedSha256: string;
  enterpriseProtocol: string;
  modelUsed: string;
  durationMs: number;
  cached?: boolean;
}

const PRIMARY_DOC_MODEL = 'gemini-3.1-flash-lite';
const SECONDARY_DOC_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_DOC_MODEL = 'gemini-4-hydrogen';
const PRIMARY_DOC_TIMEOUT_MS = 14_000;
const SECONDARY_DOC_TIMEOUT_MS = 12_000;
const FALLBACK_DOC_TIMEOUT_MS = 12_000;
const VERDICT_CACHE_TTL_MS = 10 * 60 * 1000;
const VERDICT_CACHE_MAX_ENTRIES = 100;

interface CachedVerdictEntry {
  report: DocumentVerificationReport;
  expiresAt: number;
}

let cachedCorpusEmbeddings: Map<string, number[]> | null = null;
const verificationVerdictCache = new Map<string, CachedVerdictEntry>();

export function buildVerificationCacheKey(sha256: string, docType: GovernmentDocType): string {
  return `${sha256.toLowerCase()}:${docType}`;
}

export function clearVerificationCache(): void {
  verificationVerdictCache.clear();
}

export function getCachedVerificationVerdict(
  sha256: string,
  docType: GovernmentDocType,
  now: number = Date.now()
): DocumentVerificationReport | null {
  const key = buildVerificationCacheKey(sha256, docType);
  const hit = verificationVerdictCache.get(key);
  if (!hit) return null;
  if (now > hit.expiresAt) {
    verificationVerdictCache.delete(key);
    return null;
  }
  return {
    ...hit.report,
    durationMs: 1,
    cached: true,
  };
}

export function setCachedVerificationVerdict(
  sha256: string,
  docType: GovernmentDocType,
  report: DocumentVerificationReport,
  now: number = Date.now()
): void {
  if (verificationVerdictCache.size >= VERDICT_CACHE_MAX_ENTRIES) {
    const oldestKey = verificationVerdictCache.keys().next().value;
    if (oldestKey) verificationVerdictCache.delete(oldestKey);
  }
  verificationVerdictCache.set(buildVerificationCacheKey(sha256, docType), {
    report,
    expiresAt: now + VERDICT_CACHE_TTL_MS,
  });
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new VerificationTimeoutError(timeoutMs));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function isNonRetryableAuthError(error: unknown): boolean {
  if (error instanceof MissingGeminiKeyError) return true;
  const msg = error instanceof Error ? error.message : String(error);
  return /API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg);
}

function createGeminiClient(featureName: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new MissingGeminiKeyError(featureName);
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function snapToAllowedTicketKw(rawKw: number): number {
  let closest: number = TICKET_SIZES_KW[0];
  let bestDiff = Math.abs(rawKw - closest);
  for (const tier of TICKET_SIZES_KW) {
    const diff = Math.abs(rawKw - tier);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = tier;
    }
  }
  return closest;
}

async function getCorpusEmbeddings(ai: GoogleGenAI): Promise<Map<string, number[]>> {
  if (cachedCorpusEmbeddings && cachedCorpusEmbeddings.size === SOLARGEN_RAG_CORPUS.length) {
    return cachedCorpusEmbeddings;
  }

  const embedResp = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: SOLARGEN_RAG_CORPUS.map((chunk) => `${chunk.title}\n${chunk.content}`),
  });

  const embeddings = embedResp.embeddings ?? [];
  const nextMap = new Map<string, number[]>();
  SOLARGEN_RAG_CORPUS.forEach((chunk, index) => {
    const values = embeddings[index]?.values;
    if (Array.isArray(values) && values.length > 0) {
      nextMap.set(chunk.id, values);
    }
  });

  if (nextMap.size === SOLARGEN_RAG_CORPUS.length) {
    cachedCorpusEmbeddings = nextMap;
  }
  return nextMap;
}

export async function runSolarPlanRagRecommendation(input: {
  housingStatus: 'own_house' | 'no_own_house';
  subOption: 'greenfield_investment' | 'rooftop_own_house' | 'rooftop_rented_house';
  dailyUnitsKwh: number;
  monthlyUnitsKwh: number;
  annualUnitsKwh: number;
  estimatedMonthlyBillInr: number;
  connectedLoadKw: number;
  baselineRecommendedKw: number;
  applianceSummary: string;
}): Promise<RagPlanRecommendation> {
  const ai = createGeminiClient('RAG Plan Recommendation');

  const queryText = [
    `Investor housing status: ${input.housingStatus}.`,
    `Chosen investment pathway: ${input.subOption}.`,
    `Appliance profile: ${input.applianceSummary}.`,
    `Daily load: ${input.dailyUnitsKwh} kWh/day, Monthly: ${input.monthlyUnitsKwh} kWh/month, Annual: ${input.annualUnitsKwh} kWh/year.`,
    `Connected load: ${input.connectedLoadKw} kW, Estimated monthly bill: ₹${input.estimatedMonthlyBillInr}.`,
    `Recommend optimal SolarGen ticket size in kW (2, 5, 10, 15, 20, 25, or 50), consumption/payout mode, and payback outlook.`,
  ].join(' ');

  const [corpusMap, queryEmbedResp] = await Promise.all([
    getCorpusEmbeddings(ai),
    ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [queryText],
    }),
  ]);

  const queryVec = queryEmbedResp.embeddings?.[0]?.values ?? [];
  const rankedChunks = rankChunksByScore(
    SOLARGEN_RAG_CORPUS,
    (chunk) => cosineSimilarity(queryVec, corpusMap.get(chunk.id) ?? []),
    4
  );

  const retrievedContext = rankedChunks
    .map(
      (c, i) =>
        `[Source ${i + 1}: ${c.id} | ${c.title} | ${c.source} | sim=${c.score.toFixed(3)}]\n${c.content}`
    )
    .join('\n\n');

  const prompt = `
You are SolarGen's RAG Plan Advisory Agent.
Using ONLY the retrieved SolarGen knowledge base excerpts and the user's calculated appliance load below, recommend the best-fit SolarGen plan.

USER CALCULATED PROFILE:
- Housing Status: ${input.housingStatus}
- Selected Pathway: ${input.subOption}
- Appliance Breakdown: ${input.applianceSummary}
- Daily Usage: ${input.dailyUnitsKwh} kWh/day
- Monthly Usage: ${input.monthlyUnitsKwh} kWh/mo
- Annual Usage: ${input.annualUnitsKwh} kWh/yr
- Connected Peak Load: ${input.connectedLoadKw} kW
- Estimated Monthly Grid Bill: ₹${input.estimatedMonthlyBillInr}
- Deterministic Baseline Size: ${input.baselineRecommendedKw} kW

RETRIEVED KNOWLEDGE BASE EXCERPTS:
${retrievedContext}

INSTRUCTIONS:
1. Choose recommendedKw strictly from [2, 5, 10, 15, 20, 25, 50].
2. Choose recommendedMode strictly from ['self_consume', 'sell_only', 'ev_charging', 'hybrid']:
   - For rooftop_own_house: prefer 'hybrid' or 'self_consume' if user has significant home loads / EV, otherwise 'sell_only'.
   - For greenfield_investment or rooftop_rented_house with no own roof: prefer 'sell_only' or 'hybrid'.
3. Keep copy crisp, customer-friendly, and factual using numbers from the retrieved context (₹0.60L/kW, ~1,500 units/kW/year, 25-year agreement, 6-agent smart-grid stability & cost protection). Do NOT invent external benchmarks.
`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedKw: { type: Type.NUMBER },
          recommendedMode: {
            type: Type.STRING,
            enum: ['self_consume', 'sell_only', 'ev_charging', 'hybrid'],
          },
          planTitle: { type: Type.STRING },
          headlineSavings: { type: Type.STRING },
          expectedPaybackYears: { type: Type.STRING },
          rationale: { type: Type.STRING },
          agentProtectionsHighlight: { type: Type.STRING },
        },
        required: [
          'recommendedKw',
          'recommendedMode',
          'planTitle',
          'headlineSavings',
          'expectedPaybackYears',
          'rationale',
          'agentProtectionsHighlight',
        ],
      },
    },
  });

  const rawJson = response.text?.trim();
  if (!rawJson) {
    throw new Error('RAG Agent returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawJson) as {
    recommendedKw: number;
    recommendedMode: ConsumptionModeId;
    planTitle: string;
    headlineSavings: string;
    expectedPaybackYears: string;
    rationale: string;
    agentProtectionsHighlight: string;
  };

  const finalKw = snapToAllowedTicketKw(Number(parsed.recommendedKw) || input.baselineRecommendedKw);
  const validModes: ConsumptionModeId[] = ['self_consume', 'sell_only', 'ev_charging', 'hybrid'];
  const finalMode: ConsumptionModeId = validModes.includes(parsed.recommendedMode)
    ? parsed.recommendedMode
    : input.subOption === 'rooftop_own_house'
    ? 'hybrid'
    : 'sell_only';

  return {
    recommendedKw: finalKw,
    recommendedMode: finalMode,
    planTitle: String(parsed.planTitle).slice(0, 120),
    headlineSavings: String(parsed.headlineSavings).slice(0, 140),
    expectedPaybackYears: String(parsed.expectedPaybackYears).slice(0, 60),
    rationale: String(parsed.rationale).slice(0, 600),
    agentProtectionsHighlight: String(parsed.agentProtectionsHighlight).slice(0, 320),
    citations: rankedChunks.map((c) => ({
      id: c.id,
      title: c.title,
      source: c.source,
      similarity: Number(c.score.toFixed(3)),
    })),
    alternativeTiers: TICKET_SIZES_KW.map((kw) => {
      const m = calculateTicketMetrics(kw);
      return {
        kw,
        shareCostLakhs: m.investmentLakhs,
        annualUnitsKwh: m.annualUnitsKwh,
        annualBenefitInr: m.illustrativeAnnualBillSavingsInr,
      };
    }),
    modelUsed: 'gemini-embedding-2 + gemini-4-hydrogen',
  };
}

const DOC_VERIFY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    authentic: { type: Type.BOOLEAN },
    confidenceScore: { type: Type.NUMBER },
    tamperRiskLevel: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
    documentMatch: { type: Type.BOOLEAN },
    detectedTypeSummary: { type: Type.STRING },
    findings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'authentic',
    'confidenceScore',
    'tamperRiskLevel',
    'documentMatch',
    'detectedTypeSummary',
    'findings',
  ],
};

interface VisionAuditModelAttempt {
  model: string;
  thinkingLevel: ThinkingLevel;
  timeoutMs: number;
}

const DOC_AUDIT_MODEL_PLAN: VisionAuditModelAttempt[] = [
  {
    model: PRIMARY_DOC_MODEL,
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: PRIMARY_DOC_TIMEOUT_MS,
  },
  {
    model: SECONDARY_DOC_MODEL,
    thinkingLevel: ThinkingLevel.MINIMAL,
    timeoutMs: SECONDARY_DOC_TIMEOUT_MS,
  },
  {
    model: FALLBACK_DOC_MODEL,
    thinkingLevel: ThinkingLevel.LOW,
    timeoutMs: FALLBACK_DOC_TIMEOUT_MS,
  },
];

export async function runAgenticDocumentVerification(input: {
  imageBase64: string;
  mimeType: string;
  docType: GovernmentDocType;
  applicantFullName: string;
  forensicProbe?: DocumentForensicProbePayload;
}): Promise<DocumentVerificationReport> {
  const startedAt = Date.now();
  const cleanBase64 = input.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const visionBuffer = Buffer.from(cleanBase64, 'base64');
  let headerBuffer: Buffer | null = null;
  let tailBuffer: Buffer | null = null;

  const enterpriseProtocol =
    'Zero-Cloud-Retention · Volatile RAM Forensics Only (Discarded post-audit)';

  let binaryCheck: BinaryForensicResult;
  try {
    if (
      input.forensicProbe &&
      typeof input.forensicProbe.headerBase64 === 'string' &&
      typeof input.forensicProbe.tailBase64 === 'string' &&
      Number.isFinite(input.forensicProbe.originalByteLength) &&
      input.forensicProbe.originalByteLength > 0
    ) {
      headerBuffer = Buffer.from(
        input.forensicProbe.headerBase64.replace(/^data:[^;]+;base64,/, ''),
        'base64'
      );
      tailBuffer = Buffer.from(
        input.forensicProbe.tailBase64.replace(/^data:[^;]+;base64,/, ''),
        'base64'
      );
      binaryCheck = inspectDocumentProbeForensics({
        headerBuffer,
        tailBuffer,
        originalByteLength: input.forensicProbe.originalByteLength,
        originalSha256: input.forensicProbe.originalSha256,
      });
    } else {
      binaryCheck = inspectDocumentBufferForensics(visionBuffer);
    }

    if (!binaryCheck.passed) {
      return {
        authentic: false,
        stage: 'binary_forensics',
        confidenceScore: 98,
        tamperRiskLevel: 'high',
        documentMatch: false,
        detectedTypeSummary: 'Failed binary integrity / editor metadata audit',
        findings: binaryCheck.findings,
        softwareTagsDetected: binaryCheck.softwareTagsDetected,
        verifiedSha256: binaryCheck.sha256,
        enterpriseProtocol,
        modelUsed: 'binary-forensics-gate',
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    }

    // Fast path: metadata-only cache hit (zero image bytes ever cached)
    const cachedVerdict = getCachedVerificationVerdict(binaryCheck.sha256, input.docType);
    if (cachedVerdict) {
      return cachedVerdict;
    }

    const ai = createGeminiClient('Agentic AI Document Verification');
    const visionFormat = detectImageFormat(visionBuffer);
    const resolvedMime =
      visionFormat === 'png'
        ? 'image/png'
        : visionFormat === 'webp'
        ? 'image/webp'
        : visionFormat === 'jpeg'
        ? 'image/jpeg'
        : input.mimeType === 'image/png' || input.mimeType === 'image/webp'
        ? input.mimeType
        : 'image/jpeg';

    const docTypeLabels: Record<GovernmentDocType, string> = {
      aadhaar: 'Indian Aadhaar / e-Aadhaar / DigiLocker Aadhaar card',
      pan: 'Indian PAN / e-PAN / DigiLocker PAN card',
      electricity_bill: 'Electricity / Utility Bill (paper photo, PDF export, or portal screenshot)',
      voter_id: 'Indian Voter ID (EPIC) card',
      passport: 'Passport identity page',
    };
    const docLabel = docTypeLabels[input.docType] ?? input.docType;
    const todayIso = new Date().toISOString().slice(0, 10);

    const inspectionPrompt = [
      `Today's date: ${todayIso}. Verify if this image is a genuine "${docLabel}" for SolarGen KYC.`,
      `Binary check passed: clean ${binaryCheck.detectedFormat.toUpperCase()} (${binaryCheck.byteLength} bytes, 0 editor/AI tags).`,
      `Applicant name context: "${input.applicantFullName || 'Applicant'}". Do NOT fail if the document holder name differs from a username/email prefix or if a utility bill belongs to a landlord/family member.`,
      `IMPORTANT: Official digital documents (e-Aadhaar, DigiLocker, mAadhaar, e-PAN, BESCOM/Tata Power/MSEDCL utility e-bill exports) naturally use crisp computer-generated typography and structured tables — do NOT reject merely for uniform fonts or digital PDF rendering, and treat dates on or before ${todayIso} as valid.`,
      `Set authentic=false, documentMatch=false ONLY when you see: (1) visible tampering (pasted/overlapping mismatched text boxes, whiteout erasures, blurred/covered ID numbers outside official masked Aadhaar, or forged stamps); (2) clear placeholder/joke/SAMPLE/TEST mockup markers; or (3) wrong image category (blank sheet, selfie, solar panels, scenery, or unrelated app screen).`,
      `Return concise JSON only (1 short summary sentence, 1-3 brief findings).`,
    ].join('\n');

    let responseText: string | undefined;
    let modelUsedLabel = `${PRIMARY_DOC_MODEL} (fast zero-retention RAM audit)`;
    let lastError: unknown = null;

    for (const attempt of DOC_AUDIT_MODEL_PLAN) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: attempt.model,
            contents: [
              {
                role: 'user',
                parts: [
                  { text: inspectionPrompt },
                  {
                    inlineData: {
                      mimeType: resolvedMime,
                      data: cleanBase64,
                    },
                  },
                ],
              },
            ],
            config: {
              thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
              systemInstruction:
                'KYC document verifier. Return compact JSON fast. Accept clean official photos and digital utility/DigiLocker exports; reject visually altered, sample/test placeholder, or mismatched images.',
              responseMimeType: 'application/json',
              responseSchema: DOC_VERIFY_SCHEMA,
            },
          }),
          attempt.timeoutMs
        );

        const raw = response.text?.trim();
        if (raw) {
          responseText = raw;
          modelUsedLabel = `${attempt.model} (fast zero-retention RAM audit)`;
          break;
        }
        lastError = new Error('Agentic AI Verifier returned an empty verdict.');
      } catch (err) {
        lastError = err;
        if (isNonRetryableAuthError(err)) {
          throw err;
        }
        // Try fallback model if primary model failed or timed out
      }
    }

    if (!responseText) {
      if (lastError instanceof Error) {
        throw lastError;
      }
      throw new Error('Agentic AI Verifier returned an empty verdict.');
    }

    const parsed = JSON.parse(responseText) as {
      authentic: boolean;
      confidenceScore: number;
      tamperRiskLevel: 'low' | 'medium' | 'high';
      documentMatch: boolean;
      detectedTypeSummary: string;
      findings: string[];
    };

    const normalizedRisk: 'low' | 'medium' | 'high' =
      parsed.tamperRiskLevel === 'high'
        ? 'high'
        : parsed.tamperRiskLevel === 'medium'
        ? 'medium'
        : 'low';

    const rawConfidence = Number(parsed.confidenceScore) || 0;
    const scaledConfidence =
      rawConfidence > 0 && rawConfidence <= 1 ? rawConfidence * 100 : rawConfidence;

    const report: DocumentVerificationReport = {
      authentic: Boolean(parsed.authentic && parsed.documentMatch && normalizedRisk !== 'high'),
      stage: 'agentic_vision',
      confidenceScore: Math.max(0, Math.min(100, Math.round(scaledConfidence))),
      tamperRiskLevel: normalizedRisk,
      documentMatch: Boolean(parsed.documentMatch),
      detectedTypeSummary: String(parsed.detectedTypeSummary).slice(0, 180),
      findings: Array.isArray(parsed.findings)
        ? parsed.findings.slice(0, 4).map((f) => String(f).slice(0, 180))
        : [],
      softwareTagsDetected: [],
      verifiedSha256: binaryCheck.sha256,
      enterpriseProtocol,
      modelUsed: modelUsedLabel,
      durationMs: Math.max(1, Date.now() - startedAt),
    };

    if (report.authentic) {
      setCachedVerificationVerdict(binaryCheck.sha256, input.docType, report);
    }
    return report;
  } finally {
    // Wipe raw bytes from all volatile buffers immediately
    visionBuffer.fill(0);
    headerBuffer?.fill(0);
    tailBuffer?.fill(0);
  }
}
