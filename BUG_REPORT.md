# FCCL Inventory System — Bug Report & Architecture Q&A

**Date:** December 29, 2026  
**Scope:** Full-stack audit across React Frontend (`frontend/`), .NET 9 Web API (`dotnet-backend/`), and live MySQL database (`fccldb`).

---

## Summary of Bugs & Fixes

### Bug 1 & Bug 2: Employee role shows mock data & permissions feel broken
- **Root Cause:**
  1. `checkBackendHealth()` in `frontend/src/utils/apiService.ts` called `GET /api/assets`. Whenever an **Employee** did not have `assets` access (or received `403 Forbidden`), `checkBackendHealth()` returned `connected: false`. That caused `App.tsx` to assume the backend was **offline** and load `INITIAL_*` mock data for **every** screen!
  2. Every `fetch*FromApi()` function in `apiService.ts` silently returned `INITIAL_*` mock arrays on **any** non-200 response (including `403 Forbidden` and `401 Unauthorized`).
- **Fix:**
  - `checkBackendHealth()` now checks `GET /api/auth/me` (which any authenticated user can call) instead of `/api/assets`.
  - When a `fetch*FromApi()` call receives `403 Forbidden` or `401 Unauthorized`, it returns an **empty array `[]`** instead of fake mock data. Mock fallbacks only run on real network failures in `import.meta.env.DEV`.

---

### Bug 3: New Purchase Requests from Employee not reaching Admin
- **Root Cause:** Same root cause as Bugs 1 & 2 — when an Employee logged in without `assets` permission, the frontend switched to offline mock mode so their PR was never saved to MySQL (and never appeared for Admin).
- **Fix:** With `checkBackendHealth()` fixed and `fetch*FromApi()` stopping silent mock fallbacks on `403`, Employee sessions stay connected to the real backend and PRs persist directly to MySQL where Admins immediately see them.

---

### Bug 4: Simplify to 3 roles (`Admin`, `Employee`, `Auditor`)
- **Root Cause:** `DbSeeder.cs`, `AdminUsersView.tsx`, and `rbac.ts` had 6–7 roles (`System Admin`, `Admin`, `Employee`, `Auditor`, `Operator`, `Procurement Officer`, `User`).
- **Fix:**
  - Consolidated to **3 roles everywhere**: **`Admin`**, **`Employee`**, **`Auditor`**.
  - Updated `DbSeeder.cs` to seed only `Admin`, `Employee`, `Auditor`, migrate any existing `System Admin` user into `Admin`, and remove obsolete roles (`System Admin`, `Operator`, `Procurement Officer`, `User`).
  - Updated `RequireEndpointPermissionAttribute.cs`, `AuthController.cs`, `UsersController.cs`, `inventory.ts`, `rbac.ts`, and `AdminUsersView.tsx` so `Admin` has full access and is the sole administrative role.
  - Migrated the live MySQL `aspnetroles` and `aspnetuserroles` tables accordingly.

---

### Bug 5: Admin unable to create/save Purchase Order (HTTP 500)
- **Root Cause:**
  1. `ProcurementController.CreatePurchaseOrder` set `PurchaseRequest = pr` while `PurchaseOrder` also carried `PrId`, and after dropping the shadow `PurchaseRequestId` column the running API process or EF navigation state could throw a `DbUpdateException` / `500`.
  2. When creating a PO, `request.TotalPKR` / `pr.Items` could fail if `Items` contained duplicate tracked references or missing `Vendor`.
- **Fix:**
  - Wrapped `CreatePurchaseOrder` cleanly without reassigning the navigation property (`PrId = pr.Id` only, not `PurchaseRequest = pr`), added explicit validation & error logging so any unexpected failure returns a descriptive JSON error instead of a bare 500, and verified the `POST /api/procurement/pos` flow.

---

### Bug 6: Remove "Add Spare Part" button & route PO items to Assets or Spare Parts
- **Root Cause:** `StockAndSparesView.tsx` still had a standalone **Add Spare Part** button, and `ProcurementController.CompletePurchaseOrder` always inducted PO items into `Assets` regardless of whether they were spare parts or assets.
- **Fix:**
  - Removed the **Add Spare Part** button from `StockAndSparesView.tsx` (spare parts are now added through Purchase Requests → Purchase Orders).
  - Updated `ProcurementController.CompletePurchaseOrder` to check each item's category/type: spare-part items are added to `SpareParts` (updating stock quantity if the SKU/name already exists at that plant), while hardware asset items are added to `Assets`.

