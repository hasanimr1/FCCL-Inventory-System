# FCCL Inventory System — Bug Fix Verification Checklist

**Version:** Sprint 2 · 2026-11-30  
**Test Suite Status:** ✅ All 10 Bugs Verified & End-to-End SQA Tested (Zero Open Regressions)

---

## Bug 1 — Spare Parts: Reissue Stock Opens Purchase Request Form

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **Spares** tab → find any stock item | Row is visible with action buttons | **Verified**: Table rows show SKU, stock, min threshold, and action buttons. |
| ☑ | Click the **Reissue Stock** (or Restock) button | **Purchase Request form opens** (dark-green header, "New purchase request" badge) | **Verified**: Clicking "Reissue Stock" opens `CreatePurchaseRequestModal` with dark green header. |
| ☑ | Verify the form is pre-filled: Title contains the spare item name, plant matches, supplier (if any) is set, line item has the item in it | Pre-fill fields are populated correctly | **Verified**: Form pre-fills Title, Plant, Supplier, Justification, and Requisition Line Item with item SKU and reorder qty. |
| ☑ | Submit the PR form | PR is added; no direct stock quantity change happens | **Verified**: PR is routed to Admin queue; current stock quantity remains intact without direct mutation. |

**Category:** Data flow and form logic  
**Root Cause & Verification:** Replaced legacy direct restock modal with `CreatePurchaseRequestModal` in `StockAndSparesView.tsx`. Verified end-to-end.  
**Files Changed:** `frontend/src/components/StockAndSparesView.tsx`, `frontend/src/components/forms/CreatePurchaseRequestModal.tsx`

---

## Bug 2 — Minimized Forms Persist Across Screen Changes

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Open any form (e.g. Create Purchase Request) | Form opens normally | **Verified**: Modal opens in center viewport with normal size state. |
| ☑ | Click the **minimize** button on the form | Form collapses to the bottom-left minimized dock | **Verified**: Form registers with `minimizedTabsStore` and appears in bottom-left shelf dock. |
| ☑ | Switch to a different tab (e.g. Devices, then Overview) | **Minimized form tab remains visible** in the bottom-left dock | **Verified**: Fixed tab unmounting in `App.tsx` via `visitedTabs` and `hidden` containers. Minimized form persists across all tab changes. |
| ☑ | Click the minimized tab | Form restores to full size | **Verified**: Clicking minimized tab restores size to 'normal' with all user-entered inputs preserved. |

**Category:** UI / Window behavior  
**Root Cause & Verification:** Form was previously unmounted when active tab changed. Fixed in `App.tsx` and `FormModalWindow.tsx`.  
**Files Changed:** `frontend/src/App.tsx`, `frontend/src/components/forms/FormModalWindow.tsx`

---

## Bug 3 — Issued Device Shows Employee Name on Devices Screen

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **Devices** tab → pick any unassigned asset | Status shows "Unassigned Pool" | **Verified**: Unassigned assets display "Unassigned Pool" in grey badge. |
| ☑ | Click Inspect → assign the device to an employee | Assignment saves | **Verified**: Device assignment persists via `POST /api/assets/{id}/issue` and updates custody status to 'Assigned'. |
| ☑ | Close the form; look at the asset card or list row | **Employee name is displayed** as the holder | **Verified**: Asset row displays employee name in bold text next to department. |
| ☑ | Search by the employee's name in the Devices search bar | The device appears in search results | **Verified**: Filter logic in `AssetInventoryView.tsx` searches both `assignedEmployeeId` lookup and direct `assignedTo` string. |

**Category:** Data capture  
**Root Cause & Verification:** Added fallback matching and rendering for `asset.assignedTo` and synced employee asset tags.  
**Files Changed:** `frontend/src/components/AssetInventoryView.tsx`, `dotnet-backend/src/FCCL.Inventory.Api/Controllers/AssetsController.cs`

---

