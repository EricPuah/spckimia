# Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Strict Owner-Provisioned Allowlist & Verified Auth**: Every document across `drivers`, `driverSicRecords`, `driverLicenseRecords`, `driverLeaves`, `trucks`, `maintenancePlans`, `truckMovementTypes`, `workshops`, `truckMovements`, `dieselCards`, `vehicleExpiryRecords`, `trailers`, `tanks`, `products`, `customers`, `customerSites`, `collectionPoints`, and `orders` belongs to `workspaceId == "shared_fleet"` (immutable), records `ownerId == request.auth.uid` on creation (immutable), and is accessible ONLY to verified users (`request.auth.token.email_verified == true`) who are either the primary owner (`ericpuah926@gmail.com`) or hold an explicit `active` record in `/authorizedUsers/{authEmailLower}`. Public self-signup and automatic domain-level login bypasses are completely disabled.
2. **Owner-Only Team Access Control (`/authorizedUsers/{userEmail}`)**:
   - Single-document `get` is permitted only for the primary owner (`isOwnerEmail()`) OR the signed-in user reading their own lowercase email record (`userEmail == authEmailLower()`).
   - `list`, `create`, `update`, and `delete` on `/authorizedUsers` are strictly restricted to the primary owner (`isOwnerEmail()`). Non-owner admins and dispatchers cannot view, list, create, promote, revoke, or delete team accounts.
   - Primary owner (`ericpuah926@gmail.com`) cannot be deleted, revoked, or downgraded to `dispatcher`.
   - Passwords are NEVER stored in Firestore or browser storage; member login credentials are created directly in Firebase Authentication via a secondary in-memory auth instance.
3. **Role-Gated Destructive Actions**: Deleting core fleet/master records (`drivers`, `driverSicRecords`, `driverLicenseRecords`, `trucks`, `maintenancePlans`, `truckMovementTypes`, `truckMovements`, `trailers`, `tanks`, `products`, `customers`, `customerSites`, `collectionPoints`) requires `isAdminUser()` (active admin or owner).
4. **Zero Unauthenticated Storage Exposure & Anti-Indexing**: Unauthenticated sessions keep zero fleet PII, NRIC/passport numbers, or diesel card PINs in memory or `localStorage`, and purge `spc_dispatch_workspace_*` keys on load and sign-out. `robots.txt` and `<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex">` prevent search engine indexing.
5. **Referential Existence, Strict Keys, Temporal Integrity & Terminal Locking**: All collections validate bounded keys/sizes (`data.keys().hasAll(...) && data.keys().hasOnly(...)`), enforce server timestamps (`request.time`), verify parent references via `existsAfter`, and lock `completed`/`cancelled` orders against edits.

## 2. Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `auth = null` attempting `get` or `create` on `/orders/ord_1` or inspecting `localStorage` before sign-in (zero PII/PINs present).
2. **Unverified Email Write**: `auth.token.email_verified = false` attempting to create `/drivers/drv_1`.
3. **Company Domain Self-Signup Bypass**: Verified `@spckimiahab.com` account without an active `/authorizedUsers` document attempting to read/write `/orders` or `/drivers`.
4. **Non-Owner Admin Team Access Escalation / Directory Scraping**: A non-owner `admin` or `dispatcher` attempting `list`, `create`, `update`, or `delete` on `/authorizedUsers`.
5. **Self-Authorization Escalation**: A non-owner user attempting to create or update `/authorizedUsers/{theirEmail}` with `status: 'active'` or `role: 'admin'`.
6. **Dispatcher Destructive Delete**: A `dispatcher` attempting to `delete` `/drivers/{id}`, `/trucks/{id}`, `/trailers/{id}`, `/tanks/{id}`, `/products/{id}`, or `/customers/{id}`.
7. **Owner Lockout / Ghost Field / Workspace Spoofing**: Any attempt to revoke/delete `ericpuah926@gmail.com`, inject unapproved fields (`password`, `isAdminApproved`), or mutate `ownerId`/`workspaceId`/`createdAt`.
8. **Invalid Specific Gravity / Tank Liter Bounds / Orphaned References / Terminal Bypass**: Out-of-bounds product SG, missing `siteId`/`driverId`/`truckId`, or editing `completed`/`cancelled` orders.
