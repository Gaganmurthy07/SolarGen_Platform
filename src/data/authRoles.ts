import type { ConsumptionModeId, PathwayId } from './solarEconomics';

export type UserRole = 'investor' | 'renter' | 'buyer' | 'vendor' | 'admin';

export type RegistrationStatus = 'active' | 'pending_review' | 'suspended';

export type InvestorHousingStatus = 'own_house' | 'no_own_house' | 'not_applicable';

export type OnboardingStageState = 'stage_tracking' | 'completed';

export type GovernmentDocType =
  | 'aadhaar'
  | 'pan'
  | 'electricity_bill'
  | 'voter_id'
  | 'passport';

export type RegistrationSubOption =
  | 'greenfield_investment'
  | 'rooftop_own_house'
  | 'rooftop_rented_house'
  | 'rooftop_rental'
  | 'greenfield_rental'
  | 'government_buyer'
  | 'private_buyer'
  | 'vendor_partner'
  | 'admin_ops';

export interface AccountSubOptionMeta {
  id: RegistrationSubOption;
  label: string;
  highlightLine: string;
  description: string;
  imagePath: string;
  defaultKw: number;
  defaultPayoutSummary: string;
}

export interface RoleDefinition {
  id: UserRole;
  label: string;
  tagline: string;
  dashboardTitle: string;
}

export interface WorkStageDefinition {
  index: number;
  title: string;
  detail: string;
  agentInvolved: string;
}

export const INVESTOR_WORK_STAGES: WorkStageDefinition[] = [
  {
    index: 1,
    title: 'KYC & Document Authenticity Verified',
    detail: 'Phone OTP, Aadhaar OTP, and zero-retention document forensics passed.',
    agentInvolved: 'AveonRush Forensics Agent',
  },
  {
    index: 2,
    title: 'Sunlight & Site Feasibility Check',
    detail: 'Irradiance profile, shading geometry, and grid feeder headroom validated.',
    agentInvolved: 'Forecasting Agent',
  },
  {
    index: 3,
    title: 'Engineering Spec & Utility Approvals',
    detail: 'SPV share allocation / net-metering dossier approved for commissioning.',
    agentInvolved: 'Supervisory Constraint Agent',
  },
  {
    index: 4,
    title: 'Solar Allocation & Smart-Meter Installation',
    detail: 'Panels, inverter gateway, and ACS712 telemetry sensors commissioned.',
    agentInvolved: 'Battery & Dispatch Agents',
  },
  {
    index: 5,
    title: '6-Agent Smart-Grid Synchronized',
    detail: 'All 6 protective agents live — real-time electricity generation streaming active.',
    agentInvolved: 'Grid Stability & Economic Dispatch',
  },
];

