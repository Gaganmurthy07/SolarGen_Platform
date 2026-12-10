export interface RagKnowledgeChunk {
  id: string;
  title: string;
  source: string;
  category: 'greenfield' | 'rooftop_own' | 'rooftop_rented' | 'economics' | 'smart_grid' | 'onboarding';
  content: string;
}

export const SOLARGEN_RAG_CORPUS: RagKnowledgeChunk[] = [
  {
    id: 'sg-greenfield-spv',
    title: 'Greenfield Solar SPV & Fractional Investment',
    source: 'SolarGen Overview · Slides 3–6',
    category: 'greenfield',
    content:
      'Greenfield Investment lets any investor (with or without their own rooftop) buy fractional shares starting at 2 kW (₹1.2 Lakh) up to 50 kW+ in a SolarGen utility-scale ground-mounted SPV plant (1 MW reference plant = ₹5–6 Cr across ~5 acres, 25-year agreement term). Each 1 kW generates ~1,500 units/year. Annual O&M runs 1–2% and 15% of revenue funds facility management. Indicative annual ROI is 12–16% with quarterly dividend payouts or captive power credits.',
  },
  {
    id: 'sg-rooftop-own',
    title: 'Rooftop Investment of Own House (EPC & AMC)',
    source: 'SolarGen Rooftop Investment · Slides 3, 6, 7',
    category: 'rooftop_own',
    content:
      'Homeowners install panels directly on their own roof (2 kW – 10 kW standard residential band, EPC & AMC 10% of investment, indicative ROI 15–18%). Customers pick Self-Consume (2 kW saves ~₹40,000/yr on bills), Consume + Sell Surplus (offset monthly appliances first then earn quarterly dividends from nearby buyers such as EV charging hubs and corporate buyers), or Sell Only to maximize dividend income.',
  },
  {
    id: 'sg-rooftop-rented',
    title: 'Rooftop Investment of Rented / Third-Party House',
    source: 'SolarGen Hybrid Rooftop Model · Slide 3',
    category: 'rooftop_rented',
    content:
      'For investors without an own roof (or preferring external roofs), SolarGen matches capital to verified host rooftops (5 kW – 50 kW, indicative ROI 10–15%). SolarGen handles technician feasibility verification, net metering, O&M, and pays quarterly net dividends after deducting host rooftop lease share.',
  },
  {
    id: 'sg-economics-payback',
    title: 'Ticket Sizing, Tariff Savings & Payback Comparison',
    source: 'SolarGen Economics · Slides 4, 12',
    category: 'economics',
    content:
      'Benchmark sizing uses ₹0.60 Lakh per kW: 2 kW = ₹1.2 L (~3,000 units/yr), 5 kW = ₹3.0 L (~7,500 units/yr), 10 kW = ₹6.0 L (~15,000 units/yr), 15 kW = ₹9.0 L, 20 kW = ₹12.0 L, 25 kW = ₹15.0 L, 50 kW = ₹30.0 L. Captive / Open Access usage achieves faster ~6.0 year payback versus ~9.5 year payback under standard DISCOM PPA sales.',
  },
  {
    id: 'sg-smart-grid-agents',
    title: '6-Agent Smart-Grid Framework & Resilience',
    source: 'Agentic AI Smart-Grid Research Paper (ID 1472)',
    category: 'smart_grid',
    content:
      'SolarGen integrates 6 modular agents: (1) PV & Load Forecasting Agent (R² 0.974 PV / 0.928 load), (2) Battery BESS Agent, (3) Demand Response Agent, (4) Economic Dispatch Agent, (5) Grid Stability Voltage/Frequency Agent, and (6) Hard-Constraint Supervisory Controller. Over 8,760 simulated hours, the multi-agent architecture lowered operating costs by 3.52%, carbon emissions by 1.71%, frequency deviation by 62.39%, voltage deviation by 62.07%, and cut disturbance recovery time from 105 to 40 minutes (61.9% faster recovery).',
  },
  {
    id: 'sg-aveonrush-kyc',
    title: 'AveonRush Agentic Onboarding, KYC & Live Telemetry',
    source: 'SolarGen Agentic Layer · Slides 10, 11, 13',
    category: 'onboarding',
    content:
      'AveonRush orchestrates intake, dual OTP verification (phone and Aadhaar), in-memory government document authenticity screening before any record persists, installation stage tracking (KYC Verified -> Site Check -> Utility Approval -> Installation -> 6-Agent Live Grid Sync), and investor generation vs consumption telemetry with EV buyer matching.',
  },
];

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankChunksByScore<T extends { id: string }>(
  items: T[],
  scoreFn: (item: T) => number,
  topK = 4
): Array<T & { score: number }> {
  return items
    .map((item) => ({ ...item, score: scoreFn(item) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
