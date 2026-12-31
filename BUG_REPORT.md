# FCCL Inventory System — Bug Report & Architecture Q&A

**Date:** December 31, 2026  
**Scope:** End-to-end audit and remediation across React 18 / TypeScript Frontend (`frontend/`), .NET 9 Web API (`dotnet-backend/`), and live MySQL 8.0 (`fccldb`).

---

## Summary of Bugs & Fixes

### Bug 1 & Bug 2: Employee role shows mock data & permissions feel broken
- **Root Cause:**
  1. `checkBackendHealth()` and `fetch*FromApi()` in `frontend/src/utils/apiService.ts` fell back to `INITIAL_*` mock arrays on offline/404/error responses, masking real backend failures and authorization states.
  2. Furthermore, `App.tsx` previously fired 12 unauthenticated API calls before sign-in and had no background sync loop.
- **Fix:**
  - Replaced pre-login health probes with JWT session hydration (`fetchCurrentUserFromApi` calling `GET /api/auth/me` only when a token exists) and added sequence-guarded `syncAllData` (syncs every 10 seconds when visible and on tab focus/visibility change).
  - Removed hardcoded `INITIAL_*` fallbacks from API fetchers and ensured API errors surface cleanly via error banners/toasts.

---

### Bug 3: Cross-User Visibility, Role Escalation & Plant Data Isolation
- **Root Cause:**
  1. `Auditor` users could execute write requests (`POST`/`PUT`/`DELETE`) on any module key granted in `User Access`.
  2. `Employee` users granted `procurement` or `workorders` could call Admin-only approval/PO/delete endpoints (`POST /api/procurement/prs/{id}/approve`, `PUT /api/workorders/{id}` with `Approved`, `POST /api/procurement/pos`).
  3. Non-admin `ApplicationUser.PlantId` stored slugs (`"plant-1"`) instead of matching MySQL plant `Guid`s, causing `CurrentUser.PlantIds` to be empty and disabling plant filtering (`PlantIds.Count == 0` showed all plants).
- **Fix:**
  - Added read-only enforcement for `Auditor` on non-GET/HEAD/OPTIONS requests inside `RequireEndpointPermissionAttribute.cs`.
  - Restricted approvals, PO issuance/completion/deletion, user management, and destructive deletes to `[Authorize(Roles = "Admin")]`.
  - Added `PlantCatalog` + `PlantsController` (`GET /api/plants`), mapped user plant slugs to `Guid` JWT claims on login/PIN-change (`plantScope: "all"` for Admins), tightened EF Core query filters in `ApplicationDbContext.cs`, and added role-appropriate defaults in `EndpointPermissionCatalog.cs`.

---

### Bug 4: Consolidate Roles Strictly to 3 (`Admin`, `Employee`, `Auditor`)
- **Root Cause:** Legacy `'System Admin'` references remained in `frontend/src/types/inventory.ts`, `rbac.ts`, `NavigationHeader.tsx`, `AdminUsersView.tsx`, and `LoginScreen.tsx`, while `UsersController.CreateUser` accepted arbitrary invalid role names (returning `201`).
- **Fix:**
  - Removed `'System Admin'` from `UserRole` and UI role switches, gave `Admin` full frontend and backend permissions, and enforced strict `Admin | Employee | Auditor` validation in `UsersController` (`CreateUser` & `UpdateUser`), returning `400 Bad Request` on invalid roles. Added `DELETE /api/users/{id}` (with self-delete guard and UI wiring) and converted `UsersController` queries to `CountAsync`/`ToListAsync`.

---

### Bug 5: Admin Purchase Request / Purchase Order Integrity & MySQL `DBNull` Crash
- **Root Cause:**
  1. Legacy MySQL rows in `purchaserequests` had `Justification = NULL` after column addition, throwing `InvalidCastException: Unable to cast object of type 'System.DBNull' to type 'System.String'` on `GET /api/procurement/prs`.
  2. `CreatePurchaseOrder` auto-created dummy vendors when `vendorId` didn't match, `DeletePurchaseOrder` didn't clean up child `Items` or revert `PR.Status`, and `VendorsController.Delete` allowed deleting vendors with active POs.
- **Fix:**
  - Made `PurchaseRequest.Justification` nullable in the domain model and normalized existing `NULL` values during `DbSeeder` schema reconciliation.
  - Enforced valid existing vendor lookup in `CreatePurchaseOrder`, prevented deleting `Completed` POs, cleaned up child `PurchaseOrderItems` and reverted PR status when deleting open POs, and blocked deleting vendors referenced by POs (`409 Conflict`).

