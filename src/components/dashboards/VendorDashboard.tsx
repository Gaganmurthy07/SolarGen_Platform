import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  HardHat,
  IndianRupee,
  Search,
  Wrench,
} from 'lucide-react';
import type { RoleRegistrationRecord } from '../../data/authRoles';
import {
  buildVendorDashboardModel,
  type VendorJobStage,
} from '../../data/dashboardMetrics';
import { formatInrCompact } from '../../data/solarEconomics';

const STAGE_LABEL: Record<VendorJobStage, string> = {
  site_survey: 'Site Survey',
  hardware_setup: 'Hardware Setup',
  commissioned: 'Commissioned',
};

const NEXT_STAGE: Record<VendorJobStage, VendorJobStage> = {
  site_survey: 'hardware_setup',
  hardware_setup: 'commissioned',
  commissioned: 'commissioned',
};

export function VendorDashboard({
  registration,
}: {
  registration: RoleRegistrationRecord;
}) {
  const model = useMemo(() => buildVendorDashboardModel(registration), [registration]);
  const [workOrders, setWorkOrders] = useState(model.workOrders);
  const [stageFilter, setStageFilter] = useState<'all' | VendorJobStage>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hardwareChecks, setHardwareChecks] = useState(model.hardwareChecks);

  const filteredOrders = workOrders.filter((order) => {
    const matchesStage = stageFilter === 'all' || order.stage === stageFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      order.id.toLowerCase().includes(q) ||
      order.siteName.toLowerCase().includes(q) ||
      order.city.toLowerCase().includes(q);
    return matchesStage && matchesSearch;
  });

  const commissionedOrders = workOrders.filter((w) => w.stage === 'commissioned');
  const activeOrders = workOrders.filter((w) => w.stage !== 'commissioned');
  const earnedMilestonesInr = commissionedOrders.reduce((s, w) => s + w.milestonePayoutInr, 0);
  const queuedMilestonesInr = activeOrders.reduce((s, w) => s + w.milestonePayoutInr, 0);

  const advanceOrderStage = (id: string) => {
    setWorkOrders((prev) =>
      prev.map((order) =>
        order.id === id
          ? {
              ...order,
              stage: NEXT_STAGE[order.stage],
              sensorKitReady: true,
              scheduledDate:
                NEXT_STAGE[order.stage] === 'commissioned' ? 'Verified · Today' : order.scheduledDate,
            }
          : order
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-forest">Verified Installation &amp; AMC Partner</p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink">
              Vendor Field Operations &amp; Commissioning Workspace
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              {model.serviceScope} · {registration.payoutSummary}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-sage/40 px-3 py-1.5 font-mono text-xs font-medium text-forest whitespace-nowrap shrink-0">
            <HardHat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{registration.status === 'active' ? 'Verified Partner' : 'Under Review'}</span>
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border-hairline pt-5 sm:grid-cols-4 tabular-nums">
          <div>
            <p className="text-xs text-ink-subtle">Active Site Queue</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">{activeOrders.length}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Surveys &amp; EPC builds</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Sites Commissioned</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-forest">
              {commissionedOrders.length}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Grid-synced &amp; verified</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Settled Milestones</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ink">
              {formatInrCompact(earnedMilestonesInr)}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Cleared post-inspection</p>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">In-Progress Value</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-ochre">
              {formatInrCompact(queuedMilestonesInr)}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">Releases on commissioning</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-8 rounded-2xl border border-border-hairline bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-forest" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">
                Assigned Site Inspections &amp; Installations
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border-hairline bg-canvas p-1">
              {(['all', 'site_survey', 'hardware_setup', 'commissioned'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStageFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                    stageFilter === st ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {st === 'all' ? 'All' : STAGE_LABEL[st]}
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
              placeholder="Search work order or city..."
              aria-label="Filter vendor work orders"
              className="w-full rounded-lg border border-border-hairline bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink focus:border-forest focus:outline-none"
            />
          </div>

          {filteredOrders.length === 0 ? (
            <div className="mt-4 rounded-xl border border-border-hairline bg-canvas p-5 text-center text-xs text-ink-muted">
              No work orders match the active filter.
            </div>
          ) : (
            <>
              <div className="mt-4 space-y-3 md:hidden">
                {filteredOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-xl border border-border-hairline bg-canvas p-3.5 text-xs tabular-nums"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-ink">{order.id}</p>
                        <p className="mt-0.5 font-medium text-ink">{order.siteName}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold text-forest">
                          {formatInrCompact(order.milestonePayoutInr)}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">
                          {order.capacityKw} kW
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-hairline pt-2.5">
                      <span className="text-[11px] text-ink-muted">
                        {order.city} · {order.categoryLabel}
                      </span>
                      {order.stage === 'commissioned' ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-forest whitespace-nowrap shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Commissioned</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => advanceOrderStage(order.id)}
                          className="rounded-md bg-forest px-2.5 py-1 text-[11px] font-medium text-white hover:bg-forest-hover cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {order.stage === 'site_survey' ? 'Start Setup →' : 'Mark Commissioned ✓'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border-hairline text-ink-subtle">
                      <th className="py-2 pr-3 font-medium">Work Order</th>
                      <th className="py-2 pr-3 font-medium">Location</th>
                      <th className="py-2 pr-3 font-medium text-right">kW</th>
                      <th className="py-2 pr-3 font-medium text-right">Payout</th>
                      <th className="py-2 text-right font-medium">Stage Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {filteredOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-canvas/70">
                        <td className="py-3 pr-3">
                          <p className="font-mono font-semibold text-ink">{order.id}</p>
                          <p className="text-ink-muted">{order.siteName}</p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-medium text-ink">{order.city}</p>
                          <p className="text-[11px] text-ink-subtle">{order.categoryLabel}</p>
                        </td>
                        <td className="py-3 pr-3 text-right font-mono text-ink">{order.capacityKw}</td>
                        <td className="py-3 pr-3 text-right font-mono text-forest font-semibold">
                          {formatInrCompact(order.milestonePayoutInr)}
                        </td>
                        <td className="py-3 text-right">
                          {order.stage === 'commissioned' ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-forest">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Commissioned</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => advanceOrderStage(order.id)}
                              className="rounded-md bg-forest px-2.5 py-1 text-[11px] font-medium text-white hover:bg-forest-hover cursor-pointer whitespace-nowrap"
                            >
                              {order.stage === 'site_survey' ? 'Start Setup →' : 'Mark Commissioned ✓'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl border border-border-hairline bg-surface p-6">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-forest" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">
                Telemetry &amp; Hardware Readiness
              </h2>
            </div>
            <div className="mt-4 space-y-2.5">
              {hardwareChecks.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-border-hairline bg-canvas p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{item.component}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-subtle">{item.spec}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setHardwareChecks((prev) =>
                        prev.map((h) => (h.id === item.id ? { ...h, ready: !h.ready } : h))
                      )
                    }
                    className={`shrink-0 rounded-md px-2 py-1 font-mono text-[11px] font-medium cursor-pointer ${
                      item.ready
                        ? 'bg-forest text-white'
                        : 'border border-border-hairline bg-surface text-ink-muted'
                    }`}
                  >
                    {item.ready ? 'Ready' : 'Restock'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border-hairline bg-surface p-6">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-ochre" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">Dispatch Protocol</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              Complete site structural check, mount ACS712 telemetry nodes, and verify inverter grid-sync before marking any installation commissioned.
            </p>
            <p className="mt-3 flex items-center gap-1.5 border-t border-border-hairline pt-3 font-mono text-[11px] text-forest">
              <IndianRupee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Escrow payouts release upon customer &amp; telemetry verification.</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
