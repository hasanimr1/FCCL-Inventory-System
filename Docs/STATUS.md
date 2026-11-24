# FCCL Inventory System — Comprehensive Status & Architecture Tracker

**Last Evaluated & Verified:** November 24, 2026  
**Overall Status:** ✅ **Fully Operational & Standalone (.NET 9 Engine Operating Alone with Direct `db.json` & `db_tables/*.jsonl` Real-Time Synchronization)**

---

## 1. Executive Summary

| Subsystem | Tech Stack | Status | Operational Reality |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React 18, Vite 6, TailwindCSS 4, TypeScript | ✅ **Fully Operational** | Connects to `/api` proxied to standalone .NET 9 backend (Port 5140). Features unified Actions dropdown, vertical minimized shelf, 3-letter collision avoidance, and auto-reset modals. |
| **.NET Backend** | ASP.NET Core (.NET 9 Web API), EF Core | ✅ **Standalone Engine** | Operates standalone on `http://localhost:5140`. Handles all API endpoints natively without any reverse proxy. Performs live atomic updates to `db.json` and real-time mapping to `db_tables/*.jsonl`. |
| **Persistence (`db.json` & `db_tables/`)** | JSON Database & JSON Lines Tables | ✅ **Active & Synchronized** | All 14 collections (users, plants, vendors, racks, employees, assets, stockItems, workOrders, changeEvents, auditFindings, auditLogs, purchaseRequests, purchaseOrders, itemCategories) persist to `db.json` AND auto-sync to `db_tables/<collection>.jsonl`. Compatible with the JSONL Lens extension. |
| **Mock Backend** | Express / Node.js | ❌ **Completely Removed** | Port 4000 mock server and reverse proxy have been completely decommissioned and retired. |

---

## 2. Key Architecture & Feature Implementations

### A. Real-Time Dual Persistence: `db.json` & `db_tables/*.jsonl`
1. **Mock Backend Elimination:**
   - Removed reverse proxy routing (`app.Map("/api/{**path}", ...)`) in `Program.cs`.
   - The .NET backend is the sole server handling all API endpoints.
2. **Thread-Safe `JsonDatabaseService` with Real-Time JSONL Mapping:**
   - Located in `FCCL.Inventory.Infrastructure.Services.JsonDatabaseService`.
   - Whenever any entity is created, modified, or deleted, `SaveInternal` atomically writes to `db.json` AND immediately synchronizes:
     1. Individual collection tables into `db_tables/<collection>.jsonl` (e.g. `assets.jsonl`, `itemCategories.jsonl`, `workOrders.jsonl`).
     2. **Complete Unified Database Table** into `db_tables/db_complete.jsonl`, `db_tables/all_tables.jsonl`, and root `db.jsonl`. This consolidates all 68+ records from all 14 database collections into a single viewable file with `_table` tagging, allowing the **JSONL Lens** extension to view the complete database in rows and columns without slicing.
     3. Schema normalization across records ensures consistent column alignment so no fields appear missing or ragged in JSONL Lens.
   - Uses non-locking `FileShare.ReadWrite` streams so files can remain open in VS Code / JSONL Lens without access-denied locks.
3. **Complete Native .NET Controllers:**
   - `AuthController.cs`: Partial-password challenges (`GET`/`POST /api/auth/challenge`) and login (`POST /api/auth/login`) with SHA-256 position hashing and JWT issuance.
   - `AssetsController.cs`: Hardware register listing, search, creation, updates, and employee device issuance (`POST /api/assets/{id}/issue`).
   - `WorkOrdersController.cs`: Maintenance orders creation and status lifecycle updates.
   - `ProcurementController.cs`: PR submission, manager approval, PO issuance, and automated asset induction upon PO completion.
   - `SparePartsController.cs`: Stock inventory, restocking, and spare part issuance.
   - `VendorsController.cs`, `EmployeesController.cs`, `CategoriesController.cs`, `AuditTrailController.cs`, and `DbController.cs`.

### B. Devices Module Overhaul (`AssetInventoryView.tsx`)
1. **Unique Item Code Display:**
   - Removed sequential device numbers (`#1`, `#2`); the table displays the unique Item Code (`asset.assetTag`, e.g. `AST-SVR-00491`) next to the online/offline status pill.
2. **Streamlined Table Columns:**
   - Removed `Serial Number`, `Rack Position`, and `Cost (PKR)` columns from the table. Serial numbers remain saved in `db.json` and visible in the device Inspect Modal.
3. **Unified Single Actions Dropdown Menu:**
   - Replaced multiple individual buttons with a single **"Actions ▾"** dropdown button.
   - Clicking opens a menu featuring:
     1. **View Details & Specs:** Opens detailed device modal with specifications, telemetry, and room placement.
     2. **Print Device Label & QR:** Opens the printable QR tag label modal.
     3. **Issue Device to Employee:** Opens the custody handover form.
   - Includes outside-click event listeners for seamless closing.

### C. Form UX & Bug Fixes
1. **Item Category 3-Letter Duplicate Code Check & Collision Avoidance (`CreateItemCategoryModal.tsx`):**
   - Automatically derives unique 3-letter codes from category names (e.g. `CAT-VIB`).
   - If the same 3 letters already exist in another category, it automatically avoids collision by analyzing alternative acronyms, syllables, or systematic letter shifts (e.g. `CAT-IBR`), ensuring no two categories share the same 3-letter code.
   - Validation strictly guards against duplicate 3-letter entries in both frontend and backend.
