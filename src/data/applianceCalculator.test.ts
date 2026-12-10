import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateApplianceLoadSummary,
  createDefaultApplianceEntries,
  matchRecommendedTicketKw,
} from './applianceCalculator';

test('default household appliance mix calculates realistic daily, monthly, and annual units', () => {
  const entries = createDefaultApplianceEntries();
  const summary = calculateApplianceLoadSummary(entries);

  assert.ok(summary.totalItems > 0);
  assert.ok(summary.dailyUnitsKwh > 5);
  assert.equal(summary.monthlyUnitsKwh, Math.round(summary.dailyUnitsKwh * 30));
  assert.equal(summary.annualUnitsKwh, Math.round(summary.dailyUnitsKwh * 365));
  assert.equal(summary.estimatedMonthlyBillInr, Math.round(summary.monthlyUnitsKwh * 6.5));
  assert.ok(summary.recommendedKw >= 2);
  assert.match(summary.compactSummary, /kWh\/mo$/);
});

test('zero appliances clamps safely and still returns minimum 2 kW SolarGen tier', () => {
  const emptyEntries = createDefaultApplianceEntries().map((e) => ({ ...e, count: 0 }));
  const summary = calculateApplianceLoadSummary(emptyEntries);

  assert.equal(summary.totalItems, 0);
  assert.equal(summary.dailyUnitsKwh, 0);
  assert.equal(summary.monthlyUnitsKwh, 0);
  assert.equal(summary.recommendedKw, 2);
});

test('high commercial EV + multiple AC load scales up recommended ticket size', () => {
  const heavyEntries = createDefaultApplianceEntries().map((e) => {
    if (e.id === 'split_ac') return { ...e, count: 6, hoursPerDay: 8 };
    if (e.id === 'ev_charger') return { ...e, count: 3, hoursPerDay: 4 };
    return e;
  });
  const summary = calculateApplianceLoadSummary(heavyEntries);

  assert.ok(summary.annualUnitsKwh > 35000);
  assert.ok(summary.recommendedKw >= 20);
  assert.equal(matchRecommendedTicketKw(7500), 5);
  assert.equal(matchRecommendedTicketKw(120000), 50);
});
