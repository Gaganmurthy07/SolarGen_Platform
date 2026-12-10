import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Leaf,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  INVESTOR_WORK_STAGES,
  type OnboardingStageState,
  type RoleRegistrationRecord,
} from '../data/authRoles';
import {
  CUSTOMER_SMART_PROTECTION,
  calculateTicketMetrics,
  formatIndianLakhs,
  formatInrCompact,
} from '../data/solarEconomics';
import { updateRegistrationStageInFirestore } from '../lib/firebase';
import { getOtpAuthHeaders } from '../lib/otpSession';
import type { AuthenticatedSessionUser } from './AuthAndDashboards';

type TimeframeOption = '2s' | '1h' | '1d' | '1m' | '1y';

function buildWaveformSeries(capacityKw: number, timeframe: TimeframeOption, tick: number): number[] {
  const baseScale = Math.max(0.85, capacityKw * 0.54);
  if (timeframe === '2s') {
    return Array.from({ length: 18 }, (_, i) => {
      const phase = (tick + i) * 0.42;
      const wave =
        Math.sin(phase) * 0.12 +
        Math.cos(phase * 1.7) * 0.06 +
        Math.sin((tick + i) * 0.9) * 0.04;
      return Number(Math.max(0.25, baseScale * (0.88 + wave)).toFixed(3));
    });
  }
  if (timeframe === '1h') {
    return [0.76, 0.81, 0.85, 0.88, 0.91, 0.94, 0.96, 0.93, 0.9, 0.88, 0.92, 0.95].map((m) =>
      Number((baseScale * m).toFixed(2))
    );
  }
  if (timeframe === '1d') {
    return [0.05, 0.12, 0.35, 0.62, 0.84, 0.96, 1.0, 0.95, 0.78, 0.49, 0.21, 0.06].map((m) =>
      Number((capacityKw * 0.88 * m).toFixed(2))
    );
  }
  if (timeframe === '1m') {
    return [0.78, 0.82, 0.85, 0.8, 0.87, 0.91, 0.89, 0.93, 0.95, 0.9, 0.92, 0.94].map((m) =>
      Number(((capacityKw * 125) / 12 * m).toFixed(1))
    );
  }
  return [0.74, 0.79, 0.88, 0.92, 0.95, 0.84, 0.78, 0.83, 0.89, 0.91, 0.87, 0.9].map((m) =>
    Number((capacityKw * 125 * m).toFixed(0))
  );
}

