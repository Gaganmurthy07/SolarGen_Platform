import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Home,
  LogIn,
  Menu,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  PATHWAYS,
  type PathwayDefinition,
  type PathwayId,
} from './data/solarEconomics';
import {
  mapPathwayToRole,
  normalizeEmail,
  resolveRegistrationForRole,
  type RoleRegistrationRecord,
  type UserRole,
} from './data/authRoles';
import {
  auth,
  fetchUserRegistrationsFromFirestore,
  onAuthStateChanged,
  signOutFirebase,
  syncGoogleRegistrationsWithServer,
  syncUserProfileDocument,
  testConnection,
} from './lib/firebase';
import { clearOtpSessionToken, getOtpAuthHeaders } from './lib/otpSession';
import {
  AppErrorBoundary,
  LoginView,
  RoleDashboardView,
  UnregisteredRoleView,
  type AuthenticatedSessionUser,
} from './components/AuthAndDashboards';
import {
  CalculatorSection,
  TrustAndFaqSection,
} from './components/PlatformSections';

type AppView = 'home' | 'login' | 'unregistered' | 'dashboard';

const NAV_LINKS = [
  { label: 'Explore', href: '#models' },
  { label: 'Estimate', href: '#calculator' },
  { label: 'How it Works', href: '#how-it-works' },
  { label: 'FAQ', href: '#faq' },
];