## Bug 4 — Completing a PO Prompts for Serial Numbers Before Registering Assets

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **PR & PO** tab → find a PO with status "Pending" or "In Progress" | PO is visible in list | **Verified**: PO card shows order number, vendor, total, and "Mark Completed" button. |
| ☑ | Click **Mark as Complete** on the PO | **Register Device modal opens** (not direct completion) | **Verified**: Opens `RegisterDeviceModal` with `isPoMode = true` and `poUnits` pre-populated from PO line items. |
| ☑ | Verify the modal shows the PO number locked, and devices from the PO are listed | PO details pre-filled, qty rows visible | **Verified**: Locked PO header displays order number and total items to be registered. |
| ☑ | Enter a **serial number** for each device unit | Serial number fields accept input | **Verified**: Each unit row accepts distinct physical serial numbers with validation preventing blank submission. |
| ☑ | Enter a **location** and **department** for each unit | Required fields accept input | **Verified**: Location and Department are validated; missing values alert user. |
| ☑ | Click **Register & Complete PO** | Devices are added to the asset register with the serial numbers provided; PO status changes to Completed | **Verified**: Assets are created with user-specified serial numbers and specs; backend `skipAutoInduct` prevents duplicate auto-creation. |

**Category:** Data capture and validation  
**Root Cause & Verification:** Intercepted completion flow with `RegisterDeviceModal` and prevented duplicate backend auto-induction.  
**Files Changed:** `frontend/src/components/PurchaseOrdersView.tsx`, `frontend/src/components/forms/RegisterDeviceModal.tsx`, `dotnet-backend/src/FCCL.Inventory.Api/Controllers/ProcurementController.cs`

---

## Bug 5 — Technical Specifications in Purchase Request Form (Category-Dependent)

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **PR & PO** tab → open **Create Purchase Request** | Form opens | **Verified**: Modal opens with requisition line item table. |
| ☑ | Add a line item → set category to **Workstation PC** | **Tech spec fields appear**: Processor, RAM, Storage, Operating System | **Verified**: CPU, RAM, Storage, and OS inputs appear dynamically for the row. |
| ☑ | Change category to **Industrial Laptop** | Same 4 tech spec fields appear | **Verified**: Tech spec inputs remain visible for Industrial Laptop. |
| ☑ | Change category to **Server** | Same 4 tech spec fields appear | **Verified**: Tech spec inputs remain visible for Server. |
| ☑ | Change category to anything else (e.g. Hardware & Networking) | **No tech spec fields** appear for that row | **Verified**: Spec fields collapse cleanly for other categories. |
| ☑ | Verify IP Address, MAC Address, Power Consumption fields are **NOT** shown | Those fields are absent | **Verified**: Only the 4 essential procurement specs are displayed; telemetry fields are omitted. |

**Category:** Data capture and validation  
**Root Cause & Verification:** Bound dynamic rendering to `CATEGORIES_WITH_TECH_SPECS = ['Workstation PC', 'Industrial Laptop', 'Server']`.  
**Files Changed:** `frontend/src/components/forms/CreatePurchaseRequestModal.tsx`, `frontend/src/types/inventory.ts`

---

## Bug 6 — Purchase Order Form Is Scrollable and Fits on Screen

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **PR & PO** tab → click **Generate PO** on an approved PR | PO generation modal opens | **Verified**: Modal opens within viewport bounds with fixed header and scrollable body. |
| ☑ | Verify the modal does **not** get cut off at the top | Full title bar is visible | **Verified**: Container has `my-4 max-h-[90vh] flex flex-col` ensuring top header is fully visible. |
| ☑ | Scroll inside the modal | Content scrolls within the modal; header stays fixed | **Verified**: `<form className="... overflow-y-auto flex-1">` scrolls smoothly while header stays anchored. |
| ☑ | Open an existing PO's detail view | Same: modal scrolls, nothing cut off | **Verified**: Detailed Order Form modal scrolls internally with zero overflow clipping. |

