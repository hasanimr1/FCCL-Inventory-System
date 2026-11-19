# FCCL IT Asset & Infrastructure Management Platform — Knowledge Base

## 1. Project Overview
The FCCL IT Asset & Infrastructure Management Platform is a centralized, web-based system designed to track physical IT equipment across the FCCL head office and four plants.

**Core Objectives:**
- Centralized inventory of IT assets.
- Clear custody/assignment tracking.
- Controlled maintenance via work orders.
- Traceable history of asset and stock changes.
- Role-based access with plant-level data separation.
- Improved reporting and auditability.

## 2. Technical Stack (Confirmed)
The project follows a **backend-first** development strategy.

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite |
| **Styling** | Tailwind CSS |
| **Backend API** | ASP.NET Core Web API (C#) |
| **Database** | Microsoft SQL Server (MSSQL) |
| **ORM** | Entity Framework Core |
| **Authentication** | JWT |
| **Authorization** | Role-Based Access Control (RBAC) |

## 3. Four-Role Access Model
Access is restricted based on these four roles:
1. **System Admin** (Highest authority: user management, system config, all-plant view).
2. **Admin** (Operational admin role within plant scope).
3. **Employee** (View assigned assets, confirm receipt/return, report problems).
4. **Auditor** (Read-only access).

*Security note:* Authorization must be enforced on the backend (API/DB level), not just the frontend.

## 4. Four Core Modules (In Scope)
1. **Asset Inventory:** Lifecycle tracking of IT equipment (identity, status, location, custody).
2. **Spare Parts:** Quantities and movements by plant, with low-stock warnings.
3. **Work Orders:** Tracking maintenance/repair/installation requests.
4. **Audit Trail:** Permanent, tamper-evident log of system actions.

## 5. Key Constraints & Policies
- **Plant Separation:** Users must only access data within their assigned plant scope (enforced in DB).
- **Data Integrity:** Assets are archived, never permanently deleted. History is retained.
- **Auditability:** Every significant action is logged (who, when, what, old/new values).
- **Hosting:** Deployed to FCCL-owned servers.
- **Deliverables:** Includes web application, API/DB, poller/collector service, import tools, QR labels, reports, test records, user/technical guides, and training.

## 6. Project Status & Documentation
- **Deliverables:** Two-phase delivery (Phase 1: Pilot; Phase 2: Full rollout).
- **Sources of Truth:**
    - Requirements Specification (`Asset_Management_Requirements_Specification.md`)
    - Architecture (`02-architecture-and-technology.md`)
    - Role Model (`03-roles-and-access-control.md`)
    - Open Issues (`08-decisions-and-open-issues.md`)

*Note: Where the specification document conflicts with later confirmed decisions in the markdown docs, the decisions document and markdown notes take precedence.*