---

### Bug 6: Bulk CSV Import & Spare Parts Routing
- **Root Cause:** `AssetInventoryView` had a mock placeholder "Import CSV" dialog and `AssetsController` had no `POST /api/assets/import` endpoint, while `BulkImportService.cs` split naively on commas and crashed on quoted values or nullable/enum columns.
- **Fix:**
  - Implemented RFC-style CSV parsing (`ParseCsvLine`) in `BulkImportService.cs` handling quoted commas/escaped quotes, enums, GUIDs, and invariant decimals/dates.
  - Added `POST /api/assets/import` in `AssetsController.cs` with row-by-row validation reporting and wired the real file upload + summary modal in `AssetInventoryView.tsx`.

---

### Bug 7: Spare Parts Over-Issue, Shelf Location Mapping & Removed Fields
- **Root Cause:** `SparePartsController.Issue` allowed issuing `999` units when only `2` remained (clamping stock to `0`), `updateStockItemApi` sent `shelfLocation` instead of `location`, and `StockAndSparesView.tsx` still displayed removed `Lead Time` / `Reorder` labels.
- **Fix:**
  - Rejected over-issue requests exceeding `CurrentQuantity` with `400 Bad Request` (`Insufficient stock`).
  - Updated `updateStockItemApi` to send `location`, synced `DbSeeder` to migrate legacy `ShelfLocation` -> `Location` and drop `LeadTimeDays`/`ReorderPoint`, and removed dead labels from `StockAndSparesView.tsx`.

---

### Bug 8: Audit Log Spoofing Prevention & Real Backend History
- **Root Cause:** `POST /api/audit-logs` trusted client-supplied `actorId` and `actorRole`, and `App.tsx` appended synthetic local hash-chain entries (`appendAuditLog`) instead of refreshing verified server audit logs.
- **Fix:**
  - Forced `AuditTrailController.AddAuditLog` to overwrite `ActorId` and `ActorRole` from the authenticated `_currentUser`.
  - Removed client-side `appendAuditLog` tamper/mock logic in `App.tsx` and refreshed audit logs directly from `/api/audit-logs`.

---

### Bug 9: Work Order Automated Spec Update Dead Code & Lookup Modal Props
- **Root Cause:** `WorkOrdersController.UpdateWorkOrder` assigned `existingOrder.Status = updatedWorkOrder.Status` **before** checking `existingOrder.Status != WorkOrderStatus.Approved`, making `ApplyAssetSpecChangesAsync` unreachable dead code; it also deserialized specs as `Dictionary<string, string>` (failing on integers like `"ramGb": 16`) and `createWorkOrderApi` omitted `plannedChangesJson`.
- **Fix:**
  - Captured `previousStatus` before updating, parsed `CustomSpecifications` with `JsonNode` supporting numeric and string values, and wired `plannedChangesJson` in `createWorkOrderApi`. Verified both Work Order `Create` lookup props (`CreateWorkOrderModal.tsx`) and automated Asset spec mutation (`16` -> `128`).

---

### Bug 10: Flexible Phone & Employee Contact Validation + Rack Overlap Guards
- **Root Cause:** Commit `398c550` restricted phone numbers to strictly 11 digits (breaking `+92 300 1234567` and `051-111-222-333`), `VendorsController.Update` and `EmployeesController.Update` skipped validation, `EmployeesController.Create` rejected phone-only contacts, `AssetsController` skipped rack U-slot overlap checks, `IssueAsset` accepted nonexistent employee IDs, and `RacksController.Delete` deleted racks with mounted assets.
- **Fix:**
  - Restored flexible 7–15 digit phone validation across `validation.ts`, `AddVendorModal.tsx`, `AddEmployeeModal.tsx`, `VendorsController.cs`, and `EmployeesController.cs` (both `Create` and `Update`).
  - Added server-side rack U-height/collision validation (`409 Conflict`), valid employee lookup on `IssueAsset` (`400 Bad Request`), and occupied rack / assigned employee delete guards (`409 Conflict`).

---

## Architecture & SQA Q&A