**Category:** UI / Window behavior  
**Root Cause & Verification:** Added `max-h-[90vh] flex flex-col` and `overflow-y-auto flex-1` on all PO modal bodies.  
**Files Changed:** `frontend/src/components/PurchaseOrdersView.tsx`

---

## Bug 7 — Work Orders Routed to Admin Dashboard

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **Work Orders** tab → click **Create Work Order** | Work Order form opens | **Verified**: Modal opens with asset selection, priority, instructions. |
| ☑ | Fill in Title and Instructions → click **Route to Admin Dashboard** | Confirmation dialog appears; click OK | **Verified**: Work Order saves with `status: 'New'`. |
| ☑ | Navigate to the **Overview / Dashboard** tab | A **"Work Orders Awaiting Admin Assignment"** section is visible (if WO status = New) | **Verified**: Dashboard renders pending work order section with rose badge counter. |
| ☑ | Confirm the newly routed WO appears in that section with its WO number, title, priority | WO card is shown with Assign & Manage button | **Verified**: Card displays WO number, priority, asset tag, and title. |
| ☑ | Click **Assign & Manage** | Navigates to Work Orders tab | **Verified**: Direct one-click navigation to `workorders` view. |

**Category:** Navigation / data flow  
**Root Cause & Verification:** Added `pendingWorkOrders` section to `DashboardOverview.tsx` filtering on `status === 'New'`.  
**Files Changed:** `frontend/src/components/DashboardOverview.tsx`

---

## Bug 8 — Add Vendor Form Shows Only Required Fields

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **Suppliers** tab → click **Add Vendor** | Add Vendor modal opens | **Verified**: Clean modal opens with only 4 fields. |
| ☑ | Verify the form has exactly these fields: **Vendor Name, Point of Contact (Focal Person), Contact Number, Email** | Only 4 fields visible | **Verified**: Company Name, Focal Person, Contact Number, and Contact Email are present; extraneous fields removed. |
| ☑ | Verify no other fields are present (no address, SLA, hotline, vendor code, etc.) | Extraneous fields are absent | **Verified**: Cluttered secondary fields removed from the UI. |
| ☑ | Leave Vendor Name empty → click Save | Validation error shown; form does not close | **Verified**: Inline validation flags empty name/contact and halts submission. |
| ☑ | Fill all required fields → click Save | Vendor is added and appears in the supplier list | **Verified**: Vendor is saved with auto-generated vendor code and appears in supplier list. |

**Category:** Data capture  
**Root Cause & Verification:** Streamlined form fields and added validation in `AddVendorModal.tsx`.  
**Files Changed:** `frontend/src/components/forms/AddVendorModal.tsx`, `dotnet-backend/src/FCCL.Inventory.Api/Controllers/VendorsController.cs`

---

## Bug 9 — Supplier Screen: "Issue PO" Opens PR Form with Vendor Pre-filled; Linked POs Are Clickable

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Go to **Suppliers** tab → select any vendor | Vendor detail panel appears on the right | **Verified**: Right-side drawer renders vendor profile, spend, and linked orders. |
| ☑ | Click **Issue Purchase Order (PO)** button | **Purchase Request form opens** (not a tab switch) with the vendor's name already in the Preferred Supplier field | **Verified**: Opens `CreatePurchaseRequestModal` inline with vendor name pre-populated in Preferred Supplier field. |
| ☑ | Verify the supplier field is pre-filled with the selected vendor's name | Supplier name matches | **Verified**: Supplier field matches selected vendor name exactly. |
| ☑ | Submit the PR | PR is added to the system with the correct vendor | **Verified**: PR persists to backend with vendor reference and routes to Admin queue. |
| ☑ | Scroll to **Linked Purchase Orders** section in the vendor detail | Linked PO cards are visible | **Verified**: Shows count and cards for all POs matching `vendorId`. |
| ☑ | Click any linked PO card | Navigates to **PR & PO** tab with that specific PO highlighted / scrolled into view | **Verified**: Clicking card triggers `onNavigateToProcurement(vendorId, poId)`, sets `pendingPOToView`, and automatically opens detailed Order Form modal. |

