import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  LogOut,
  Mail,
  Sun,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  LOGIN_ROLES,
  getBuyerOptions,
  getRenterOptions,
  getRoleDefinition,
  getVendorOptions,
  isValidEmail,
  isValidOtpCode,
  normalizeEmail,
  type AccountSubOptionMeta,
  type InvestorHousingStatus,
  type RegistrationSubOption,
  type RoleRegistrationRecord,
  type UserRole,
} from '../data/authRoles';
import {
  adminFetchAllRegistrationsFromFirestore,
  createCustomerRegistrationInFirestore,
  signInWithGooglePopup,
} from '../lib/firebase';
import { getOtpAuthHeaders, setOtpSessionToken } from '../lib/otpSession';
import { InvestorLiveDashboard } from './InvestorLiveDashboard';
import { InvestorOnboardingWizard } from './InvestorOnboardingWizard';
import { AdminDashboard } from './dashboards/AdminDashboard';
import { BuyerDashboard } from './dashboards/BuyerDashboard';
import { RenterDashboard } from './dashboards/RenterDashboard';
import { VendorDashboard } from './dashboards/VendorDashboard';

export interface AuthenticatedSessionUser {
  uid: string;
  email: string;
  displayName: string;
  authProvider: 'google' | 'email_otp';
}

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SolarGen boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas px-6 py-16 text-ink">
          <div className="mx-auto max-w-lg rounded-2xl border border-border-hairline bg-surface p-8">
            <h1 className="font-display text-2xl font-semibold text-ink">Something went wrong</h1>
            <p className="mt-2 text-sm text-ink-muted">
              We encountered a data or network error. Please refresh or sign back in.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer"
            >
              Reload SolarGen
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function LoginView({
  selectedRole,
  onSelectRole,
  onBackHome,
  onGoogleAuthenticated,
  onOtpAuthenticated,
}: {
  selectedRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  onBackHome: () => void;
  onGoogleAuthenticated: () => Promise<void>;
  onOtpAuthenticated: (user: AuthenticatedSessionUser, regs: RoleRegistrationRecord[]) => void;
}) {
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [deliveryMode, setDeliveryMode] = useState<'email' | 'preview' | null>(null);
  const [previewOtpHint, setPreviewOtpHint] = useState<string | null>(null);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyOtp, setBusyOtp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeRole = getRoleDefinition(selectedRole);

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setBusyGoogle(true);
    try {
      await signInWithGooglePopup();
      await onGoogleAuthenticated();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setErrorMessage('Google sign-in popup was closed before completing login.');
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : 'Unable to sign in with Google right now.'
        );
      }
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const trimmed = normalizeEmail(email);
    if (!isValidEmail(trimmed)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setBusyOtp(true);
    try {
      const response = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, role: selectedRole }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || 'Could not send verification code.');
        return;
      }
      setOtpSentTo(trimmed);
      setDeliveryMode(data.delivery === 'email' ? 'email' : 'preview');
      setPreviewOtpHint(typeof data.previewCode === 'string' ? data.previewCode : null);
      setOtpCode('');
    } catch {
      setErrorMessage('Network error while sending OTP. Please try again.');
    } finally {
      setBusyOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!otpSentTo || !isValidOtpCode(otpCode)) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    setBusyOtp(true);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpSentTo, otp: otpCode.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error || 'Invalid verification code.');
        return;
      }
      if (typeof data.sessionToken === 'string') {
        setOtpSessionToken(data.sessionToken);
      }
      onOtpAuthenticated(data.user, data.registrations || []);
    } catch {
      setErrorMessage('Network error while verifying OTP. Please try again.');
    } finally {
      setBusyOtp(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border-hairline bg-canvas/95">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-3.5 sm:gap-8 sm:px-6">
          <span className="font-display text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
            SolarGen
          </span>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[920px] px-6 py-10 md:py-14">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl border border-border-hairline bg-surface p-6 md:p-10"
        >
          <div className="border-b border-border-hairline pb-6">
            <p className="text-xs font-semibold tracking-wide text-forest">Account Sign-In</p>
            <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink">
              Sign in to SolarGen
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              Select your role and verify with Google or Email OTP. Previously registered accounts open their dashboard directly.
            </p>
          </div>

          <div className="mt-6">
            <p className="text-xs font-semibold tracking-wide text-ink-subtle">
              1. Select Account Role
            </p>
            <div
              role="radiogroup"
              aria-label="Login role options"
              className="mt-3 flex flex-wrap gap-2"
            >
              {LOGIN_ROLES.map((role) => {
                const active = role.id === selectedRole;
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      onSelectRole(role.id);
                      setErrorMessage(null);
                    }}
                    className={`rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                      active
                        ? 'bg-forest text-white'
                        : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                    }`}
                  >
                    {role.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs text-ink-muted">
              Selected: <span className="font-semibold text-ink">{activeRole.label}</span> · {activeRole.tagline}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMessage}
            </div>
          )}

          <div className="mt-7 grid grid-cols-1 gap-8 border-t border-border-hairline pt-7 md:grid-cols-12">
            <div className="md:col-span-5">
              <p className="text-xs font-semibold tracking-wide text-ink-subtle">
                Option A · Google Account
              </p>
              <button
                type="button"
                disabled={busyGoogle || busyOtp}
                onClick={handleGoogleSignIn}
                className="mt-3 flex w-full items-center justify-center gap-2.5 rounded-lg border border-border-hairline bg-canvas px-4 py-2.5 text-sm font-semibold text-ink hover:border-forest transition-colors cursor-pointer disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{busyGoogle ? 'Signing in...' : 'Continue with Google'}</span>
              </button>
              <p className="mt-2 text-xs text-ink-subtle">
                Uses your verified Google email to check your {activeRole.label} registration.
              </p>
            </div>

            <div className="md:col-span-7 md:border-l md:border-border-hairline md:pl-8">
              <p className="text-xs font-semibold tracking-wide text-ink-subtle">
                Option B · Email with OTP Verification
              </p>

              {!otpSentTo ? (
                <form onSubmit={handleSendOtp} className="mt-3 space-y-3">
                  <div>
                    <label htmlFor="otp-email" className="block text-xs font-medium text-ink-muted">
                      Email address
                    </label>
                    <input
                      id="otp-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-forest focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyOtp || busyGoogle}
                    className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    <span>{busyOtp ? 'Sending code...' : 'Send OTP'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-3 space-y-3">
                  <div className="rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-xs text-ink-muted">
                    {deliveryMode === 'email' ? (
                      <span>
                        A 6-digit verification code was sent to <strong className="text-ink">{otpSentTo}</strong>.
                      </span>
                    ) : (
                      <span>
                        Verification code generated for <strong className="text-ink">{otpSentTo}</strong>.
                        {previewOtpHint && (
                          <span className="ml-1.5 font-mono font-semibold text-forest tabular-nums">
                            Code: {previewOtpHint}
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <div>
                    <label htmlFor="otp-code" className="block text-xs font-medium text-ink-muted">
                      6-digit verification code
                    </label>
                    <input
                      id="otp-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 font-mono text-base tracking-widest text-ink tabular-nums focus:border-forest focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={busyOtp}
                      className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>{busyOtp ? 'Verifying...' : 'Verify & Login'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSentTo(null);
                        setOtpCode('');
                        setPreviewOtpHint(null);
                        setErrorMessage(null);
                      }}
                      className="text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Change email
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}

export function UnregisteredRoleView({
  user,
  selectedRole,
  otherRegisteredRoles,
  onRegistrationComplete,
  onOpenRoleDashboard,
  onTryAnotherRole,
  onSignOut,
  onBackHome,
}: {
  user: AuthenticatedSessionUser;
  selectedRole: UserRole;
  otherRegisteredRoles: RoleRegistrationRecord[];
  onRegistrationComplete: (record: RoleRegistrationRecord) => void;
  onOpenRoleDashboard: (role: UserRole) => void;
  onTryAnotherRole: () => void;
  onSignOut: () => void;
  onBackHome: () => void;
}) {
  const roleInfo = getRoleDefinition(selectedRole);
  const [housingStatus, setHousingStatus] = useState<'own_house' | 'no_own_house'>('own_house');
  const [subOption, setSubOption] = useState<RegistrationSubOption>(() =>
    selectedRole === 'renter'
      ? 'rooftop_rental'
      : selectedRole === 'buyer'
      ? 'government_buyer'
      : selectedRole === 'vendor'
      ? 'vendor_partner'
      : 'greenfield_investment'
  );
  const [selectedKw, setSelectedKw] = useState<number>(5);
  const [vendorCompany, setVendorCompany] = useState('');
  const [vendorCity, setVendorCity] = useState('Bengaluru');
  const [vendorScope, setVendorScope] = useState(
    'Rooftop EPC & Smart Metering'
  );
  const [vendorCapacityTier, setVendorCapacityTier] = useState<number>(50);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setErrorMsg(null);
    if (selectedRole === 'investor') {
      setHousingStatus('own_house');
      setSubOption('greenfield_investment');
      setSelectedKw(5);
    } else if (selectedRole === 'renter') {
      setSubOption('rooftop_rental');
      setSelectedKw(5);
    } else if (selectedRole === 'buyer') {
      setSubOption('government_buyer');
      setSelectedKw(25);
    } else if (selectedRole === 'vendor') {
      setSubOption('vendor_partner');
      setSelectedKw(50);
      setVendorCapacityTier(50);
    }
  }, [selectedRole]);

  const renterOptions = getRenterOptions();
  const buyerOptions = getBuyerOptions();
  const vendorOptions = getVendorOptions();

  const handleCreateCustomerAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      selectedRole !== 'investor' &&
      selectedRole !== 'renter' &&
      selectedRole !== 'buyer' &&
      selectedRole !== 'vendor'
    ) {
      return;
    }

    setErrorMsg(null);

    if (selectedRole === 'vendor' && vendorCompany.trim().length < 2) {
      setErrorMsg('Please enter your vendor organization or contractor name (min 2 characters).');
      return;
    }

    setSubmitting(true);

    const effectiveHousing: InvestorHousingStatus =
      selectedRole === 'investor' ? housingStatus : 'not_applicable';

    const vendorPlanTitle = `${vendorCompany.trim()} · ${vendorScope} (${vendorCity.trim() || 'Pan-India'})`.slice(
      0,
      120
    );
    const effectiveKw = selectedRole === 'vendor' ? vendorCapacityTier : selectedKw;
    const effectivePlanTitle = selectedRole === 'vendor' ? vendorPlanTitle : undefined;
    const effectivePayoutSummary =
      selectedRole === 'vendor'
        ? 'Escrow milestone payout on sensor & grid commissioning'
        : undefined;

    try {
      let saved: RoleRegistrationRecord;
      if (user.authProvider === 'google') {
        saved = await createCustomerRegistrationInFirestore({
          role: selectedRole,
          housingStatus: effectiveHousing,
          subOption,
          capacityKw: effectiveKw,
          planTitle: effectivePlanTitle,
          payoutSummary: effectivePayoutSummary,
        });
      } else {
        const res = await fetch('/api/registrations/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getOtpAuthHeaders(),
          },
          body: JSON.stringify({
            role: selectedRole,
            housingStatus: effectiveHousing,
            subOption,
            capacityKw: effectiveKw,
            planTitle: effectivePlanTitle,
            payoutSummary: effectivePayoutSummary,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not save account registration.');
        }
        saved = data.registration;
      }

      onRegistrationComplete(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPreferenceRowList = (
    items: AccountSubOptionMeta[],
    groupLabel: string,
    headingLabel: string
  ) => (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl font-semibold tracking-tight text-ink">
          {headingLabel}
        </h2>
        <span className="text-xs text-ink-subtle font-mono tabular-nums">
          {items.length} options
        </span>
      </div>
      <div
        role="radiogroup"
        aria-label={groupLabel}
        className="mt-3 divide-y divide-border-hairline border-t border-b border-border-hairline"
      >
        {items.map((item) => {
          const active = subOption === item.id;
          const imgFailed = Boolean(brokenImages[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                setSubOption(item.id);
                if (item.id === 'rooftop_rental') setSelectedKw(5);
                else if (item.id === 'greenfield_rental') setSelectedKw(25);
                else if (selectedRole === 'buyer') setSelectedKw(25);
              }}
              className={`group flex w-full items-center gap-4 px-2 py-4 sm:gap-5 sm:px-3 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                active ? 'bg-sage/45' : 'hover:bg-canvas/80'
              }`}
            >
              <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl bg-sage">
                {!imgFailed ? (
                  <img
                    src={item.imagePath}
                    alt={item.label}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImages((prev) => ({ ...prev, [item.id]: true }))}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sage to-canvas text-forest">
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
                {active ? (
                  <CheckCircle2 className="h-5 w-5 text-forest" aria-hidden="true" />
                ) : (
                  <ChevronRight
                    className="h-5 w-5 text-ink-subtle transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-forest"
                    aria-hidden="true"
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const isCustomerSelfOnboarding =
    selectedRole === 'investor' ||
    selectedRole === 'renter' ||
    selectedRole === 'buyer' ||
    selectedRole === 'vendor';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border-hairline bg-canvas/95">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-3.5 sm:gap-8 sm:px-6">
          <span className="font-display text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
            SolarGen
          </span>
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={onBackHome}
              className="text-xs sm:text-sm font-medium text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap shrink-0"
            >
              Back to Home
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-hairline bg-surface px-3 py-2 sm:px-3.5 text-xs sm:text-sm font-medium text-ink hover:bg-sage cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[820px] px-4 py-8 sm:px-6 md:py-12">
        <div className="rounded-2xl border border-border-hairline bg-surface p-5 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-forest">
            <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Verified · {user.email}</span>
          </div>

          {otherRegisteredRoles.length > 0 && (
            <div className="mt-4 rounded-xl border border-forest/30 bg-sage/35 p-4">
              <p className="text-xs font-semibold text-forest">
                Already registered? Open your active dashboard directly
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {otherRegisteredRoles.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => onOpenRoleDashboard(reg.role)}
                    className="inline-flex items-center gap-2 rounded-lg bg-forest px-3.5 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer"
                  >
                    <span>Open {getRoleDefinition(reg.role).dashboardTitle}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedRole === 'investor' ? (
            <InvestorOnboardingWizard
              user={user}
              onComplete={onRegistrationComplete}
              onTryAnotherRole={onTryAnotherRole}
            />
          ) : isCustomerSelfOnboarding ? (
            <form onSubmit={handleCreateCustomerAccount} className="mt-3">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
                Create your {roleInfo.label} account
              </h1>
              <p className="mt-1.5 text-sm text-ink-muted">
                {selectedRole === 'vendor'
                  ? 'Register your solar installation & field operations credentials to open your Vendor Dashboard.'
                  : `Select your visual plan preference below to open your ${roleInfo.dashboardTitle}.`}
              </p>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  {errorMsg}
                </div>
              )}

              {selectedRole === 'renter' && (
                <div className="mt-6 space-y-5 border-t border-border-hairline pt-6">
                  {renderPreferenceRowList(
                    renterOptions,
                    'Renter account options',
                    'Select your preference'
                  )}
                  <div>
                    <p className="text-xs font-semibold text-ink-muted">
                      Estimated Site Solar Capacity
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {(subOption === 'greenfield_rental' ? [25, 50, 100] : [3, 5, 10]).map((kw) => {
                        const active = selectedKw === kw;
                        return (
                          <button
                            key={kw}
                            type="button"
                            onClick={() => setSelectedKw(kw)}
                            className={`rounded-lg px-4 py-2 font-mono text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                              active
                                ? 'bg-forest text-white'
                                : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                            }`}
                          >
                            {kw} kW ({kw * 100} sq ft)
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {selectedRole === 'buyer' && (
                <div className="mt-6 space-y-5 border-t border-border-hairline pt-6">
                  {renderPreferenceRowList(
                    buyerOptions,
                    'Buyer account options',
                    'Select your preference'
                  )}
                  <div>
                    <p className="text-xs font-semibold text-ink-muted">
                      Target Clean-Power Allocation
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {[15, 25, 50, 100].map((kw) => {
                        const active = selectedKw === kw;
                        return (
                          <button
                            key={kw}
                            type="button"
                            onClick={() => setSelectedKw(kw)}
                            className={`rounded-lg px-4 py-2 font-mono text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                              active
                                ? 'bg-forest text-white'
                                : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                            }`}
                          >
                            {kw} kW Supply
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {selectedRole === 'vendor' && (
                <div className="mt-6 space-y-5 border-t border-border-hairline pt-6">
                  {renderPreferenceRowList(
                    vendorOptions,
                    'Vendor partnership tier',
                    'Field Operations Track'
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="vendor-company" className="block text-xs font-medium text-ink-muted">
                        Organization / EPC Partner Name
                      </label>
                      <input
                        id="vendor-company"
                        type="text"
                        required
                        value={vendorCompany}
                        onChange={(e) => setVendorCompany(e.target.value)}
                        placeholder="e.g., SunGrid EPC Services"
                        className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-forest focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="vendor-city" className="block text-xs font-medium text-ink-muted">
                        Primary Operating City / Zone
                      </label>
                      <input
                        id="vendor-city"
                        type="text"
                        required
                        value={vendorCity}
                        onChange={(e) => setVendorCity(e.target.value)}
                        placeholder="e.g., Bengaluru"
                        className="mt-1.5 w-full rounded-lg border border-border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-forest focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-ink-muted">
                      Field Commissioning Specialization
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {[
                        'Rooftop EPC & Smart Metering',
                        'Commercial & EV Corridor Installations',
                        'Utility Greenfield & AMC',
                      ].map((scope) => {
                        const active = vendorScope === scope;
                        return (
                          <button
                            key={scope}
                            type="button"
                            onClick={() => setVendorScope(scope)}
                            className={`rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                              active
                                ? 'bg-forest text-white'
                                : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                            }`}
                          >
                            {scope}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-ink-muted">
                      Monthly Commissioning Capacity
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {[50, 150, 500].map((kw) => {
                        const active = vendorCapacityTier === kw;
                        return (
                          <button
                            key={kw}
                            type="button"
                            onClick={() => setVendorCapacityTier(kw)}
                            className={`rounded-lg px-4 py-2 font-mono text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                              active
                                ? 'bg-forest text-white'
                                : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                            }`}
                          >
                            Up to {kw} kW / mo
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-border-hairline pt-5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-forest px-5 py-2.5 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Creating account...'
                      : `Create ${roleInfo.label} Account`}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onTryAnotherRole}
                  className="rounded-lg border border-border-hairline bg-canvas px-4 py-2.5 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
                >
                  Switch role
                </button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="mt-3 font-display text-3xl font-semibold text-ink">
                Admin access requires operator authorization
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                Your email <strong className="text-ink">{user.email}</strong> is verified, but Admin Dashboard access is restricted to authorized SolarGen operators (<span className="font-mono text-xs">{BOOTSTRAPPED_ADMIN_EMAIL}</span> or enrolled active admins).
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-border-hairline pt-5">
                <button
                  type="button"
                  onClick={onTryAnotherRole}
                  className="rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer"
                >
                  Choose another login role
                </button>
                <button
                  type="button"
                  onClick={onBackHome}
                  className="rounded-lg border border-border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
                >
                  Return to Homepage
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export function RoleDashboardView({
  user,
  activeRole,
  registration,
  allUserRegistrations,
  onRegistrationUpdated,
  onSwitchRole,
  onSignOut,
  onBackHome,
}: {
  user: AuthenticatedSessionUser;
  activeRole: UserRole;
  registration: RoleRegistrationRecord;
  allUserRegistrations: RoleRegistrationRecord[];
  onRegistrationUpdated: (updated: RoleRegistrationRecord) => void;
  onSwitchRole: (role: UserRole) => void;
  onSignOut: () => void;
  onBackHome: () => void;
}) {
  const roleInfo = getRoleDefinition(activeRole);
  const [adminRecords, setAdminRecords] = useState<RoleRegistrationRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const isAdminAccount =
    activeRole === 'admin' &&
    (normalizeEmail(user.email) === BOOTSTRAPPED_ADMIN_EMAIL ||
      (registration.role === 'admin' && registration.status === 'active'));

  const registeredRoleSet = new Set(allUserRegistrations.map((r) => r.role));
  const addableRoles = (['investor', 'renter', 'buyer', 'vendor'] as UserRole[]).filter(
    (role) => !registeredRoleSet.has(role)
  );
  if (
    normalizeEmail(user.email) === BOOTSTRAPPED_ADMIN_EMAIL &&
    !registeredRoleSet.has('admin') &&
    activeRole !== 'admin'
  ) {
    addableRoles.push('admin');
  }

  useEffect(() => {
    if (!isAdminAccount) return;
    let active = true;
    const loadAdminData = async () => {
      setAdminLoading(true);
      setAdminError(null);
      try {
        if (user.authProvider === 'google') {
          const fsItems = await adminFetchAllRegistrationsFromFirestore();
          if (active) setAdminRecords(fsItems);
        } else {
          const res = await fetch('/api/registrations', {
            headers: {
              ...getOtpAuthHeaders(),
            },
          });
          const data = await res.json();
          if (active && res.ok) {
            setAdminRecords(data.registrations || []);
          } else if (active) {
            setAdminError(data.error || 'Unable to load registrations.');
          }
        }
      } catch (err) {
        if (active) {
          setAdminError(err instanceof Error ? err.message : 'Unable to load registrations.');
        }
      } finally {
        if (active) setAdminLoading(false);
      }
    };
    loadAdminData();
    return () => {
      active = false;
    };
  }, [isAdminAccount, user.authProvider]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border-hairline bg-surface">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-3.5 sm:gap-6 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-sm sm:gap-3">
            <span className="font-display text-xl font-semibold text-ink shrink-0">SolarGen</span>
            <span aria-hidden="true" className="text-ink-subtle shrink-0">
              /
            </span>
            <span className="truncate font-medium text-forest">{roleInfo.dashboardTitle}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onBackHome}
              className="rounded-lg border border-border-hairline bg-canvas px-2.5 py-2 sm:px-3.5 text-xs font-medium text-ink hover:bg-sage cursor-pointer whitespace-nowrap shrink-0"
            >
              Homepage
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-2.5 py-2 sm:px-3.5 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-6 lg:flex-row">
          <aside className="w-full lg:w-[250px] shrink-0 space-y-5">
            <div className="rounded-2xl border border-border-hairline bg-surface p-5">
              <p className="text-xs font-semibold text-ink-subtle">Signed-in Account</p>
              <p className="mt-1 truncate text-sm font-semibold text-ink">{user.displayName}</p>
              <p className="mt-0.5 truncate text-xs text-ink-muted">{user.email}</p>
              <p className="mt-2 font-mono text-xs text-forest">
                {roleInfo.label} · {registration.status === 'active' ? 'Active' : 'Pending Review'}
              </p>
            </div>

            <div className="rounded-2xl border border-border-hairline bg-surface p-4 space-y-4">
              {allUserRegistrations.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-ink-subtle">Your Dashboards</p>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {allUserRegistrations.map((reg) => {
                      const active = reg.role === activeRole;
                      return (
                        <button
                          key={reg.id}
                          type="button"
                          onClick={() => onSwitchRole(reg.role)}
                          className={`rounded-lg px-3 py-2 text-left text-xs font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-forest text-white'
                              : 'text-ink-muted hover:bg-sage hover:text-ink'
                          }`}
                        >
                          {getRoleDefinition(reg.role).dashboardTitle}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {addableRoles.length > 0 && (
                <div className={allUserRegistrations.length > 0 ? 'border-t border-border-hairline pt-3.5' : ''}>
                  <p className="text-xs font-semibold text-ink-subtle">Switch or Add Portal</p>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {addableRoles.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => onSwitchRole(role)}
                        className="flex items-center justify-between rounded-lg border border-border-hairline bg-canvas px-3 py-2 text-left text-xs font-medium text-ink hover:border-forest/60 hover:bg-sage/40 cursor-pointer transition-colors"
                      >
                        <span>{getRoleDefinition(role).dashboardTitle}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-forest shrink-0" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>

          <div className="min-w-0 flex-1 space-y-6">
            {activeRole === 'investor' && (
              <InvestorLiveDashboard
                key={registration.id}
                user={user}
                registration={registration}
                onRegistrationUpdated={onRegistrationUpdated}
              />
            )}

            {activeRole === 'renter' && (
              <RenterDashboard key={registration.id} registration={registration} />
            )}

            {activeRole === 'buyer' && (
              <BuyerDashboard key={registration.id} registration={registration} />
            )}

            {activeRole === 'vendor' && (
              <VendorDashboard key={registration.id} registration={registration} />
            )}

            {activeRole === 'admin' && (
              isAdminAccount ? (
                <>
                  {adminError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
                    >
                      {adminError}
                    </div>
                  )}
                  <AdminDashboard
                    key={registration.id}
                    authProvider={user.authProvider}
                    adminRecords={adminRecords}
                    adminLoading={adminLoading}
                    onRecordsChange={setAdminRecords}
                  />
                </>
              ) : (
                <div className="rounded-2xl border border-border-hairline bg-surface p-6">
                  <h1 className="font-display text-2xl font-semibold text-ink">
                    Authorized Operations Access Required
                  </h1>
                  <p className="mt-2 text-sm text-ink-muted">
                    This workspace is restricted to approved SolarGen admin accounts.
                  </p>
                </div>
              )
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