### Q1: Why was the app previously using In-Memory data instead of MySQL?
`dotnet-backend/src/FCCL.Inventory.Api/appsettings.json`, `dotnet-publish/appsettings.json`, and `DependencyInjection.cs` all defaulted `"UseInMemoryDatabase"` to `true` and pointed `DefaultConnection` to SQL Server LocalDB. All three now default to `"UseInMemoryDatabase": false` and `Server=localhost;Port=3306;Database=fccldb;Uid=fccl;Pwd=ChangeMe_Pass123!;`.

### Q2: How do legacy MySQL rows work safely after schema updates?
- `DbSeeder.EnsureUserSchemaUpToDateAsync` runs idempotent `INFORMATION_SCHEMA` checks on relational MySQL startups: it adds any missing columns safely, migrates `PinDigitHashesJson -> PinDigitHashes` and `ShelfLocation -> Location`, normalizes `NULL` values (`Justification`, `Department`, `Location`, `Designation`, `EndpointPermissionsJson`), drops unused `LeadTimeDays`/`ReorderPoint` columns, migrates legacy roles (`System Admin`, `User`, `Operator`, `Procurement Officer`), seeds missing canonical sites alongside the existing `MAIN` facility, and only drops legacy `auditfindings`/`changeevents` tables when row count is `0`.
- Remember that `auditfindings` and `changeevents` were removed earlier because physical barcode audit scanning and the simulated telemetry board were removed; no remaining UI screens call `/api/change-events`, `/api/audit-findings`, `/api/auth/users`, or `/api/departments`.

### Q3: How is multi-user authorization enforced?
1. **Authentication:** 6-digit partial PIN verification issues an 8-hour HMAC-SHA256 JWT containing `NameIdentifier`, `Role` (`Admin | Employee | Auditor`), `plantId` (canonical site `Guid`), `plantScope`, and `security_stamp`. Token revocation on logout, PIN change, deactivation, or user deletion invalidates existing tokens immediately via `JwtBearerEvents.OnTokenValidated`.
2. **RBAC + Per-User Endpoint Access:** `[RequireEndpointPermission("<key>")]` validates module toggles stored in `AspNetUsers.EndpointPermissionsJson`, forces `Auditor` accounts to read-only HTTP methods, and `[Authorize(Roles = "Admin")]` protects approvals, PO lifecycle actions, user management, and destructive deletes.
3. **Plant Isolation:** EF Core global query filters on all `IPlantScoped` entities restrict `Employee` and `Auditor` queries strictly to their assigned `PlantId` `Guid`, while `Admin` users hold `plantScope: "all"`.