2. **Button Label Cleanup (Work Order, Spare Part, Vendor):**
   - Removed redundant extra `+` sign from the "Create Work Order" button in `WorkOrdersView.tsx` (`+ + Create Work Order` $\rightarrow$ `Create Work Order`).
   - Removed redundant extra `+` sign from the "Add Spare Part" button in `StockAndSparesView.tsx` (`+ + Add Spare Part` $\rightarrow$ `Add Spare Part`).
   - Removed redundant extra `+` sign from the "Add Vendor" button in `SupplierTrackingView.tsx` (`+ + Add Vendor` $\rightarrow$ `Add Vendor`).
3. **Vertical Minimized Tabs Shelf & Animation (`FormModalWindow.tsx`):**
   - **Resting state:** Minimized tabs stack neatly in the bottom-left corner with an indicator pill (`N Minimized Forms · Hover to browse shelf`).
   - **Hover state:** Hovering over the stack smoothly fans out the minimized tabs **vertically** into an organized line/shelf rising upwards from the bottom-left. Users can view titles, restore any tab, or close tabs.
4. **Modal State Reset on Close:**
   - Closing any modal strictly resets its size state to `'normal'`. When reopened, forms always open in normal view rather than remaining minimized.

### D. Dashboard Status Indicator Update
- Updated the backend connectivity badge in `App.tsx` to:
  **`Live .NET 9 Backend Connected • .NET 9 Engine (Port 5140) • db.json File Persistence Active • Assets: {count} • Work Orders: {count} • Spares: {count}`**.

---

## 3. Step-by-Step Instructions to Run the Complete Project

Only two terminals are required:

### Step 1: Start the .NET 9 Backend (Port 5140)
Open a terminal in the project root:
```powershell
cd "d:\Downloads\FCCL-Inventory-System-main (1)\FCCL-Inventory-System-main"
dotnet run --project dotnet-backend/src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj
```
* **Backend API:** `http://localhost:5140`
* **Interactive Swagger UI:** `http://localhost:5140/swagger`
* **JSON Database File:** `db.json` in root
* **JSON Lines Tables:** `db_tables/*.jsonl` (viewable in the **JSONL Lens** extension)

### Step 2: Start the Vite React Frontend (Port 3000)
Open a second terminal in the project root:
```powershell
cd "d:\Downloads\FCCL-Inventory-System-main (1)\FCCL-Inventory-System-main\frontend"
npm run dev
```
* **Frontend Web App:** Available at `http://localhost:3000` (or `http://localhost:5173`)
* **Vite Proxy:** Automatically forwards `/api/*` calls to `http://localhost:5140`

---

## 4. Current Loopholes, Missing Modules & Limitations

The following architectural loopholes, missing enterprise modules, and limitations should be addressed in subsequent iterations:

### A. Architectural & Persistence Considerations
1. **Multi-Instance Clustered Concurrency:**
   - In-process locks on `db.json` and `db_tables/` work for single-instance web services. If scaled across multiple pods or load-balanced clusters, file locking can cause race conditions. A production database (SQL Server, PostgreSQL) with EF Core migrations should replace JSON file storage for multi-server deployments.
2. **File Size & Write I/O Overhead:**
   - As audit logs and telemetry events accumulate into thousands of entries, rewriting `db.json` and `auditLogs.jsonl` on every single mutation will incur I/O overhead. Partitioning historical audit logs by month or using append-only streams is recommended.
3. **Automated Backup & Snapshotting:**
   - While `JsonDatabaseService` writes safely, automated daily snapshots or backup archiving to Azure Blob / AWS S3 is not yet configured.

### B. Missing Modules & Enterprise Capabilities
1. **Active Directory / LDAP / SSO Authentication:**
   - Currently, user accounts and partial password hashes are stored in `db.json`. In production at FCCL, integration with Microsoft Entra ID (Azure AD) or on-premise Active Directory via LDAP/SAML 2.0 is needed for single sign-on.
2. **Physical Barcode / RFID Hardware Scanner Driver:**
   - The Physical Audit Scanner modal currently relies on camera emulation or manual barcode input. Direct integration with Honeywell/Zebra mobile computers (DataWedge API or WebHID/WebUSB) is needed for factory floor scanning.
3. **Email / SMS / WhatsApp Notification Gateway:**
   - When a Purchase Request is created or approved, or when a Spare Part reaches critical threshold, alerts currently only write to audit logs. An automated SMTP/SendGrid or Twilio webhook is needed to notify department heads.
4. **Maintenance Schedule & Calibration Reminders:**
   - While Work Orders exist, preventative maintenance scheduling (e.g. recurring 90-day transformer oil testing, server firmware patching cycles) is not yet managed by a recurring cron scheduler.
5. **Administrative User & Permission Management UI:**
   - User roles (`Admin`, `Plant Admin`, `Store Officer`, `Technician`, `Auditor`) are enforced on API routes, but an administrative UI to invite users, assign roles, or reset partial password PINs dynamically is not yet exposed in the frontend.

---

## 5. Verification Checklist

- [x] .NET 9 Backend compiles cleanly (`0 Warning(s)`, `0 Error(s)`).
- [x] Frontend TypeScript type check (`tsc --noEmit`) passes with 0 errors.
- [x] Frontend production build (`vite build`) succeeds with 0 errors.
- [x] Extra `+` removed from Work Order, Spare Part, and Vendor buttons.
- [x] Item Category 3-letter duplicate code check and collision avoidance active.
- [x] Minimized tabs shelf fans out **vertically** on hover.
- [x] Modal size strictly resets to `'normal'` on close so forms always reopen in normal view.
- [x] Single unified Actions dropdown menu in Devices screen with View, Print QR, and Issue modes.
- [x] Automatic real-time synchronization from `db.json` to `db_tables/*.jsonl` on every write.