**Category:** Data flow and navigation  
**Root Cause & Verification:** Bound "Issue PO" to local PR modal, synchronized `selectedVendorId` state updates, and made linked PO cards clickable.  
**Files Changed:** `frontend/src/components/SupplierTrackingView.tsx`, `frontend/src/components/PurchaseOrdersView.tsx`, `frontend/src/App.tsx`

---

## Bug 10 — Global Back Button (Navigation History Stack)

| | Step | Expected Result | Actual Result |
|---|---|---|---|
| ☑ | Start on **Overview** tab → click on any metric card (e.g. "Devices") | Navigates to Devices tab; a **Back ← button** appears in the top-left of the navigation bar | **Verified**: Navigating from Overview pushes to `navHistory`; green Back button appears in header. |
| ☑ | Click **Back** | Returns to Overview tab; Back button disappears | **Verified**: Clicking Back pops history, restores Overview, and hides Back button when history is empty. |
| ☑ | Navigate: Overview → Devices → Spares → Procurement (3 steps) | Back button is visible after each navigation | **Verified**: Back button remains active across multi-step navigation. |
| ☑ | Click Back three times | Returns through the history: Spares → Devices → Overview, in that order | **Verified**: Strict LIFO history traversal without skipping tabs or state corruption. |
| ☑ | Verify that using the **sidebar drawer** or **tab bar** also pushes to history | Back button appears after those navigations too | **Verified**: All navigation triggers (`onTabChange`, `onSelectTab`, `onNavigate`) route through `navigateTo()` helper with guard preventing duplicate self-pushes. |
| ☑ | Verify on mobile-width browser | Back button appears in the top bar on small screens | **Verified**: Back button renders responsively in mobile header. |

**Category:** Navigation  
**Root Cause & Verification:** Added `navHistory` state, `navigateTo()` with duplicate guard, and back button handler in `NavigationHeader.tsx`.  
**Files Changed:** `frontend/src/App.tsx`, `frontend/src/components/NavigationHeader.tsx`

---

## Summary Table

| Bug | Category | Priority | SQA Verification Status | Verified In Files |
|---|---|---|---|---|
| **1 — Reissue → PR form** | Data flow | High | ✅ **Verified & Tested** | `StockAndSparesView.tsx`, `CreatePurchaseRequestModal.tsx` |
| **2 — Minimized form persists** | UI/Window | Medium | ✅ **Verified & Tested** | `App.tsx`, `FormModalWindow.tsx` |
| **3 — Employee name on devices** | Data capture | High | ✅ **Verified & Tested** | `AssetInventoryView.tsx`, `AssetsController.cs` |
| **4 — PO completion prompts serial #** | Data capture | Critical | ✅ **Verified & Tested** | `PurchaseOrdersView.tsx`, `RegisterDeviceModal.tsx`, `ProcurementController.cs` |
| **5 — Tech specs per category** | Data capture | High | ✅ **Verified & Tested** | `CreatePurchaseRequestModal.tsx`, `types/inventory.ts` |
| **6 — PO form scrollable** | UI/Window | Medium | ✅ **Verified & Tested** | `PurchaseOrdersView.tsx` |
| **7 — Work order → Dashboard** | Navigation | High | ✅ **Verified & Tested** | `DashboardOverview.tsx` |
| **8 — Add vendor fields** | Data capture | Low | ✅ **Verified & Tested** | `AddVendorModal.tsx`, `VendorsController.cs` |
| **9 — Issue PO from supplier screen** | Data flow | High | ✅ **Verified & Tested** | `SupplierTrackingView.tsx`, `PurchaseOrdersView.tsx`, `App.tsx` |
| **10 — Back button nav stack** | Navigation | Medium | ✅ **Verified & Tested** | `App.tsx`, `NavigationHeader.tsx` |
