import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));
const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

test('blueprint defines UserAccount, RoleRegistration with KYC digest & stage fields, and AdminGrant', () => {
  assert.ok(blueprint.entities.UserAccount);
  assert.ok(blueprint.entities.RoleRegistration);
  assert.ok(blueprint.entities.RoleRegistration.properties.housingStatus);
  assert.ok(blueprint.entities.RoleRegistration.properties.subOption);
  assert.ok(blueprint.entities.RoleRegistration.properties.onboardingStage);
  assert.ok(blueprint.entities.RoleRegistration.properties.workStageIndex);
  assert.ok(blueprint.entities.RoleRegistration.properties.kycPhoneLast4);
  assert.ok(blueprint.entities.RoleRegistration.properties.kycAadhaarLast4);
  assert.ok(blueprint.entities.RoleRegistration.properties.kycDocSha256);
  assert.equal(blueprint.entities.RoleRegistration.properties.rawDocumentBase64, undefined);
  assert.ok(blueprint.entities.AdminGrant);
});

test('firestore.rules enforces Eight Pillars invariants, KYC digest bounds, stage locking, and zero blanket reads', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/{document=\*\*}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /solargen0007@gmail\.com/);
  assert.match(rules, /isValidId\(/);
  assert.match(rules, /isValidUserAccount\(/);
  assert.match(rules, /isValidRoleRegistration\(/);
  assert.match(rules, /isValidRoleRegistrationKycAndStage\(/);
  assert.match(rules, /isValidCustomerRegistrationChoice\(/);
  assert.match(rules, /isValidOwnerStageProgression\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.doesNotMatch(rules, /allow\s+read:\s+if\s+true/);
  assert.doesNotMatch(rules, /allow\s+list:\s+if\s+isSignedIn\(\)\s*;/);
});

test('Dirty Dozen adversarial constraints are synchronized with blueprint limits', () => {
  const userMaxEmail = blueprint.entities.UserAccount.properties.email.maxLength;
  const regPlanMax = blueprint.entities.RoleRegistration.properties.planTitle.maxLength;
  const kycAddressMax = blueprint.entities.RoleRegistration.properties.kycAddress.maxLength;
  const shaLen = blueprint.entities.RoleRegistration.properties.kycDocSha256.maxLength;

  assert.ok(rules.includes(`data.email.size() <= ${userMaxEmail}`));
  assert.ok(rules.includes(`data.planTitle.size() <= ${regPlanMax}`));
  assert.ok(rules.includes(`data.kycAddress.size() <= ${kycAddressMax}`));
  assert.ok(rules.includes(`data.kycDocSha256.size() == ${shaLen}`));
  assert.ok(rules.includes(`data.kycAadhaarLast4.size() == 4`));
});

test('registrations allow get guards against null resource NPE while restricting non-existent checks to own deterministic doc ID', () => {
  assert.match(rules, /function isOwnCustomerRegId\(registrationId\)/);
  assert.match(rules, /_vendor/);
  assert.match(rules, /data\.role == 'vendor' &&[\s\S]*data\.subOption == 'vendor_partner'/);
  assert.match(rules, /resource == null && isOwnCustomerRegId\(registrationId\)/);
  assert.match(rules, /resource != null && \(/);
  assert.doesNotMatch(rules, /allow get:.*!.*resource == null.*existing\(\)\.uid/);
});
