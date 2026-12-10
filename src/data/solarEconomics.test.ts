import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOMER_SMART_PROTECTION,
  PATHWAYS,
  calculateTicketMetrics,
  formatIndianLakhs,
} from './solarEconomics';

test('ticket sizing matches benchmark values for 2 kW and 5 kW', () => {
  const twoKw = calculateTicketMetrics(2);
  assert.equal(twoKw.investmentLakhs, 1.2);
  assert.equal(twoKw.annualUnitsKwh, 3000);
  assert.equal(twoKw.illustrativeAnnualBillSavingsInr, 40000);

  const fiveKw = calculateTicketMetrics(5);
  assert.equal(fiveKw.investmentLakhs, 3);
  assert.equal(fiveKw.annualUnitsKwh, 7500);
  assert.equal(fiveKw.illustrativeAnnualDividendMinInr, 20000);
  assert.equal(formatIndianLakhs(fiveKw.investmentLakhs), '₹3 L');
});

test('rejects invalid non-positive ticket sizes', () => {
  assert.throws(() => calculateTicketMetrics(0));
  assert.throws(() => calculateTicketMetrics(-5));
});

test('includes all 3 customer pathways and 6 smart-grid protection capabilities', () => {
  assert.deepEqual(
    PATHWAYS.map((p) => p.id),
    ['invest', 'rent', 'buy']
  );
  assert.equal(CUSTOMER_SMART_PROTECTION.length, 6);
});
