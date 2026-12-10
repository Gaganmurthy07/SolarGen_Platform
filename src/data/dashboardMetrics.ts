import type { RoleRegistrationRecord, UserRole } from './authRoles';

export type RenterPayoutStatus = 'settled' | 'scheduled';

export interface RenterPayoutRow {
  id: string;
  monthLabel: string;
  payoutDate: string;
  utrRef: string;
  amountInr: number;
  tdsInr: number;
  netPaidInr: number;
  status: RenterPayoutStatus;
}

export interface RenterDashboardModel {
  isLandLease: boolean;
  hostedCapacityKw: number;
  leasedAreaLabel: string;
  monthlyRentInr: number;
  annualGuaranteedRentInr: number;
  nextPayoutDate: string;
  setupFeeInr: number;
  payoutRows: RenterPayoutRow[];
  milestones: Array<{
    step: number;
    title: string;
    detail: string;
    done: boolean;
  }>;
  amcProtections: Array<{
    title: string;
    coverage: string;
  }>;
}

export type BuyerDispatchWindowId = 'daytime_solar' | 'ev_peak_blend' | 'continuous_ppa';

export interface BuyerFeederAllocation {
  id: string;
  plantName: string;
  region: string;
  distanceKm: number;
  allocatedKw: number;
  uptimePct: number;
  monthlyDeliveredKwh: number;
}

export interface BuyerBillingRow {
  id: string;
  billingCycle: string;
  cleanUnitsKwh: number;
  solarRateInr: number;
  gridRateInr: number;
  amountPayableInr: number;
  savingsInr: number;
  co2OffsetKg: number;
}

export interface BuyerDashboardModel {
  isGovernmentBuyer: boolean;
  contractedKw: number;
  monthlyCleanUnitsKwh: number;
  solarTariffInr: number;
  gridTariffInr: number;
  tariffDiscountPct: number;
  monthlySavingsInr: number;
  monthlyCo2OffsetKg: number;
  feeders: BuyerFeederAllocation[];
  billingRows: BuyerBillingRow[];
}

export type VendorJobStage = 'site_survey' | 'hardware_setup' | 'commissioned';

export interface VendorWorkOrder {
  id: string;
  siteName: string;
  city: string;
  categoryLabel: string;
  capacityKw: number;
  stage: VendorJobStage;
  scheduledDate: string;
  milestonePayoutInr: number;
  sensorKitReady: boolean;
}

export interface VendorDashboardModel {
  serviceScope: string;
  workOrders: VendorWorkOrder[];
  hardwareChecks: Array<{
    id: string;
    component: string;
    spec: string;
    ready: boolean;
  }>;
}

export interface AdminCategoryBreakdownItem {
  role: UserRole;
  label: string;
  count: number;
  activeCount: number;
  totalKw: number;
}

export function buildRenterDashboardModel(
  registration: RoleRegistrationRecord
): RenterDashboardModel {
  const isLandLease = registration.subOption === 'greenfield_rental';
  const defaultKw = isLandLease ? 50 : 5;
  const hostedCapacityKw = Math.max(2, registration.capacityKw || defaultKw);
  const monthlyRatePerKw = isLandLease ? 850 : 1200;
  const monthlyRentInr = Math.round(hostedCapacityKw * monthlyRatePerKw);
  const annualGuaranteedRentInr = monthlyRentInr * 12;
  const leasedAreaLabel = isLandLease
    ? `${(hostedCapacityKw * 0.045).toFixed(2)} Acres Open Land`
    : `${Math.round(hostedCapacityKw * 95).toLocaleString('en-IN')} sq ft Rooftop`;

  const isActive = registration.status === 'active';
  const payoutRows: RenterPayoutRow[] = [
    {
      id: 'rent-next',
      monthLabel: 'Upcoming Cycle',
      payoutDate: '05 Next Month',
      utrRef: 'AUTO-NACH-QUEUE',
      amountInr: monthlyRentInr,
      tdsInr: 0,
      netPaidInr: monthlyRentInr,
      status: 'scheduled',
    },
    {
      id: 'rent-m1',
      monthLabel: 'Month -1 Settlement',
      payoutDate: '05 Current Month',
      utrRef: `SGR${hostedCapacityKw}940182`,
      amountInr: monthlyRentInr,
      tdsInr: 0,
      netPaidInr: monthlyRentInr,
      status: 'settled',
    },
    {
      id: 'rent-m2',
      monthLabel: 'Month -2 Settlement',
      payoutDate: '05 Prior Month',
      utrRef: `SGR${hostedCapacityKw}812044`,
      amountInr: monthlyRentInr,
      tdsInr: 0,
      netPaidInr: monthlyRentInr,
      status: 'settled',
    },
    {
      id: 'rent-m3',
      monthLabel: 'Month -3 Settlement',
      payoutDate: '05 Two Months Ago',
      utrRef: `SGR${hostedCapacityKw}705319`,
      amountInr: monthlyRentInr,
      tdsInr: 0,
      netPaidInr: monthlyRentInr,
      status: 'settled',
    },
  ];

  return {
    isLandLease,
    hostedCapacityKw,
    leasedAreaLabel,
    monthlyRentInr,
    annualGuaranteedRentInr,
    nextPayoutDate: '5th of every month (Bank NACH)',
    setupFeeInr: 0,
    payoutRows,
    milestones: [
      {
        step: 1,
        title: 'Property Ownership & Lease Verified',
        detail: `${leasedAreaLabel} confirmed eligible for ₹0-investment installation.`,
        done: true,
      },
      {
        step: 2,
        title: 'Sunlight & Structural Inspection',
        detail: 'Verified field technician validated load-bearing & shade clearance.',
        done: isActive,
      },
      {
        step: 3,
        title: 'Zero-Cost Panel Mounting & Insurance',
        detail: 'Non-penetrating waterproofing mount & all-risk asset cover active.',
        done: isActive,
      },
      {
        step: 4,
        title: 'Fixed Monthly Rent Auto-Payout Active',
        detail: 'Direct bank credit independent of seasonal weather fluctuations.',
        done: isActive,
      },
    ],
    amcProtections: [
      { title: 'Zero Panel & Inverter Cost', coverage: '₹0 CAPEX borne by host' },
      { title: 'Scheduled Cleaning & AMC', coverage: 'Handled bi-weekly by SolarGen crew' },
      { title: 'Structural Waterproofing Seal', coverage: '25-year covered roof warranty' },
      { title: 'Comprehensive Weather Insurance', coverage: 'Full lightning, storm & grid cover' },
    ],
  };
}

