import { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Building2,
  CheckCircle2,
  Leaf,
  TrendingDown,
  Zap,
} from 'lucide-react';
import type { RoleRegistrationRecord } from '../../data/authRoles';
import {
  buildBuyerDashboardModel,
  buildBuyerDispatchCurve,
  type BuyerDispatchWindowId,
} from '../../data/dashboardMetrics';
import { formatInrCompact } from '../../data/solarEconomics';

function buildCurveSvg(solarKw: number[], demandKw: number[], width = 560, height = 152, pad = 16) {
  const maxVal = Math.max(1, ...solarKw, ...demandKw) * 1.12;
  const stepX = solarKw.length > 1 ? (width - pad * 2) / (solarKw.length - 1) : 0;

  const toPath = (series: number[]) =>
    series
      .map((val, idx) => {
        const x = pad + idx * stepX;
        const y = height - pad - (val / maxVal) * (height - pad * 2);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

  const solarLine = toPath(solarKw);
  const demandLine = toPath(demandKw);
  const solarArea = `${solarLine} L ${(pad + (solarKw.length - 1) * stepX).toFixed(1)} ${height - pad} L ${pad} ${height - pad} Z`;
  return { solarLine, demandLine, solarArea };
}

export function BuyerDashboard({
  registration,
}: {
  registration: RoleRegistrationRecord;
}) {
  const model = useMemo(() => buildBuyerDashboardModel(registration), [registration]);
  const [dispatchWindow, setDispatchWindow] = useState<BuyerDispatchWindowId>('daytime_solar');

  const curve = useMemo(
    () => buildBuyerDispatchCurve(model.contractedKw, dispatchWindow),
    [model.contractedKw, dispatchWindow]
  );
  const svgPaths = useMemo(
    () => buildCurveSvg(curve.solarKw, curve.demandKw),
    [curve.solarKw, curve.demandKw]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-forest">
              {model.isGovernmentBuyer
                ? 'Government & Municipal Clean-Power PPA'
                : 'Commercial Campus & EV Hub Solar Supply'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink">
              Clean Energy Procurement &amp; Tariff Savings Console
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              {registration.planTitle} · Fixed solar tariff ₹{model.solarTariffInr.toFixed(2)}/kWh vs. utility ₹
              {model.gridTariffInr.toFixed(2)}/kWh
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-sage/40 px-3 py-1.5 font-mono text-xs font-medium text-forest whitespace-nowrap shrink-0">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open-Access PPA Active</span>
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border-hairline pt-5 sm:grid-cols-4 tabular-nums">
          <div>
            <p className="text-xs text-ink-subtle">Contracted Capacity</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">{model.contractedKw} kW</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Dedicated clean feeder</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Monthly Solar Supply</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-forest">
              {model.monthlyCleanUnitsKwh.toLocaleString('en-IN')} <span className="text-sm font-normal">kWh</span>
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">99.2% grid-sync reliability</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Est. Monthly Tariff Savings</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ochre">
              {formatInrCompact(model.monthlySavingsInr)}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{model.tariffDiscountPct}% below regular grid</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Scope-2 Carbon Offset</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">
              {model.monthlyCo2OffsetKg.toLocaleString('en-IN')} <span className="text-sm font-normal">kg/mo</span>
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Certified clean attribute</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <BatteryCharging className="h-4 w-4 text-forest" aria-hidden="true" />
              <span>Scheduled Clean Supply vs. Facility Load Curve</span>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Switch dispatch modes to preview solar matching across daytime operations and EV peak charging
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Dispatch mode schedule"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-border-hairline bg-canvas p-1"
          >
            {(
              [
                { id: 'daytime_solar', label: 'Daytime Solar Block' },
                { id: 'ev_peak_blend', label: 'EV Fast-Charge Peak' },
                { id: 'continuous_ppa', label: '24x7 Blended PPA' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={dispatchWindow === tab.id}
                onClick={() => setDispatchWindow(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  dispatchWindow === tab.id
                    ? 'bg-ink text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-border-hairline bg-canvas p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-forest font-semibold">
              <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              SolarGen Plant Supply (kW)
            </span>
            <span className="inline-flex items-center gap-1.5 text-ochre font-semibold">
              <span className="h-2 w-2 rounded-full bg-ochre" aria-hidden="true" />
              Facility / EV Demand Profile (kW)
            </span>
          </div>

          <svg
            viewBox="0 0 560 152"
            className="mt-3 h-40 w-full overflow-visible"
            role="img"
            aria-label="Hourly solar power supply vs facility load chart"
          >
            <defs>
              <linearGradient id="sg-buyer-solar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1F5B4E" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#1F5B4E" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={svgPaths.solarArea} fill="url(#sg-buyer-solar)" />
            <path
              d={svgPaths.solarLine}
              fill="none"
              stroke="#1F5B4E"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            <path
              d={svgPaths.demandLine}
              fill="none"
              stroke="#765819"
              strokeWidth="2"
              strokeDasharray="5 4"
              strokeLinejoin="round"
            />
          </svg>

          <div className="mt-2 grid grid-cols-5 sm:grid-cols-9 text-center font-mono text-[11px] text-ink-subtle tabular-nums">
            {curve.labels.map((lbl, idx) => (
              <span key={lbl} className={idx % 2 === 1 ? 'hidden sm:inline' : ''}>
                {lbl}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-2xl border border-border-hairline bg-surface p-6">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-forest" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-ink">
              Matched Nearby SolarGen Suppliers
            </h2>
          </div>
          <div className="mt-4 divide-y divide-border-hairline">
            {model.feeders.map((feeder) => (
              <div key={feeder.id} className="py-3.5 first:pt-1 last:pb-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">{feeder.plantName}</p>
                  <span className="font-mono text-xs font-semibold text-forest tabular-nums">
                    {feeder.allocatedKw} kW allocated
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {feeder.region} · {feeder.distanceKm} km grid distance
                </p>
                <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-ink-subtle tabular-nums">
                  <span>{feeder.monthlyDeliveredKwh.toLocaleString('en-IN')} kWh/mo</span>
                  <span className="text-forest">{feeder.uptimePct}% SLA uptime</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-border-hairline bg-surface p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-ochre" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">
                Monthly Clean Energy Billing &amp; Savings
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-forest whitespace-nowrap shrink-0">
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              -{model.tariffDiscountPct}% Rate
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border-hairline text-ink-subtle">
                  <th className="py-2 pr-3 font-medium">Cycle</th>
                  <th className="py-2 pr-3 font-medium text-right">Units (kWh)</th>
                  <th className="py-2 pr-3 font-medium text-right">PPA Bill</th>
                  <th className="py-2 text-right font-medium">Saved vs Grid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {model.billingRows.map((row) => (
                  <tr key={row.id} className="hover:bg-canvas/70">
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-ink">{row.billingCycle}</p>
                      <p className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-subtle">
                        <Leaf className="h-3 w-3 text-forest" aria-hidden="true" />
                        {row.co2OffsetKg.toLocaleString('en-IN')} kg CO₂ offset
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink">
                      {row.cleanUnitsKwh.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink-muted">
                      {formatInrCompact(row.amountPayableInr)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold text-forest">
                      +{formatInrCompact(row.savingsInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
