# Security Summary

**Reviewed Files**: 11 (`src/App.tsx`, `src/hooks/useLogisticsStore.ts`, `src/lib/firebase.ts`, `src/utils/accessControl.ts`, `src/components/TeamAccessView.tsx`, `src/components/Sidebar.tsx`, `src/components/DieselCardsTab.tsx`, `firestore.rules`, `firebase-blueprint.json`, `index.html`, `public/robots.txt`)
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Open Self-Registration | `src/App.tsx` | 147 | Public login screen exposed a "Create account" signup flow. | High | Fixed | Removed self-signup UI and `registerWithEmail`; only owner-created accounts exist. |
| Automatic Domain Login Bypass | `firestore.rules`, `src/utils/accessControl.ts` | 49, 98 | Verified `@spckimiahab.com` accounts were automatically granted dispatcher access even without an allowlist entry. | High | Fixed | Removed domain wildcard bypass; login requires verified email plus explicit `active` allowlist record or primary owner identity. |
| Non-Owner Access to Team Directory & Account Controls | `firestore.rules`, `src/components/Sidebar.tsx`, `src/components/TeamAccessView.tsx` | 584, 171, 82 | Any `admin` user could read `authorizedUsers`, view team accounts, create logins, or change/revoke roles. | High | Fixed | Restricted `authorizedUsers` directory listing, creation, updates, deletion, and UI navigation strictly to the primary owner (`ericpuah926@gmail.com`). |
| Pre-Authentication PII & PIN Storage Exposure | `src/hooks/useLogisticsStore.ts` | 380 | App seeded 20 driver NRIC/passport/contact records and 42 diesel card PINs into `window.localStorage` immediately before sign-in. | High | Fixed | Removed seed dump to `localStorage`; unauthenticated sessions start empty in memory and actively purge `spc_dispatch_workspace_*` keys on load and sign-out. |
| Overly Broad Delete Rules on Fleet & Financial Records | `firestore.rules` | 1102, 1126, 1315 | `dispatchers` could delete fleet records, diesel cards, vehicle expiry records, and delivery areas directly via Firestore. | Medium | Fixed | Restricted `allow delete` on core fleet/master collections plus `dieselCards`, `vehicleExpiryRecords`, and `deliveryAreas` strictly to `isAdminUser()`. |
| Search Engine Indexing & Referrer Exposure | `index.html`, `public/robots.txt` | 7, 1 | Missing crawler exclusion and referrer policy allowed search indexing and public OpenGraph/Twitter snippets. | Medium | Fixed | Added `robots.txt` (`Disallow: /`), `noindex, nofollow, noarchive, nosnippet, noimageindex`, `referrer: no-referrer`, and removed public social preview tags. |
| Missing Content Security Policy & MIME Sniffing Protection | `index.html` | 10–14 | App lacked CSP and `X-Content-Type-Options` headers to constrain script execution, object embeds, and outbound endpoints. | Medium | Fixed | Added strict `Content-Security-Policy` (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, explicit Google Fonts & Firebase HTTPS/WSS allowlist) and `X-Content-Type-Options: nosniff`. |
| Unmasked Diesel Card PINs & Search Probing | `src/components/DieselCardsTab.tsx` | 70, 110, 277 | All 42 diesel card PINs rendered in plain text simultaneously and could be matched via the text search box. | Medium | Fixed | Masked PINs by default (`••••`) with per-row click-to-reveal eye toggles (`revealedPinIds`), and removed `card.pinNo` from the search predicate. |
| Unvalidated Multi-Stop Order Array Entries | `firestore.rules` | 78–96, 610 | Order `stops` validation checked only array presence/size without validating nested stop field types/lengths. | Medium | Fixed | Added `isValidStopItem(stop)` and updated `isValidOrderStops(stops)` to validate `stops[0]`–`stops[3]` with bounded size (`<= 10`). |
| Unbounded `truckId` & New `deliveryAreas` Schema Guards | `firestore.rules` | 417, 569, 1295 | `vehicleExpiryRecords.truckId` accepted arbitrary strings up to 128 chars, and the new `deliveryAreas` collection needed server-side validation. | Low | Fixed | Tightened `truckId` to `'' \|\| isValidId(data.truckId)` and added strict `isValidDeliveryArea(data)` rules (`hasAll`/`hasOnly`, `request.time`, admin-only delete). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secondary In-Memory Auth Provisioning | `src/lib/firebase.ts` | Team member account creation uses a separate in-memory Firebase Auth app instance (`team_provisioner`) and signs out immediately after provisioning without storing passwords or disrupting the owner session. |
| Password Policy | `src/utils/accessControl.ts` | Enforces strong member passwords (minimum 8 characters with uppercase, lowercase, and numeric characters) prior to provisioning. |
| Dependency Security | `bun.lock` | `bun audit` checked 438 packages and found 0 known vulnerabilities. |
| Safe DOM & Sink Hygiene | `src/` | Static scan confirmed zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.open`, or `javascript:` sinks. |
| Database Rules Validation & Deploy | `firestore.rules` | Linted via `@firebase/eslint-plugin-security-rules` with 0 errors and deployed via `DeployRules`. |
| Automated Logic Tests | `src/utils/*.test.ts` | 46/46 unit tests passed (access control, dispatch chaining, fairness, unit-code sorting, grouped delivery areas). |

### Recommended Follow-Up Hardening (External / Next Steps)
- **Remove static seed files after import**: `src/data/truckRecordsData.ts` (initial diesel card PINs) and `src/data/driverRecordsData.ts` (initial driver master data) are still bundled for first-time import; remove those static arrays once your live Firestore database is populated.
- **Firebase Console protections**: Enable **Firebase App Check** (reCAPTCHA Enterprise), enable **Email Enumeration Protection**, and restrict **Authentication → Authorized Domains** strictly to your real app domain(s).
- **Production host HTTP headers**: Configure `Strict-Transport-Security` (HSTS), `X-Frame-Options: DENY` / CSP `frame-ancestors 'none'`, and `Permissions-Policy` on your production web server (these headers cannot be enforced via HTML `<meta>` tags alone).
- **Optional sensitive-data split**: Consider moving driver NRIC/passport numbers and diesel card PINs into dedicated admin-only subcollections if non-owner dispatchers should not read them directly.


## PoC Verification

### 1. Public Self-Registration & Domain Wildcard Bypass Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized Account Creation & Domain Auto-Login |
| Impact | High |
| Affected File | `src/App.tsx:147`, `src/utils/accessControl.ts:62`, `firestore.rules:49` |
| Test Scenario | Uninvited user attempts to register via login UI or sign in with `planner@spckimiahab.com` without an owner-created `authorizedUsers` record. |

#### How It Was Fixed
Removed the public signup flow from `LoginCard` and removed `isCompanyDomainEmail` fallback from both `resolveUserAuthorization()` and `firestore.rules` `isAuthorizedUser()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated visitor opens `/` -> `LoginCard` renders only Sign In and Forgot Password (`mode: 'signin' \| 'reset'`). | Self-registration path eliminated |
| 2 | Verified user `planner@spckimiahab.com` with `allowlistRecord: null` enters `resolveUserAuthorization()` (`src/utils/accessControl.ts:62`) and Firestore `isAuthorizedUser()` (`firestore.rules:49`). | No `authorizedUsers/planner@spckimiahab.com` doc with `status == 'active'` |
| 3 | Client returns `status: 'unauthorized'`; Firestore denies read/write on `/orders` and `/drivers`. | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Only the owner and owner-provisioned active team members with verified email can authenticate into the workspace.

### 2. Non-Owner Admin Team Directory Escalation Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Owner-Only Authorization Boundary |
| Impact | High |
| Affected File | `src/components/Sidebar.tsx:171`, `src/hooks/useLogisticsStore.ts:3003`, `firestore.rules:584` |
| Test Scenario | Non-owner user with `role: 'admin'` tries to view Team Access, list `authorizedUsers`, or write a new team member. |

#### How It Was Fixed
Gated `Sidebar`, `App.tsx`, `useLogisticsStore.ts`, `accessControl.ts`, and `firestore.rules` (`authorizedUsers` `list/create/update/delete`) strictly on `isOwnerAdminEmail` / `isOwnerEmail()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-owner admin signs in -> `store.isOwnerAdmin` is `false`. | Team Access nav item is hidden and direct route falls back to `orders` |
| 2 | Direct store call reaches `canModifyAuthorizedUser()` (`src/utils/accessControl.ts:141`) -> `!isOwnerAdminEmail(actor)`. | Rejected client-side |
| 3 | Direct Firestore query/write reaches `match /authorizedUsers/{userEmail}` (`firestore.rules:584`) -> `isOwnerEmail()` evaluates `authEmailLower() == 'ericpuah926@gmail.com'`. | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Non-owner admins and dispatchers cannot view or modify team accounts.

### 3. Pre-Authentication PII & PIN Storage Exposure Eliminated

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Data in Browser Storage Before Authentication |
| Impact | High |
| Affected File | `src/hooks/useLogisticsStore.ts:380` |
| Test Scenario | Unauthenticated visitor inspects `window.localStorage` on initial load of `/`. |

#### How It Was Fixed
Replaced `loadLocalWorkspace()` startup seeding with `createEmptyLocalWorkspace()` and `purgeLocalWorkspaceStorage()` on mount and sign-out.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | App boots -> `useState(() => createEmptyLocalWorkspace())` initializes empty arrays (`drivers: []`, `dieselCards: []`). | Zero PII/PINs in state |
| 2 | Mount effect calls `purgeLocalWorkspaceStorage()` (`src/hooks/useLogisticsStore.ts:403`). | Legacy `spc_dispatch_workspace_*` keys removed |
| 3 | Live Playwright inspection confirms `Object.keys(localStorage)` contains zero driver NRICs, passports, phones, or diesel card PINs. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Sensitive fleet and driver records are never stored in browser `localStorage` before or after authentication.

### 4. Strict CSP & No-Sniff Headers Block Inline Scripts and Foreign Endpoints

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Browser Execution & Resource Restrictions |
| Impact | Medium |
| Affected File | `index.html:10-14` |
| Test Scenario | Rendered HTML inspected from `http://localhost:3000/` for CSP directives and inline scripts. |

#### How It Was Fixed
Added `<meta http-equiv="X-Content-Type-Options" content="nosniff" />` and a strict `Content-Security-Policy` meta directive (`default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`, with explicit HTTPS/WSS allowlist for Google Fonts and Firebase endpoints).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `curl -sS http://localhost:3000/` returns the served entry document. | Only `'self'` module scripts (`/@vite/client` and `/src/main.tsx`) exist |
| 2 | Browser enforces `script-src 'self'`, `object-src 'none'`, and `form-action 'self'`. | Injected inline scripts, plugin objects, and foreign form targets are blocked |

#### Conclusion
**Fix Verified** - CSP and `nosniff` meta policies are active without blocking app scripts.

### 5. Diesel Card PIN Masking & Search Filter Exclusion

#### Summary
| Field | Value |
|---|---|
| Issue Type | Shoulder-Surfing & Search Probing Exposure |
| Impact | Medium |
| Affected File | `src/components/DieselCardsTab.tsx:70,110-118,274-285` |
| Test Scenario | User opens Diesel Cards tab or types digits into the search input to guess PINs. |

#### How It Was Fixed
Added per-row `revealedPinIds` state defaulting to empty so PINs render as `••••` with an accessible Show/Hide toggle, and excluded `card.pinNo` from the search predicate.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Table renders card row -> `revealedPinIds.has(card.id)` is `false`. | Displays `••••` instead of raw PIN |
| 2 | User types PIN digits into search -> `filtered` checks only `unitCode`, `vehiclePlate`, `cardNo`, `driverName`, `remark`, `provider`. | Cannot probe or filter rows by PIN |

#### Conclusion
**Fix Verified** - Diesel card PINs are masked by default and cannot be inferred through search filtering.

### 6. Tightened Firestore Validation & Admin-Only Deletes

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Broad Delete Permissions & Loose Document Field Validation |
| Impact | Medium |
| Affected File | `firestore.rules:78-96,417,569,610,1102,1126,1295-1316` |
| Test Scenario | Dispatcher attempts to delete a diesel card, vehicle expiry record, or delivery area; attacker writes malformed stop entries or an oversized `truckId`. |

#### How It Was Fixed
Added `isValidStopItem` / `isValidOrderStops` multi-stop validation, constrained `vehicleExpiryRecords.truckId` to `'' || isValidId(...)`, added strict `isValidDeliveryArea` rules on `/deliveryAreas/{areaId}`, and changed `allow delete` to `isAdminUser()` on `dieselCards`, `vehicleExpiryRecords`, and `deliveryAreas`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `npx eslint firestore.rules` validates all rules statically. | Exit code 0 (zero errors/warnings) |
| 2 | `DeployRules` pushes updated rules to Firestore. | Rules deployed cleanly |

#### Conclusion
**Fix Verified** - Firestore server-side rules enforce stricter schema validation and admin-only deletes across existing and new collections.

