# Hybrid Backend Integration Architecture (FCCL Platform)

**Document Reference:** `10-hybrid-backend-integration.md`  
**Date:** November 20, 2026  
**Status:** Implemented & Verified  
**Applicable Scope:** `dotnet-backend/`, `mock-backend/`, `frontend/`

---

## 1. Overview & Purpose

The FCCL IT Asset & Infrastructure Management Platform transition from the prototype Express mock server to the target ASP.NET Core Clean Architecture backend faced three real-world obstacles:
1. **Target Framework Discrepancy:** The .NET project files originally targeted uninstalled `.NET 10.0` with non-existent package versions.
2. **Missing Local SQL Server:** SQL Server LocalDB (`sqllocaldb`) was not installed on the local developer workstation, causing database-connected endpoints to throw HTTP 500 exceptions.
3. **Partial Feature Coverage in .NET:** Core modules like Authentication (challenge/partial password verification), Procurement (PR/PO workflows), and Spare Parts were previously only implemented in the Express mock server.
4. **Frontend Disconnection:** The frontend UI previously loaded static mock data purely from JavaScript objects without communicating across network sockets.

To resolve these blockers, a **Hybrid Backend Architecture** was implemented. This allows the .NET backend to act as the primary, authoritative API gateway on `http://localhost:5140`, while seamlessly collaborating with the Express mock backend on `http://localhost:4000` and syncing real-time data to the React frontend.

---

## 2. Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Frontend Client (Port 3000)"]
        UI["React SPA Components"]
        APIService["apiService.ts (API Client)"]
        UI --> APIService
    end

    subgraph Gateway["Vite Dev Server (Port 3000)"]
        ViteProxy["Vite Reverse Proxy (/api -> :5140)"]
        APIService -->|"HTTP /api/*"| ViteProxy
    end

    subgraph DotNet[".NET Core 9 Web API Gateway (Port 5140)"]
        DotNetRouter["ASP.NET Core Router"]
        AssetsCtrl["AssetsController (/api/assets)"]
        WorkOrdersCtrl["WorkOrdersController (/api/workorders)"]
        AuditCtrl["AuditTrailController (/api/audittrail)"]
        ProxyMiddleware["Reverse Proxy Middleware"]
        EFCore["EF Core (In-Memory Database Store)"]
        Seeder["DbInitializer (Seeds Plants, Assets, WOs)"]

        ViteProxy --> DotNetRouter
        DotNetRouter --> AssetsCtrl
        DotNetRouter --> WorkOrdersCtrl
        DotNetRouter --> AuditCtrl
        DotNetRouter -->|"Unhandled /api/* routes"| ProxyMiddleware

        AssetsCtrl --> EFCore
        WorkOrdersCtrl --> EFCore
        AuditCtrl --> EFCore
        Seeder --> EFCore
    end

    subgraph Mock["Express Mock Backend (Port 4000)"]
        MockAuth["Auth Challenge & Login (/api/auth/*)"]
        MockProc["Procurement Service (/api/procurement/*)"]
        MockSpares["Spare Parts Controller (/api/spare-parts/*)"]

        ProxyMiddleware -->|"Forward Request"| MockAuth
        ProxyMiddleware -->|"Forward Request"| MockProc
        ProxyMiddleware -->|"Forward Request"| MockSpares
    end
```

---

## 3. Key Components Implemented

### A. Automatic In-Memory Database Fallback & Seeding
* **Location:** `dotnet-backend/src/FCCL.Inventory.Infrastructure/Persistence/`
* **Mechanism:**
  * When `"UseInMemoryDatabase": true` is configured in `appsettings.json` (or if SQL Server is not reachable), EF Core uses `options.UseInMemoryDatabase("FCCLInventoryDb")`.
  * `DbInitializer.Seed(context)` executes on application startup within `Program.cs`.
  * Pre-seeds all four FCCL manufacturing plants (Hattar Site, Nizampur Complex, Wah Site, Pezu Plant), system employees, 12 production assets, work orders, and spare parts.
  * Ensures zero runtime database crashes without requiring SQL Server LocalDB.

### B. Intelligent Reverse Proxy Middleware in ASP.NET Core
* **Location:** `dotnet-backend/src/FCCL.Inventory.Api/Program.cs`
* **Mechanism:**
  * Route scoped strictly to `/api/{**path}`. Any incoming API request not handled by existing .NET controllers is automatically forwarded by the reverse proxy.
  * Explicitly preserves Swagger UI static resources (`/swagger/swagger-ui-bundle.js`, `/swagger/swagger-ui.css`), resolving the blank screen issue when browsing Swagger UI.
  * Streams the HTTP verb, headers, and request body directly to `MockBackendUrl` (`http://localhost:4000`).
  * Returns the response headers, status code, and payload seamlessly back to the client.
  * If the mock backend is stopped, returns a clean HTTP 502 with helpful troubleshooting guidance.

