import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  IndianRupee,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { RoleRegistrationRecord } from '../../data/authRoles';
import {
  buildRenterDashboardModel,
  type RenterPayoutStatus,
} from '../../data/dashboardMetrics';
import { formatInrCompact } from '../../data/solarEconomics';

export function RenterDashboard({
  registration,
}: {
  registration: RoleRegistrationRecord;
}) {
  const model = useMemo(() => buildRenterDashboardModel(registration), [registration]);
  const [statusFilter, setStatusFilter] = useState<'all' | RenterPayoutStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completedMilestones, setCompletedMilestones] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(model.milestones.map((m) => [m.step, m.done]))
  );

  const filteredPayouts = model.payoutRows.filter((row) => {
    const matchesStatus = statusFilter === 'all' || row.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      row.monthLabel.toLowerCase().includes(q) ||
      row.utrRef.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const completedCount = Object.values(completedMilestones).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-forest">
              Payments-Only {model.isLandLease ? 'Greenfield Land Lease' : 'Rooftop Host Rental'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink">
              Monthly Rental &amp; Host Protection Ledger
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              {registration.planTitle} · {model.leasedAreaLabel} · Zero upfront cost and zero maintenance liability
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-sage/40 px-3 py-1.5 font-mono text-xs font-medium text-forest whitespace-nowrap shrink-0">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{registration.status === 'active' ? 'Lease Active' : 'Site Scheduled'}</span>
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border-hairline pt-5 sm:grid-cols-4 tabular-nums">
          <div>
            <p className="text-xs text-ink-subtle">Fixed Monthly Rent</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-forest">
              {formatInrCompact(model.monthlyRentInr)}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Fixed regardless of weather</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Guaranteed Yearly Rent</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">
              {formatInrCompact(model.annualGuaranteedRentInr)}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">12-month auto-credit</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Host Setup &amp; AMC Cost</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ochre">₹0</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">SolarGen funds 100% CAPEX</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Next Rent Date</p>
            <p className="mt-1 font-mono text-base font-semibold text-ink">05 Next Month</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Direct NACH bank credit</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7 rounded-2xl border border-border-hairline bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                Monthly Rent Payout History
              </h2>
              <p className="text-xs text-ink-muted">
                Scheduled and settled host rent transfers
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-border-hairline bg-canvas p-1">
              {(['all', 'scheduled', 'settled'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-ink text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 relative max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cycle or UTR ref..."
              aria-label="Search rent payout history"
              className="w-full rounded-lg border border-border-hairline bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink focus:border-forest focus:outline-none"
            />
          </div>

          {filteredPayouts.length === 0 ? (
            <div className="mt-4 rounded-xl border border-border-hairline bg-canvas p-5 text-center text-xs text-ink-muted">
              No rent entries match your current filter.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-border-hairline text-ink-subtle">
                    <th className="py-2 pr-3 font-medium">Period</th>
                    <th className="py-2 pr-3 font-medium">Reference / UTR</th>
                    <th className="py-2 pr-3 font-medium text-right">Net Credit</th>
                    <th className="py-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {filteredPayouts.map((row) => (
                    <tr key={row.id} className="hover:bg-canvas/70">
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-ink">{row.monthLabel}</p>
                        <p className="font-mono text-[11px] text-ink-subtle">{row.payoutDate}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-ink-muted">{row.utrRef}</td>
                      <td className="py-2.5 pr-3 text-right font-mono font-semibold text-ink">
                        {formatInrCompact(row.netPaidInr)}
                      </td>
                      <td className="py-2.5 text-right">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                            row.status === 'settled' ? 'text-forest' : 'text-ochre'
                          }`}
                        >
                          {row.status === 'settled' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{row.status === 'settled' ? 'Paid' : 'Scheduled'}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-border-hairline bg-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-forest" aria-hidden="true" />
                <h2 className="font-display text-lg font-semibold text-ink">
                  Site Inspection &amp; Lease Readiness
                </h2>
              </div>
              <span className="font-mono text-xs text-forest tabular-nums whitespace-nowrap shrink-0">
                {completedCount} / {model.milestones.length}
              </span>
            </div>

            <ol className="mt-4 space-y-2.5">
              {model.milestones.map((m) => {
                const isDone = Boolean(completedMilestones[m.step]);
                return (
                  <li
                    key={m.step}
                    className={`rounded-xl border p-3 transition-colors ${
                      isDone
                        ? 'border-forest/35 bg-sage/30'
                        : 'border-border-hairline bg-canvas'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">
                          0{m.step}. {m.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-muted">{m.detail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCompletedMilestones((prev) => ({
                            ...prev,
                            [m.step]: !isDone,
                          }))
                        }
                        className={`shrink-0 rounded-md px-2 py-1 font-mono text-[11px] font-medium cursor-pointer ${
                          isDone
                            ? 'bg-forest text-white'
                            : 'border border-border-hairline bg-surface text-ink-muted hover:text-ink'
                        }`}
                      >
                        {isDone ? 'Verified' : 'Mark Ready'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="rounded-2xl border border-border-hairline bg-surface p-6">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-ochre" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">
                Zero-Liability Maintenance Cover
              </h2>
            </div>
            <div className="mt-3 divide-y divide-border-hairline">
              {model.amcProtections.map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-0.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <span className="font-medium text-ink">{item.title}</span>
                  <span className="font-mono text-forest sm:text-right">{item.coverage}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 border-t border-border-hairline pt-3 text-[11px] text-ink-subtle">
              <IndianRupee className="h-3.5 w-3.5 text-forest shrink-0" aria-hidden="true" />
              <span>Payments-only agreement: inverter &amp; plant telemetry stays internal to operators.</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
