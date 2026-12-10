import {
  ANNUAL_UNITS_PER_KW,
  COST_PER_KW_LAKHS,
  TICKET_SIZES_KW,
} from './solarEconomics';

export type ApplianceId =
  | 'led_bulb'
  | 'ceiling_fan'
  | 'television'
  | 'refrigerator'
  | 'split_ac'
  | 'washing_machine'
  | 'router_laptop'
  | 'water_pump_geyser'
  | 'ev_charger';

export interface ApplianceCatalogItem {
  id: ApplianceId;
  name: string;
  category: 'lighting' | 'cooling' | 'kitchen' | 'heavy';
  watts: number;
  defaultCount: number;
  defaultHoursPerDay: number;
  maxCount: number;
}

export interface ApplianceUsageEntry {
  id: ApplianceId;
  count: number;
  hoursPerDay: number;
}

export interface ApplianceLoadSummary {
  totalItems: number;
  connectedLoadWatts: number;
  connectedLoadKw: number;
  dailyUnitsKwh: number;
  monthlyUnitsKwh: number;
  annualUnitsKwh: number;
  estimatedMonthlyBillInr: number;
  recommendedKw: number;
  annualCo2AvoidedKg: number;
  estimatedShareCostLakhs: number;
  compactSummary: string;
}

export const GRID_TARIFF_INR_PER_KWH = 6.5;
export const CO2_KG_PER_KWH = 0.8;

export const APPLIANCE_CATALOG: ApplianceCatalogItem[] = [
  {
    id: 'led_bulb',
    name: 'LED Bulbs',
    category: 'lighting',
    watts: 9,
    defaultCount: 8,
    defaultHoursPerDay: 6,
    maxCount: 60,
  },
  {
    id: 'ceiling_fan',
    name: 'Ceiling & Exhaust Fans',
    category: 'cooling',
    watts: 75,
    defaultCount: 4,
    defaultHoursPerDay: 10,
    maxCount: 30,
  },
  {
    id: 'television',
    name: 'Smart TV / Entertainment',
    category: 'kitchen',
    watts: 110,
    defaultCount: 1,
    defaultHoursPerDay: 4,
    maxCount: 10,
  },
  {
    id: 'refrigerator',
    name: 'Refrigerator (24h duty cycle)',
    category: 'kitchen',
    watts: 180,
    defaultCount: 1,
    defaultHoursPerDay: 12,
    maxCount: 6,
  },
  {
    id: 'split_ac',
    name: 'Air Conditioner (1.5 Ton)',
    category: 'heavy',
    watts: 1500,
    defaultCount: 1,
    defaultHoursPerDay: 5,
    maxCount: 12,
  },
  {
    id: 'washing_machine',
    name: 'Washing Machine',
    category: 'kitchen',
    watts: 500,
    defaultCount: 1,
    defaultHoursPerDay: 1,
    maxCount: 5,
  },
  {
    id: 'router_laptop',
    name: 'Wi-Fi Router & Workstations',
    category: 'lighting',
    watts: 65,
    defaultCount: 2,
    defaultHoursPerDay: 8,
    maxCount: 20,
  },
  {
    id: 'water_pump_geyser',
    name: 'Geyser / Water Pump',
    category: 'heavy',
    watts: 1200,
    defaultCount: 1,
    defaultHoursPerDay: 1,
    maxCount: 6,
  },
  {
    id: 'ev_charger',
    name: 'EV Home Charger',
    category: 'heavy',
    watts: 3300,
    defaultCount: 0,
    defaultHoursPerDay: 2,
    maxCount: 6,
  },
];

export function createDefaultApplianceEntries(): ApplianceUsageEntry[] {
  return APPLIANCE_CATALOG.map((item) => ({
    id: item.id,
    count: item.defaultCount,
    hoursPerDay: item.defaultHoursPerDay,
  }));
}

export function matchRecommendedTicketKw(annualUnitsKwh: number): number {
  const idealKw = Math.max(2, annualUnitsKwh / ANNUAL_UNITS_PER_KW);
  for (const tier of TICKET_SIZES_KW) {
    if (tier >= idealKw * 0.9) {
      return tier;
    }
  }
  return TICKET_SIZES_KW[TICKET_SIZES_KW.length - 1];
}

export function calculateApplianceLoadSummary(
  entries: ApplianceUsageEntry[]
): ApplianceLoadSummary {
  const catalogById = new Map(APPLIANCE_CATALOG.map((item) => [item.id, item]));

  let totalItems = 0;
  let connectedLoadWatts = 0;
  let dailyWattHours = 0;

  let ledCount = 0;
  let fanCount = 0;
  let otherCount = 0;

  for (const entry of entries) {
    const spec = catalogById.get(entry.id);
    if (!spec) continue;
    const count = Math.max(0, Math.min(spec.maxCount, Math.round(entry.count || 0)));
    const hours = Math.max(0, Math.min(24, Number(entry.hoursPerDay) || 0));

    totalItems += count;
    connectedLoadWatts += count * spec.watts;
    dailyWattHours += count * spec.watts * hours;

    if (entry.id === 'led_bulb') ledCount = count;
    else if (entry.id === 'ceiling_fan') fanCount = count;
    else otherCount += count;
  }

  const dailyUnitsKwh = Number((dailyWattHours / 1000).toFixed(2));
  const monthlyUnitsKwh = Math.round(dailyUnitsKwh * 30);
  const annualUnitsKwh = Math.round(dailyUnitsKwh * 365);
  const connectedLoadKw = Number((connectedLoadWatts / 1000).toFixed(2));
  const estimatedMonthlyBillInr = Math.round(monthlyUnitsKwh * GRID_TARIFF_INR_PER_KWH);
  const recommendedKw = matchRecommendedTicketKw(annualUnitsKwh);
  const annualCo2AvoidedKg = Math.round(recommendedKw * ANNUAL_UNITS_PER_KW * CO2_KG_PER_KWH);
  const estimatedShareCostLakhs = Number((recommendedKw * COST_PER_KW_LAKHS).toFixed(2));

  const compactSummary = `${ledCount} LED · ${fanCount} fans · ${otherCount} devices · ${monthlyUnitsKwh} kWh/mo`.slice(
    0,
    200
  );

  return {
    totalItems,
    connectedLoadWatts,
    connectedLoadKw,
    dailyUnitsKwh,
    monthlyUnitsKwh,
    annualUnitsKwh,
    estimatedMonthlyBillInr,
    recommendedKw,
    annualCo2AvoidedKg,
    estimatedShareCostLakhs,
    compactSummary,
  };
}