function buildSvgAreaPaths(values: number[], width = 560, height = 148, pad = 12) {
  const minVal = Math.min(...values) * 0.78;
  const maxVal = Math.max(...values, minVal + 0.2) * 1.12;
  const range = Math.max(0.1, maxVal - minVal);
  const stepX = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;

  const coords = values.map((v, idx) => {
    const x = pad + idx * stepX;
    const norm = (v - minVal) / range;
    const y = height - pad - norm * (height - pad * 2);
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - pad} L ${coords[0].x.toFixed(1)} ${height - pad} Z`;

  return { linePath, areaPath, peak: Math.max(...values) };
}

function getRollingSevenDays(): string[] {
  const fmt = new Intl.DateTimeFormat('en-US', { day: 'numeric', weekday: 'short' });
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    const parts = fmt.formatToParts(d);
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const wk = parts.find((p) => p.type === 'weekday')?.value ?? '';
    return `${day} ${wk}`;
  });
}

export function InvestorLiveDashboard({
  user,
  registration,
  onRegistrationUpdated,
}: {
  user: AuthenticatedSessionUser;
  registration: RoleRegistrationRecord;
  onRegistrationUpdated: (updated: RoleRegistrationRecord) => void;
}) {
  const kwValue = Math.max(2, registration.capacityKw || 5);
  const ticket = calculateTicketMetrics(kwValue);

  // Stage Tracking state (defaults to 'completed' for legacy seeded accounts without onboardingStage)
  const isTrackingPhase = registration.onboardingStage === 'stage_tracking';
  const currentWorkStage = Math.max(1, Math.min(5, registration.workStageIndex ?? (isTrackingPhase ? 1 : 5)));
  const [stageBusy, setStageBusy] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  // Live telemetry state (updates every 2 seconds)
  const [timeframe, setTimeframe] = useState<TimeframeOption>('2s');
  const [tick, setTick] = useState(0);
  const [nodesDrawerOpen, setNodesDrawerOpen] = useState(false);
  const [enabledAgents, setEnabledAgents] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(CUSTOMER_SMART_PROTECTION.map((a) => [a.id, true]))
  );

  useEffect(() => {
    if (isTrackingPhase) return;
    const interval = window.setInterval(() => {
      setTick((prev) => prev + 1);
    }, 2000);
    return () => window.clearInterval(interval);
  }, [isTrackingPhase]);

  const activeAgentCount = Object.values(enabledAgents).filter(Boolean).length;
  const waveformValues = useMemo(
    () => buildWaveformSeries(kwValue, timeframe, tick),
    [kwValue, timeframe, tick]
  );
  const liveKwReading = waveformValues[waveformValues.length - 1] ?? Number((kwValue * 0.54).toFixed(3));
  const ringRatio = Math.min(0.96, Math.max(0.18, liveKwReading / Math.max(1, kwValue)));
  const ringCircumference = 2 * Math.PI * 46;
  const ringStrokeOffset = ringCircumference * (1 - ringRatio);

  const scopeSvg = useMemo(() => buildSvgAreaPaths(waveformValues, 560, 148, 12), [waveformValues]);

  // Derived monthly / cumulative KPI metrics grounded in 1,500 kWh/kW/yr & ₹6.50/kWh
  const monthlyTargetKwh = Math.round((kwValue * 1500) / 12);
  const activeEfficiencyFactor = 0.72 + (activeAgentCount / 6) * 0.24;
  const currentMonthKwh = Number((monthlyTargetKwh * 0.48 * activeEfficiencyFactor + (tick % 7) * 0.08).toFixed(1));
  const monthlyPct = Math.min(100, Math.round((currentMonthKwh / Math.max(1, monthlyTargetKwh)) * 100));
  const projectedMonthlyValueInr = Math.round(currentMonthKwh * 6.5 * 1.15);
  const targetMonthlyCapInr = Math.round(monthlyTargetKwh * 6.5);
  const co2AvoidedKg = Number((currentMonthKwh * 0.8).toFixed(2));
  const automationOffsetInr = Math.round(projectedMonthlyValueInr * 0.23 * (activeAgentCount / 6));

  const rollingDays = useMemo(() => getRollingSevenDays(), []);
  const trendSeries = useMemo(() => {
    const startVal = Math.round(projectedMonthlyValueInr * 0.78);
    return Array.from({ length: 7 }, (_, i) =>
      Math.round(startVal + ((projectedMonthlyValueInr - startVal) * i) / 6 + Math.sin(i * 1.1) * 28)
    );
  }, [projectedMonthlyValueInr]);

  const trendSvg = useMemo(() => {
    const width = 760;
    const height = 165;
    const padX = 24;
    const padTop = 18;
    const padBottom = 22;
    const maxY = Math.max(targetMonthlyCapInr * 1.15, ...trendSeries);
    const stepX = (width - padX * 2) / (trendSeries.length - 1);

    const coords = trendSeries.map((val, idx) => {
      const x = padX + idx * stepX;
      const y = height - padBottom - (val / maxY) * (height - padTop - padBottom);
      return { x, y };
    });

    const linePath = coords
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padBottom} L ${coords[0].x.toFixed(1)} ${height - padBottom} Z`;
    const targetY = height - padBottom - (targetMonthlyCapInr / maxY) * (height - padTop - padBottom);

    return { linePath, areaPath, targetY, maxY };
  }, [trendSeries, targetMonthlyCapInr]);

  const persistStageAdvance = async (nextStageIndex: number) => {
    const clamped = Math.max(1, Math.min(5, nextStageIndex));
    const nextOnboarding: OnboardingStageState = clamped >= 5 ? 'completed' : 'stage_tracking';
    setStageError(null);
    setStageBusy(true);
    try {
      if (user.authProvider === 'google') {
        await updateRegistrationStageInFirestore({
          registrationId: registration.id,
          workStageIndex: clamped,
          onboardingStage: nextOnboarding,
        });
        onRegistrationUpdated({
          ...registration,
          workStageIndex: clamped,
          onboardingStage: nextOnboarding,
        });
      } else {
        const res = await fetch(`/api/registrations/${encodeURIComponent(registration.id)}/stage`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...getOtpAuthHeaders(),
          },
          body: JSON.stringify({
            workStageIndex: clamped,
            onboardingStage: nextOnboarding,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.registration) {
          throw new Error(data.error || 'Could not update installation stage.');
        }
        onRegistrationUpdated(data.registration as RoleRegistrationRecord);
      }
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Unable to advance stage.');
    } finally {
      setStageBusy(false);
    }
  };

  if (isTrackingPhase) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-border-hairline bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-hairline pb-5">
            <div>
              <p className="font-mono text-xs font-semibold text-forest">
                Live Commissioning Progress · Stage {currentWorkStage} of 5
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-ink">
                Tracking Your Solar Activation
              </h1>
              <p className="mt-1.5 text-sm text-ink-muted">
                {registration.planTitle}
                {!/\bkW\b/i.test(registration.planTitle) ? ` (${registration.capacityKw} kW)` : ''} · Once all stages complete, your live Investor telemetry dashboard unlocks automatically.
              </p>
            </div>
            {registration.kycVerified && (
              <div className="rounded-xl border border-forest/30 bg-sage/40 px-3.5 py-2 text-xs">
                <p className="inline-flex items-center gap-1.5 font-semibold text-forest">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>KYC &amp; Document Authentic</span>
                </p>
                {registration.kycDocSha256 && (
                  <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                    Digest: {registration.kycDocSha256.slice(0, 12)}…
                  </p>
                )}
              </div>
            )}
          </div>

          {stageError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              {stageError}
            </div>
          )}

          <ol className="mt-6 space-y-3">
            {INVESTOR_WORK_STAGES.map((st) => {
              const completed = st.index < currentWorkStage;
              const active = st.index === currentWorkStage;
              return (
                <li
                  key={st.index}
                  className={`flex flex-col gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between transition-colors ${
                    completed
                      ? 'border-forest/40 bg-sage/30'
                      : active
                      ? 'border-forest bg-surface ring-1 ring-forest'
                      : 'border-border-hairline bg-canvas/70 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${
                        completed
                          ? 'bg-forest text-white'
                          : active
                          ? 'bg-ochre text-white'
                          : 'bg-sage text-ink-subtle'
                      }`}
                    >
                      {completed ? '✓' : `0${st.index}`}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">{st.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{st.detail}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pl-10 sm:pl-0 shrink-0">
                    <span className="font-mono text-[11px] text-ink-subtle">
                      {st.agentInvolved}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                        completed ? 'text-forest' : active ? 'text-ochre' : 'text-ink-subtle'
                      }`}
                    >
                      {completed ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Done</span>
                        </>
                      ) : active ? (
                        <>
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>In Progress</span>
                        </>
                      ) : (
                        <span>Queued</span>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-hairline pt-5">
            <p className="text-xs text-ink-muted">
              Verified Phone ···{registration.kycPhoneLast4 || '0000'} · Aadhaar XXXX-{registration.kycAadhaarLast4 || '0000'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {currentWorkStage < 5 && (
                <button
                  type="button"
                  disabled={stageBusy}
                  onClick={() => persistStageAdvance(currentWorkStage + 1)}
                  className="inline-flex items-center gap-2 rounded-lg border border-border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-sage cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {stageBusy ? 'Updating...' : `Advance to Stage 0${currentWorkStage + 1}`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                disabled={stageBusy}
                onClick={() => persistStageAdvance(5)}
                className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {stageBusy ? 'Activating...' : 'Complete Commissioning & Open Live Dashboard'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-forest">
              {registration.planTitle}
              {registration.housingStatus === 'own_house'
                ? ' · Having own house'
                : registration.housingStatus === 'no_own_house'
                ? ' · Not having own house'
                : ''}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink">
              Your Solar Share &amp; Live Generation Overview
            </h1>
          </div>
          {registration.kycVerified && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-sage/40 px-3 py-1.5 font-mono text-xs font-medium text-forest">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>KYC Authentic ·····{registration.kycAadhaarLast4}</span>
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border-hairline pt-5 sm:grid-cols-4 tabular-nums">
          <div>
            <p className="text-xs text-ink-subtle">Allocated Capacity</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">{kwValue} kW</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Share Value</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">
              {formatIndianLakhs(ticket.investmentLakhs)}
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Expected Yearly Output</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-forest">
              {ticket.annualUnitsKwh.toLocaleString('en-IN')} kWh
            </p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Est. Yearly Benefit</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ochre">
              {formatInrCompact(ticket.illustrativeAnnualBillSavingsInr)}
            </p>
          </div>
        </div>
      </div>

      {/* Live Electricity Telemetry Console (Reconstructed from Reference Screenshot) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold tracking-wider text-ink-subtle uppercase">
              Active Solar Feed
            </span>
            <span className="font-mono text-[11px] text-ink-subtle">ACS712 · Inverter</span>
          </div>

          <div className="my-5 flex items-center justify-center">
            <div className="relative h-40 w-40">
              <svg viewBox="0 0 116 116" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="58"
                  cy="58"
                  r="46"
                  fill="none"
                  stroke="#E8EDE6"
                  strokeWidth="9"
                />
                <circle
                  cx="58"
                  cy="58"
                  r="46"
                  fill="none"
                  stroke="#1F5B4E"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringStrokeOffset}
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span
                  data-testid="live-kw-readout"
                  className="font-mono text-2xl font-semibold text-ink tabular-nums"
                >
                  {liveKwReading.toFixed(3)}
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] tracking-wide text-ink-subtle uppercase">
                  <Zap className="h-3 w-3 text-forest" aria-hidden="true" />
                  kW Live Output
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border-hairline bg-canvas px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <span className="h-2 w-2 rounded-full bg-forest shrink-0" aria-hidden="true" />
                <span className="truncate">{activeAgentCount} / 6 agents active</span>
              </p>
              <p className="truncate font-mono text-[11px] text-ink-subtle">
                INV-{kwValue}K · BESS-01 · SYNC
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNodesDrawerOpen(true)}
              className="rounded-lg border border-border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-sage cursor-pointer shrink-0"
            >
              Manage →
            </button>
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col justify-between rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-xs">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Activity className="h-4 w-4 text-forest" aria-hidden="true" />
                <span>Real-time Telemetry Oscilloscope</span>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Solar generation &amp; dispatch stream updating every 2s from smart inverter gateways
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Telemetry timeframe"
              className="flex flex-wrap items-center gap-1 rounded-lg border border-border-hairline bg-canvas p-1"
            >
              {(
                [
                  { id: '2s', label: 'Per 2 Sec' },
                  { id: '1h', label: 'Per Hour' },
                  { id: '1d', label: 'Per Day' },
                  { id: '1m', label: 'Per Month' },
                  { id: '1y', label: 'Per Year' },
                ] as const
              ).map((t) => {
                const active = timeframe === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTimeframe(t.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-ink text-white'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-border-hairline bg-canvas p-3">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold text-forest uppercase tracking-wide">
                <span className="h-1.5 w-1.5 rounded-full bg-forest animate-pulse" aria-hidden="true" />
                Live Streaming
              </span>
              <span className="text-ink-subtle tabular-nums">
                Peak: {scopeSvg.peak.toFixed(2)} {timeframe === '1m' || timeframe === '1y' ? 'kWh' : 'kW'}
              </span>
            </div>

            <svg
              viewBox="0 0 560 148"
              className="mt-2 h-36 w-full overflow-visible"
              role="img"
              aria-label="Real-time solar telemetry waveform"
            >
              <defs>
                <linearGradient id="sg-scope-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1F5B4E" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#1F5B4E" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path d={scopeSvg.areaPath} fill="url(#sg-scope-grad)" />
              <path
                d={scopeSvg.linePath}
                fill="none"
                stroke="#1F5B4E"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>

            <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-ink-subtle">
              <span>{timeframe === '2s' ? '36s ago' : 'Start of period'}</span>
              <span>· Real-time Feeding</span>
              <span>Now</span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              Tariff Zone: Standard Solar Non-Peak Window
            </span>
            <span className="font-mono font-semibold text-ink tabular-nums">
              ₹6.50 per Unit (kWh)
            </span>
          </div>
        </div>
      </div>

      {/* 4 Tabular KPI Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <TrendingUp className="h-4 w-4 text-ochre" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold text-ochre uppercase">
              AI Projection
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">Projected Monthly Value</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink">
            {formatInrCompact(projectedMonthlyValueInr)}
          </p>
          <p className="mt-2 font-mono text-xs text-ink-muted">
            Target Window: On Schedule
          </p>
        </div>

        <div className="rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <Zap className="h-4 w-4 text-forest" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold text-forest uppercase">
              Total Units
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">Solar Generated MTD</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink">
            {currentMonthKwh} <span className="text-sm font-normal text-ink-muted">kWh</span>
          </p>
          <p className="mt-2 font-mono text-xs text-ink-muted">
            Goal: {monthlyTargetKwh} kWh · {monthlyPct}%
          </p>
        </div>

        <div className="rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <Leaf className="h-4 w-4 text-forest" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold text-forest uppercase">
              CO₂ Avoided
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">Clean Carbon Offset</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink">
            {co2AvoidedKg} <span className="text-sm font-normal text-ink-muted">kg</span>
          </p>
          <p className="mt-2 font-mono text-xs text-ink-muted">Grid Factor: 0.80 kg/kWh</p>
        </div>

        <div className="rounded-2xl border border-border-hairline bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <Cpu className="h-4 w-4 text-ink" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold text-ink-subtle uppercase">
              Saved Units
            </span>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">Target Offset Gained</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-forest">
            {formatInrCompact(automationOffsetInr)}
          </p>
          <p className="mt-2 font-mono text-xs text-ink-muted">
            Agent Dispatch Gain: +{activeAgentCount * 3}%
          </p>
        </div>
      </div>

      {/* 7-Day Trajectory SVG Area Chart */}
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              7-Day Generation Value vs. Monthly Target Trend
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Rolling cumulative solar benefit compared against your monthly target threshold
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-forest">
              <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              Projected: {formatInrCompact(projectedMonthlyValueInr)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-ochre">
              <span className="h-2 w-2 rounded-full bg-ochre" aria-hidden="true" />
              Monthly Goal: {formatInrCompact(targetMonthlyCapInr)}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-border-hairline bg-canvas p-4">
          <svg
            viewBox="0 0 760 165"
            className="h-44 w-full overflow-visible"
            role="img"
            aria-label="7-day solar value vs monthly target trajectory"
          >
            <defs>
              <linearGradient id="sg-trend-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1F5B4E" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1F5B4E" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            <line
              x1="24"
              y1={trendSvg.targetY}
              x2="736"
              y2={trendSvg.targetY}
              stroke="#A66D1E"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <path d={trendSvg.areaPath} fill="url(#sg-trend-grad)" />
            <path
              d={trendSvg.linePath}
              fill="none"
              stroke="#1F5B4E"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </svg>

          <div className="mt-2 grid grid-cols-7 text-center font-mono text-[11px] text-ink-subtle tabular-nums">
            {rollingDays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Manage Active Smart-Grid Agents Drawer Modal */}
      {nodesDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-agents-title"
        >
          <div
            onClick={() => setNodesDrawerOpen(false)}
            className="fixed inset-0 bg-ink/45 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border-hairline bg-surface p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-border-hairline pb-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest">
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  6-Agent Smart-Grid Framework
                </p>
                <h3 id="manage-agents-title" className="mt-1 font-display text-xl font-semibold text-ink">
                  Manage Active Smart-Grid Nodes
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close smart-grid nodes"
                onClick={() => setNodesDrawerOpen(false)}
                className="rounded-lg border border-border-hairline p-1.5 text-ink-muted hover:bg-sage cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 divide-y divide-border-hairline">
              {CUSTOMER_SMART_PROTECTION.map((agent) => {
                const enabled = Boolean(enabledAgents[agent.id]);
                return (
                  <div key={agent.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">{agent.name}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{agent.customerBenefit}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() =>
                        setEnabledAgents((prev) => ({ ...prev, [agent.id]: !enabled }))
                      }
                      className={`rounded-lg px-3 py-1 font-mono text-xs font-medium cursor-pointer shrink-0 ${
                        enabled
                          ? 'bg-forest text-white'
                          : 'border border-border-hairline bg-canvas text-ink-muted'
                      }`}
                    >
                      {enabled ? 'Active' : 'Paused'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end border-t border-border-hairline pt-4">
              <button
                type="button"
                onClick={() => setNodesDrawerOpen(false)}
                className="rounded-lg bg-forest px-4 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
