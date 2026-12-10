import { useMemo, useState } from 'react';
import { Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import {
  LOGIN_ROLES,
  getRoleDefinition,
  isValidEmail,
  normalizeEmail,
  type RegistrationStatus,
  type RoleRegistrationRecord,
  type UserRole,
} from '../../data/authRoles';
import { computeAdminCategoryBreakdown } from '../../data/dashboardMetrics';
import {
  adminDeleteRegistrationFromFirestore,
  adminSaveRegistrationToFirestore,
} from '../../lib/firebase';
import { getOtpAuthHeaders } from '../../lib/otpSession';

export function AdminDashboard({
  authProvider,
  adminRecords,
  adminLoading,
  onRecordsChange,
}: {
  authProvider: 'google' | 'email_otp';
  adminRecords: RoleRegistrationRecord[];
  adminLoading: boolean;
  onRecordsChange: (updater: (prev: RoleRegistrationRecord[]) => RoleRegistrationRecord[]) => void;
}) {
  const [adminSearch, setAdminSearch] = useState('');
  const [adminRoleFilter, setAdminRoleFilter] = useState<UserRole | 'all'>('all');
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [adminError, setAdminError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('investor');
  const [newPlanTitle, setNewPlanTitle] = useState('Shared Solar Farm · 5 kW');
  const [newCapacityKw, setNewCapacityKw] = useState('5');
  const [newPayoutSummary, setNewPayoutSummary] = useState('Quarterly dividend payouts');
  const [newStatus, setNewStatus] = useState<RegistrationStatus>('active');
  const [savingAdminRecord, setSavingAdminRecord] = useState(false);

  const categoryBreakdown = useMemo(
    () => computeAdminCategoryBreakdown(adminRecords).filter((c) => c.role !== 'admin'),
    [adminRecords]
  );

  const handleAdminEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const cleanEmail = normalizeEmail(newEmail);
    if (!isValidEmail(cleanEmail)) {
      setAdminError('Please enter a valid customer or vendor email address.');
      return;
    }

    setSavingAdminRecord(true);
    try {
      const payload = {
        email: cleanEmail,
        role: newRole,
        status: newStatus,
        planTitle: newPlanTitle.trim() || `${getRoleDefinition(newRole).label} plan`,
        capacityKw: Number(newCapacityKw) || 0,
        payoutSummary: newPayoutSummary.trim() || 'Active SolarGen schedule',
      };

      let saved: RoleRegistrationRecord;
      if (authProvider === 'google') {
        saved = await adminSaveRegistrationToFirestore(payload);
      } else {
        const res = await fetch('/api/registrations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getOtpAuthHeaders(),
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save registration.');
        saved = data.registration;
      }

      onRecordsChange((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
      setNewEmail('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to enroll registration.');
    } finally {
      setSavingAdminRecord(false);
    }
  };

  const handleAdminDelete = async (id: string) => {
    setAdminError(null);
    try {
      if (authProvider === 'google') {
        await adminDeleteRegistrationFromFirestore(id);
      } else {
        const res = await fetch(`/api/registrations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: {
            ...getOtpAuthHeaders(),
          },
        });
        if (!res.ok) throw new Error('Failed to remove registration.');
      }
      onRecordsChange((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to remove record.');
    }
  };

  const filteredAdminRecords = adminRecords.filter((rec) => {
    const matchesRole = adminRoleFilter === 'all' || rec.role === adminRoleFilter;
    const matchesStatus = adminStatusFilter === 'all' || rec.status === adminStatusFilter;
    const q = adminSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      rec.email.toLowerCase().includes(q) ||
      rec.planTitle.toLowerCase().includes(q);
    return matchesRole && matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-forest">Platform Operations Control</p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-ink">
              Category Overview &amp; Account Approvals
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-forest/30 bg-sage/40 px-3 py-1.5 font-mono text-xs font-medium text-forest whitespace-nowrap shrink-0">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{adminRecords.length} total accounts</span>
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border-hairline pt-5 sm:grid-cols-4 tabular-nums">
          {categoryBreakdown.map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() => setAdminRoleFilter(item.role)}
              className="rounded-xl border border-border-hairline bg-canvas p-4 text-left transition-colors hover:border-forest/60 cursor-pointer"
            >
              <p className="text-xs text-ink-subtle">{item.label}</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-ink">{item.count}</p>
              <p className="mt-1 font-mono text-[11px] text-forest">
                {item.activeCount} active · {item.totalKw} kW
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">
              Registered Role Directory
            </h2>
            <p className="text-xs text-ink-muted">
              Enroll, filter, or remove Investors, Renters, Buyers, Vendors, and Admin operators
            </p>
          </div>
          <span className="font-mono text-xs text-ink-subtle tabular-nums">
            Showing {filteredAdminRecords.length} of {adminRecords.length}
          </span>
        </div>

        {adminError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            {adminError}
          </div>
        )}

        <form
          onSubmit={handleAdminEnroll}
          className="mt-5 flex flex-wrap items-end gap-3 border-t border-border-hairline pt-5"
        >
          <div className="min-w-[200px] flex-[2]">
            <label htmlFor="enroll-email" className="block text-xs font-medium text-ink-muted">
              User Email
            </label>
            <input
              id="enroll-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="user@example.com"
              className="mt-1 w-full rounded-lg border border-border-hairline bg-canvas px-3 py-2 text-xs text-ink focus:border-forest focus:outline-none"
            />
          </div>
          <div className="w-[120px] shrink-0">
            <label htmlFor="enroll-role" className="block text-xs font-medium text-ink-muted">
              Role
            </label>
            <select
              id="enroll-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="mt-1 w-full rounded-lg border border-border-hairline bg-canvas px-2.5 py-2 text-xs text-ink focus:border-forest focus:outline-none"
            >
              {LOGIN_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[190px] flex-[2]">
            <label htmlFor="enroll-plan" className="block text-xs font-medium text-ink-muted">
              Plan Summary
            </label>
            <input
              id="enroll-plan"
              type="text"
              value={newPlanTitle}
              onChange={(e) => setNewPlanTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-hairline bg-canvas px-3 py-2 text-xs text-ink focus:border-forest focus:outline-none"
            />
          </div>
          <div className="w-[78px] shrink-0">
            <label htmlFor="enroll-kw" className="block text-xs font-medium text-ink-muted">
              kW
            </label>
            <input
              id="enroll-kw"
              type="number"
              min={0}
              max={10000}
              value={newCapacityKw}
              onChange={(e) => setNewCapacityKw(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-hairline bg-canvas px-2.5 py-2 font-mono text-xs text-ink tabular-nums focus:border-forest focus:outline-none"
            />
          </div>
          <div className="w-[118px] shrink-0">
            <label htmlFor="enroll-status" className="block text-xs font-medium text-ink-muted">
              Status
            </label>
            <select
              id="enroll-status"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as RegistrationStatus)}
              className="mt-1 w-full rounded-lg border border-border-hairline bg-canvas px-2.5 py-2 text-xs text-ink focus:border-forest focus:outline-none"
            >
              <option value="active">Active</option>
              <option value="pending_review">Pending</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <div className="shrink-0">
            <button
              type="submit"
              disabled={savingAdminRecord}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest px-4 py-2 text-xs font-medium text-white hover:bg-forest-hover cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savingAdminRecord ? 'Saving...' : 'Enroll'}</span>
            </button>
          </div>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-hairline pt-5">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={adminSearch}
              onChange={(e) => setAdminSearch(e.target.value)}
              placeholder="Filter by email or plan..."
              aria-label="Filter registered accounts"
              className="w-full rounded-lg border border-border-hairline bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink focus:border-forest focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAdminRoleFilter('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  adminRoleFilter === 'all'
                    ? 'bg-ink text-white'
                    : 'bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                All Roles
              </button>
              {LOGIN_ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setAdminRoleFilter(r.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    adminRoleFilter === r.id
                      ? 'bg-ink text-white'
                      : 'bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by status"
              value={adminStatusFilter}
              onChange={(e) => setAdminStatusFilter(e.target.value as 'all' | RegistrationStatus)}
              className="rounded-md border border-border-hairline bg-canvas px-2.5 py-1 text-xs text-ink focus:border-forest focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending_review">Pending</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {adminLoading ? (
          <div className="mt-4 space-y-2">
            <div className="h-10 rounded-lg bg-sage/60 animate-pulse" />
            <div className="h-10 rounded-lg bg-sage/60 animate-pulse" />
          </div>
        ) : filteredAdminRecords.length === 0 ? (
          <p className="mt-5 text-sm text-ink-muted">
            No matching registered accounts yet. Use the Enroll form above to add a registered Investor, Renter, Buyer, or Vendor.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-hairline text-ink-subtle">
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium text-right">kW</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredAdminRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-canvas/70">
                    <td className="py-2.5 pr-4 font-medium text-ink">{rec.email}</td>
                    <td className="py-2.5 pr-4 text-ink-muted">
                      {getRoleDefinition(rec.role).label}
                    </td>
                    <td className="py-2.5 pr-4 text-ink-muted">{rec.planTitle}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-ink">
                      {rec.capacityKw}
                    </td>
                    <td className="py-2.5 pr-4 text-forest font-medium">{rec.status}</td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${rec.email}`}
                        onClick={() => handleAdminDelete(rec.id)}
                        className="inline-flex items-center justify-center rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
