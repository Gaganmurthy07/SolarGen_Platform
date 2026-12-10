import test from 'node:test';
import assert from 'node:assert/strict';
import type { RoleRegistrationRecord } from './authRoles';
import {
  buildBuyerDashboardModel,
  buildBuyerDispatchCurve,
  buildRenterDashboardModel,
  buildVendorDashboardModel,
  computeAdminCategoryBreakdown,
} from './dashboardMetrics';

const makeReg = (overrides: Partial<RoleRegistrationRecord>): RoleRegistrationRecord => ({
  id: 'reg-1',
  uid: 'u1',
  email: 'user@example.com',
  role: 'renter',
  housingStatus: 'not_applicable',
  subOption: 'rooftop_rental',
  status: 'active',
  planTitle: 'Rooftop rental',
  capacityKw: 5,
  payoutSummary: 'Fixed monthly rental · Payments-Only',
  ...overrides,
});

test('buildRenterDashboardModel enforces ₹0 setup cost and fixed monthly rent math', () => {
  const rooftop = buildRenterDashboardModel(makeReg({ subOption: 'rooftop_rental', capacityKw: 5 }));
  assert.equal(rooftop.setupFeeInr, 0);
  assert.equal(rooftop.isLandLease, false);
  assert.equal(rooftop.monthlyRentInr, 6000);
  assert.equal(rooftop.annualGuaranteedRentInr, 72000);
  assert.equal(rooftop.payoutRows[0].status, 'scheduled');

  const land = buildRenterDashboardModel(makeReg({ subOption: 'greenfield_rental', capacityKw: 50 }));
  assert.equal(land.isLandLease, true);
  assert.equal(land.monthlyRentInr, 42500);
});

test('buildBuyerDashboardModel calculates tariff savings and dispatch curve correctly', () => {
  const gov = buildBuyerDashboardModel(makeReg({ role: 'buyer', subOption: 'government_buyer', capacityKw: 25 }));
  assert.equal(gov.isGovernmentBuyer, true);
  assert.equal(gov.contractedKw, 25);
  assert.ok(gov.monthlySavingsInr > 0);
  assert.ok(gov.tariffDiscountPct >= 30);

  const curve = buildBuyerDispatchCurve(25, 'ev_peak_blend');
  assert.equal(curve.labels.length, 9);
  assert.equal(curve.solarKw.length, 9);
  assert.equal(curve.demandKw.length, 9);
});

test('buildVendorDashboardModel and computeAdminCategoryBreakdown summarize operations accurately', () => {
  const vendorModel = buildVendorDashboardModel(
    makeReg({ role: 'vendor', subOption: 'vendor_partner', capacityKw: 0 })
  );
  assert.ok(vendorModel.workOrders.length >= 3);
  assert.ok(vendorModel.hardwareChecks.every((h) => h.ready));

  const breakdown = computeAdminCategoryBreakdown([
    makeReg({ id: '1', role: 'investor', capacityKw: 10, status: 'active' }),
    makeReg({ id: '2', role: 'renter', capacityKw: 5, status: 'active' }),
    makeReg({ id: '3', role: 'buyer', capacityKw: 25, status: 'pending_review' }),
  ]);

  const investorRow = breakdown.find((b) => b.role === 'investor');
  const buyerRow = breakdown.find((b) => b.role === 'buyer');
  assert.equal(investorRow?.count, 1);
  assert.equal(investorRow?.totalKw, 10);
  assert.equal(buyerRow?.count, 1);
  assert.equal(buyerRow?.activeCount, 0);
});
