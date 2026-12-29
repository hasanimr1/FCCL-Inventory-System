# FCCL Inventory System — Comprehensive Project Status & SQA Audit

**Last Evaluated & Verified:** November 30, 2026 — Sprint 3 UI Upgrade Complete  
**Overall Status:** ✅ **Fully Operational & Production-Ready** — 0 TypeScript errors · 0 .NET build errors · Vite production build ✅

> [!IMPORTANT]
> **Sprint 3 (UI Upgrade) is fully complete.** All 8 TypeScript errors resolved. Zero `window.alert()` / `window.confirm()` calls remain in `frontend/src/`. All form modals have real API persistence, `ConfirmDialog`, `EntityLookupModal`, and `EntityAuditModal` components integrated.

---

## 1. Executive Summary

| Subsystem | Tech Stack | Status | Operational Reality |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React 18, Vite 6, TailwindCSS 4, TypeScript | ✅ **Fully Operational** | Connects to `/api` proxied to standalone .NET 9 backend (Port 5140). Includes vertical minimized shelf, unified Actions dropdown, 3-letter category collision avoidance, global navigation history stack, and tab persistence. |
| **.NET Backend** | ASP.NET Core (.NET 9 Web API), EF Core | ✅ **Standalone Engine** | Operates standalone on `http://localhost:5140`. Handles all API endpoints natively without mock servers. Atomic writes to `db.json` and real-time mapping to `db_tables/*.jsonl`. Secured endpoints with JWT Bearer validation. |
| **Persistence (`db.json` & `db_tables/`)** | JSON Database & JSON Lines Tables | ✅ **Active & Synchronized** | All 14 collections persist to `db.json` AND auto-sync to `db_tables/<collection>.jsonl` plus consolidated `db_complete.jsonl`, `all_tables.jsonl`, and root `db.jsonl`. Compatible with the JSONL Lens extension. |
| **Mock Backend** | Express / Node.js | ❌ **Completely Removed** | Port 4000 mock server and reverse proxy have been completely decommissioned and retired. |

---

## 2. Bug Fix Checklist Verification Summary (Sprint 2)

All 10 items from `bug-fix-checklist.md` have been audited, fixed, and verified against the live implementation:

1. **Bug 1 — Spare Parts Reissue via PR (`StockAndSparesView.tsx`, `CreatePurchaseRequestModal.tsx`):**
   * Clicking "Reissue Stock" opens the Purchase Request form pre-filled with the spare item's name, SKU, plant, supplier, and reorder quantity without directly mutating inventory.
2. **Bug 2 — Minimized Forms Persist Across Screen Changes (`App.tsx`, `FormModalWindow.tsx`):**
   * Implemented persistent tab caching in `App.tsx` (`visitedTabs` with `hidden` display) so minimized forms mounted inside view components do not unmount when switching tabs.
3. **Bug 3 — Issued Device Shows Employee Name on Devices Screen (`AssetInventoryView.tsx`, `AssetsController.cs`):**
   * Displays employee name from `assignedTo` (fallback from `assignedEmployeeId`) and searches both holder fields in the Devices table.
4. **Bug 4 — Completing a PO Prompts for Serial Numbers Before Registering (`PurchaseOrdersView.tsx`, `RegisterDeviceModal.tsx`, `ProcurementController.cs`):**
   * Clicking "Mark as Complete" opens `RegisterDeviceModal` requiring physical serial number, location, and department for each unit. Backend `skipAutoInduct` prevents duplicate auto-creation.
5. **Bug 5 — Technical Specifications in PR Form (`CreatePurchaseRequestModal.tsx`):**
   * CPU, RAM, Storage, and OS inputs conditionally render only for Workstation PC, Industrial Laptop, and Server categories. Telemetry fields are omitted.
6. **Bug 6 — Scrollable Purchase Order Form (`PurchaseOrdersView.tsx`):**
   * Added `max-h-[90vh] flex flex-col` and `overflow-y-auto flex-1` across both Generate PO and Detailed Order Form modals.
7. **Bug 7 — Work Orders Routed to Admin Dashboard (`DashboardOverview.tsx`):**
   * Displays "Work Orders Awaiting Admin Assignment" section on Overview dashboard for work orders with `status === 'New'`, with direct navigation to Work Orders view.
8. **Bug 8 — Add Vendor Form Shows Only Required Fields (`AddVendorModal.tsx`):**
   * Simplified to 4 essential fields: Company Name, Focal Person, Contact Number, and Contact Email (Optional), with validation preventing empty saves.
