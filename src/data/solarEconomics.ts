export type PathwayId = 'invest' | 'rent' | 'buy';

export type ConsumptionModeId =
  | 'self_consume'
  | 'sell_only'
  | 'ev_charging'
  | 'hybrid';

export interface PathwayDefinition {
  id: PathwayId;
  index: string;
  title: string;
  subtitle: string;
  description: string;
  imagePath: string;
  imageAlt: string;
  ctaLabel: string;
  options: {
    name: string;
    highlight: string;
  }[];
  whatYouNeed: string[];
  dashboardNote: string;
  journeySteps: string[];
}

export interface TicketOption {
  kw: number;
  investmentLakhs: number;
  annualUnitsKwh: number;
  illustrativeAnnualBillSavingsInr: number;
  illustrativeAnnualDividendMinInr: number;
  illustrativeAnnualDividendMaxInr: number;
}

export interface ConsumptionModeInfo {
  id: ConsumptionModeId;
  shortLabel: string;
  summary: string;
  payoutCadence: string;
}

export interface CustomerAgentBenefit {
  id: string;
  name: string;
  customerBenefit: string;
}

export const COST_PER_KW_LAKHS = 0.6;
export const ANNUAL_UNITS_PER_KW = 1500;
export const AGREEMENT_YEARS = 25;
export const TICKET_SIZES_KW = [2, 5, 10, 15, 20, 25, 50] as const;

export function calculateTicketMetrics(kw: number): TicketOption {
  if (!Number.isFinite(kw) || kw <= 0) {
    throw new Error('Ticket size in kW must be a positive number');
  }
  return {
    kw,
    investmentLakhs: Number((kw * COST_PER_KW_LAKHS).toFixed(2)),
    annualUnitsKwh: Math.round(kw * ANNUAL_UNITS_PER_KW),
    illustrativeAnnualBillSavingsInr: Math.round(kw * 20000),
    illustrativeAnnualDividendMinInr: Math.round((kw / 5) * 20000),
    illustrativeAnnualDividendMaxInr: Math.round((kw / 5) * 40000),
  };
}

