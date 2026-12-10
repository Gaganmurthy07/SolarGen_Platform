import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  getSubOptionMeta,
  isValidCustomerOptionSelection,
  normalizeEmail,
  type GovernmentDocType,
  type InvestorHousingStatus,
  type OnboardingStageState,
  type RegistrationStatus,
  type RegistrationSubOption,
  type RoleRegistrationRecord,
  type UserRole,
} from '../data/authRoles';
import type { ConsumptionModeId } from '../data/solarEconomics';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionChecked = false;

export async function testConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export { onAuthStateChanged };

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await syncUserProfileDocument(result.user);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfileDocument(user: User): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const rawName = (user.displayName || '').trim();
  const safeName = (rawName || user.email.split('@')[0] || 'SolarGen User').slice(0, 120);
  const safeEmail = normalizeEmail(user.email).slice(0, 254);

  let exists = false;
  try {
    const existingSnap = await getDoc(userRef);
    exists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!exists) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        email: safeEmail,
        displayName: safeName,
        authProvider: 'google',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    try {
      await updateDoc(userRef, {
        displayName: safeName,
        authProvider: 'google',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }
}

function mapRegistrationDoc(id: string, data: Record<string, unknown>): RoleRegistrationRecord {
  const role = (data.role as UserRole) ?? 'investor';
  const defaultSub: RegistrationSubOption =
    role === 'renter'
      ? 'rooftop_rental'
      : role === 'buyer'
      ? 'private_buyer'
      : role === 'vendor'
      ? 'vendor_partner'
      : role === 'admin'
      ? 'admin_ops'
      : 'greenfield_investment';

  return {
    id,
    uid: String(data.uid ?? ''),
    email: String(data.email ?? ''),
    role,
    housingStatus: (data.housingStatus as InvestorHousingStatus) ?? 'not_applicable',
    subOption: (data.subOption as RegistrationSubOption) ?? defaultSub,
    status: (data.status as RegistrationStatus) ?? 'pending_review',
    planTitle: String(data.planTitle ?? ''),
    capacityKw: Number(data.capacityKw ?? 0),
    payoutSummary: String(data.payoutSummary ?? ''),
    onboardingStage: data.onboardingStage as OnboardingStageState | undefined,
    workStageIndex: typeof data.workStageIndex === 'number' ? data.workStageIndex : undefined,
    applianceSummary: typeof data.applianceSummary === 'string' ? data.applianceSummary : undefined,
    estimatedMonthlyKwh:
      typeof data.estimatedMonthlyKwh === 'number' ? data.estimatedMonthlyKwh : undefined,
    recommendedPlanMode: data.recommendedPlanMode as ConsumptionModeId | undefined,
    kycFullName: typeof data.kycFullName === 'string' ? data.kycFullName : undefined,
    kycPhoneLast4: typeof data.kycPhoneLast4 === 'string' ? data.kycPhoneLast4 : undefined,
    kycAadhaarLast4: typeof data.kycAadhaarLast4 === 'string' ? data.kycAadhaarLast4 : undefined,
    kycAddress: typeof data.kycAddress === 'string' ? data.kycAddress : undefined,
    kycDocType: data.kycDocType as GovernmentDocType | undefined,
    kycDocSha256: typeof data.kycDocSha256 === 'string' ? data.kycDocSha256 : undefined,
    kycVerified: typeof data.kycVerified === 'boolean' ? data.kycVerified : undefined,
  };
}

export async function fetchUserRegistrationsFromFirestore(
  uid: string,
  email: string
): Promise<RoleRegistrationRecord[]> {
  const cleanEmail = normalizeEmail(email);
  const path = 'registrations';
  try {
    const byUidQuery = query(collection(db, path), where('uid', '==', uid), limit(50));
    const byEmailQuery = query(collection(db, path), where('email', '==', cleanEmail), limit(50));

    const [uidSnap, emailSnap] = await Promise.all([
      getDocs(byUidQuery),
      getDocs(byEmailQuery),
    ]);

    const merged = new Map<string, RoleRegistrationRecord>();
    uidSnap.forEach((docSnap) => {
      merged.set(docSnap.id, mapRegistrationDoc(docSnap.id, docSnap.data()));
    });
    emailSnap.forEach((docSnap) => {
      merged.set(docSnap.id, mapRegistrationDoc(docSnap.id, docSnap.data()));
    });
    return Array.from(merged.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncGoogleRegistrationsWithServer(
  fbUser: User,
  firestoreRegs: RoleRegistrationRecord[]
): Promise<RoleRegistrationRecord[]> {
  try {
    const idToken = await fbUser.getIdToken();
    const res = await fetch('/api/registrations/sync-google', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ registrations: firestoreRegs }),
    });
    if (!res.ok) return firestoreRegs;
    const data = await res.json();
    return Array.isArray(data.registrations)
      ? (data.registrations as RoleRegistrationRecord[])
      : firestoreRegs;
  } catch {
    return firestoreRegs;
  }
}

export async function createCustomerRegistrationInFirestore(input: {
  role: 'investor' | 'renter' | 'buyer' | 'vendor';
  housingStatus: InvestorHousingStatus;
  subOption: RegistrationSubOption;
  capacityKw?: number;
  planTitle?: string;
  payoutSummary?: string;
}): Promise<RoleRegistrationRecord> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('Verified Google sign-in required.');
  }

  if (!isValidCustomerOptionSelection(input)) {
    throw new Error('Selected role and account option combination is invalid.');
  }

  const meta = getSubOptionMeta(input.subOption);
  const cleanEmail = normalizeEmail(currentUser.email).slice(0, 254);
  const docId = `${currentUser.uid}_${input.role}`.slice(0, 128);
  const docPath = `registrations/${docId}`;
  const kw = Number.isFinite(input.capacityKw)
    ? Math.max(0, Math.min(100000, Number(input.capacityKw)))
    : meta.defaultKw;
  const rawPlanTitle = (input.planTitle || meta.label).trim().slice(0, 120);
  const planTitle = rawPlanTitle.length >= 2 ? rawPlanTitle : `${input.role} plan`;
  const rawPayoutSummary = (input.payoutSummary || meta.defaultPayoutSummary).trim().slice(0, 160);
  const payoutSummary =
    rawPayoutSummary.length >= 2 ? rawPayoutSummary : 'Standard SolarGen payout';

  const regRef = doc(db, 'registrations', docId);
  let exists = false;
  try {
    const existingSnap = await getDoc(regRef);
    exists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const payload = {
    housingStatus: input.housingStatus,
    subOption: input.subOption,
    status: 'active' as const,
    planTitle,
    capacityKw: kw,
    payoutSummary,
  };

  if (!exists) {
    try {
      await setDoc(regRef, {
        uid: currentUser.uid,
        email: cleanEmail,
        role: input.role,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    try {
      await updateDoc(regRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  const saved: RoleRegistrationRecord = {
    id: docId,
    uid: currentUser.uid,
    email: cleanEmail,
    role: input.role,
    ...payload,
  };
  void syncGoogleRegistrationsWithServer(currentUser, [saved]);
  return saved;
}

export async function createVerifiedInvestorRegistrationInFirestore(input: {
  housingStatus: Exclude<InvestorHousingStatus, 'not_applicable'>;
  subOption: 'greenfield_investment' | 'rooftop_own_house' | 'rooftop_rented_house';
  planTitle: string;
  capacityKw: number;
  payoutSummary: string;
  recommendedPlanMode: ConsumptionModeId;
  applianceSummary: string;
  estimatedMonthlyKwh: number;
  kycFullName: string;
  kycPhoneLast4: string;
  kycAadhaarLast4: string;
  kycAddress: string;
  kycDocType: GovernmentDocType;
  kycDocSha256: string;
}): Promise<RoleRegistrationRecord> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('Verified Google sign-in required.');
  }

  if (
    !isValidCustomerOptionSelection({
      role: 'investor',
      housingStatus: input.housingStatus,
      subOption: input.subOption,
    })
  ) {
    throw new Error('Invalid investor property/pathway selection.');
  }

  const safeFullName = input.kycFullName.trim().slice(0, 120);
  const safeAddress = input.kycAddress.trim().slice(0, 240);
  const safePhoneLast4 = input.kycPhoneLast4.replace(/\D/g, '').slice(-4);
  const safeAadhaarLast4 = input.kycAadhaarLast4.replace(/\D/g, '').slice(-4);
  const safeSha256 = input.kycDocSha256.trim().toLowerCase().slice(0, 64);

  if (safeFullName.length < 2) {
    throw new Error('Applicant legal name must be at least 2 characters.');
  }
  if (safeAddress.length < 5) {
    throw new Error('Residential or installation address must be at least 5 characters.');
  }
  if (!/^[0-9]{4}$/.test(safePhoneLast4)) {
    throw new Error('Verified mobile last-4 digits are missing.');
  }
  if (!/^[0-9]{4}$/.test(safeAadhaarLast4)) {
    throw new Error('Verified Aadhaar last-4 digits are missing.');
  }
  if (!/^[a-f0-9]{64}$/.test(safeSha256)) {
    throw new Error('Verified document SHA-256 digest is invalid.');
  }

  const cleanEmail = normalizeEmail(currentUser.email).slice(0, 254);
  const docId = `${currentUser.uid}_investor`.slice(0, 128);
  const docPath = `registrations/${docId}`;

  const rawPlanTitle = input.planTitle.trim().slice(0, 120);
  const rawPayoutSummary = input.payoutSummary.trim().slice(0, 160);
  const rawApplianceSummary = input.applianceSummary.trim().slice(0, 200);

  const sanitized = {
    uid: currentUser.uid,
    email: cleanEmail,
    role: 'investor' as const,
    housingStatus: input.housingStatus,
    subOption: input.subOption,
    status: 'active' as const,
    planTitle: rawPlanTitle.length >= 2 ? rawPlanTitle : 'SolarGen Investor Plan',
    capacityKw: Math.max(1, Math.min(100000, Number(input.capacityKw) || 2)),
    payoutSummary:
      rawPayoutSummary.length >= 2 ? rawPayoutSummary : 'Monthly net-credit payout',
    onboardingStage: 'stage_tracking' as const,
    workStageIndex: 1,
    applianceSummary:
      rawApplianceSummary.length >= 2 ? rawApplianceSummary : 'Standard household solar load',
    estimatedMonthlyKwh: Math.max(0, Math.min(1000000, Math.round(input.estimatedMonthlyKwh || 0))),
    recommendedPlanMode: input.recommendedPlanMode,
    kycFullName: safeFullName,
    kycPhoneLast4: safePhoneLast4,
    kycAadhaarLast4: safeAadhaarLast4,
    kycAddress: safeAddress,
    kycDocType: input.kycDocType,
    kycDocSha256: safeSha256,
    kycVerified: true,
  };

  const regRef = doc(db, 'registrations', docId);
  let exists = false;
  try {
    const existingSnap = await getDoc(regRef);
    exists = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!exists) {
    try {
      await setDoc(regRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    const { uid: _u, email: _e, role: _r, ...updatable } = sanitized;
    try {
      await updateDoc(regRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  const saved: RoleRegistrationRecord = {
    id: docId,
    ...sanitized,
  };
  void syncGoogleRegistrationsWithServer(currentUser, [saved]);
  return saved;
}

export async function updateRegistrationStageInFirestore(params: {
  registrationId: string;
  workStageIndex: number;
  onboardingStage: OnboardingStageState;
}): Promise<void> {
  const docPath = `registrations/${params.registrationId}`;
  const clampedStage = Math.max(1, Math.min(5, Math.round(params.workStageIndex)));
  try {
    await updateDoc(doc(db, 'registrations', params.registrationId), {
      workStageIndex: clampedStage,
      onboardingStage: params.onboardingStage,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function adminFetchAllRegistrationsFromFirestore(): Promise<RoleRegistrationRecord[]> {
  const path = 'registrations';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((docSnap) => mapRegistrationDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveRegistrationToFirestore(input: {
  email: string;
  role: UserRole;
  housingStatus?: InvestorHousingStatus;
  subOption?: RegistrationSubOption;
  status: RegistrationStatus;
  planTitle: string;
  capacityKw: number;
  payoutSummary: string;
  uid?: string;
}): Promise<RoleRegistrationRecord> {
  const cleanEmail = normalizeEmail(input.email).slice(0, 254);
  const sanitizedKey = cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const docId = `${sanitizedKey}_${input.role}`.slice(0, 128);
  const docUid = (input.uid && /^[a-zA-Z0-9_-]+$/.test(input.uid) ? input.uid : sanitizedKey).slice(0, 128);
  const docPath = `registrations/${docId}`;
  const ref = doc(db, 'registrations', docId);

  const housingStatus: InvestorHousingStatus =
    input.housingStatus ?? (input.role === 'investor' ? 'own_house' : 'not_applicable');
  const subOption: RegistrationSubOption =
    input.subOption ??
    (input.role === 'investor'
      ? 'greenfield_investment'
      : input.role === 'renter'
      ? 'rooftop_rental'
      : input.role === 'buyer'
      ? 'private_buyer'
      : input.role === 'vendor'
      ? 'vendor_partner'
      : 'admin_ops');

  const rawPlanTitle = input.planTitle.trim().slice(0, 120);
  const safePlanTitle = rawPlanTitle.length >= 2 ? rawPlanTitle : `${input.role} enrollment`;
  const rawPayoutSummary = input.payoutSummary.trim().slice(0, 160);
  const safePayoutSummary =
    rawPayoutSummary.length >= 2 ? rawPayoutSummary : 'Standard SolarGen payout';
  const safeKw = Number.isFinite(input.capacityKw) ? Math.max(0, Math.min(100000, input.capacityKw)) : 0;

  let exists = false;
  try {
    const existing = await getDoc(ref);
    exists = existing.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!exists) {
    try {
      await setDoc(ref, {
        uid: docUid,
        email: cleanEmail,
        role: input.role,
        housingStatus,
        subOption,
        status: input.status,
        planTitle: safePlanTitle,
        capacityKw: safeKw,
        payoutSummary: safePayoutSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    try {
      await updateDoc(ref, {
        role: input.role,
        housingStatus,
        subOption,
        status: input.status,
        planTitle: safePlanTitle,
        capacityKw: safeKw,
        payoutSummary: safePayoutSummary,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  return {
    id: docId,
    uid: docUid,
    email: cleanEmail,
    role: input.role,
    housingStatus,
    subOption,
    status: input.status,
    planTitle: safePlanTitle,
    capacityKw: safeKw,
    payoutSummary: safePayoutSummary,
  };
}

export async function adminDeleteRegistrationFromFirestore(registrationId: string): Promise<void> {
  const docPath = `registrations/${registrationId}`;
  try {
    await deleteDoc(doc(db, 'registrations', registrationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