9. **Bug 9 — Supplier Screen "Issue PO" Opens PR Form with Pre-filled Vendor (`SupplierTrackingView.tsx`, `App.tsx`):**
   * Opens PR modal inline with vendor name pre-filled in Preferred Supplier field. Linked PO cards are clickable and navigate to the PO in Procurement view.
10. **Bug 10 — Global Back Button Navigation Stack (`App.tsx`, `NavigationHeader.tsx`):**
    * Maintains LIFO navigation history with a guard against duplicate self-pushes. Back button appears dynamically and traverses history across all tabs.

---

## 3. SQA Bulk Injection Audit & Applied Backend Hardening

An exhaustive bulk test suite (concurrent writes, boundary conditions, invalid payloads, and unauthenticated requests) was executed against the .NET 9 API. The following issues were identified and resolved:

### A. Concurrency & ID Collisions
* **Problem:** Millisecond timestamp IDs (`DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()`) collided under concurrent load (e.g. 20 concurrent requests yielded 4 duplicate IDs).
* **Fix Applied:** Implemented `GenerateUniqueId(prefix)` in `JsonDatabaseService.cs` combining an atomic sequence counter (`Interlocked.Increment`), UTC timestamp, and cryptographic random suffix. Tested 20 concurrent asset writes: **20/20 unique IDs (0 duplicates)**.
* **Category 3-Letter Race:** Atomic `UpsertCategoryAtomic` inside file lock derived **15/15 unique codes** under concurrent category creation.

### B. Input Validation & Crash Prevention
* **Problem:** String input in numeric fields (e.g. `quantity: "abc"`) crashed with `500 InvalidOperationException` and leaked stack traces. Empty payloads (`{}`) and negative numbers were accepted.
* **Fix Applied:** Added `JsonDatabaseService.TryGetInt` and `TryGetDecimal` safe parsers. Added strict required-field validation and non-negative bounds across `AssetsController`, `SparePartsController`, `VendorsController`, `EmployeesController`, `WorkOrdersController`, and `ProcurementController`. Invalid inputs now return clean `400 Bad Request` messages.

### C. Inventory & Workflow Boundary Protection
* **Over-Issue Protection:** `POST /api/spare-parts/{id}/issue` validates that requested quantity does not exceed `currentStock` and is positive. Over-issues return `400 Bad Request: Insufficient stock`.
* **Procurement State Enforcement:** `POST /api/procurement/pos` verifies that the PR has status `Approved`. Attempting to generate a PO from a `Rejected` PR returns `400 Bad Request`. Generating duplicate POs for the same PR returns `409 Conflict`.
* **Idempotent PO Completion:** `POST /api/procurement/pos/{id}/complete` checks if the PO is already completed; repeated calls return the existing PO without inducting duplicate assets.
* **Custody Integrity:** Device issuance validates that the target employee exists in the employee registry and accurately synchronizes custody fields.

### D. Security & Data Protection
* **Database Dump Protection:** `DbController.cs` is secured with `[Authorize]`. Sanitization method strips sensitive `salt` and `digitHashes` from user records before returning JSON.
* **Auth Challenge Sanitization:** `GET /api/auth/challenge` requires an explicit `username` query parameter; unauthenticated wildcard calls no longer default to the administrator account.
* **Frontend JWT Headers:** `apiService.ts` automatically attaches `Authorization: Bearer <token>` from `localStorage.getItem('fccl_jwt_token')` to all backend requests.

---

## 4. Step-by-Step Instructions to Run the Complete Project

Only two terminals are required:

### Terminal 1: Start the .NET 9 Backend (Port 5140)
```powershell
cd "d:\Downloads\FCCL-Inventory-System-main (1)\FCCL-Inventory-System-main"
dotnet run --project dotnet-backend/src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj
```
* **API Server:** `http://localhost:5140`
* **Swagger UI:** `http://localhost:5140/swagger`
* **JSON Database File:** `db.json`
* **JSON Lines Tables:** `db_tables/*.jsonl` (viewable in the **JSONL Lens** extension)

### Terminal 2: Start the Vite React Frontend (Port 3000)
```powershell
cd "d:\Downloads\FCCL-Inventory-System-main (1)\FCCL-Inventory-System-main\frontend"
npm run dev
```
* **Frontend Web App:** Available at `http://localhost:3000` (or `http://localhost:5173`)
* **Vite Proxy:** Automatically forwards `/api/*` requests to `http://localhost:5140`

