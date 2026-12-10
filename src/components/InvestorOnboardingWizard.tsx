import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  FileCheck2,
  FileUp,
  KeyRound,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  INVESTOR_HOUSING_OPTIONS,
  getInvestorOptionsForHousing,
  getSubOptionMeta,
  type GovernmentDocType,
  type RoleRegistrationRecord,
} from '../data/authRoles';
import {
  APPLIANCE_CATALOG,
  calculateApplianceLoadSummary,
  createDefaultApplianceEntries,
  type ApplianceId,
  type ApplianceUsageEntry,
} from '../data/applianceCalculator';
import {
  CONSUMPTION_MODES,
  TICKET_SIZES_KW,
  calculateTicketMetrics,
  formatIndianLakhs,
  formatInrCompact,
  type ConsumptionModeId,
} from '../data/solarEconomics';
import { createVerifiedInvestorRegistrationInFirestore } from '../lib/firebase';
import { getOtpAuthHeaders } from '../lib/otpSession';
import {
  prepareDocumentForVerification,
  type PreparedDocumentPayload,
} from '../utils/documentImageOptimizer';
import type { AuthenticatedSessionUser } from './AuthAndDashboards';

type WizardStep = 'pathway' | 'appliances' | 'plan' | 'kyc';
type InvestorSubOptionId = 'greenfield_investment' | 'rooftop_own_house' | 'rooftop_rented_house';

interface RagRecommendationResponse {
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
  modelUsed: string;
}

interface DocVerifyReport {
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
  durationMs?: number;
  cached?: boolean;
}

type DocVerifyStatus = 'idle' | 'optimizing' | 'verifying' | 'verified' | 'rejected' | 'error';

interface DocVerifyOutcome {
  authentic: boolean;
  report: DocVerifyReport | null;
  docProofToken: string | null;
  error: string | null;
}

const CLIENT_VERIFY_TIMEOUT_MS = 26_000;

function formatByteSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const DOC_TYPE_OPTIONS: { id: GovernmentDocType; label: string }[] = [
  { id: 'aadhaar', label: 'Aadhaar Card (e-Aadhaar / Physical)' },
  { id: 'pan', label: 'PAN Card' },
  { id: 'electricity_bill', label: 'Recent Electricity Bill' },
  { id: 'voter_id', label: 'Voter ID (EPIC)' },
  { id: 'passport', label: 'Passport' },
];