export function formatIndianLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    const cr = lakhs / 100;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2)} Cr`;
  }
  return `₹${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)} L`;
}

export function formatInrCompact(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const CONSUMPTION_MODES: ConsumptionModeInfo[] = [
  {
    id: 'self_consume',
    shortLabel: 'Save on My Bill',
    summary: 'Use the solar power for your home or office to cut monthly electricity bills (2 kW saves ~₹40,000/yr).',
    payoutCadence: 'Monthly electricity bill savings',
  },
  {
    id: 'sell_only',
    shortLabel: 'Earn Quarterly Payouts',
    summary: 'Sell 100% of your generated power and receive regular quarterly dividends (₹6–10 L over 25 yrs on ₹3 L).',
    payoutCadence: 'Quarterly bank payouts',
  },
  {
    id: 'ev_charging',
    shortLabel: 'Power EV Charging',
    summary: 'Send your generated solar units directly to power a specified EV charging station.',
    payoutCadence: 'EV charging credits',
  },
  {
    id: 'hybrid',
    shortLabel: 'Use + Sell Surplus',
    summary: 'Offset your own electricity bill first, and earn annual payouts on every extra unit sold.',
    payoutCadence: 'Monthly savings + yearly payout',
  },
];

export const PATHWAYS: PathwayDefinition[] = [
  {
    id: 'invest',
    index: '01',
    title: 'Invest',
    subtitle: 'Own Solar Shares or Rooftop Solar',
    description: 'Start from 2 kW (₹1.2 L) on a shared solar plant or install solar on your own roof.',
    imagePath: '/src/assets/images/solargen_greenfield_plant_1795094964482.jpg',
    imageAlt: 'Utility-scale ground-mounted solar power plant at golden hour',
    ctaLabel: 'See Invest Steps',
    options: [
      { name: 'Shared Solar Farm (No roof needed)', highlight: 'From ₹1.2 L (2 kW) · 12%–16% est. ROI' },
      { name: 'Your Own Rooftop Solar', highlight: '2–10 kW · Save ~₹40k/yr on 2 kW · 15%–18% est. ROI' },
      { name: 'Another Owner’s Rooftop', highlight: 'Quarterly payouts · 10%–15% est. ROI' },
    ],
    whatYouNeed: [
      'Phone & Email verification',
      'Aadhaar, PAN & Photo',
      'Recent electricity bill',
      'Rooftop photos (if own roof)',
    ],
    dashboardNote: 'Track daily & monthly solar units, electricity bill savings, and dividend payouts in one view.',
    journeySteps: [
      'Enter your monthly bill or target solar budget',
      'Get matched to the right kW size (2 kW – 50 kW)',
      'Complete quick ID & bill verification',
      'Track setup and receive savings or quarterly payouts',
    ],
  },
  {
    id: 'rent',
    index: '02',
    title: 'Rent',
    subtitle: 'Earn From Your Roof or Land (₹0 Cost)',
    description: 'Offer your idle rooftop or land. We install and maintain the panels while paying you monthly rent.',
    imagePath: '/src/assets/images/solargen_rooftop_villa_1795094964779.jpg',
    imageAlt: 'Modern residence with rooftop solar panels',
    ctaLabel: 'See Rent Steps',
    options: [
      { name: 'House, Apartment or Office Roof', highlight: '₹0 upfront cost · Fixed monthly rent' },
      { name: 'Open Land Parcel', highlight: 'Free sunlight & grid check · Long-term lease' },
    ],
    whatYouNeed: [
      'Property type & address',
      'Aadhaar & PAN',
      'Rooftop or land photos',
      'Bank details for rent payout',
    ],
    dashboardNote: 'Simple Payments-Only dashboard: see your next rent date, payment history, and technician visit status.',
    journeySteps: [
      'Choose property type and upload roof or land photos',
      'Our team checks sunlight & space feasibility',
      'A verified technician visits your site to confirm setup',
      'Sign the rental agreement and receive fixed monthly rent',
    ],
  },
  {
    id: 'buy',
    index: '03',
    title: 'Buy',
    subtitle: 'Clean Power for Businesses & EV Hubs',
    description: 'Switch your EV charging station, office, or commercial facility to predictable lower-cost solar power.',
    imagePath: '/src/assets/images/solargen_ev_commercial_1795094964204.jpg',
    imageAlt: 'Commercial campus and EV charging station with solar canopies',
    ctaLabel: 'See Buy Steps',
    options: [
      { name: 'EV Charging Stations', highlight: 'Reliable daytime solar supply for chargers' },
      { name: 'Offices & Commercial Buildings', highlight: 'Lower electricity tariffs vs. regular grid' },
    ],
    whatYouNeed: [
      'Company or station details',
      'Branch locations & consumer number',
      'Last 2–3 months electricity bills',
      'Business license & bank details',
    ],
    dashboardNote: 'View matched nearby solar suppliers, monthly clean units delivered, and tariff savings.',
    journeySteps: [
      'Select EV Charging Station or Commercial Business',
      'Share branch locations and recent electricity bills',
      'Get matched with nearby solar power capacity',
      'Sign supply agreement and track monthly savings',
    ],
  },
];

export const CUSTOMER_SMART_PROTECTION: CustomerAgentBenefit[] = [
  {
    id: 'forecasting',
    name: 'Solar & Usage Forecasting',
    customerBenefit: 'Predicts daily sunlight and your electricity needs so energy is ready before peak hours.',
  },
  {
    id: 'battery',
    name: 'Smart Battery Management',
    customerBenefit: 'Stores surplus daytime solar power safely to power evening loads and protect battery life.',
  },
  {
    id: 'demand_response',
    name: 'Peak Tariff Shifting',
    customerBenefit: 'Automatically avoids expensive evening utility tariff rates by balancing flexible loads.',
  },
  {
    id: 'economic_dispatch',
    name: 'Cost & Carbon Optimizer',
    customerBenefit: 'Chooses the lowest-cost mix of solar, battery, and grid power while maximizing CO₂ savings.',
  },
  {
    id: 'grid_stability',
    name: 'Voltage & Frequency Guard',
    customerBenefit: 'Protects your appliances and EV chargers from sudden cloud-cover voltage or frequency drops.',
  },
  {
    id: 'supervisory',
    name: '24/7 Safety Supervisor',
    customerBenefit: 'Enforces strict equipment and grid safety limits so your plant runs smoothly without manual effort.',
  },
];

export const CUSTOMER_FAQS = [
  {
    question: 'How much money do I need to start investing in solar?',
    answer:
      'You can start with a 2 kW share at ₹1.2 Lakh (generating ~3,000 units/year and saving roughly ₹40,000/year on bills) or a 5 kW share at ₹3.0 Lakh (generating ~7,500 units/year). Larger shares from 10 kW up to 50 kW+ are also available.',
  },
  {
    question: 'Do I need my own rooftop to invest with SolarGen?',
    answer:
      'No. If you do not own a roof, you can buy a fractional share in a shared solar farm or in another owner’s verified rooftop plant and receive quarterly cash payouts.',
  },
  {
    question: 'What does Zero-Investment Rooftop Rental mean?',
    answer:
      'You pay ₹0 for panels, installation, or maintenance. SolarGen installs and owns the system on your roof or land and pays you a fixed monthly rent after a quick verified technician visit.',
  },
  {
    question: 'How do I receive my electricity savings or dividend payouts?',
    answer:
      'You can choose to offset your own home/office electricity bill, receive quarterly bank dividends over the 25-year plant life, route power to an EV charging station, or use a hybrid of bill savings plus annual surplus payouts.',
  },
  {
    question: 'Does SolarGen handle maintenance and paperwork?',
    answer:
      'Yes. Everything from site survey, approvals, installation, and panel cleaning to ongoing smart-grid monitoring and customer support is handled end-to-end.',
  },
];