### Q4: How do frontend unit tests run without `vitest`?
Both test suites ([inventoryRules.test.ts](file:///d:/Downloads/FCCL-Inventory-System-main%20(1)/FCCL-Inventory-System-main/frontend/src/utils/inventoryRules.test.ts) and [rbacAndProcurement.test.ts](file:///d:/Downloads/FCCL-Inventory-System-main%20(1)/FCCL-Inventory-System-main/frontend/src/utils/rbacAndProcurement.test.ts)) now run directly via `node:test` and `node:assert/strict` using `npm test` (`tsx --test`) with zero extra external dependencies.

---

### Q5: What performance optimizations were implemented in Phase 1?
1. **Manual Virtualization / Pagination:** `AssetInventoryView.tsx` now renders only 20 devices per page instead of the entire filtered list. This significantly reduces DOM node count and React re-render cost for plants with thousands of assets. Pagination controls (Previous / Next + page indicator) are provided below the table.
2. **Skeleton Loading:** New `SkeletonRow.tsx` component renders animated placeholder rows (`<div className="bg-slate-200 rounded animate-pulse">`) when `isLoading` is true, preventing layout shift and providing visual feedback while data populates.
3. **Debounced Search:** The search input now uses the existing `useDebouncedValue` hook (300ms delay), so filtering only triggers after the user stops typing for 300ms instead of on every keystroke. Page resets to `1` automatically when search changes.
4. **Pagination & Live Synchronization:** Added `currentPage` filter/search reset on `AssetInventoryView.tsx` (20 items/page + 300ms debounced search), paired with `BroadcastChannel('fccl-inventory-sync')`, `localStorage` storage-event notifications, and 5-second background polling across `App.tsx` and `AdminUsersView.tsx`.

---

### Bug 11–14: Transactional User+Employee Sync, Add-Employee Routing, WorkOrder Cost Removal, Spec Aliases & Audit Coverage
- **Root Causes Identified:**
  1. Creating a user in User Management only wrote `AspNetUsers`, omitting a linked `Employees` record (which also lacked a `Role` column), while Devices `"Add Employee"` and Drawer `"+ Employee (F-07)"` opened the standalone `AddEmployeeModal` instead of User Management.
  2. Unused `WorkOrders.Cost` (`costPKR`) still existed in the schema/entities/queries despite zero UI usage.
  3. Work Orders' `ApplyAssetSpecChangesAsync` failed to map human labels like `"RAM Capacity": "128 GB"` onto asset JSON spec keys (`"ramGb": 128`) and wasn't invoked when Admin immediately authorized a new Work Order; non-Admins could still see the `"Authorize Order"` / `"Approved"` controls in UI modals/dropdowns and bypass pre-approval checks.
  4. Recent Hangfire/ResponseCache additions broke builds (`Hangfire.Core` missing in `Infrastructure`, wrong `Hangfire.MySql` namespace, uncompilable `next(cts.Token)` in `Program.cs`), caused `JsonException` cycle crashes on `GET /api/assets` when serializing `AssignedEmployee` for ETag calculation, and risked 300s stale browser caches on Vendors/Racks/Categories.
  5. `403 Forbidden` denials (`[Authorize(Roles = "Admin")]`, `RequireEndpointPermission`, unauthorized approval attempts) and several user/auth/procurement mutations did not persist entries to `AuditLogs`.
- **Fixes Applied:**
  - **Transactional User+Employee:** Wrapped `UsersController.CreateUser` in `BeginTransactionAsync` creating `ApplicationUser` + role + linked `Employee` (including new `Employees.Role` column added via EF migration & `DbSeeder`), kept `Employees` synced on `UpdateUser`/`DeleteUser`, and configured `InMemoryEventId.TransactionIgnoredWarning` in `DependencyInjection.cs`.
  - **UI Routing:** Routed Devices `"Add Employee"` and Drawer `"+ Employee (F-07)"` directly to `AdminUsersView` with `openCreateUserTrigger` opening the Create User modal.
  - **WorkOrders Schema & Spec Aliases:** Removed `Cost`/`costPKR` across domain entities, EF contexts, seeders, EF migration (`EmployeeRoleAndDropWorkOrderCost`), and `apiService.ts`; dropped `WorkOrders.Cost` cleanly in live `fccldb`; added component alias + numeric unit normalization (`RAM Capacity` -> `ramGb`, `Storage Capacity` -> `storageGb`) and invoked spec mutation on immediate Admin `POST` authorization too.
  - **RBAC & Dashboard Routing:** Restricted Work Order `Authorize Order` / `Approved` status controls to `Admin` in FE and BE (`403` on unauthorized pre-approval/approval), while sorting `GetWorkOrders` and `GetPurchaseRequests` newest-first so employee-created requests surface immediately on Admin Dashboard.
  - **Build, Hangfire & Cache Synchronization Fix:** Added `Hangfire.Core` to `Infrastructure.csproj`, guarded Hangfire MySQL registration behind `!useInMemory`, fell back to async task dispatch in `NotificationService` when `JobStorage.Current == null`, fixed `Program.cs` timeout middleware, added `ReferenceHandler.IgnoreCycles` + `Cache-Control: private, no-cache` in `AssetsController.GetAssets`, and switched `VendorsController`/`RacksController`/`CategoriesController` to `NoStore = true` so CRUD updates never serve stale browser caches.
  - **Audit Logging:** Added `AuditAuthorizationMiddlewareResultHandler` and denial/mutation audit logs across `RequireEndpointPermissionFilter`, `WorkOrdersController`, `ProcurementController`, `UsersController`, and `AuthController`.

### Q6: How do multi-user sync, transactions, and 403 audit logging interact?
Every mutation broadcasts a sync event (`BroadcastChannel` + `localStorage` ping) to other open tabs on the same client while `App.tsx` and `AdminUsersView.tsx` refresh state every 5 seconds and on window focus/visibility, backed by `NoStore`/`no-cache` HTTP headers so browsers never mask DB writes. User creation (`POST /api/users`) runs inside a single `IDbContextTransaction` covering `AspNetUsers`, `AspNetUserRoles`, `Employees`, and `AuditLogs`. Both controller-level approval rejections and global `[Authorize(Roles = "Admin")]` / `[RequireEndpointPermission]` `403` denials flush `AuditLogs` via `IApplicationDbContext.SaveChangesAsync()` before returning `403`.

