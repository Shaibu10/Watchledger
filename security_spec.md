# WatchLedger Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Strict Workspace Isolation & PII Protection**: Every document lives under `/users/{userId}/...` and requires `request.auth != null`, `request.auth.uid == userId`, `request.auth.token.email_verified == true`, and `ownerId == request.auth.uid`. Cross-user reads/lists/writes are strictly forbidden.
2. **Referential Integrity**: A `Shift` cannot be created unless its referenced `guardId` and `siteId` both exist under the same `/users/{userId}` workspace. A `PayrollLine` cannot be created unless its parent `PayrollReport` exists under the same `/users/{userId}`. A `RateHistoryEntry` requires its referenced `guardId` to exist.
3. **Immutable Audit & Ownership Fields**: `ownerId`, `createdAt`, `guardId`, `reportId` (where applicable) can never be altered after creation. `RateHistoryEntry` records are strictly append-only (no update/delete).
4. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must equal `request.time`.
5. **Terminal State Locking**: Once a `PayrollReport` reaches `status == 'paid'`, no further updates or deletions are allowed. Once a `PayrollLine` reaches `paymentStatus == 'paid'`, it cannot be reverted to `'pending'` or deleted.
6. **Numeric & String Bounds**: Hourly rates must be in `[0, 10000]`, shift hours in `[0, 24]`, breaks in `[0, 480]`, multipliers in `[1, 5]`, IDs match `^[a-zA-Z0-9_\-]+$` and length `<= 128`, and every string field has an explicit `.size()` bound.
7. **Strict Schema Keys (No Shadow Fields)**: Create enforces `hasAll` + `hasOnly`; update enforces `diff(existing()).affectedKeys().hasOnly(...)` inside named action branches wrapped by `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-Tenant Guard Read (PII Leak)**: Authenticated user `uid_B` attempts `GET /users/uid_A/guards/guard_1`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Admin/Owner Spoof**: Token has `uid: 'uid_A'` but `email_verified: false`, attempts `CREATE /users/uid_A/guards/guard_1`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Guard**: `CREATE /users/uid_A/guards/guard_2` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
4. **Identity Spoofing on Shift**: User `uid_A` creates `/users/uid_A/shifts/s1` with `ownerId: 'uid_B'`. Expected: `PERMISSION_DENIED`.
5. **Orphaned Shift Write**: User `uid_A` creates `/users/uid_A/shifts/s2` referencing non-existent `guardId: 'missing_guard'`. Expected: `PERMISSION_DENIED`.
6. **Negative Hourly Rate Poisoning**: User `uid_A` updates `hourlyRate: -50` on `/users/uid_A/guards/guard_1`. Expected: `PERMISSION_DENIED`.
7. **1MB Resource Poisoning in ID**: User `uid_A` attempts `CREATE /users/uid_A/sites/<1500_char_id>`. Expected: `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: User `uid_A` creates a `Shift` with `createdAt: '2020-01-01T00:00:00Z'` instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
9. **Immutable `createdAt` Tampering**: User `uid_A` updates a `Guard` changing `createdAt`. Expected: `PERMISSION_DENIED`.
10. **Terminal State Unlock Attack**: User `uid_A` updates a `PayrollReport` with existing `status: 'paid'` back to `status: 'draft'`. Expected: `PERMISSION_DENIED`.
11. **Rate History Tampering**: User `uid_A` attempts `UPDATE` or `DELETE` on `/users/uid_A/rateHistory/rh_1`. Expected: `PERMISSION_DENIED`.
12. **Value Poisoning on Whitelisted Update Key**: User `uid_A` updates `PayrollReport` with `status: 'hacked'` or `notes: <1000 chars>`. Expected: `PERMISSION_DENIED`.