export interface RoleRegistrationRecord {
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

export const BOOTSTRAPPED_ADMIN_EMAIL = 'solargen0007@gmail.com';

export const LOGIN_ROLES: RoleDefinition[] = [
  {
    id: 'investor',
    label: 'Investors',
    tagline: 'Own solar shares or rooftop solar',
    dashboardTitle: 'Investor Dashboard',
  },
  {
    id: 'renter',
    label: 'Renter',
    tagline: 'Earn monthly rent from roof or land',
    dashboardTitle: 'Renter Dashboard',
  },
  {
    id: 'buyer',
    label: 'Buyer',
    tagline: 'Clean power for EV hubs & businesses',
    dashboardTitle: 'Buyer Dashboard',
  },
  {
    id: 'vendor',
    label: 'Vendor',
    tagline: 'Site inspections & solar installations',
    dashboardTitle: 'Vendor Dashboard',
  },
  {
    id: 'admin',
    label: 'Admin',
    tagline: 'Platform operations & approvals',
    dashboardTitle: 'Admin Dashboard',
  },
];

export const INVESTOR_HOUSING_OPTIONS: {
  id: Exclude<InvestorHousingStatus, 'not_applicable'>;
  label: string;
  subtitle: string;
  imagePath: string;
}[] = [
  {
    id: 'own_house',
    label: 'Having own house',
    subtitle: 'Access Greenfield, Own Rooftop, or Rented Rooftop shares.',
    imagePath: '/src/assets/images/option_own_house_1795104162654.jpg',
  },
  {
    id: 'no_own_house',
    label: 'Not having own house',
    subtitle: 'Access Greenfield shares or Rented Rooftop shares.',
    imagePath: '/src/assets/images/option_no_own_house_1795104162050.jpg',
  },
];

const SUB_OPTIONS_CATALOG: Record<RegistrationSubOption, AccountSubOptionMeta> = {
  greenfield_investment: {
    id: 'greenfield_investment',
    label: 'Greenfield investment',
    highlightLine: 'Starts at ₹1.2 L (2 kW) · 12%–16% est. ROI',
    description: 'Fractional ownership in a utility-scale shared solar power plant.',
    imagePath: '/src/assets/images/solargen_greenfield_plant_1795094964482.jpg',
    defaultKw: 5,
    defaultPayoutSummary: 'Quarterly dividend payouts or power credits',
  },
  rooftop_own_house: {
    id: 'rooftop_own_house',
    label: 'Rooftop investment of own house',
    highlightLine: 'Starts at ₹1.2 L (2 kW) · Save ~₹40,000/yr',
    description: 'Install solar capacity directly on your own house rooftop.',
    imagePath: '/src/assets/images/solargen_rooftop_villa_1795094964779.jpg',
    defaultKw: 2,
    defaultPayoutSummary: 'Monthly electricity bill savings + surplus payout',
  },
  rooftop_rented_house: {
    id: 'rooftop_rented_house',
    label: 'Rooftop investment of rented house',
    highlightLine: 'Starts at ₹1.2 L (2 kW) · 10%–15% est. ROI',
    description: 'Own panels hosted on another owner’s verified rooftop.',
    imagePath: '/src/assets/images/option_rented_rooftop_1795104163188.jpg',
    defaultKw: 5,
    defaultPayoutSummary: 'Quarterly payouts after rent share',
  },
  rooftop_rental: {
    id: 'rooftop_rental',
    label: 'Rooftop rental',
    highlightLine: '₹0 upfront cost · Fixed monthly rooftop rent',
    description: 'Rent out your house, apartment, or building roof while we install and maintain.',
    imagePath: '/src/assets/images/option_rooftop_rental_1795104162656.jpg',
    defaultKw: 5,
    defaultPayoutSummary: 'Fixed monthly rental · Payments-Only',
  },
  greenfield_rental: {
    id: 'greenfield_rental',
    label: 'Greenfield rental',
    highlightLine: '₹0 setup cost · Long-term land lease payouts',
    description: 'Lease your open land parcel for utility solar generation with zero maintenance.',
    imagePath: '/src/assets/images/option_greenfield_rental_1795104162065.jpg',
    defaultKw: 50,
    defaultPayoutSummary: 'Fixed long-term land rental · Payments-Only',
  },
  government_buyer: {
    id: 'government_buyer',
    label: 'Government buyer',
    highlightLine: 'Scheduled utility PPA · Predictable clean tariff',
    description: 'Clean solar supply for public utilities, municipal buildings, or civic EV fleets.',
    imagePath: '/src/assets/images/option_govt_buyer_1795104162200.jpg',
    defaultKw: 25,
    defaultPayoutSummary: 'Scheduled government tariff supply agreement',
  },
  private_buyer: {
    id: 'private_buyer',
    label: 'Private buyer',
    highlightLine: 'From 10 kW+ · Lower commercial power cost',
    description: 'Predictable solar power for private offices, commercial campuses, or EV stations.',
    imagePath: '/src/assets/images/solargen_ev_commercial_1795094964204.jpg',
    defaultKw: 15,
    defaultPayoutSummary: 'Lower monthly commercial power tariff',
  },
  vendor_partner: {
    id: 'vendor_partner',
    label: 'Verified Vendor',
    highlightLine: 'Verified field operations',
    description: 'Site inspections and solar plant installations.',
    imagePath: '/src/assets/images/solargen_site_inspection_1795094964948.jpg',
    defaultKw: 0,
    defaultPayoutSummary: 'Milestone payout on installation verification',
  },
  admin_ops: {
    id: 'admin_ops',
    label: 'Platform Operations',
    highlightLine: 'Full directory access',
    description: 'SolarGen operations and approvals.',
    imagePath: '/src/assets/images/solargen_greenfield_plant_1795094964482.jpg',
    defaultKw: 0,
    defaultPayoutSummary: 'Full operations & registration management',
  },
};

export function getSubOptionMeta(subOption: RegistrationSubOption): AccountSubOptionMeta {
  return SUB_OPTIONS_CATALOG[subOption] ?? SUB_OPTIONS_CATALOG.greenfield_investment;
}

export function getInvestorOptionsForHousing(
  housingStatus: Exclude<InvestorHousingStatus, 'not_applicable'>
): AccountSubOptionMeta[] {
  if (housingStatus === 'own_house') {
    return [
      SUB_OPTIONS_CATALOG.greenfield_investment,
      SUB_OPTIONS_CATALOG.rooftop_own_house,
      SUB_OPTIONS_CATALOG.rooftop_rented_house,
    ];
  }
  return [
    SUB_OPTIONS_CATALOG.greenfield_investment,
    SUB_OPTIONS_CATALOG.rooftop_rented_house,
  ];
}

export function getRenterOptions(): AccountSubOptionMeta[] {
  return [SUB_OPTIONS_CATALOG.rooftop_rental, SUB_OPTIONS_CATALOG.greenfield_rental];
}

export function getBuyerOptions(): AccountSubOptionMeta[] {
  return [SUB_OPTIONS_CATALOG.government_buyer, SUB_OPTIONS_CATALOG.private_buyer];
}

export function getVendorOptions(): AccountSubOptionMeta[] {
  return [SUB_OPTIONS_CATALOG.vendor_partner];
}

export function isValidCustomerOptionSelection(params: {
  role: UserRole;
  housingStatus: InvestorHousingStatus;
  subOption: RegistrationSubOption;
}): boolean {
  if (params.role === 'investor') {
    if (params.housingStatus === 'own_house') {
      return (
        params.subOption === 'greenfield_investment' ||
        params.subOption === 'rooftop_own_house' ||
        params.subOption === 'rooftop_rented_house'
      );
    }
    if (params.housingStatus === 'no_own_house') {
      return (
        params.subOption === 'greenfield_investment' ||
        params.subOption === 'rooftop_rented_house'
      );
    }
    return false;
  }

  if (params.role === 'renter') {
    return (
      params.housingStatus === 'not_applicable' &&
      (params.subOption === 'rooftop_rental' || params.subOption === 'greenfield_rental')
    );
  }

  if (params.role === 'buyer') {
    return (
      params.housingStatus === 'not_applicable' &&
      (params.subOption === 'government_buyer' || params.subOption === 'private_buyer')
    );
  }

  if (params.role === 'vendor') {
    return params.housingStatus === 'not_applicable' && params.subOption === 'vendor_partner';
  }

  return false;
}

export function mapPathwayToRole(pathwayId: PathwayId): UserRole {
  if (pathwayId === 'invest') return 'investor';
  if (pathwayId === 'rent') return 'renter';
  return 'buyer';
}

export function getRoleDefinition(role: UserRole): RoleDefinition {
  return LOGIN_ROLES.find((r) => r.id === role) ?? LOGIN_ROLES[0];
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) && normalized.length <= 254;
}

export function isValidOtpCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

export function resolveRegistrationForRole(params: {
  email: string;
  role: UserRole;
  registrations: RoleRegistrationRecord[];
}): RoleRegistrationRecord | null {
  const normalizedEmail = normalizeEmail(params.email);

  const explicitMatch = params.registrations.find(
    (reg) =>
      reg.role === params.role &&
      normalizeEmail(reg.email) === normalizedEmail &&
      reg.status !== 'suspended'
  );
  if (explicitMatch) {
    return explicitMatch;
  }

  if (params.role === 'admin' && normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      id: `bootstrap_admin_${normalizedEmail}`,
      uid: 'bootstrap_admin',
      email: normalizedEmail,
      role: 'admin',
      housingStatus: 'not_applicable',
      subOption: 'admin_ops',
      status: 'active',
      planTitle: 'SolarGen Platform Administrator',
      capacityKw: 0,
      payoutSummary: 'Full operations & registration management',
    };
  }

  return null;
}