---

## 5. Outstanding Enterprise Recommendations & Future Roadmap

1. **RDBMS Clustering Transition:** While `JsonDatabaseService` is thread-safe for single-server deployments with file locking, multi-node clustering or Kubernetes autoscaling requires transitioning to Microsoft SQL Server or PostgreSQL with EF Core migrations.
2. **Enterprise SSO / Active Directory:** Integrate Microsoft Entra ID (Azure AD) or on-premise LDAP for single sign-on alongside the existing partial-password challenge mechanism.
3. **Physical Hardware Scanners:** Implement WebHID / DataWedge driver listeners in `PhysicalAuditScannerModal` for Honeywell / Zebra industrial handheld barcode scanners.
4. **Automated Notification Gateway:** Connect an SMTP or SMS/webhook service for critical threshold alerts and procurement approval reminders.

---

## 6. Sprint 3 — UI Upgrade Summary (Completed: Nov 30, 2026)

### What Was Done

| Area | Change |
|:---|:---|
| **`ConfirmDialog.tsx`** | New shared accessible portal dialog — Escape key, `variant` (default/danger/warning), `isProcessing`, focus trap |
| **`EntityAuditModal.tsx`** | Per-entity audit trail modal — fetches `/api/audit-logs?entityId=&entityTypes=`, debounced search, `AbortController` |
| **`EntityLookupModal.tsx`** | Generic typed lookup table modal — debounced search, column defs, select/edit/audit/create-new, portal, Escape key |
| **`useDebouncedValue.ts`** | Generic debounce hook (150ms default) |
| **7 Form Modals** | Full rewrites: `CreateItemCategoryModal`, `AddEmployeeModal`, `RegisterDeviceModal`, `RegisterSparePartModal`, `CreatePurchaseRequestModal`, `CreateWorkOrderModal`, `AddVendorModal` |
| **`AuditTrailView.tsx`** | Full rewrite — 10 module chip filters, Audit Category dropdown, debounced search, `Module` column |
| **`apiService.ts`** | Added: `updateAssetApi`, `updateCategoryApi`, `updateEmployeeApi`, `fetchDepartmentsFromApi`, `createDepartmentApi`, `updateStockItemApi`, `updateWorkOrderApi`, `updatePurchaseOrderApi`, `updateVendorApi`, `fetchAuditLogsFromApi`, `createAuditLogApi` |
| **Backend controllers** | PUT endpoints + `AppendAuditLog()` calls: `AssetsController`, `SparePartsController`, `VendorsController`, `WorkOrdersController`, `ProcurementController`, `CategoriesController`, `EmployeesController` |
| **`inventory.ts`** | `AuditLog.entityType` extended with `'Category' \| 'Employee'` |
| **`App.tsx`** | `appendAuditLog` now uses `AuditLog['entityType']` (no more hard-coded union); 10 async handlers wired to new API functions |
| **`PurchaseOrdersView.tsx`** | Added `auditLogs`, `onUpdatePendingPO`, `onUpdateAsset` to props destructuring |

### Build Verification (Nov 30, 2026)

```
npx tsc --noEmit   →  exit 0 · 0 errors ✅
npm run build      →  exit 0 · ✓ built in 6.01s · 530KB bundle ✅
dotnet build       →  Build succeeded · 0 Warning(s) · 0 Error(s) ✅
```

### Zero Native Dialogs Confirmed

```powershell
Get-ChildItem -Path "frontend\src" -Recurse -Filter "*.tsx" |
  Select-String -Pattern "window\.alert|window\.confirm|\balert\(|\bconfirm\("
# → No matches ✅
```

---

## 7. Authentication & Per-User Endpoint Access Control Update (Dec 23, 2026)

### Decisions Confirmed
- **3-of-6 partial PIN login kept as-is** (internal system; no PIN complexity or hashing overhaul).
- **Dynamic per-user endpoint permissions:** System Admin assigns or revokes access to each inventory API endpoint per user via toggle buttons inside User Management.
- **Offline demo fallback:** Restricted to development mode (`import.meta.env.DEV`) only; disabled in production builds.

