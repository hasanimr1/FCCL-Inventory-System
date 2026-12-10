# FCCL Inventory System — Overall Status

**Last reviewed:** 10 December 2026

The FCCL Inventory System is fully wired to a persistent **MySQL 8.0** database (`fccldb`) via Entity Framework Core 9 and ASP.NET Core Identity. All core modules — **Assets, Employees, Vendors, Categories, Work Orders, Purchase Requests, Purchase Orders, Audit Logs, Users, Racks, Change Events, Audit Findings, and Stock Items (Spare Parts)** — support end-to-end Create, Read, Update, and Delete (CRUD) operations synced between the React frontend and MySQL, running inside the Windows-native Docker container `fccl-app:windows`.

---

## Key Changes & Completed Work

### 1. Authentication, JWT & User Management (`users`)
- **JWT Bearer Fix (`Program.cs`):** Explicitly configured `DefaultAuthenticateScheme`, `DefaultChallengeScheme`, and `DefaultScheme` to `JwtBearerDefaults.AuthenticationScheme` so `AddIdentity`'s cookie defaults do not ignore `Bearer` tokens.
- **Split-PIN Auth & Seeding (`AuthController.cs`, `DbSeeder.cs`, `PinCredentialHelper.cs`):** Added `GET /api/auth/users`, `POST /api/auth/challenge`, and partial-PIN verification against persisted per-digit SHA-256 hashes (`PinSalt`, `PinDigitHashesJson`) on `ApplicationUser`.
- **Full Users CRUD (`UsersController.cs`, `AdminUsersView.tsx`, `LoginScreen.tsx`):** Fixed `GET /api/users` pagination/role response shape, `POST /api/users` JSON body + PIN hashing, `PUT /api/users/{id}` role/PIN updates, `PATCH /api/users/{id}/status` activation & unlock handling, and `DELETE /api/users/{id}`. `LoginScreen` now loads active users from the backend API.

### 2. Core Entities & Bug 11 Resolution
- **EF Core Migration (`20261210104116_AddCoreEntitiesAndPinHashes`):** Added `Racks`, `ChangeEvents`, and `AuditFindings` tables, added rack placement columns (`RackId`, `RackUnitStart`, `RackUnitHeight`, `RackFace`) on `Assets`, added `ReorderPoint`, `LeadTimeDays`, and `LastRestocked` on `SpareParts`, and added `PinSalt` / `PinDigitHashesJson` on `AspNetUsers`. `DbSeeder` runs `context.Database.MigrateAsync()` automatically on startup.
- **Racks (`RacksController.cs`, `RackVisualizerView.tsx`):** Full CRUD (`/api/racks`) with plant scoping, code uniqueness validation, asset detachment on delete, and interactive Create/Edit/Delete modal & confirmation UI.
- **Change Events (`ChangeEventsController.cs`, `LiveMonitoringBoard.tsx`, `NavigationDrawer.tsx`):** Full CRUD (`/api/change-events`) with automatic `AssetId` / `WorkOrder` linking, wired into a dedicated **Live Telemetry & Changes** tab (`telemetry`) with Resolve, Investigate, and Delete controls.
- **Audit Findings (`AuditFindingsController.cs`, `PhysicalAuditScannerModal.tsx`):** Full CRUD (`/api/audit-findings`) with master asset location/status synchronization on `Verified & Corrected`, Escalate/Delete controls, and fixed React Rules-of-Hooks ordering in the scanner modal.
- **Stock Items / Spare Parts (`SparePartsController.cs`, `StockAndSparesView.tsx`, `RegisterSparePartModal.tsx`):** Full CRUD (`/api/spare-parts`), `POST /restock` and `POST /issue` stock transaction persistence, SKU uniqueness & non-negative validation, and row-level Edit/Delete UI actions.
- **Other Modules (`Employees`, `WorkOrders`, `Vendors`, `Categories`, `Procurement`, `AuditLogs`):** Fixed nullable navigation properties, plant resolution (`ControllerHelpers.cs`), `AuditLog.PlantId` foreign keys, and frontend-to-backend field mapping in `apiService.ts` and `App.tsx` (removing silent mock-data masking when connected to MySQL).

---

## Windows Container Status & Deployment Guide

- **Container Runtime:** Docker Engine in `windows / x86_64` mode.
- **Built Image:** `fccl-app:windows` (`mcr.microsoft.com/dotnet/aspnet:9.0-nanoserver-1809`, ~398 MB), serving both the .NET 9 API and compiled `frontend/dist` SPA on port `3000` (`3000:8080`).
- **Database Architecture (Hybrid):** Native Windows `MySQL80` service on port `3306` (`fccldb`), accessed from inside the container via `host.docker.internal:3306` using MySQL user `'fccl'@'%'`.

### Export, Transfer & Run on a Target Windows Server / PC
1. **Export the built image on the source machine:**
   ```powershell
   docker save -o InventorySystem-WindowsImages\fccl-app-windows.tar fccl-app:windows
   ```
2. **Copy to the target Windows machine (e.g. via USB):**
   - `InventorySystem-WindowsImages\fccl-app-windows.tar`
   - `InventorySystem-WindowsImages\docker-compose.windows.yml`
   - `.env` (with `MYSQL_APP_PASSWORD` and `JWT_KEY` set)
3. **Prepare MySQL 8.0 on the target Windows host:**
   - Ensure MySQL 8.0 is running on port `3306` and Windows Defender Firewall allows inbound TCP `3306` from the Docker container network.
   - Create the database and container user:
     ```sql
     CREATE DATABASE IF NOT EXISTS fccldb;
     CREATE USER IF NOT EXISTS 'fccl'@'%' IDENTIFIED BY 'ChangeMe_Pass123!';
     GRANT ALL PRIVILEGES ON fccldb.* TO 'fccl'@'%';
     FLUSH PRIVILEGES;
     ```
4. **Load and start the container on the target machine:**
   ```powershell
   docker load -i fccl-app-windows.tar
   docker compose -f docker-compose.windows.yml up -d
   ```
   Open `http://localhost:3000` — EF Core migrations and `DbSeeder` will automatically create all tables and seed default roles and accounts on first startup.

---

## Verification Summary (10 December 2026)

- **Frontend:** `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), and all 16 unit tests (`npx tsx --test src/utils/inventoryRules.test.ts src/utils/rbacAndProcurement.test.ts`) passed with 0 errors.
- **Backend & Container:** `dotnet build`, `dotnet publish`, EF Core migration `20261210104116_AddCoreEntitiesAndPinHashes`, and `docker compose -f docker-compose.windows.yml up -d --build` succeeded cleanly.
- **Live End-to-End CRUD Checks (`http://localhost:3000` + `fccldb`):** Verified Create, Read, Update, and Delete (plus split-PIN login for newly created users and restock/issue for spare parts) across `users`, `racks`, `changeEvents`, `auditFindings`, and `stockItems`.

---

## Remaining Items / Future Roadmap

- **Plants & Departments Persistence:** `Plants` currently seeds `Main Facility` in MySQL while the UI plant switcher references the 4 FCCL site IDs (`plant-1`..`plant-4`); `/api/departments` does not yet have a dedicated DB table/controller.
- **Automated Backup & Monitoring:** Add scheduled `mysqldump` snapshots and structured log aggregation (Serilog + Seq/ELK).
- **Security Hardening:** Move JWT signing keys and DB credentials into an environment secrets store / vault for production deployments.