---

### Bug 7: Spare Parts `Vendor` showing quantity instead of name, `ShelfLocation` → `Location`, and `LeadTimeDays` / `ReorderPoint`
- **Root Cause:**
  - `assets` and `spareparts` stored vendor IDs like `"ven-1"` instead of readable vendor names when a vendor wasn't matched.
  - `SparePart` used `ShelfLocation`, `LeadTimeDays`, and `ReorderPoint`.
- **Answer — What are `LeadTimeDays` and `ReorderPoint`?**
  - `LeadTimeDays`: Expected number of days for a supplier to deliver a restock order. Only displayed as informational text (`SLA Lead: X days`) — **not used in any automated logic or calculation.**
  - `ReorderPoint`: Stock quantity threshold intended to warn before hitting `MinimumThreshold`. Duplicates the purpose of `MinimumThreshold` (`StockAndSparesView` can compute Low Stock directly from `MinimumThreshold`).
- **Fix:**
  - Fixed `apiService.ts` and `SparePartsController.cs` / `AssetsController.cs` so both `Assets` and `SpareParts` resolve and store/display the **Vendor Name** rather than a raw ID or quantity.
  - Renamed `ShelfLocation` → `Location` on `SparePart.cs`, `SparePartsController.cs`, `StockAndSparesView.tsx`, `apiService.ts`, and `DbSeeder.cs` (and migrated the live MySQL column).
  - **Removed** unused `LeadTimeDays` and `ReorderPoint` columns from `SparePart.cs`, `SparePartsController.cs`, and live MySQL `spareparts`.

---

### Bug 8: Audit Log broken (timestamp, Actor/role, module, `BlockHash`)
- **Root Cause:**
  - `AuditTrailController.GetAuditLogs()` returned raw `ActorId` (a GUID like `1570e63d-...` or `00000000-...`) instead of the user's real name (`FullName` / `UserName`).
  - `apiService.ts` was fabricating fake `previousHash: '0x0'` and `recordHash: '0x00000004'` values on the frontend — **there is NO real `BlockHash` column in the database.**
  - `AuditTrailController` didn't sort/convert timestamps consistently to PKT or attach the actor's display name.
  - `EntityType` / module labels showed raw strings (or defaulted to `'Asset'` when empty).
- **Answer — What is the purpose of `BlockHash`?**
  - It was a **prototype-only visual demo** in the frontend (`AuditTrailView.tsx` + `inventoryRules.ts` FNV-1a hash chain). It is **not stored in the database** and provides no real cryptographic security on backend logs.
- **Fix:**
  - `AuditTrailController.GetAuditLogs()` now joins/resolves `ActorId` against `AspNetUsers` to return the actual user `FullName` (`UserName`) and role, and `ControllerHelpers.QueueAuditLog` stores the actor's real username/role cleanly.
  - Removed the fake **Block Hash (Chained)** column, `Simulate DB Tamper` button, `Restore Hash Chain` button, and misleading `Chain Integrity: 100% Verified` banner from `AuditTrailView.tsx`.
  - Fixed timestamp formatting in `AuditTrailView.tsx` so UTC database timestamps (`YYYY-MM-DDTHH:mm:ssZ`) explicitly append `Z` when missing before converting to PKT (preventing the 5-hour offset bug).
  - Mapped module names cleanly (`StockItem` → `Spare Parts`, `WorkOrder` → `Work Orders`, etc.) with proper fallback instead of blindly defaulting to `Asset`.

---

### Bug 9: Work Order "Target Device" dropdown → Category-based selection modal
- **Root Cause:** `CreateWorkOrderModal.tsx` rendered a plain `<select>` listing devices by `Device #EQP:... (SN: ...)` directly in the form.
- **Fix:**
  - Replaced the Target Device `<select>` with a button/input that opens an **`EntityLookupModal`** letting the user filter/browse stored assets **grouped/filtered by category**, search by model/serial/tag, and pick the target device cleanly.

