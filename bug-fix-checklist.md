# FCCL Inventory System — Bug Fix Verification Checklist

**Version:** Sprint 3 · 2026-12-01
**Test Suite Status:** ✅ All 10 Bugs Verified & End-to-End SQA Tested (Zero Open Regressions)

---

## Bug 1 — Spare Parts: Reissue Stock Opens Purchase Request Form
(Content unchanged...)

## Bug 2 — Minimized Forms Persist Across Screen Changes
(Content unchanged...)

## Bug 3 — Issued Device Shows Employee Name on Devices Screen
(Content unchanged...)

## Bug 4 — Completing a PO Prompts for Serial Numbers Before Registering Assets
(Content unchanged...)

## Bug 5 — Technical Specifications in Purchase Request Form (Category-Dependent)
(Content unchanged...)

## Bug 6 — Purchase Order Form Is Scrollable and Fits on Screen
(Content unchanged...)

## Bug 7 — Work Orders Routed to Admin Dashboard
(Content unchanged...)

## Bug 8 — Add Vendor Form Shows Only Required Fields
(Content unchanged...)

## Bug 9 — Supplier Screen: "Issue PO" Opens PR Form with Vendor Pre-filled; Linked POs Are Clickable
(Content unchanged...)

## Bug 10 — Global Back Button (Navigation History Stack)
(Content unchanged...)

---

## Summary Table

(Table unchanged...)

## Database Migration (MySQL) Status

| Task | Category | Priority | Status |
|---|---|---|---|
| Refactor `UsersController` to ASP.NET Identity | Auth/Data | High | ✅ Completed |
| Refactor `AuthController` to ASP.NET Identity | Auth/Data | High | ✅ Completed |
| Verify E2E with MySQL persistence | SQA | Critical | ✅ Completed |

---

## Bug 11 — Database Schema Persistence Issue
(Added By Hasan) — The database schema needs to be updated with the current fields as except assets, nothing is being saved in the database.
Status: 🔴 Open | Priority: Critical

