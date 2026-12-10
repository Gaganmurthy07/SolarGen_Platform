# SolarGen Firestore Security Specification

## 1. Data Invariants
1. **User Isolation & Identity Integrity**: `/users/{userId}` can only be read or created/updated when `request.auth.uid == userId`, `request.auth.token.email_verified == true`, and `incoming().uid == request.auth.uid`.
2. **Customer & Vendor Self-Enrollment & Stage Guard**: Authenticated users may self-enroll for `investor`, `renter`, `buyer`, or `vendor` with valid housing/pathway combinations under `/registrations/{uid}_{role}`, and may only advance `onboardingStage` / `workStageIndex` forward while `status == 'active'` and not already `'completed'`. They cannot escalate to `admin`. Non-existent registration existence checks (`resource == null`) are strictly restricted to the caller's own deterministic `{uid}_{role}` document IDs or verified admins.
3. **Zero Cloud Raw Document / Full Aadhaar Storage**: Firestore `/registrations` permits only masked 4-digit suffixes (`kycPhoneLast4`, `kycAadhaarLast4`) and the 64-char SHA-256 verification digest (`kycDocSha256`). Raw government document bytes and full 12-digit Aadhaar numbers are rejected by size/pattern rules and never persisted in Firestore.
4. **Immutable Audit Fields**: `uid`, `email`, `role`, `createdAt`, and `kycDocSha256` cannot be altered by non-admin owners after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **No Cost-Explosion List Queries**: `allow list` never invokes `get()` or `exists()` and strictly constrains `resource.data.uid == request.auth.uid`, `resource.data.email == request.auth.token.email`, or bootstrapped verified admin email `solargen0007@gmail.com`.

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read** on `/users/u1` (`request.auth == null`).
2. **Unverified email read/write** on `/users/u1` (`request.auth.token.email_verified == false`).
3. **Cross-user PII read** on `/users/u2` by `u1` (`request.auth.uid == 'u1'`).
4. **Identity spoofing on create** `/users/u1` with `{ uid: 'u2', ... }`.
5. **Ghost field injection (Shadow Update)** adding `{ rawDocumentBase64: '...' }` or `{ isAdmin: true }`.
6. **Privilege escalation self-grant** creating `/registrations/u1_admin` by non-admin `u1`.
7. **Self-promotion in admins collection** creating `/admins/u1` by non-admin `u1`.
8. **Spoofed admin email** with `email: 'solargen0007@gmail.com'` and `email_verified: false`.
9. **Blanket list scraping** querying `/registrations` without owner equality constraint.
10. **Path ID poisoning & full Aadhaar injection** injecting `kycAadhaarLast4: '123456789012'` or `/users/${'a'.repeat(500)}`.
11. **Timestamp spoofing** creating `/registrations/u1_investor` with client-provided `createdAt` not equal to `request.time`.
12. **Terminal state bypass** mutating a `'suspended'` registration or downgrading a `'completed'` onboardingStage without admin authorization.