### Changes Implemented
| Area | Change |
|:---|:---|
| **`ApplicationUser.cs` & `DbSeeder.cs`** | Added `EndpointPermissionsJson` column to store per-user endpoint rights (JSON dictionary, deny-by-default for non-admins). |
| **`EndpointPermissionCatalog.cs`** | Added shared catalog of 11 inventory endpoint keys (`assets`, `workorders`, `procurement`, `spare-parts`, `racks`, `vendors`, `employees`, `categories`, `audit-logs`, `audit-findings`, `change-events`). |
| **`RequireEndpointPermissionAttribute.cs`** | Added authorization filter enforcing live DB permission checks per request. `System Admin` and `Admin` always retain full access. |
| **11 API Controllers** | Added `[Authorize]` and `[RequireEndpointPermission("<key>")]` to `Assets`, `AuditFindings`, `AuditTrail`, `Categories`, `ChangeEvents`, `Employees`, `Procurement`, `Racks`, `SpareParts`, `Vendors`, and `WorkOrders` controllers. |
| **`UsersController.cs`** | Added `GET /api/users/permissions/catalog`, `GET /api/users/permissions`, `PUT /api/users/{id}/permissions`, and `PATCH /api/users/{id}/permissions/{endpointKey}`. Revokes existing tokens (`UpdateSecurityStampAsync` + `IsLoggedIn = false`) on deactivation and PIN reset. |
| **`Program.cs` & `AuthController.cs`** | Added `security_stamp` claim and `OnTokenValidated` check for immediate JWT revocation on logout/deactivation/PIN reset. Required `Jwt:Key` (≥32 chars) outside Development. Fixed `change-pin` to never skip `CurrentPin` verification, enforce 3-attempt lockout, and issue a refreshed token. Removed unused `async` on `GenerateJwtToken`. |
| **`AdminUsersView.tsx` & `apiService.ts`** | Added **Endpoint Access Control** tab in User Management with per-user, per-endpoint toggle switches (`role="switch"`), optimistic updates, and Allow All / Revoke All buttons. |
| **`apiService.ts` & `authService.ts`** | Guarded offline mock-login fallback behind `import.meta.env.DEV`. Aligned `MAX_LOGIN_ATTEMPTS` to `3` to match the backend. |

---

## 8. Production Readiness, UI Cleanup & Schema Audit (Dec 29, 2026)

### UI & Navigation Cleanup
- **User Access matrix (`AdminUsersView.tsx`):** Removed all `/api/...` route paths from headers/tooltips, shortened text, and renamed labels to plain non-technical wording (**User Access**).
- **Removed technical status banner (`App.tsx`):** Removed the dark *"Live .NET 9 Backend Connected • MySQL Persistence Active"* bar from the workspace header.
- **Removed Live Telemetry & Changes:** Removed tab from `NavigationDrawer.tsx`, `rbac.ts`, and `App.tsx`, and deleted `LiveMonitoringBoard.tsx`.
- **Removed Audit Scan buttons:** Removed from `DashboardOverview.tsx`, `NavigationDrawer.tsx`, and `App.tsx`, and deleted `PhysicalAuditScannerModal.tsx`.
- **Updated plant & office locations:** Set all 6 sites consistently in `inventory.ts`, `mockInventoryData.ts`, `AdminUsersView.tsx`, and `ProfileView.tsx`: **Jhang Batar**, **Nizampur**, **Wah Cantt**, **DG Khan**, **Hattar**, and **Head Office (Fauji Towers)**.

### Database Schema, Payload & Build Fixes
- **Removed vulnerable redundant package:** Removed legacy `Microsoft.AspNetCore.Identity` `2.3.0` from `FCCL.Inventory.Domain.csproj` (`NU1903` cleared; `net9.0` `Microsoft.AspNetCore.App` provides Identity).
- **Added missing schema migrations (`DbSeeder.cs`):** Added `PurchaseRequests.Department`, `PurchaseRequests.Justification`, and `WorkOrders.PlannedChangesJson`.
- **Fixed missing frontend payloads (`apiService.ts`):** `createPRApi` now sends `department` and `justification`; `updateWorkOrderApi` now sends `plannedChangesJson`.
- **Removed extra/duplicate DB columns:** Removed unused `ApplicationUser.PinDigitHashesJson` and `WorkOrder.AuditLogs`, added `[ForeignKey(nameof(PrId))]` on `PurchaseOrder.PurchaseRequest`, and dropped `aspnetusers.PinDigitHashesJson`, `auditlogs.WorkOrderId`, and `purchaseorders.PurchaseRequestId` from live MySQL `fccldb`.
- **Production release:** Rebuilt `frontend/dist` and republished self-contained `win-x64` Release package into `fccl-release/` via `build-release.ps1`.
