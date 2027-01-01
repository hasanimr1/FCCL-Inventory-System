# FCCL IT Asset & Inventory Management System — Presentation Deck Guide

Use the slide contents below to build your PowerPoint presentation. It is written in simple, clear language so both management and technical teams can follow along easily.

---

## PART 1: Introduction & Why We Built This

### Slide 1: Title Slide
- **Title:** FCCL IT Asset & Infrastructure Management System
- **Subtitle:** Centralized Tracking, Procurement, Maintenance & Access Control
- **Organization:** Fauji Cement Company Limited (FCCL)
- **Visual:** Company logo + clean screenshot of the Login Screen or Overview Dashboard.

### Slide 2: The Problem Before This System
- IT equipment (servers, laptops, switches, UPS units) across multiple sites was tracked in scattered spreadsheets and paper registers.
- Hard to know **who** has which device, **where** it is installed, or **when** its warranty expires.
- Spare parts ran out without warning because stock levels were not tracked centrally.
- Purchase requests and maintenance work orders had no single digital approval flow.
- No clear record of who changed what in the system.

### Slide 3: Our Solution
- One unified web application built specifically for FCCL's IT & Infrastructure teams.
- Tracks every IT device from purchase to assignment, maintenance, and retirement.
- Manages spare parts, server racks, suppliers, purchase requests, and work orders in one place.
- Secures all data with user login, role-based access, and an automatic activity log.

---

## PART 2: Sites Covered & User Roles

### Slide 4: Locations Covered
- **5 Manufacturing Plants:**
  1. Jhang Batar
  2. Nizampur
  3. Wah Cantt
  4. DG Khan
  5. Hattar
- **Corporate Office:**
  6. Head Office (Fauji Towers)
- Users can view data for a specific site or switch to **All 6 Sites** from the top bar.

### Slide 5: 3 Simple User Roles
- **Admin:** Full control over all screens, approvals, purchases, user accounts, and access permissions.
- **Employee:** Logs in with their assigned ID and PIN; can access only the sections the Admin turns on for them (e.g., submitting Purchase Requests or Work Orders).
- **Auditor:** Read-only oversight across inventory, procurement, and the activity/audit log (based on permissions granted by Admin).

---

## PART 3: Core Features & Screens

### Slide 6: Executive Overview Dashboard
- Instant summary of total asset value, online vs. offline devices, spare parts count, and pending approvals.
- Shows **Purchase Requests Awaiting Approval** and **Work Orders Awaiting Admin Assignment** right on the home screen.
- Quick action buttons to register a device or create a new Purchase Request.

### Slide 7: Devices & Asset Registry
- Complete list of all IT hardware with Asset Tag, Serial Number, Model, Category, Site, Vendor, Warranty, and Current Holder.
- **Print Device Label & QR** for physical tagging.
- **Issue Device to Employee** directly from the Actions menu, keeping custody records accurate.
- **Bulk Import** via spreadsheet and **Export** to CSV.

### Slide 8: Procurement (Purchase Requests & Purchase Orders)
- **Step 1 — Request:** Any authorized employee creates a Purchase Request (PR) with items, quantities, and justification.
- **Step 2 — Approve:** Admin reviews and approves or rejects the PR.
- **Step 3 — Order:** Admin generates a Purchase Order (PO) linked to an approved vendor.
- **Step 4 — Auto-Induct:** When a PO is marked completed, hardware items are automatically added to **Devices**, and spare parts are automatically added to **Parts & Spares** (no manual double-entry).

### Slide 9: Parts & Spares Management
- Tracks spare components (RAM, drives, cables, power supplies, etc.), storage location, vendor, and unit price.
- Highlights **Critical Reorder**, **Low Stock**, and **Optimal** items automatically.
- **Issue Spares** to a specific asset/repair or trigger a **Purchase Request** directly when stock is low (new spares only enter through approved purchases).

### Slide 10: Work Orders & Server Racks
- **Work Orders:** Create maintenance/repair requests, choose the target device by category from a searchable modal, assign a technician, and log planned hardware changes (e.g., RAM upgrade). When approved, device specs update automatically.
- **Server Racks:** Visual 42U / 48U rack elevation view showing front/rear device placement, power usage, and weight limits.

### Slide 11: Suppliers & Activity Audit Log
- **Suppliers & SLAs:** Directory of approved hardware vendors with focal person, 11-digit contact number, optional email, and linked POs.
- **Activity & Audit Log:** Automatic, searchable history of every action (who did what, their role, which module changed, and exact Pakistan Standard Time timestamp).

---

## PART 4: Security & Access Control

### Slide 12: Split-PIN Login Security
- Instead of typing the full password every time, users enter their **User ID** (e.g. `FCCL-0001`) and **3 random digits** out of their 6-digit PIN.
- Challenges expire in **5 minutes** and can only be used once.
- **3 wrong attempts** lock the account for **15 minutes** (an Admin can unlock it sooner).
- Signing out, deactivating an account, or resetting a PIN immediately cancels active sessions.

