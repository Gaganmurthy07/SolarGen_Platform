import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  INVESTOR_HOUSING_OPTIONS,
  LOGIN_ROLES,
  getBuyerOptions,
  getInvestorOptionsForHousing,
  getRenterOptions,
  isValidCustomerOptionSelection,
  isValidEmail,
  isValidOtpCode,
  mapPathwayToRole,
  resolveRegistrationForRole,
  type RoleRegistrationRecord,
} from './authRoles';

test('login role selector exposes strictly the 5 required roles', () => {
  assert.deepEqual(
    LOGIN_ROLES.map((r) => r.label),
    ['Investors', 'Renter', 'Buyer', 'Vendor', 'Admin']
  );
});

test('maps homepage category cards to matching login roles', () => {
  assert.equal(mapPathwayToRole('invest'), 'investor');
  assert.equal(mapPathwayToRole('rent'), 'renter');
  assert.equal(mapPathwayToRole('buy'), 'buyer');
});

test('exposes exact investor options for Having own house vs Not having own house', () => {
  assert.deepEqual(
    getInvestorOptionsForHousing('own_house').map((o) => o.label),
    [
      'Greenfield investment',
      'Rooftop investment of own house',
      'Rooftop investment of rented house',
    ]
  );

  assert.deepEqual(
    getInvestorOptionsForHousing('no_own_house').map((o) => o.label),
    [
      'Greenfield investment',
      'Rooftop investment of rented house',
    ]
  );

  assert.equal(
    isValidCustomerOptionSelection({
      role: 'investor',
      housingStatus: 'no_own_house',
      subOption: 'rooftop_own_house',
    }),
    false
  );
});

test('exposes exact renter and buyer account options', () => {
  assert.deepEqual(
    getRenterOptions().map((o) => o.label),
    ['Rooftop rental', 'Greenfield rental']
  );
  assert.deepEqual(
    getBuyerOptions().map((o) => o.label),
    ['Government buyer', 'Private buyer']
  );

  assert.equal(
    isValidCustomerOptionSelection({
      role: 'renter',
      housingStatus: 'not_applicable',
      subOption: 'rooftop_rental',
    }),
    true
  );
  assert.equal(
    isValidCustomerOptionSelection({
      role: 'buyer',
      housingStatus: 'not_applicable',
      subOption: 'government_buyer',
    }),
    true
  );
  assert.equal(
    isValidCustomerOptionSelection({
      role: 'vendor',
      housingStatus: 'not_applicable',
      subOption: 'vendor_partner',
    }),
    true
  );
  assert.equal(
    isValidCustomerOptionSelection({
      role: 'admin',
      housingStatus: 'not_applicable',
      subOption: 'admin_ops',
    }),
    false
  );
});

test('every customer account option has an existing image asset and highlight line', () => {
  const allOptions = [
    ...INVESTOR_HOUSING_OPTIONS,
    ...getInvestorOptionsForHousing('own_house'),
    ...getRenterOptions(),
    ...getBuyerOptions(),
  ];

  for (const item of allOptions) {
    assert.ok(item.imagePath.startsWith('/src/assets/images/'), `Expected asset path for ${item.label}`);
    const diskPath = path.resolve(process.cwd(), item.imagePath.slice(1));
    assert.ok(fs.existsSync(diskPath), `Missing image asset on disk: ${diskPath}`);
    if ('highlightLine' in item) {
      assert.ok(item.highlightLine.trim().length > 0, `Expected highlightLine for ${item.label}`);
    }
  }
});

test('validates email format and 6-digit OTP format strictly', () => {
  assert.equal(isValidEmail('user@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidOtpCode('482910'), true);
  assert.equal(isValidOtpCode('48291'), false);
  assert.equal(isValidOtpCode('48a910'), false);
});

test('resolves previously registered role directly and blocks suspended or unregistered roles', () => {
  const records: RoleRegistrationRecord[] = [
    {
      id: 'u1_investor',
      uid: 'u1',
      email: 'investor@example.com',
      role: 'investor',
      housingStatus: 'own_house',
      subOption: 'greenfield_investment',
      status: 'active',
      planTitle: 'Greenfield investment · 5 kW',
      capacityKw: 5,
      payoutSummary: 'Quarterly dividends',
    },
    {
      id: 'u1_renter',
      uid: 'u1',
      email: 'investor@example.com',
      role: 'renter',
      housingStatus: 'not_applicable',
      subOption: 'rooftop_rental',
      status: 'suspended',
      planTitle: 'Rooftop rental',
      capacityKw: 3,
      payoutSummary: 'Monthly rent',
    },
  ];

  const activeInvestor = resolveRegistrationForRole({
    email: 'INVESTOR@example.com ',
    role: 'investor',
    registrations: records,
  });
  assert.ok(activeInvestor);
  assert.equal(activeInvestor.planTitle, 'Greenfield investment · 5 kW');

  assert.equal(
    resolveRegistrationForRole({
      email: 'investor@example.com',
      role: 'renter',
      registrations: records,
    }),
    null
  );

  assert.equal(
    resolveRegistrationForRole({
      email: 'investor@example.com',
      role: 'buyer',
      registrations: records,
    }),
    null
  );

  const adminMatch = resolveRegistrationForRole({
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    role: 'admin',
    registrations: [],
  });
  assert.ok(adminMatch);
  assert.equal(adminMatch.role, 'admin');
});