export function buildBuyerDispatchCurve(
  contractedKw: number,
  windowId: BuyerDispatchWindowId
): { solarKw: number[]; demandKw: number[]; labels: string[] } {
  const labels = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'];
  const baseSolarShape = [0.08, 0.38, 0.76, 0.96, 0.92, 0.64, 0.22, 0.05, 0.02];

  const demandShape =
    windowId === 'daytime_solar'
      ? [0.22, 0.45, 0.78, 0.92, 0.88, 0.72, 0.35, 0.2, 0.14]
      : windowId === 'ev_peak_blend'
      ? [0.3, 0.62, 0.82, 0.86, 0.79, 0.88, 0.94, 0.74, 0.42]
      : [0.55, 0.68, 0.75, 0.8, 0.78, 0.74, 0.72, 0.68, 0.58];

  return {
    labels,
    solarKw: baseSolarShape.map((m) => Number((contractedKw * m).toFixed(1))),
    demandKw: demandShape.map((m) => Number((contractedKw * m).toFixed(1))),
  };
}

export function buildBuyerDashboardModel(
  registration: RoleRegistrationRecord
): BuyerDashboardModel {
  const isGovernmentBuyer = registration.subOption === 'government_buyer';
  const contractedKw = Math.max(5, registration.capacityKw || (isGovernmentBuyer ? 25 : 15));
  const monthlyCleanUnitsKwh = Math.round((contractedKw * 1500) / 12);
  const solarTariffInr = isGovernmentBuyer ? 4.45 : 4.95;
  const gridTariffInr = isGovernmentBuyer ? 7.1 : 8.4;
  const tariffDiscountPct = Math.round(((gridTariffInr - solarTariffInr) / gridTariffInr) * 100);
  const monthlySavingsInr = Math.round(monthlyCleanUnitsKwh * (gridTariffInr - solarTariffInr));
  const monthlyCo2OffsetKg = Math.round(monthlyCleanUnitsKwh * 0.8);

  const primarySplit = Math.round(contractedKw * 0.6);
  const secondarySplit = Math.max(1, contractedKw - primarySplit);

  const feeders: BuyerFeederAllocation[] = [
    {
      id: 'fd-01',
      plantName: isGovernmentBuyer ? 'SolarGen Civic SPV North-A' : 'SolarGen EV Corridor Plant-01',
      region: 'Substation Zone A · 11 kV Open Access',
      distanceKm: 18,
      allocatedKw: primarySplit,
      uptimePct: 99.4,
      monthlyDeliveredKwh: Math.round((primarySplit * 1500) / 12),
    },
    {
      id: 'fd-02',
      plantName: isGovernmentBuyer ? 'Municipal Solar Array Cluster-B' : 'Commercial Rooftop Cluster-04',
      region: 'Feeder Zone B · Battery Buffered',
      distanceKm: 9,
      allocatedKw: secondarySplit,
      uptimePct: 99.1,
      monthlyDeliveredKwh: Math.round((secondarySplit * 1500) / 12),
    },
  ];

  const billingRows: BuyerBillingRow[] = [0.96, 1.0, 0.92, 0.89].map((factor, idx) => {
    const cleanUnits = Math.round(monthlyCleanUnitsKwh * factor);
    const amountPayableInr = Math.round(cleanUnits * solarTariffInr);
    const savingsInr = Math.round(cleanUnits * (gridTariffInr - solarTariffInr));
    return {
      id: `bill-${idx}`,
      billingCycle:
        idx === 0
          ? 'Current Billing Cycle'
          : idx === 1
          ? 'Last Completed Cycle'
          : `Cycle -${idx}`,
      cleanUnitsKwh: cleanUnits,
      solarRateInr: solarTariffInr,
      gridRateInr: gridTariffInr,
      amountPayableInr,
      savingsInr,
      co2OffsetKg: Math.round(cleanUnits * 0.8),
    };
  });

  return {
    isGovernmentBuyer,
    contractedKw,
    monthlyCleanUnitsKwh,
    solarTariffInr,
    gridTariffInr,
    tariffDiscountPct,
    monthlySavingsInr,
    monthlyCo2OffsetKg,
    feeders,
    billingRows,
  };
}