### Slide 13: Per-User Access Control
- Inside **User Management → User Access**, the Admin has a simple on/off switch for every section for each Employee and Auditor.
- **Deny-by-default:** New non-admin users only see what the Admin explicitly turns on.
- **Instant sync:** Both the navigation menu and the server API enforce the exact same permissions.

---

## PART 5: How It Was Built (Development Journey)

### Slide 14: Technology Stack (Made Simple)
- **Frontend (What Users See):** React + TypeScript + Tailwind CSS — fast, responsive web interface with a floating hover-expandable side menu.
- **Backend (The Brain & Security):** ASP.NET Core (.NET 9 Web API) — handles all business rules, login checks, permissions, and validations.
- **Database (Where Data Lives):** MySQL (`fccldb`) — stores all assets, users, work orders, purchase orders, vendors, spares, and audit logs reliably.
- **Deployment:** Packaged as a standalone Windows release (`fccl-release`) that runs on the server without needing extra developer tools installed.

### Slide 15: Development Phases (Start to Finish)
- **Phase 1 — Design & Prototype:** Mapped out FCCL's workflows and built all core screens as an interactive frontend prototype.
- **Phase 2 — Real Backend & Database:** Built the .NET 9 API and connected it to MySQL, replacing temporary mock data with real database storage.
- **Phase 3 — Security & Access Control:** Added 3-of-6 split-PIN login, locked down all API endpoints, simplified roles to 3 (`Admin`, `Employee`, `Auditor`), and built the Admin toggle matrix.
- **Phase 4 — Bug Fixes & UI Polish:** Fixed PO completion routing (auto-routing to Assets vs. Spares), audit log actor/time accuracy, flexible 11-digit phone validation, floating hover sidebar, and packaged the production release.

### Slide 16: Database Cleanup & Reliability
- Removed unused/duplicate tables and columns (`auditfindings`, `changeevents`, `LeadTimeDays`, `ReorderPoint`, `PinDigitHashesJson`) so the database stays lean and clean.
- Automated schema checks on startup (`DbSeeder`) so future updates add new columns safely without losing existing data.
- Built-in validation prevents negative stock, duplicate POs, or invalid inputs.

---

## PART 6: Current Status & Next Steps

### Slide 17: Current Project Status
- ✅ **Frontend & Backend:** Building cleanly with 0 errors and 0 warnings.
- ✅ **Security:** All inventory endpoints protected; Admin-controlled per-user toggles active.
- ✅ **Database:** MySQL schema cleaned, verified, and synced across all 6 FCCL sites.
- ✅ **Deployment Package:** Ready in `fccl-release/` for Windows Server deployment.

### Slide 18: Next Steps / Go-Live Checklist
1. Deploy `fccl-release` to the production Windows Server and connect it to MySQL.
2. Update production database password and JWT security key in `appsettings.json`.
3. Create Employee and Auditor accounts in **User Management** and toggle on their required sections.
4. Import existing Excel asset registers using the Bulk Import tool.
5. **Thank You / Q&A**

---

## Screenshots Checklist (Capture These Before Building Your PPT)

Take screenshots of the following screens in order and drop them onto the matching slides:

1. **Login Screen** (`FCCL-0001` with 3-of-6 PIN digits visible) → *Slide 1 & Slide 12*
2. **Overview Dashboard** (KPI cards + Pending Approvals + Site selector showing all 6 sites) → *Slide 4 & Slide 6*
3. **Side Navigation Bar (Hover Expanded)** (showing the floating glass menu with `MAIN`, `Operations`, and `SETTINGS`) → *Slide 3 or Slide 6*
4. **Devices / Asset Inventory Screen** (table with registered devices + the floating **Actions** dropdown open) → *Slide 7*
5. **Issue Device / Print QR Label Modal** (either modal open over Devices) → *Slide 7*
6. **Procurement — Purchase Requests & Purchase Orders** (showing PR list, approval buttons, and PO list) → *Slide 8*
7. **Parts & Spares Screen** (showing KPI strip, stock status badges, and vendor names) → *Slide 9*
8. **Work Orders Screen + Create Work Order Modal** (showing the Target Device lookup modal and Planned Hardware Changes) → *Slide 10*
9. **Server Racks Visualizer** (42U/48U rack layout) → *Slide 10*
10. **Suppliers & SLAs Screen** (vendor cards + Add Vendor modal) → *Slide 11*
11. **Activity & Audit Log Screen** (showing real Actor & Role, PKT Timestamp, Module badges, and Summary) → *Slide 11*
12. **User Management — Users & Accounts Tab** (showing users, `Admin` / `Employee` / `Auditor` roles, and Online status) → *Slide 5 & Slide 13*
13. **User Management — User Access Toggle Matrix** (showing the on/off switches for each user and section) → *Slide 13*
14. **Employee View After Login** (logged in as an Employee showing only the tabs enabled by Admin) → *Slide 5 & Slide 13*
15. **Production Release Folder (`fccl-release/`)** (File Explorer view showing `FCCL.Inventory.Api.exe`, `start-fccl.bat`, `appsettings.json`, `wwwroot/`) → *Slide 14 & Slide 17*