export function InvestorOnboardingWizard({
  user,
  onComplete,
  onTryAnotherRole,
}: {
  user: AuthenticatedSessionUser;
  onComplete: (record: RoleRegistrationRecord) => void;
  onTryAnotherRole: () => void;
}) {
  const [step, setStep] = useState<WizardStep>('pathway');
  const [housingStatus, setHousingStatus] = useState<'own_house' | 'no_own_house'>('own_house');
  const [subOption, setSubOption] = useState<InvestorSubOptionId>('greenfield_investment');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Step 2: Appliance Load State
  const [appliances, setAppliances] = useState<ApplianceUsageEntry[]>(() =>
    createDefaultApplianceEntries()
  );
  const loadSummary = useMemo(() => calculateApplianceLoadSummary(appliances), [appliances]);

  // Step 3: RAG Plan Recommendation State
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragResult, setRagResult] = useState<RagRecommendationResponse | null>(null);
  const [chosenKw, setChosenKw] = useState<number>(5);
  const [chosenMode, setChosenMode] = useState<ConsumptionModeId>('hybrid');

  // Step 4: KYC, Dual OTP, and Enterprise Zero-Retention Doc Verification
  const [fullName, setFullName] = useState(user.displayName || '');
  const [address, setAddress] = useState('');

  const [phone, setPhone] = useState('');
  const [phoneOtpSentTo, setPhoneOtpSentTo] = useState<string | null>(null);
  const [phoneOtpPreview, setPhoneOtpPreview] = useState<string | null>(null);
  const [phoneOtpInput, setPhoneOtpInput] = useState('');
  const [phoneProofToken, setPhoneProofToken] = useState<string | null>(null);
  const [phoneLast4, setPhoneLast4] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const [aadhaar, setAadhaar] = useState('');
  const [aadhaarOtpSentTo, setAadhaarOtpSentTo] = useState<string | null>(null);
  const [aadhaarOtpPreview, setAadhaarOtpPreview] = useState<string | null>(null);
  const [aadhaarOtpInput, setAadhaarOtpInput] = useState('');
  const [aadhaarProofToken, setAadhaarProofToken] = useState<string | null>(null);
  const [aadhaarLast4, setAadhaarLast4] = useState<string | null>(null);
  const [aadhaarBusy, setAadhaarBusy] = useState(false);
  const [aadhaarError, setAadhaarError] = useState<string | null>(null);

  const [docType, setDocType] = useState<GovernmentDocType>('aadhaar');
  const [docFileName, setDocFileName] = useState<string | null>(null);
  const [docPrepared, setDocPrepared] = useState<PreparedDocumentPayload | null>(null);
  const [docPreviewBroken, setDocPreviewBroken] = useState(false);

  const [docVerifyStatus, setDocVerifyStatus] = useState<DocVerifyStatus>('idle');
  const [docVerifyReport, setDocVerifyReport] = useState<DocVerifyReport | null>(null);
  const [docProofToken, setDocProofToken] = useState<string | null>(null);
  const [verifiedForDocType, setVerifiedForDocType] = useState<GovernmentDocType | null>(null);
  const [docVerifyError, setDocVerifyError] = useState<string | null>(null);
  const [docElapsedSec, setDocElapsedSec] = useState<number>(0);

  const verifyAbortRef = useRef<AbortController | null>(null);
  const verifyPromiseRef = useRef<Promise<DocVerifyOutcome> | null>(null);
  const verifyRunIdRef = useRef(0);
  const kycErrorRef = useRef<HTMLDivElement | null>(null);

  const [submitBusy, setSubmitBusy] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);
  const [rejectedReport, setRejectedReport] = useState<DocVerifyReport | null>(null);

  const reportKycError = useCallback((msg: string) => {
    setKycError(msg);
    window.setTimeout(() => {
      kycErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 40);
  }, []);

  const investorOptions = getInvestorOptionsForHousing(housingStatus);
  const subOptionMeta = getSubOptionMeta(subOption);

  const fetchRagPlan = async () => {
    setRagLoading(true);
    setRagError(null);
    setRagResult(null);
    try {
      const response = await fetch('/api/rag/recommend-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          housingStatus,
          subOption,
          dailyUnitsKwh: loadSummary.dailyUnitsKwh,
          monthlyUnitsKwh: loadSummary.monthlyUnitsKwh,
          annualUnitsKwh: loadSummary.annualUnitsKwh,
          estimatedMonthlyBillInr: loadSummary.estimatedMonthlyBillInr,
          connectedLoadKw: loadSummary.connectedLoadKw,
          baselineRecommendedKw: loadSummary.recommendedKw,
          applianceSummary: loadSummary.compactSummary,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.recommendation) {
        throw new Error(data.error || 'Unable to generate RAG plan recommendation.');
      }
      setRagResult(data.recommendation);
      setChosenKw(data.recommendation.recommendedKw);
      setChosenMode(data.recommendation.recommendedMode);
    } catch (error) {
      setRagError(
        error instanceof Error
          ? error.message
          : 'RAG Agent could not complete recommendation right now.'
      );
      setChosenKw(loadSummary.recommendedKw);
      setChosenMode(subOption === 'rooftop_own_house' ? 'hybrid' : 'sell_only');
    } finally {
      setRagLoading(false);
    }
  };

  useEffect(() => {
    if (step === 'plan') {
      fetchRagPlan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleSelectOptionAndContinue = (optionId: InvestorSubOptionId) => {
    setSubOption(optionId);
    setStep('appliances');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateApplianceCount = (id: ApplianceId, delta: number) => {
    const spec = APPLIANCE_CATALOG.find((a) => a.id === id);
    if (!spec) return;
    setAppliances((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              count: Math.max(0, Math.min(spec.maxCount, item.count + delta)),
            }
          : item
      )
    );
  };

  const updateApplianceHours = (id: ApplianceId, hours: number) => {
    const clamped = Math.max(0, Math.min(24, Number.isFinite(hours) ? hours : 0));
    setAppliances((prev) =>
      prev.map((item) => (item.id === id ? { ...item, hoursPerDay: clamped } : item))
    );
  };

  const handleChoosePlan = (kw: number, mode: ConsumptionModeId) => {
    setChosenKw(kw);
    setChosenMode(mode);
    setStep('kyc');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSendPhoneOtp = async () => {
    setPhoneError(null);
    setPhoneBusy(true);
    try {
      const res = await fetch('/api/kyc/send-phone-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhoneError(data.error || 'Could not send mobile OTP.');
        return;
      }
      setPhoneOtpSentTo(data.maskedTarget || phone);
      setPhoneOtpPreview(data.previewCode || null);
      setPhoneOtpInput('');
      setPhoneProofToken(null);
    } catch {
      setPhoneError('Network error sending mobile OTP.');
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async () => {
    setPhoneError(null);
    setPhoneBusy(true);
    try {
      const res = await fetch('/api/kyc/verify-phone-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp: phoneOtpInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhoneError(data.error || 'Invalid mobile OTP.');
        return;
      }
      setPhoneProofToken(data.phoneProofToken);
      setPhoneLast4(data.last4);
    } catch {
      setPhoneError('Network error verifying mobile OTP.');
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleSendAadhaarOtp = async () => {
    setAadhaarError(null);
    setAadhaarBusy(true);
    try {
      const res = await fetch('/api/kyc/send-aadhaar-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aadhaar }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAadhaarError(data.error || 'Could not send Aadhaar OTP.');
        return;
      }
      setAadhaarOtpSentTo(data.maskedTarget || 'XXXX-XXXX');
      setAadhaarOtpPreview(data.previewCode || null);
      setAadhaarOtpInput('');
      setAadhaarProofToken(null);
    } catch {
      setAadhaarError('Network error sending Aadhaar OTP.');
    } finally {
      setAadhaarBusy(false);
    }
  };

  const handleVerifyAadhaarOtp = async () => {
    setAadhaarError(null);
    setAadhaarBusy(true);
    try {
      const res = await fetch('/api/kyc/verify-aadhaar-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aadhaar, otp: aadhaarOtpInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAadhaarError(data.error || 'Invalid Aadhaar OTP.');
        return;
      }
      setAadhaarProofToken(data.aadhaarProofToken);
      setAadhaarLast4(data.last4);
    } catch {
      setAadhaarError('Network error verifying Aadhaar OTP.');
    } finally {
      setAadhaarBusy(false);
    }
  };

  useEffect(() => {
    if (docVerifyStatus !== 'verifying') return;
    const started = Date.now();
    setDocElapsedSec(0);
    const interval = window.setInterval(() => {
      setDocElapsedSec(Number(((Date.now() - started) / 1000).toFixed(1)));
    }, 100);
    return () => window.clearInterval(interval);
  }, [docVerifyStatus]);

  useEffect(() => {
    return () => {
      verifyAbortRef.current?.abort();
    };
  }, []);

  const runDocumentVerification = useCallback(
    (
      prepared: PreparedDocumentPayload,
      targetDocType: GovernmentDocType,
      applicantName: string
    ): Promise<DocVerifyOutcome> => {
      verifyAbortRef.current?.abort();
      const controller = new AbortController();
      verifyAbortRef.current = controller;
      const runId = ++verifyRunIdRef.current;

      setDocVerifyStatus('verifying');
      setDocVerifyError(null);
      setDocVerifyReport(null);
      setDocProofToken(null);
      setVerifiedForDocType(null);
      setRejectedReport(null);
      setKycError(null);

      let didTimeout = false;
      const timeoutId = window.setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, CLIENT_VERIFY_TIMEOUT_MS);

      const started = Date.now();

      const promise: Promise<DocVerifyOutcome> = (async () => {
        try {
          const verifyRes = await fetch('/api/kyc/verify-document', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              docType: targetDocType,
              fullName: applicantName.trim().length >= 2 ? applicantName.trim() : 'Applicant',
              mimeType: prepared.visionMimeType,
              imageBase64: prepared.visionImageBase64,
              forensicProbe: prepared.forensicProbe,
            }),
          });
          const verifyData = await verifyRes.json();

          if (runId !== verifyRunIdRef.current) {
            return { authentic: false, report: null, docProofToken: null, error: 'Superseded' };
          }

          setDocElapsedSec(Number(((Date.now() - started) / 1000).toFixed(1)));

          if (verifyRes.ok && verifyData.authentic && verifyData.docProofToken) {
            const report = (verifyData.report ?? null) as DocVerifyReport | null;
            setDocVerifyStatus('verified');
            setDocVerifyReport(report);
            setDocProofToken(String(verifyData.docProofToken));
            setVerifiedForDocType(targetDocType);
            setDocVerifyError(null);
            setRejectedReport(null);
            return {
              authentic: true,
              report,
              docProofToken: String(verifyData.docProofToken),
              error: null,
            };
          }

          if (verifyData.report) {
            const report = verifyData.report as DocVerifyReport;
            const errMsg =
              verifyData.error ||
              'Document could not be verified as an unedited official record. Nothing was saved to SolarGen database.';
            setDocVerifyStatus('rejected');
            setDocVerifyReport(report);
            setRejectedReport(report);
            setDocVerifyError(errMsg);
            return {
              authentic: false,
              report,
              docProofToken: null,
              error: errMsg,
            };
          }

          const errMsg =
            verifyData.error ||
            'Unable to verify document right now. Please tap Retry Verification.';
          setDocVerifyStatus('error');
          setDocVerifyError(errMsg);
          return {
            authentic: false,
            report: null,
            docProofToken: null,
            error: errMsg,
          };
        } catch (err) {
          if (runId !== verifyRunIdRef.current) {
            return { authentic: false, report: null, docProofToken: null, error: 'Superseded' };
          }
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          const errMsg = didTimeout
            ? 'Agentic AI verification timed out after 18s. Tap Retry Verification — your optimized document is ready.'
            : isAbort
            ? 'Verification cancelled. Tap Retry Verification whenever ready.'
            : err instanceof Error
            ? err.message
            : 'Network error during document verification.';
          setDocVerifyStatus('error');
          setDocVerifyError(errMsg);
          return {
            authentic: false,
            report: null,
            docProofToken: null,
            error: errMsg,
          };
        } finally {
          window.clearTimeout(timeoutId);
          if (runId === verifyRunIdRef.current) {
            verifyPromiseRef.current = null;
          }
        }
      })();

      verifyPromiseRef.current = promise;
      return promise;
    },
    []
  );

  const handleCancelDocVerification = () => {
    verifyAbortRef.current?.abort();
  };

  const handleDocTypeChange = (nextType: GovernmentDocType) => {
    setDocType(nextType);
    setKycError(null);
    if (docPrepared) {
      void runDocumentVerification(docPrepared, nextType, fullName);
    }
  };

  const handleDocumentFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setKycError(null);
    setRejectedReport(null);
    setDocPreviewBroken(false);
    setDocVerifyError(null);
    setDocVerifyReport(null);
    setDocProofToken(null);
    setVerifiedForDocType(null);
    verifyAbortRef.current?.abort();

    const file = e.target.files?.[0];
    if (!file) {
      setDocFileName(null);
      setDocPrepared(null);
      setDocVerifyStatus('idle');
      return;
    }
    const isAllowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
      file.type.toLowerCase()
    );
    const isAllowedExt = /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isAllowedMime && !isAllowedExt) {
      setDocVerifyStatus('idle');
      reportKycError('Please upload a PNG, JPEG, or WebP photograph or scan of your document.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setDocVerifyStatus('idle');
      reportKycError('Document image must be under 6 MB.');
      return;
    }

    setDocFileName(file.name);
    setDocPrepared(null);
    setDocVerifyStatus('optimizing');
    try {
      const prepared = await prepareDocumentForVerification(file);
      setDocPrepared(prepared);
      // Immediately start Agentic AI verification in the background while the user finishes OTPs
      void runDocumentVerification(prepared, docType, fullName);
    } catch {
      setDocPrepared(null);
      setDocVerifyStatus('error');
      setDocVerifyError('Could not read the selected image file. Please try another file.');
    }
  };

  const handleSubmitKycAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycError(null);

    if (fullName.trim().length < 2) {
      reportKycError('Enter your full legal name.');
      return;
    }
    if (address.trim().length < 5) {
      reportKycError('Enter your complete residential or installation address.');
      return;
    }
    if (!phoneProofToken || !phoneLast4) {
      reportKycError('Verify your mobile number via 6-digit OTP first (click Send OTP then Verify).');
      return;
    }
    if (!aadhaarProofToken || !aadhaarLast4) {
      reportKycError('Verify your 12-digit Aadhaar number via 6-digit OTP first (click Send OTP then Verify).');
      return;
    }
    if (!docPrepared) {
      reportKycError('Upload a clear image of one government document to continue.');
      return;
    }

    setSubmitBusy(true);
    try {
      // 1. Reuse already-verified proof immediately (0ms wait!), await in-flight audit, or verify fresh
      let activeReport: DocVerifyReport | null = null;
      let activeDocToken: string | null = null;

      if (
        docVerifyStatus === 'verified' &&
        docProofToken &&
        docVerifyReport &&
        verifiedForDocType === docType
      ) {
        activeReport = docVerifyReport;
        activeDocToken = docProofToken;
      } else if (docVerifyStatus === 'rejected' && docVerifyReport) {
        setRejectedReport(docVerifyReport);
        reportKycError(
          docVerifyError ||
            'Document failed authenticity verification. Upload a genuine unedited document to proceed.'
        );
        return;
      } else {
        const outcome =
          docVerifyStatus === 'verifying' && verifyPromiseRef.current
            ? await verifyPromiseRef.current
            : await runDocumentVerification(docPrepared, docType, fullName);

        if (!outcome.authentic || !outcome.docProofToken || !outcome.report) {
          if (outcome.report) {
            setRejectedReport(outcome.report);
          }
          reportKycError(
            outcome.error ||
              'Document could not be verified as an unedited official record. Nothing was saved to SolarGen database.'
          );
          return;
        }
        activeReport = outcome.report;
        activeDocToken = outcome.docProofToken;
      }

      const modeInfo =
        CONSUMPTION_MODES.find((m) => m.id === chosenMode) ?? CONSUMPTION_MODES[0];
      const planTitle = `${subOptionMeta.label} · ${chosenKw} kW (${modeInfo.shortLabel})`.slice(
        0,
        120
      );
      const payoutSummary = modeInfo.payoutCadence.slice(0, 160);

      // 2. Persist ONLY verified metadata & masked SHA-256 verification digest
      let savedRecord: RoleRegistrationRecord;
      if (user.authProvider === 'google') {
        savedRecord = await createVerifiedInvestorRegistrationInFirestore({
          housingStatus,
          subOption,
          planTitle,
          capacityKw: chosenKw,
          payoutSummary,
          recommendedPlanMode: chosenMode,
          applianceSummary: loadSummary.compactSummary,
          estimatedMonthlyKwh: loadSummary.monthlyUnitsKwh,
          kycFullName: fullName.trim(),
          kycPhoneLast4: phoneLast4,
          kycAadhaarLast4: aadhaarLast4,
          kycAddress: address.trim(),
          kycDocType: docType,
          kycDocSha256: activeReport.verifiedSha256,
        });
      } else {
        const saveRes = await fetch('/api/registrations/complete-investor', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getOtpAuthHeaders(),
          },
          body: JSON.stringify({
            housingStatus,
            subOption,
            planTitle,
            capacityKw: chosenKw,
            payoutSummary,
            recommendedPlanMode: chosenMode,
            applianceSummary: loadSummary.compactSummary,
            estimatedMonthlyKwh: loadSummary.monthlyUnitsKwh,
            fullName: fullName.trim(),
            address: address.trim(),
            phoneProofToken,
            aadhaarProofToken,
            docProofToken: activeDocToken,
          }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok || !saveData.registration) {
          throw new Error(saveData.error || 'Could not save verified investor record.');
        }
        savedRecord = saveData.registration as RoleRegistrationRecord;
      }

      // Discard transient image buffers from browser memory right away
      setDocPrepared(null);
      onComplete(savedRecord);
    } catch (err) {
      reportKycError(
        err instanceof Error ? err.message : 'Unable to complete verification right now.'
      );
    } finally {
      setSubmitBusy(false);
    }
  };

  const stepsMeta: { id: WizardStep; num: string; label: string }[] = [
    { id: 'pathway', num: '01', label: 'Property' },
    { id: 'appliances', num: '02', label: 'Usage' },
    { id: 'plan', num: '03', label: 'RAG Plan' },
    { id: 'kyc', num: '04', label: 'KYC Verify' },
  ];

  const activeModeInfo =
    CONSUMPTION_MODES.find((m) => m.id === chosenMode) ?? CONSUMPTION_MODES[0];
  const activeTicket = calculateTicketMetrics(chosenKw);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
            Investor Onboarding
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Select your solar path, compute appliance units, get a RAG plan recommendation, and verify KYC securely.
          </p>
        </div>

        <ol className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums">
          {stepsMeta.map((s, idx) => {
            const currentIdx = stepsMeta.findIndex((x) => x.id === step);
            const active = s.id === step;
            const done = idx < currentIdx;
            return (
              <li
                key={s.id}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 border ${
                  active
                    ? 'border-forest bg-forest text-white font-semibold'
                    : done
                    ? 'border-forest/40 bg-sage text-forest'
                    : 'border-border-hairline bg-canvas text-ink-subtle'
                }`}
              >
                <span>{s.num}</span>
                <span>{s.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {step === 'pathway' && (
        <div className="mt-6 space-y-7">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              1. Do you have your own house?
            </h2>
            <div
              role="radiogroup"
              aria-label="Investor house ownership"
              className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              {INVESTOR_HOUSING_OPTIONS.map((opt) => {
                const active = housingStatus === opt.id;
                const imgFailed = Boolean(brokenImages[opt.id]);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setHousingStatus(opt.id);
                      if (opt.id === 'no_own_house' && subOption === 'rooftop_own_house') {
                        setSubOption('greenfield_investment');
                      }
                    }}
                    className={`group flex flex-col overflow-hidden rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                      active
                        ? 'border-forest bg-sage/40 ring-1 ring-forest'
                        : 'border-border-hairline bg-canvas hover:border-forest/60'
                    }`}
                  >
                    <div className="relative aspect-16/9 w-full overflow-hidden rounded-lg bg-sage">
                      {!imgFailed ? (
                        <img
                          src={opt.imagePath}
                          alt={opt.label}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [opt.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-sage text-forest">
                          <Sun className="h-7 w-7" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="mt-3 flex items-start justify-between gap-2 px-1">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{opt.label}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">{opt.subtitle}</p>
                      </div>
                      {active && (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-forest"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-xl font-semibold tracking-tight text-ink">
                2. Click any option below to calculate your electricity load
              </h2>
              <span className="font-mono text-xs text-ink-subtle tabular-nums">
                {investorOptions.length} options
              </span>
            </div>

            <div className="mt-3 divide-y divide-border-hairline border-t border-b border-border-hairline">
              {investorOptions.map((item) => {
                const imgFailed = Boolean(brokenImages[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      handleSelectOptionAndContinue(item.id as InvestorSubOptionId)
                    }
                    className="group flex w-full items-center gap-4 px-2 py-4 sm:gap-5 sm:px-3 text-left transition-colors duration-150 hover:bg-sage/35 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl bg-sage">
                      {!imgFailed ? (
                        <img
                          src={item.imagePath}
                          alt={item.label}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-sage text-forest">
                          <Sun className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold text-ink">{item.label}</p>
                      <p className="mt-0.5 font-mono text-xs font-medium text-forest tabular-nums">
                        {item.highlightLine}
                      </p>
                      <p className="mt-1.5 text-xs sm:text-sm leading-snug text-ink-muted">
                        {item.description}
                      </p>
                    </div>
                    <div className="shrink-0 pl-1">
                      <ChevronRight
                        className="h-5 w-5 text-ink-subtle transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-forest"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-start">
            <button
              type="button"
              onClick={onTryAnotherRole}
              className="rounded-lg border border-border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
            >
              Switch login role
            </button>
          </div>
        </div>
      )}

      {step === 'appliances' && (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-forest">
                {housingStatus === 'own_house' ? 'Having own house' : 'Not having own house'} ·{' '}
                {subOptionMeta.label}
              </p>
              <h2 className="mt-0.5 font-display text-xl font-semibold text-ink">
                Select LED Bulbs, Fans &amp; Electronic Devices
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStep('pathway')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Change investment option</span>
            </button>
          </div>

          <div className="divide-y divide-border-hairline rounded-xl border border-border-hairline bg-canvas">
            {APPLIANCE_CATALOG.map((spec) => {
              const entry = appliances.find((a) => a.id === spec.id) ?? {
                id: spec.id,
                count: 0,
                hoursPerDay: spec.defaultHoursPerDay,
              };
              const itemDailyKwh = Number(
                ((entry.count * spec.watts * entry.hoursPerDay) / 1000).toFixed(2)
              );

              return (
                <div
                  key={spec.id}
                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">{spec.name}</p>
                    <p className="font-mono text-xs text-ink-subtle tabular-nums">
                      {spec.watts} W unit rating · {itemDailyKwh} kWh/day
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`hrs-${spec.id}`}
                        className="text-xs text-ink-subtle whitespace-nowrap"
                      >
                        Hrs/day
                      </label>
                      <input
                        id={`hrs-${spec.id}`}
                        type="number"
                        min={0}
                        max={24}
                        step={0.5}
                        value={entry.hoursPerDay}
                        onChange={(e) => updateApplianceHours(spec.id, Number(e.target.value))}
                        className="w-14 rounded-md border border-border-hairline bg-surface px-2 py-1 font-mono text-xs text-ink tabular-nums focus:border-forest focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center rounded-lg border border-border-hairline bg-surface">
                      <button
                        type="button"
                        aria-label={`Decrease ${spec.name}`}
                        onClick={() => updateApplianceCount(spec.id, -1)}
                        className="p-2 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span
                        data-testid={`count-${spec.id}`}
                        className="w-8 text-center font-mono text-sm font-semibold text-ink tabular-nums"
                      >
                        {entry.count}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${spec.name}`}
                        onClick={() => updateApplianceCount(spec.id, 1)}
                        className="p-2 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-forest/30 bg-sage/35 p-5">
            <p className="text-xs font-semibold text-forest">Calculated Consumption Profile</p>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-5 tabular-nums">
              <div>
                <p className="text-xs text-ink-subtle">Total Devices</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {loadSummary.totalItems}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Daily Units</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {loadSummary.dailyUnitsKwh} kWh
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Monthly Units</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-forest">
                  {loadSummary.monthlyUnitsKwh} kWh
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Connected Load</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ink">
                  {loadSummary.connectedLoadKw} kW
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-subtle">Est. Monthly Bill</p>
                <p className="mt-0.5 font-mono text-lg font-semibold text-ochre">
                  {formatInrCompact(loadSummary.estimatedMonthlyBillInr)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-hairline pt-3 text-xs text-ink-muted">
              <span>
                Annual requirement:{' '}
                <strong className="font-mono text-ink tabular-nums">
                  {loadSummary.annualUnitsKwh.toLocaleString('en-IN')} kWh/yr
                </strong>{' '}
                · Estimated CO₂ offset:{' '}
                <strong className="font-mono text-forest tabular-nums">
                  {loadSummary.annualCo2AvoidedKg.toLocaleString('en-IN')} kg/yr
                </strong>
              </span>
              <span>Matched baseline: {loadSummary.recommendedKw} kW</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep('pathway')}
              className="rounded-lg border border-border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep('plan')}
              className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer"
            >
              <span>Continue to RAG Plan Recommendation</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {step === 'plan' && (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-forest">
                {loadSummary.compactSummary}
              </p>
              <h2 className="mt-0.5 font-display text-xl font-semibold text-ink">
                RAG Agent Suggested Plan &amp; SolarGen Tiers
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStep('appliances')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit appliances</span>
            </button>
          </div>

          {ragLoading && (
            <div className="rounded-xl border border-forest/30 bg-sage/30 p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-forest">
                <Cpu className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>
                  RAG Agent analyzing appliance profile via Gemini embeddings &amp; SolarGen knowledge base...
                </span>
              </div>
              <div className="h-4 w-3/4 rounded bg-sage animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-sage animate-pulse" />
            </div>
          )}

          {ragError && !ragLoading && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Live RAG Recommendation Requires Gemini API Key</p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-900">{ragError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fetchRagPlan}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry RAG</span>
                </button>
              </div>
            </div>
          )}

          {ragResult && !ragLoading && (
            <div className="rounded-2xl border-2 border-forest bg-sage/30 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-forest">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>RAG Agent Suggested Plan · {ragResult.modelUsed}</span>
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-ink">
                    {ragResult.planTitle}
                  </h3>
                  <p className="mt-1 font-mono text-sm font-medium text-forest tabular-nums">
                    {ragResult.recommendedKw} kW · {ragResult.headlineSavings} · Payback:{' '}
                    {ragResult.expectedPaybackYears}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleChoosePlan(ragResult.recommendedKw, ragResult.recommendedMode)
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer shrink-0"
                >
                  <span>Choose Suggested Plan</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-ink-muted">{ragResult.rationale}</p>

              <div className="mt-4 rounded-xl border border-border-hairline bg-surface p-4">
                <p className="text-xs font-semibold text-ink">Smart-Grid 6-Agent Protection</p>
                <p className="mt-1 text-xs text-ink-muted">{ragResult.agentProtectionsHighlight}</p>
              </div>

              {ragResult.citations.length > 0 && (
                <div className="mt-4 border-t border-border-hairline pt-3">
                  <p className="text-xs font-semibold text-ink-subtle">Retrieved Knowledge Sources</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {ragResult.citations.map((cit) => (
                      <div
                        key={cit.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border-hairline bg-canvas px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-ink">{cit.title}</span>
                        <span className="font-mono text-forest shrink-0 tabular-nums">
                          {Math.round(cit.similarity * 100)}% match
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-border-hairline bg-canvas p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-ink">
                Other Selectable SolarGen Plans
              </h3>
              <span className="text-xs text-ink-subtle">Click any ticket size to proceed to KYC</span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {CONSUMPTION_MODES.map((m) => {
                const active = m.id === chosenMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setChosenMode(m.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer border ${
                      active
                        ? 'border-forest bg-forest text-white'
                        : 'border-border-hairline bg-surface text-ink hover:border-forest/50'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {TICKET_SIZES_KW.map((kw) => {
                const m = calculateTicketMetrics(kw);
                const isSuggested = ragResult?.recommendedKw === kw || (!ragResult && loadSummary.recommendedKw === kw);
                return (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => handleChoosePlan(kw, chosenMode)}
                    className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${
                      isSuggested
                        ? 'border-forest bg-sage/35 ring-1 ring-forest'
                        : 'border-border-hairline bg-surface hover:border-forest/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-lg font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">
                          {kw} kW
                        </span>
                        {isSuggested && (
                          <span className="font-mono text-[11px] font-semibold text-forest shrink-0">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                        Share: {formatIndianLakhs(m.investmentLakhs)}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-forest tabular-nums">
                        ~{m.annualUnitsKwh.toLocaleString('en-IN')} units/yr
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-border-hairline pt-2.5 text-xs font-medium text-forest">
                      <span>Est. {formatInrCompact(m.illustrativeAnnualBillSavingsInr)}/yr</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-hairline pt-4">
              <button
                type="button"
                onClick={() => setStep('appliances')}
                className="rounded-lg border border-border-hairline bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
              >
                Back to Usage
              </button>
              <button
                type="button"
                onClick={() => handleChoosePlan(chosenKw, chosenMode)}
                className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Continue with {chosenKw} kW Plan</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'kyc' && (
        <form onSubmit={handleSubmitKycAndVerify} className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-forest tabular-nums">
                Selected Plan: {chosenKw} kW · {activeModeInfo.shortLabel} (Share{' '}
                {formatIndianLakhs(activeTicket.investmentLakhs)})
              </p>
              <h2 className="mt-0.5 font-display text-xl font-semibold text-ink">
                Identity KYC &amp; Government Document Verification
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStep('plan')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Change plan</span>
            </button>
          </div>

          <div className="rounded-xl border border-forest/30 bg-sage/35 p-4 flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
            <div className="text-xs leading-relaxed text-ink">
              <p className="font-semibold text-forest">
                Enterprise Zero-Cloud-Retention Document Security Protocol
              </p>
              <p className="mt-1 text-ink-muted">
                Uploaded documents are safely handled by SolarGen with strict security controls. Images are audited
                strictly in volatile memory by SolarGen’s Agentic AI Verifier with zero external cloud storage retention.
                Edited or unauthentic images are rejected immediately and never stored in the SolarGen database.
              </p>
            </div>
          </div>

          {kycError && (
            <div
              ref={kycErrorRef}
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Verification Blocked — Record Not Saved</p>
                  <p className="mt-1 text-xs leading-relaxed">{kycError}</p>
                  {rejectedReport && rejectedReport.findings.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-red-800">
                      {rejectedReport.findings.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="kyc-fullname" className="block text-xs font-medium text-ink-muted">
                Full Name (as on government ID)
              </label>
              <input
                id="kyc-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your legal full name"
                className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="kyc-address" className="block text-xs font-medium text-ink-muted">
                Complete Address
              </label>
              <input
                id="kyc-address"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House / Flat No, Street, City, PIN Code"
                className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-border-hairline bg-canvas p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="kyc-phone" className="text-xs font-semibold text-ink">
                  Phone Number with OTP
                </label>
                {phoneProofToken && (
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-forest">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Verified ···{phoneLast4}
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  id="kyc-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  disabled={Boolean(phoneProofToken)}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile number"
                  className="min-w-0 flex-1 rounded-lg border border-border-hairline bg-surface px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-forest focus:outline-none disabled:opacity-60"
                />
                {!phoneProofToken && (
                  <button
                    type="button"
                    disabled={phoneBusy}
                    onClick={handleSendPhoneOtp}
                    className="rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-white hover:bg-forest cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {phoneBusy ? 'Sending...' : 'Send OTP'}
                  </button>
                )}
              </div>

              {phoneError && <p className="text-xs text-red-700">{phoneError}</p>}

              {phoneOtpSentTo && !phoneProofToken && (
                <div className="space-y-2 border-t border-border-hairline pt-2.5">
                  {phoneOtpPreview && (
                    <p className="text-xs text-ink-muted">
                      Preview SMS for {phoneOtpSentTo}:{' '}
                      <span className="font-mono font-semibold text-forest tabular-nums">
                        Phone Code: {phoneOtpPreview}
                      </span>
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      aria-label="Mobile 6-digit OTP"
                      value={phoneOtpInput}
                      onChange={(e) =>
                        setPhoneOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="6-digit OTP"
                      className="min-w-0 flex-1 rounded-lg border border-border-hairline bg-surface px-3 py-2 font-mono text-sm tracking-widest text-ink tabular-nums focus:border-forest focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={phoneBusy}
                      onClick={handleVerifyPhoneOtp}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer shrink-0"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Verify</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border-hairline bg-canvas p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="kyc-aadhaar" className="text-xs font-semibold text-ink">
                  Aadhaar Number with OTP
                </label>
                {aadhaarProofToken && (
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-forest">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Verified XXXX-{aadhaarLast4}
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  id="kyc-aadhaar"
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={aadhaar}
                  disabled={Boolean(aadhaarProofToken)}
                  onChange={(e) => setAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="12-digit Aadhaar ID"
                  className="min-w-0 flex-1 rounded-lg border border-border-hairline bg-surface px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-forest focus:outline-none disabled:opacity-60"
                />
                {!aadhaarProofToken && (
                  <button
                    type="button"
                    disabled={aadhaarBusy}
                    onClick={handleSendAadhaarOtp}
                    className="rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-white hover:bg-forest cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {aadhaarBusy ? 'Sending...' : 'Send OTP'}
                  </button>
                )}
              </div>

              {aadhaarError && <p className="text-xs text-red-700">{aadhaarError}</p>}

              {aadhaarOtpSentTo && !aadhaarProofToken && (
                <div className="space-y-2 border-t border-border-hairline pt-2.5">
                  {aadhaarOtpPreview && (
                    <p className="text-xs text-ink-muted">
                      Preview UIDAI OTP for {aadhaarOtpSentTo}:{' '}
                      <span className="font-mono font-semibold text-forest tabular-nums">
                        Aadhaar Code: {aadhaarOtpPreview}
                      </span>
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      aria-label="Aadhaar 6-digit OTP"
                      value={aadhaarOtpInput}
                      onChange={(e) =>
                        setAadhaarOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="6-digit OTP"
                      className="min-w-0 flex-1 rounded-lg border border-border-hairline bg-surface px-3 py-2 font-mono text-sm tracking-widest text-ink tabular-nums focus:border-forest focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={aadhaarBusy}
                      onClick={handleVerifyAadhaarOtp}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3.5 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer shrink-0"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Verify</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-border-hairline bg-canvas p-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="kyc-doc-type" className="block text-xs font-medium text-ink-muted">
                  Government Document Type (Any One)
                </label>
                <select
                  id="kyc-doc-type"
                  value={docType}
                  onChange={(e) => handleDocTypeChange(e.target.value as GovernmentDocType)}
                  className="mt-1.5 w-full rounded-lg border border-border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                >
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="kyc-doc-file" className="block text-xs font-medium text-ink-muted">
                  Upload Clear Document Photo / Scan (PNG, JPG, WebP)
                </label>
                <label
                  htmlFor="kyc-doc-file"
                  className="mt-1.5 flex items-center justify-between gap-3 rounded-lg border border-dashed border-forest/60 bg-surface px-3.5 py-2.5 text-xs font-medium text-ink hover:bg-sage/30 cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    {docFileName ? (
                      <>
                        <FileCheck2 className="h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                        <span className="truncate">{docFileName}</span>
                      </>
                    ) : (
                      <>
                        <FileUp className="h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                        <span>Choose document image (max 6 MB)</span>
                      </>
                    )}
                  </span>
                  <span className="font-mono text-forest shrink-0">Browse</span>
                </label>
                <input
                  id="kyc-doc-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleDocumentFileChange}
                  className="sr-only"
                />
              </div>
            </div>

            {(docPrepared || docVerifyStatus === 'optimizing') && (
              <div className="space-y-3 border-t border-border-hairline pt-3">
                <div className="flex items-center gap-4">
                  {docPrepared && !docPreviewBroken ? (
                    <img
                      key={docPrepared.previewDataUrl.slice(0, 64) + docPrepared.optimizedByteLength}
                      src={docPrepared.previewDataUrl}
                      alt="Uploaded document preview"
                      onError={() => setDocPreviewBroken(true)}
                      className="h-16 w-24 shrink-0 rounded-lg border border-border-hairline object-cover bg-surface"
                    />
                  ) : (
                    <div className="flex h-16 w-24 shrink-0 flex-col items-center justify-center rounded-lg border border-border-hairline bg-surface text-ink-subtle">
                      <FileCheck2 className="h-5 w-5 text-forest" aria-hidden="true" />
                      <span className="mt-1 font-mono text-[10px]">
                        {docVerifyStatus === 'optimizing' ? 'Preparing' : 'Binary Ready'}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 text-xs text-ink-muted">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink">
                        {docVerifyStatus === 'optimizing'
                          ? 'Optimizing image & extracting EXIF fingerprint...'
                          : docVerifyStatus === 'verifying'
                          ? 'Running Fast Agentic AI Verification...'
                          : docVerifyStatus === 'verified'
                          ? 'Document Verified Authentic'
                          : docVerifyStatus === 'rejected'
                          ? 'Document Rejected by Forensics Audit'
                          : docVerifyStatus === 'error'
                          ? 'Verification Interrupted'
                          : 'Ready for Agentic Forensics Inspection'}
                      </p>

                      {docVerifyStatus === 'verifying' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-forest tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {docElapsedSec.toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onClick={handleCancelDocVerification}
                            className="inline-flex items-center gap-1 rounded-md border border-border-hairline bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      )}

                      {(docVerifyStatus === 'error' || docVerifyStatus === 'idle') && docPrepared && (
                        <button
                          type="button"
                          onClick={() => void runDocumentVerification(docPrepared, docType, fullName)}
                          className="inline-flex items-center gap-1 rounded-md border border-forest/40 bg-surface px-2.5 py-1 text-[11px] font-medium text-forest hover:bg-sage cursor-pointer shrink-0"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          <span>Retry Verification</span>
                        </button>
                      )}
                    </div>

                    {docPrepared && (
                      <p className="mt-0.5 font-mono text-[11px] text-ink-subtle tabular-nums">
                        {docPrepared.wasCompressed
                          ? `Optimized ${formatByteSize(docPrepared.originalByteLength)} → ${formatByteSize(docPrepared.optimizedByteLength)} for fast AI audit · Original EXIF preserved`
                          : `${formatByteSize(docPrepared.originalByteLength)} original binary · Zero-cloud-retention RAM audit`}
                      </p>
                    )}
                  </div>
                </div>

                {docVerifyStatus === 'verifying' && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-lg border border-forest/25 bg-surface px-3.5 py-2.5 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-forest">
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                      <span>
                        1. Binary &amp; EXIF check · 2. Fast Agentic Vision audit running in background while you finish KYC
                      </span>
                    </span>
                  </div>
                )}

                {docVerifyStatus === 'verified' && docVerifyReport && (
                  <div
                    role="status"
                    className="rounded-lg border border-forest/40 bg-sage/45 px-3.5 py-2.5 text-xs text-ink"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-forest">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Authentic ({docVerifyReport.confidenceScore}% confidence) · Ready for instant submit
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-forest tabular-nums">
                        {docVerifyReport.cached
                          ? 'Cached · instant'
                          : docVerifyReport.durationMs
                          ? `${(docVerifyReport.durationMs / 1000).toFixed(1)}s`
                          : `${docElapsedSec.toFixed(1)}s`}
                      </span>
                    </div>
                    {docVerifyReport.detectedTypeSummary && (
                      <p className="mt-1 text-ink-muted">{docVerifyReport.detectedTypeSummary}</p>
                    )}
                  </div>
                )}

                {docVerifyStatus === 'rejected' && docVerifyReport && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
                  >
                    <p className="font-semibold text-red-800">
                      {docVerifyReport.detectedTypeSummary} (blocked in{' '}
                      {docVerifyReport.durationMs
                        ? `${(docVerifyReport.durationMs / 1000).toFixed(2)}s`
                        : `${docElapsedSec.toFixed(1)}s`}
                      )
                    </p>
                    {docVerifyReport.findings.length > 0 && (
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-red-800">
                        {docVerifyReport.findings.map((finding) => (
                          <li key={finding}>{finding}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {docVerifyStatus === 'error' && docVerifyError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
                  >
                    <p>{docVerifyError}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 border-t border-border-hairline pt-5">
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <span className="font-semibold text-ink">Verification Checklist:</span>
              <span className={fullName.trim().length >= 2 ? 'text-forest font-medium' : 'text-ink-subtle'}>
                {fullName.trim().length >= 2 ? '✓' : '○'} Full Name
              </span>
              <span className={address.trim().length >= 5 ? 'text-forest font-medium' : 'text-ink-subtle'}>
                {address.trim().length >= 5 ? '✓' : '○'} Address
              </span>
              <span className={phoneProofToken ? 'text-forest font-medium' : 'text-ink-subtle'}>
                {phoneProofToken ? '✓' : '○'} Phone OTP
              </span>
              <span className={aadhaarProofToken ? 'text-forest font-medium' : 'text-ink-subtle'}>
                {aadhaarProofToken ? '✓' : '○'} Aadhaar OTP
              </span>
              <span
                className={
                  docVerifyStatus === 'verified' && verifiedForDocType === docType
                    ? 'text-forest font-medium'
                    : 'text-ink-subtle'
                }
              >
                {docVerifyStatus === 'verified' && verifiedForDocType === docType ? '✓' : '○'} Document AI
              </span>
            </div>

            {kycError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900"
              >
                {kycError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep('plan')}
                className="rounded-lg border border-border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
              >
                Back to Plans
              </button>
              <button
                type="submit"
                disabled={submitBusy || docVerifyStatus === 'optimizing'}
                className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {submitBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {submitBusy
                    ? docVerifyStatus === 'verifying'
                      ? `Finishing AI Verification (${docElapsedSec.toFixed(1)}s)...`
                      : 'Saving Verified Registration...'
                    : docVerifyStatus === 'verified' && verifiedForDocType === docType
                    ? 'Continue & Open Dashboard'
                    : 'Submit & Verify Authenticity'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
