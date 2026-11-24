# Complete Backend Architecture & Module Guide: FCCL Inventory Platform

**Document Version:** 1.0  
**Target Audience:** Engineering Team, Management, and New Developers  
**Scope:** `.NET 9 Clean Architecture Backend`, `Node.js / Express Mock Backend`, and `Hybrid Gateway Integration`

---

## Table of Contents
1. [High-Level Big Picture: How Everything Fits Together](#1-high-level-big-picture)
2. [The .NET Backend (Clean Architecture Breakdown)](#2-the-net-backend)
   - [Domain Layer (`FCCL.Inventory.Domain`)](#a-domain-layer)
   - [Application Layer (`FCCL.Inventory.Application`)](#b-application-layer)
   - [Infrastructure Layer (`FCCL.Inventory.Infrastructure`)](#c-infrastructure-layer)
   - [API / Presentation Layer (`FCCL.Inventory.Api`)](#d-api--presentation-layer)
3. [The Mock Backend (Express Prototype Breakdown)](#3-the-mock-backend)
   - [Authentication & Partial Password Challenge](#a-authentication--challenge-engine)
   - [Role-Based Access Control (RBAC) Engine](#b-server-side-rbac-engine)
   - [Procurement Workflow (PR to PO to Asset)](#c-procurement-lifecycle)
   - [Spare Parts Inventory Engine](#d-spare-parts-inventory)
4. [The Hybrid Bridge: How .NET & Mock Work Together](#4-the-hybrid-bridge)
5. [Data Flow Walkthrough: Step-by-Step Request Lifecycle](#5-step-by-step-request-lifecycle)
6. [Summary Reference Table](#6-summary-reference-table)

---

## 1. High-Level Big Picture

Imagine the FCCL Inventory system like an industrial manufacturing facility:

```
[ FRONTEND UI (React / Vite) ]
          │ (Port 3000)
          ▼
[ .NET 9 API GATEWAY (Port 5140) ] ──── Primary Authority & Persistence
   │                     │
   │ (Handled directly)   │ (Forwarded via Reverse Proxy)
   ▼                     ▼
[ EF Core Database ]   [ EXPRESS MOCK BACKEND (Port 4000) ]
- Plants               - Partial Password Authentication
- Assets               - Purchase Requests (PR) & Purchase Orders (PO)
- Work Orders          - Spare Parts Restock & Issuance
- Audit Logs
```

1. **Frontend (Port 3000):** The web user interface where plant engineers, store officers, and admins log in, view servers, and manage assets.
2. **.NET Backend (Port 5140):** The official, enterprise-grade backend built with Microsoft ASP.NET Core 9 and Clean Architecture. It is the single entry point for all API requests.
3. **Mock Backend (Port 4000):** A lightweight TypeScript/Express service that contains prototype business logic (like partial password hashing and PR approval chains) while those features are progressively migrated to .NET.
4. **The Hybrid Gateway:** The .NET backend intercepts all calls. If it has a controller for it (like Assets or Work Orders), it answers directly. If it's a prototype feature (like Auth or Procurement), it quietly forwards the request to the Mock Backend, gets the answer, and passes it back to the frontend.

---

## 2. The .NET Backend

The .NET backend is built using **Clean Architecture** (also known as Onion Architecture). The code is organized into 4 concentric layers with strict dependency rules: outer layers depend on inner layers, never the reverse.

```
┌────────────────────────────────────────────────────────┐
│ 4. API Layer (Controllers, Swagger, Middleware)       │
│   ┌────────────────────────────────────────────────┐   │
│   │ 3. Infrastructure (EF Core, Database, Network) │   │
│   │   ┌────────────────────────────────────────┐   │   │
│   │   │ 2. Application (Business Logic, DTOs)  │   │   │
│   │   │   ┌────────────────────────────────┐   │   │   │
│   │   │   │ 1. Domain (Entities, Core Rules)│   │   │   │
│   │   │   └────────────────────────────────┘   │   │   │
│   │   └────────────────────────────────────────┘   │   │
│   └────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────┘
```

---

### A. Domain Layer (`FCCL.Inventory.Domain`)
* **What is it?** The heart of the application. It contains pure C# classes representing physical and operational entities at FCCL. It has zero dependencies on databases, web frameworks, or third-party libraries.
* **Key Files & Classes:**
  1. `Plant.cs`: Represents the physical cement factories (`Hattar Plant 1`, `Nizampur Complex`, `Wah Site`, `Pezu Plant`).
  2. `Asset.cs`: Physical IT and industrial hardware (Servers, Switches, PCs, UPS, SAN Storage) with serial numbers, asset tags, costs, warranty dates, and hardware specs.
  3. `WorkOrder.cs`: Maintenance tickets linked to assets (e.g. "Replace RAM module", "Firmware upgrade"), tracking status (`InProgress`, `Closed`), priority, cost, and hours spent.
  4. `Employee.cs`: FCCL staff members assigned to assets or reporting maintenance tickets.
  5. `SparePart.cs`: Warehouse inventory (DDR5 RAM, NVMe SSDs, Fiber SFP+ transceivers) with minimum threshold limits.
  6. `StockTransaction.cs`: Ledger recording every receipt, issue, return, or transfer of a spare part.
  7. `AuditLog.cs`: Immutable record of who changed what, when, and from what role.
  8. `IPlantScoped.cs`: Interface ensuring entities belong to a specific plant for multi-tenant isolation.

---

### B. Application Layer (`FCCL.Inventory.Application`)
* **What is it?** The orchestrator of business logic. It defines contracts (interfaces), Data Transfer Objects (DTOs), and service workflows. It does not know whether data is stored in SQL Server, MongoDB, or In-Memory.
* **Key Files:**
  1. `IAuditTrailService.cs`: Contract for querying and logging system activity.
  2. `AuditTrailService.cs`: Implements audit log queries with date-range and plant filtering.
  3. `AuditLogDto.cs`: Formats audit data cleanly for client responses without leaking raw database structures.
  4. `DependencyInjection.cs`: Registers application services into ASP.NET Core's dependency injection container.

---

### C. Infrastructure Layer (`FCCL.Inventory.Infrastructure`)
* **What is it?** The technical engine. It handles databases, external communication, and file storage.
* **Key Files:**
  1. `FCCLDbContext.cs`: Entity Framework Core database context mapping domain entities to database tables with unique indexes and decimal precision rules.
  2. `ApplicationDbContext.cs`: Extended DbContext featuring ASP.NET Core Identity tables and automatic plant-isolation query filters (ensuring a plant engineer only sees their own plant's assets).
  3. `DbInitializer.cs`: Automatic seeder. When the backend starts, if the database is empty, it populates all 4 FCCL plants, 5 employees, 12 production servers and switches, active work orders, and spare parts.
  4. `CurrentUser.cs`: Inspects incoming HTTP claims to extract the logged-in user's role and assigned plant ID.
  5. `DependencyInjection.cs`: Checks configuration. If SQL Server is available, it connects via `UseSqlServer`. In development or when SQL Server is absent, it seamlessly falls back to `UseInMemoryDatabase("FCCLInventoryDb")` to prevent crashes.

---

### D. API / Presentation Layer (`FCCL.Inventory.Api`)
* **What is it?** The front door of the .NET backend. It receives HTTP requests from the browser, validates them, calls the services, and returns JSON.
* **Key Files:**
  1. `Controllers/AssetsController.cs`:
     - `GET /api/assets`: Lists assets (with optional `plantId` and `search` query parameters).
     - `GET /api/assets/{id}`: Retrieves single asset details.
     - `POST /api/assets`: Creates a new hardware record.
     - `PUT /api/assets/{id}`: Updates existing asset specifications.
  2. `Controllers/WorkOrdersController.cs`:
     - `GET /api/workorders`: Lists work orders.
     - `GET /api/workorders/{id}`: Single work order detail.
     - `POST /api/workorders`: Creates a new maintenance ticket.
     - `PUT /api/workorders/{id}`: Updates status, parts used, and time spent.
  3. `Controllers/AuditTrailController.cs`:
     - `GET /api/audittrail`: Retrieves immutable audit logs for compliance officers.
  4. `Program.cs`:
     - Configures CORS (allowing requests from React at `localhost:3000` and `5173`).
     - Configures Swagger / OpenAPI documentation (`/swagger`).
     - Seeds initial data on startup via `DbInitializer`.
     - Hosts the **Reverse Proxy Gateway**: routes any unhandled `/api/*` endpoints to the Express Mock Backend.

---

## 3. The Mock Backend (`mock-backend/`)

The Mock Backend is a Node.js + Express application written in TypeScript (`server.ts`). It was initially built as a rapid functional prototype and contains advanced business logic workflows:

### A. Authentication & Challenge Engine
* **How it works:** Instead of transmitting full passwords, FCCL uses a **Partial Password Challenge**:
  1. User enters their username (e.g. `admin@fccl.com.pk`).
  2. The server randomly selects 3 digit positions (e.g., digits 2, 4, and 6) and issues a short-lived `challengeToken` (valid for 5 minutes).
  3. The user inputs only those 3 requested digits.
  4. The server validates each digit against individual SHA-256 position hashes.
  5. If valid, the server signs and returns a secure JWT (JSON Web Token) with user claims (role, plant ID).
  6. **Brute Force Protection:** After 3 consecutive failed attempts, the account is automatically locked for 15 minutes.

### B. Server-Side RBAC Engine
* Uses `requirePermission(...)` middleware:
  - `Admin`: Unrestricted access across all plants.
  - `Plant Admin`: Full operational control scoped to their assigned plant.
  - `Employee`: Can view assets and create Purchase Requests.
  - `Auditor`: Read-only access with special permission to inspect audit trails.

### C. Procurement Lifecycle (PR to PO to Asset)
* **Step 1 - Purchase Request (`POST /api/procurement/prs`):** An employee requests hardware (e.g. 2x Dell R660 servers).
* **Step 2 - Approval (`POST /api/procurement/prs/:id/approve`):** Strictly restricted to Admin / Plant Admin.
* **Step 3 - Purchase Order (`POST /api/procurement/pos`):** Generates official PO for a vendor (e.g. Dell Pakistan).
* **Step 4 - Completion (`POST /api/procurement/pos/:id/complete`):** When marked complete upon delivery, it **automatically generates new Asset records** in the Hardware Register!

### D. Spare Parts Inventory
* Handled by `SparePartsController.ts` and `SparePartService.ts`:
  - `GET /api/spare-parts`: Lists current inventory with calculated stock health (`Optimal`, `Low Stock`, `Critical Reorder`).
  - `POST /api/spare-parts/:id/restock`: Adds stock and records an audit transaction.
  - `POST /api/spare-parts/:id/issue`: Deducts parts for a work order, preventing negative stock.

---

## 4. The Hybrid Bridge: How They Work Together

```
Client Request: GET /api/assets
  │
  ▼
.NET API Gateway (Port 5140)
  ├── Matches AssetsController? ──► YES ──► Queries EF Core ──► Returns 200 OK
  │
Client Request: POST /api/auth/challenge
  │
  ▼
.NET API Gateway (Port 5140)
  ├── Matches .NET Controller? ──► NO
  └── Falls back to /api/{**path} Proxy
        │
        └── Streams HTTP POST to http://localhost:4000/api/auth/challenge
              │
              ▼
        Mock Express Backend processes challenge
              │
              └── Returns JSON ──► .NET streams response back ──► Client receives 200 OK
```

### Why this design was chosen:
1. **Zero Downtime for Development:** The frontend can use 100% of the platform's features today without waiting for every single endpoint to be re-written in C#.
2. **Step-by-Step Migration:** As endpoints are built in .NET (e.g., when `AuthController.cs` is written in C#), they immediately take precedence over the proxy without touching the frontend code.
3. **Local Database Independence:** The in-memory fallback enables developers to test the backend immediately without having SQL Server or LocalDB pre-installed.

---

## 5. Step-by-Step Request Lifecycle

Let's trace what happens when an engineer logs in and views assets:

1. **User loads the web app:** Browser navigates to `http://localhost:3000`. React loads `LoginScreen.tsx`.
2. **Challenge Request:** React calls `requestChallengeApi('admin@fccl.com.pk')`.
   - Request goes to `http://localhost:3000/api/auth/challenge`.
   - Vite proxies request to `http://localhost:5140/api/auth/challenge` (.NET Gateway).
   - .NET reverse proxy forwards to `http://localhost:4000/api/auth/challenge` (Mock Backend).
   - Mock backend returns `{ positions: [3, 5, 6], challengeToken: "chal_..." }`.
3. **User submits digits:** React sends `POST /api/auth/login`. Mock backend verifies digits and returns JWT.
4. **App loads dashboard:** `App.tsx` calls `fetchAssetsFromApi()`.
   - Request goes to `http://localhost:3000/api/assets`.
   - Vite proxies to `http://localhost:5140/api/assets`.
   - Handled directly by `AssetsController.cs` in .NET!
   - .NET queries `FCCLDbContext.Assets` and returns the 9 seeded assets.
   - React updates state and displays the live hardware register.

---

## 6. Summary Reference Table

| Layer | Technology | Port | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **Frontend** | React 18, Vite, Tailwind CSS | `3000` | User Interface, Rack visualizer, dashboards, live telemetry simulation |
| **Primary Backend** | ASP.NET Core 9, C# | `5140` | Main API Gateway, Swagger UI, EF Core Database, Assets, Work Orders |
| **Mock Service** | Node.js, Express, TypeScript | `4000` | Partial password challenge, PR/PO workflows, spare parts management |
| **Persistence** | EF Core In-Memory / SQL Server | In-Process | Data storage for plants, hardware, maintenance records, and audit logs |