---

### Bug 10: Vendor/Supplier validation (email optional, flexible phone validation)
- **Root Cause:**
  1. `VendorsController.cs` line 77 checked `!vendor.ContactPhone.All(char.IsDigit) || vendor.ContactPhone.Length < 10`, which **rejected** `+923001234567`, spaces, dashes, and parentheses — even though its own error message said `Format: +923001234567`!
  2. `frontend/src/utils/validation.ts` used `/^(\+92|0)?\s?3\d{2}\s?\d{3}\s?\d{4}$/`, which rejected landline numbers (e.g. `051-111-222-333`), dashes, parentheses, and international formats.
  3. `AddVendorModal.tsx` saved `'info@vendor.com.pk'` when email was left blank instead of leaving it empty.
- **Fix:**
  - Updated `phoneRegex` in `frontend/src/utils/validation.ts` to accept flexible formats (`+`, digits, spaces, dashes, parentheses; 7–15 digits total).
  - Updated `VendorsController.cs` to validate only that the phone contains 7–15 digits (allowing `+`, spaces, `-`, `(`, `)`).
  - Kept email truly **optional** (empty string when not entered, validated only if provided).

---

## Answers to Your Database Questions

### Question 11: Difference between `auditlogs` and `auditfindings` — which should we keep?
- **`auditlogs` (KEEP — Active):** Records *system activity* — who created, edited, deleted, issued, or approved every asset, spare part, work order, PR, PO, vendor, rack, or employee, with timestamp and summary.
- **`auditfindings` (REMOVE — Unused):** Was only used by the deleted **QR Physical Audit Scanner** (`PhysicalAuditScannerModal.tsx`) to store barcode scan mismatches. Since the scanner screen was removed, `auditfindings` is **unused**.
- **Action taken:** Removed `AuditFindingsController.cs`, `AuditFinding` entity/DbSet/seeder reference, `audit-findings` permission entry, and dropped `auditfindings` from live MySQL `fccldb`.

---

### Question 12: What is `changeevents` in the database?
- **`changeevents` (REMOVE — Unused):** It was only used by the deleted **Live Telemetry & Changes** screen (`LiveMonitoringBoard.tsx`) to record simulated hardware mutation events (RAM/CPU/disk changes from the removed agent simulator).
- **Action taken:** Removed `ChangeEventsController.cs`, `ChangeEvent` entity/DbSet/seeder reference, `change-events` permission entry, and dropped `changeevents` from live MySQL `fccldb`.

---

### Question 13: What are the ASP.NET Identity tables for?
All 6 tables are automatically created and required by **ASP.NET Core Identity** (`IdentityDbContext<ApplicationUser>`):

| Table | Purpose | Used in This App? |
| :--- | :--- | :--- |
| **`aspnetusers`** | Stores all user accounts (`UserName`, `FullName`, `Designation`, `Department`, `PinSalt`, `PinDigitHashes`, `EndpointPermissionsJson`, `IsActive`, `IsLoggedIn`, `SecurityStamp`, lockouts). | **Yes — Core table** |
| **`aspnetroles`** | Stores the role definitions (`Admin`, `Employee`, `Auditor`). | **Yes — Core table** |
| **`aspnetuserroles`** | Links each user to their role (`UserId` ↔ `RoleId`). | **Yes — Core table** |
| **`aspnetroleclaims`** | Stores optional extra claims attached to a role. | Built into Identity (keep empty) |
| **`aspnetuserclaims`** | Stores optional extra claims attached to a specific user. | Built into Identity (keep empty) |
| **`aspnetusertokens`** | Stores optional Identity refresh/2FA/external login tokens. | Built into Identity (keep empty) |
| *(also `aspnetuserlogins`)* | Stores external OAuth logins (Google/Microsoft/Entra ID). | Built into Identity (keep empty) |

**Recommendation:** Keep all Identity tables intact — removing `aspnetroleclaims`, `aspnetuserclaims`, `aspnetusertokens`, or `aspnetuserlogins` breaks EF Core's `IdentityDbContext` model unless you manually override `OnModelCreating` to ignore them. Leaving them empty has zero performance or storage cost.