export function buildVendorDashboardModel(
  registration: RoleRegistrationRecord
): VendorDashboardModel {
  const workOrders: VendorWorkOrder[] = [
    {
      id: 'WO-2041',
      siteName: 'Indiranagar Dual-Roof Array',
      city: 'Bengaluru',
      categoryLabel: 'Own Rooftop EPC',
      capacityKw: 5,
      stage: 'hardware_setup',
      scheduledDate: 'Today · 14:30',
      milestonePayoutInr: 22500,
      sensorKitReady: true,
    },
    {
      id: 'WO-2044',
      siteName: 'Kothrud Society Host Lease',
      city: 'Pune',
      categoryLabel: 'Zero-Cost Renter Host',
      capacityKw: 10,
      stage: 'site_survey',
      scheduledDate: 'Tomorrow · 10:00',
      milestonePayoutInr: 14000,
      sensorKitReady: false,
    },
    {
      id: 'WO-2038',
      siteName: 'Whitefield EV Hub Canopy',
      city: 'Bengaluru',
      categoryLabel: 'Commercial Buyer Supply',
      capacityKw: 25,
      stage: 'commissioned',
      scheduledDate: 'Verified · Prior Cycle',
      milestonePayoutInr: 68000,
      sensorKitReady: true,
    },
    {
      id: 'WO-2047',
      siteName: 'Gachibowli Office Terrace',
      city: 'Hyderabad',
      categoryLabel: 'Private Buyer Array',
      capacityKw: 15,
      stage: 'site_survey',
      scheduledDate: 'In 2 Days · 11:30',
      milestonePayoutInr: 18500,
      sensorKitReady: true,
    },
  ];

  return {
    serviceScope: registration.planTitle || 'EPC Installation, Site Audit & AMC',
    workOrders,
    hardwareChecks: [
      {
        id: 'hw-inv',
        component: 'Smart Hybrid Inverter Gateways',
        spec: 'Dual MPPT · Grid-Sync Ready',
        ready: true,
      },
      {
        id: 'hw-acs',
        component: 'ACS712 Hall-Effect Sensor Nodes',
        spec: 'Calibrated ±1.5% 2s Telemetry',
        ready: true,
      },
      {
        id: 'hw-mount',
        component: 'Non-Penetrating Ballast Structures',
        spec: '160 km/h Wind-Rated Aluminum',
        ready: true,
      },
      {
        id: 'hw-earthing',
        component: 'DC SPD & Chemical Earthing Kit',
        spec: 'CEIG Protection Standards',
        ready: true,
      },
    ],
  };
}

export function computeAdminCategoryBreakdown(
  records: RoleRegistrationRecord[]
): AdminCategoryBreakdownItem[] {
  const categories: Array<{ role: UserRole; label: string }> = [
    { role: 'investor', label: 'Investors' },
    { role: 'renter', label: 'Renters' },
    { role: 'buyer', label: 'Buyers' },
    { role: 'vendor', label: 'Vendors' },
    { role: 'admin', label: 'Admins' },
  ];

  return categories.map((cat) => {
    const matching = records.filter((r) => r.role === cat.role);
    return {
      role: cat.role,
      label: cat.label,
      count: matching.length,
      activeCount: matching.filter((r) => r.status === 'active').length,
      totalKw: matching.reduce((sum, r) => sum + (Number(r.capacityKw) || 0), 0),
    };
  });
}