function PathwayIcon({ id }: { id: PathwayId }) {
  if (id === 'invest') return <Sun className="h-4 w-4 text-forest shrink-0" aria-hidden="true" />;
  if (id === 'rent') return <Home className="h-4 w-4 text-forest shrink-0" aria-hidden="true" />;
  return <Zap className="h-4 w-4 text-forest shrink-0" aria-hidden="true" />;
}

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [previewPath, setPreviewPath] = useState<PathwayId>('invest');
  const [loginRole, setLoginRole] = useState<UserRole>('investor');
  const [modalPathway, setModalPathway] = useState<PathwayDefinition | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  const [sessionUser, setSessionUser] = useState<AuthenticatedSessionUser | null>(null);
  const [registrations, setRegistrations] = useState<RoleRegistrationRecord[]>([]);
  const [roleExplicitlySelected, setRoleExplicitlySelected] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    testConnection();

    let cancelled = false;
    const initOtpSession = async () => {
      try {
        const res = await fetch('/api/auth/session', {
          headers: {
            ...getOtpAuthHeaders(),
          },
        });
        const data = await res.json();
        if (!cancelled && data.authenticated && data.user && !auth.currentUser) {
          setSessionUser(data.user);
          setRegistrations(data.registrations || []);
        } else if (!cancelled && !data.authenticated) {
          clearOtpSessionToken();
        }
      } catch {
        // Ignore transient session fetch errors during startup
      }
    };
    initOtpSession();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (cancelled) return;
      if (fbUser && fbUser.email && fbUser.emailVerified) {
        const mappedUser: AuthenticatedSessionUser = {
          uid: fbUser.uid,
          email: fbUser.email.toLowerCase(),
          displayName: fbUser.displayName || fbUser.email.split('@')[0] || 'SolarGen User',
          authProvider: 'google',
        };
        setSessionUser(mappedUser);
        try {
          await syncUserProfileDocument(fbUser);
          const regs = await fetchUserRegistrationsFromFirestore(fbUser.uid, fbUser.email);
          const syncedRegs = await syncGoogleRegistrationsWithServer(fbUser, regs);
          if (!cancelled) {
            setRegistrations((prev) => {
              const merged = new Map<string, RoleRegistrationRecord>();
              for (const r of prev) merged.set(r.id, r);
              for (const r of syncedRegs) merged.set(r.id, r);
              return Array.from(merged.values());
            });
          }
        } catch {
          // Keep any active session registrations intact if Firestore read fails transiently
        }
      }
      if (!cancelled) setAuthReady(true);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const routeAfterAuth = useCallback(
    (
      user: AuthenticatedSessionUser,
      regs: RoleRegistrationRecord[],
      targetRole: UserRole,
      explicitRole: boolean
    ) => {
      const matched = resolveRegistrationForRole({
        email: user.email,
        role: targetRole,
        registrations: regs,
      });
      if (matched) {
        setLoginRole(targetRole);
        setView('dashboard');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (!explicitRole) {
        const cleanUserEmail = normalizeEmail(user.email);
        const fallback = (['investor', 'renter', 'buyer', 'vendor', 'admin'] as UserRole[])
          .map((r) =>
            regs.find(
              (reg) =>
                reg.role === r &&
                normalizeEmail(reg.email) === cleanUserEmail &&
                reg.status !== 'suspended'
            )
          )
          .find((r): r is RoleRegistrationRecord => Boolean(r));

        if (fallback) {
          setLoginRole(fallback.role);
          setView('dashboard');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
      }

      setLoginRole(targetRole);
      setView('unregistered');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleCategoryClick = (pathwayId: PathwayId) => {
    const mappedRole = mapPathwayToRole(pathwayId);
    setPreviewPath(pathwayId);
    setLoginRole(mappedRole);
    setRoleExplicitlySelected(true);

    if (sessionUser) {
      routeAfterAuth(sessionUser, registrations, mappedRole, true);
      return;
    }

    setView('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLoginClick = () => {
    setMobileMenuOpen(false);
    if (sessionUser) {
      routeAfterAuth(sessionUser, registrations, loginRole, roleExplicitlySelected);
      return;
    }
    setRoleExplicitlySelected(false);
    setView('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoogleAuthenticated = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) return;
    const mappedUser: AuthenticatedSessionUser = {
      uid: fbUser.uid,
      email: fbUser.email.toLowerCase(),
      displayName: fbUser.displayName || fbUser.email.split('@')[0] || 'SolarGen User',
      authProvider: 'google',
    };
    const regs = await fetchUserRegistrationsFromFirestore(fbUser.uid, fbUser.email);
    const syncedRegs = await syncGoogleRegistrationsWithServer(fbUser, regs);
    setSessionUser(mappedUser);
    setRegistrations(syncedRegs);
    routeAfterAuth(mappedUser, syncedRegs, loginRole, roleExplicitlySelected);
  };

  const handleOtpAuthenticated = (
    user: AuthenticatedSessionUser,
    regs: RoleRegistrationRecord[]
  ) => {
    setSessionUser(user);
    setRegistrations(regs);
    routeAfterAuth(user, regs, loginRole, roleExplicitlySelected);
  };

  const handleSignOut = async () => {
    try {
      await signOutFirebase();
    } catch {
      // Ignore if not signed into Firebase
    }
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network issues
    }
    clearOtpSessionToken();
    setSessionUser(null);
    setRegistrations([]);
    setLoginRole('investor');
    setRoleExplicitlySelected(false);
    setView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activePreviewPathway = PATHWAYS.find((p) => p.id === previewPath) ?? PATHWAYS[0];

  const activeMatchedRegistration = sessionUser
    ? resolveRegistrationForRole({
        email: sessionUser.email,
        role: loginRole,
        registrations,
      })
    : null;

  const otherRegisteredRoles = sessionUser
    ? (['investor', 'renter', 'buyer', 'vendor', 'admin'] as UserRole[])
        .map((role) =>
          resolveRegistrationForRole({ email: sessionUser.email, role, registrations })
        )
        .filter((r): r is RoleRegistrationRecord => Boolean(r))
    : [];

  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        {view === 'login' && (
          <LoginView
            selectedRole={loginRole}
            onSelectRole={(role) => {
              setLoginRole(role);
              setRoleExplicitlySelected(true);
            }}
            onBackHome={() => setView('home')}
            onGoogleAuthenticated={handleGoogleAuthenticated}
            onOtpAuthenticated={handleOtpAuthenticated}
          />
        )}

        {view === 'unregistered' && sessionUser && (
          <UnregisteredRoleView
            user={sessionUser}
            selectedRole={loginRole}
            otherRegisteredRoles={otherRegisteredRoles}
            onRegistrationComplete={(record) => {
              const normalizedRec: RoleRegistrationRecord = {
                ...record,
                email: record.email || sessionUser.email,
              };
              setRegistrations((prev) => {
                const filtered = prev.filter((item) => item.id !== normalizedRec.id);
                return [normalizedRec, ...filtered];
              });
              setLoginRole(normalizedRec.role);
              setRoleExplicitlySelected(true);
              setView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenRoleDashboard={(role) => {
              setLoginRole(role);
              setRoleExplicitlySelected(true);
              setView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onTryAnotherRole={() => setView('login')}
            onSignOut={handleSignOut}
            onBackHome={() => setView('home')}
          />
        )}

        {view === 'dashboard' && sessionUser && activeMatchedRegistration && (
          <RoleDashboardView
            user={sessionUser}
            activeRole={loginRole}
            registration={activeMatchedRegistration}
            allUserRegistrations={otherRegisteredRoles}
            onRegistrationUpdated={(updated) => {
              setRegistrations((prev) => {
                const filtered = prev.filter((item) => item.id !== updated.id);
                return [updated, ...filtered];
              });
              if (sessionUser.authProvider === 'google' && auth.currentUser) {
                void syncGoogleRegistrationsWithServer(auth.currentUser, [updated]);
              }
            }}
            onSwitchRole={(role) => {
              setLoginRole(role);
              setRoleExplicitlySelected(true);
            }}
            onSignOut={handleSignOut}
            onBackHome={() => setView('home')}
          />
        )}

        {view === 'dashboard' && sessionUser && !activeMatchedRegistration && (
          <UnregisteredRoleView
            user={sessionUser}
            selectedRole={loginRole}
            otherRegisteredRoles={otherRegisteredRoles}
            onRegistrationComplete={(record) => {
              const normalizedRec: RoleRegistrationRecord = {
                ...record,
                email: record.email || sessionUser.email,
              };
              setRegistrations((prev) => {
                const filtered = prev.filter((item) => item.id !== normalizedRec.id);
                return [normalizedRec, ...filtered];
              });
              setLoginRole(normalizedRec.role);
              setRoleExplicitlySelected(true);
              setView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenRoleDashboard={(role) => {
              setLoginRole(role);
              setRoleExplicitlySelected(true);
              setView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onTryAnotherRole={() => setView('login')}
            onSignOut={handleSignOut}
            onBackHome={() => setView('home')}
          />
        )}

        {view === 'dashboard' && !sessionUser && (
          <LoginView
            selectedRole={loginRole}
            onSelectRole={(role) => {
              setLoginRole(role);
              setRoleExplicitlySelected(true);
            }}
            onBackHome={() => setView('home')}
            onGoogleAuthenticated={handleGoogleAuthenticated}
            onOtpAuthenticated={handleOtpAuthenticated}
          />
        )}

        {view === 'home' && (
          <div id="top" className="min-h-screen bg-canvas text-ink selection:bg-sage selection:text-forest">
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-forest focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
            >
              Skip to content
            </a>

            <header className="sticky top-0 z-40 border-b border-border-hairline bg-canvas/95 backdrop-blur-md">
              <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-3.5">
                <a
                  href="#top"
                  className="flex items-center gap-2.5 text-ink whitespace-nowrap shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
                  aria-label="SolarGen home"
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 28 28"
                    fill="none"
                    aria-hidden="true"
                    className="text-forest shrink-0"
                  >
                    <circle cx="14" cy="11" r="4.5" stroke="currentColor" strokeWidth="1.8" />
                    <path
                      d="M14 2.5V4.5M20.2 5.2L18.8 6.6M22.5 11H20.5M5.5 11H7.5M7.8 5.2L9.2 6.6"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M5 19.5L8.5 16H19.5L23 19.5L21 24H7L5 19.5Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M11.5 16L10.5 24M16.5 16L17.5 24M6.8 20H21.2"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-display text-xl font-semibold tracking-tight">SolarGen</span>
                </a>

                <nav
                  aria-label="Main navigation"
                  className="hidden md:flex items-center gap-7 text-sm font-medium text-ink-muted"
                >
                  {NAV_LINKS.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      className="whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-ink py-1"
                    >
                      {item.label}
                    </a>
                  ))}
                </nav>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={!authReady && Boolean(auth.currentUser)}
                    onClick={handleOpenLoginClick}
                    className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-forest-hover whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>{sessionUser ? 'Account' : 'Login'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen((prev) => !prev)}
                    aria-expanded={mobileMenuOpen}
                    aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                    className="inline-flex md:hidden items-center justify-center rounded-lg border border-border-hairline bg-surface p-2 text-ink hover:bg-sage cursor-pointer"
                  >
                    {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <AnimatePresence>
                {mobileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="border-t border-border-hairline bg-canvas px-6 py-4 md:hidden"
                  >
                    <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
                      {NAV_LINKS.map((item) => (
                        <a
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className="py-1.5 text-sm font-medium text-ink-muted hover:text-ink"
                        >
                          {item.label}
                        </a>
                      ))}
                    </nav>
                  </motion.div>
                )}
              </AnimatePresence>
            </header>

            <main id="main-content">
              <section id="models" className="pt-10 pb-14 md:pt-14 md:pb-16">
                <div className="mx-auto max-w-[1200px] px-6">
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    className="mx-auto max-w-2xl text-center"
                  >
                    <p className="text-xs font-semibold tracking-wide text-forest">
                      A practical way into solar
                    </p>
                    <h1 className="mt-2.5 font-display text-[clamp(2.75rem,5.2vw,4.25rem)] font-semibold leading-[1.05] tracking-tight text-ink">
                      SolarGen
                    </h1>
                    <p className="mt-3 text-base md:text-lg text-ink-muted">
                      Invest in solar shares, earn rent from your rooftop, or power your business with clean energy.
                    </p>
                  </motion.div>

                  <div
                    role="group"
                    aria-label="Choose a SolarGen pathway"
                    className="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3"
                  >
                    {PATHWAYS.map((pathway, idx) => {
                      const isPreviewed = pathway.id === previewPath;
                      const hasImgError = Boolean(imageErrors[pathway.id]);
                      return (
                        <motion.button
                          key={pathway.id}
                          type="button"
                          onClick={() => handleCategoryClick(pathway.id)}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.35, delay: 0.06 * idx, ease: [0.16, 1, 0.3, 1] }}
                          className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                            isPreviewed
                              ? 'border-forest bg-surface shadow-sm ring-1 ring-forest'
                              : 'border-border-hairline bg-surface hover:border-forest/60'
                          }`}
                        >
                          <div className="relative aspect-16/9 w-full overflow-hidden bg-sage">
                            {!hasImgError ? (
                              <img
                                src={pathway.imagePath}
                                alt={pathway.imageAlt}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setImageErrors((prev) => ({ ...prev, [pathway.id]: true }))
                                }
                                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-sage text-forest">
                                <PathwayIcon id={pathway.id} />
                              </div>
                            )}
                            <span className="absolute top-3 right-3 rounded-md bg-ink/85 px-2.5 py-1 font-mono text-xs font-medium text-white tabular-nums">
                              {pathway.index}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-5">
                            <div>
                              <div className="flex items-center gap-2">
                                <PathwayIcon id={pathway.id} />
                                <h2 className="font-display text-2xl font-semibold text-ink">
                                  {pathway.title}
                                </h2>
                              </div>
                              <p className="mt-1 text-xs font-medium text-ochre">{pathway.subtitle}</p>
                              <p className="mt-2 text-sm text-ink-muted">{pathway.description}</p>
                            </div>

                            <div className="mt-4 flex items-center justify-between border-t border-border-hairline pt-3.5 text-sm font-medium">
                              <span className="text-forest font-semibold">
                                Open {pathway.title} portal
                              </span>
                              <ArrowRight className="h-4 w-4 text-forest" aria-hidden="true" />
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activePreviewPathway.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="mt-7 rounded-2xl border border-border-hairline bg-surface p-6"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-hairline pb-4">
                        <div>
                          <span className="text-xs font-medium text-ink-subtle">
                            {activePreviewPathway.index} · {activePreviewPathway.subtitle}
                          </span>
                          <h3 className="mt-0.5 font-display text-xl font-semibold text-ink">
                            What You Get with {activePreviewPathway.title}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div
                            role="tablist"
                            aria-label="Preview pathway details"
                            className="flex items-center gap-1 rounded-lg bg-canvas p-1 border border-border-hairline"
                          >
                            {PATHWAYS.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                role="tab"
                                aria-selected={p.id === previewPath}
                                onClick={() => setPreviewPath(p.id)}
                                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                  p.id === previewPath
                                    ? 'bg-ink text-white'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {p.title}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => setModalPathway(activePreviewPathway)}
                            className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest-hover whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{activePreviewPathway.ctaLabel}</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <div className="lg:col-span-6 space-y-2.5">
                          {activePreviewPathway.options.map((opt) => (
                            <div
                              key={opt.name}
                              className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border-hairline pb-2 last:border-b-0 last:pb-0"
                            >
                              <span className="text-sm font-semibold text-ink">{opt.name}</span>
                              <span className="font-mono text-xs text-forest tabular-nums">
                                {opt.highlight}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="lg:col-span-6 lg:border-l lg:border-border-hairline lg:pl-6">
                          <p className="text-xs font-semibold text-ink-subtle">What you will need</p>
                          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {activePreviewPathway.whatYouNeed.map((req) => (
                              <div key={req} className="flex items-center gap-2 text-xs text-ink-muted">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-forest" aria-hidden="true" />
                                <span>{req}</span>
                              </div>
                            ))}
                          </div>
                          <p className="mt-3 border-t border-border-hairline pt-2.5 text-xs text-ink-subtle">
                            {activePreviewPathway.dashboardNote}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </section>

              <CalculatorSection />
              <TrustAndFaqSection onSelectPathAndScroll={handleCategoryClick} />
            </main>

            <AnimatePresence>
              {modalPathway && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="journey-modal-title"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setModalPathway(null)}
                    className="fixed inset-0 bg-ink/50 backdrop-blur-xs"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="relative z-10 w-full max-w-lg rounded-2xl border border-border-hairline bg-surface p-6 shadow-xl"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-mono text-xs font-semibold text-forest">
                          {modalPathway.index} · {modalPathway.subtitle}
                        </p>
                        <h3 id="journey-modal-title" className="mt-1 font-display text-2xl font-semibold text-ink">
                          Your {modalPathway.title} Journey
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setModalPathway(null)}
                        aria-label="Close pathway steps"
                        className="rounded-lg border border-border-hairline p-1.5 text-ink-muted hover:bg-sage cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <ol className="mt-5 space-y-3 border-t border-border-hairline pt-4">
                      {modalPathway.journeySteps.map((step, i) => (
                        <li key={step} className="flex items-center gap-3 text-sm text-ink">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage font-mono text-xs font-semibold text-forest tabular-nums">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>

                    <div className="mt-6 flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setModalPathway(null)}
                        className="rounded-lg border border-border-hairline px-4 py-2 text-sm font-medium text-ink hover:bg-sage cursor-pointer"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = modalPathway.id;
                          setModalPathway(null);
                          handleCategoryClick(targetId);
                        }}
                        className="inline-flex items-center gap-2 rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest-hover cursor-pointer"
                      >
                        <span>Continue to Login</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </div>
        )}
      </MotionConfig>
    </AppErrorBoundary>
  );
}