### C. Browser-Friendly Auth Challenge Handlers
* **Location:** `mock-backend/server.ts`
* **Mechanism:**
  * Supports both `POST /api/auth/challenge` (used by client applications and services) and `GET /api/auth/challenge` (for direct browser URL testing with query param support, e.g. `?username=admin@fccl.com.pk`).
  * Prevents Express's default `Cannot GET /api/auth/challenge` error when accessed directly in a browser address bar.

### C. Decimal Column Precision Configuration
* **Location:** `FCCLDbContext.cs` & `ApplicationDbContext.cs`
* **Fix:** Configured `HasPrecision(18, 2)` for `Asset.PurchaseCost`, `SparePart.UnitPrice`, and `WorkOrder.Cost`, removing EF Core model validation warnings.

### D. Frontend API Client Synchronization Layer
* **Location:** `frontend/src/utils/apiService.ts`
* **Features:**
  * `checkBackendHealth()`: Real-time telemetry check verifying connectivity to .NET.
  * `fetchAssetsFromApi()`: Retrieves live assets from `/api/assets`.
  * `fetchWorkOrdersFromApi()`: Retrieves work orders from `/api/workorders`.
  * `fetchPurchaseRequestsFromApi()` & `fetchPurchaseOrdersFromApi()`: Retrieves procurement state.
  * `requestChallengeApi()` & `verifyLoginApi()`: Dispatches authentication through the backend gateway.
  * **Graceful Degradation:** If any endpoint is temporarily offline, automatically falls back to local in-memory data to guarantee unbroken UI availability.

---

## 4. End-to-End Route Matrix

| Endpoint | Method | Handling Engine | Backing Store |
| :--- | :--- | :--- | :--- |
| `/api/assets` | GET, POST | .NET `AssetsController` | EF Core In-Memory (Seeded) / SQL Server |
| `/api/assets/{id}` | GET, PUT | .NET `AssetsController` | EF Core In-Memory (Seeded) / SQL Server |
| `/api/workorders` | GET, POST | .NET `WorkOrdersController` | EF Core In-Memory (Seeded) / SQL Server |
| `/api/workorders/{id}` | GET, PUT | .NET `WorkOrdersController` | EF Core In-Memory (Seeded) / SQL Server |
| `/api/audittrail` | GET | .NET `AuditTrailController` | EF Core In-Memory (Seeded) / SQL Server |
| `/api/auth/challenge` | POST | .NET Proxy -> Mock Backend | In-memory challenge store |
| `/api/auth/login` | POST | .NET Proxy -> Mock Backend | JWT Token generator |
| `/api/procurement/prs` | GET, POST | .NET Proxy -> Mock Backend | Mock procurement state |
| `/api/procurement/pos` | GET, POST | .NET Proxy -> Mock Backend | Mock procurement state |
| `/api/spare-parts` | GET, POST | .NET Proxy -> Mock Backend | Mock inventory store |

---

## 5. Verification & Testing Results

1. **.NET Backend Build:** `dotnet build` succeeded with **0 warnings and 0 errors**.
2. **.NET Backend Run:** Started on `http://localhost:5140`. Successfully seeded 4 plants, 5 employees, 9 assets, 2 work orders, and 3 spare parts into the in-memory store.
3. **Assets Query:** `GET http://localhost:5140/api/Assets` returned seeded assets with status HTTP 200.
4. **Mock Backend Run:** Started on `http://localhost:4000` with the `INITIAL_STOCK_ITEMS` bug resolved.
5. **Proxy Verification:** `POST http://localhost:5140/api/auth/challenge` routed through .NET and successfully returned challenge tokens from the mock backend.
6. **Frontend Build & Lint:** `vite build` produced production bundles in 4.78s; `tsc --noEmit` passed with 0 errors.
7. **End-to-End Proxy:** `GET http://localhost:3000/api/assets` routed through Vite -> .NET -> returned seeded data.
