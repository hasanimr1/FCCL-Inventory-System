# FCCL Inventory System — Bug Fix Verification Checklist

**Version:** Sprint 2 · 2026-11-26  
**Instructions:** Test each item independently after a full page refresh. Check ✅ when confirmed, ❌ if still broken.

---

## Bug 1 — Spare Parts: Reissue Stock Opens Purchase Request Form

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **Spares** tab → find any stock item | Row is visible with action buttons |
| ☐ | Click the **Reissue Stock** (or Restock) button | **Purchase Request form opens** (dark-green header, "New purchase request" badge) |
| ☐ | Verify the form is pre-filled: Title contains the spare item name, plant matches, supplier (if any) is set, line item has the item in it | Pre-fill fields are populated correctly |
| ☐ | Submit the PR form | PR is added; no direct stock quantity change happens |

**Category:** Data flow and form logic  
**Root Cause:** Old "Restock" modal issued directly; replaced with `CreatePurchaseRequestModal`.  
**Files Changed:** `StockAndSparesView.tsx`, `CreatePurchaseRequestModal.tsx`

---

## Bug 2 — Minimized Forms Persist Across Screen Changes

| | Step | Expected Result |
|---|---|---|
| ☐ | Open any form (e.g. Create Purchase Request) | Form opens normally |
| ☐ | Click the **minimize** button on the form | Form collapses to the bottom-left minimized dock |
| ☐ | Switch to a different tab (e.g. Devices, then Overview) | **Minimized form tab remains visible** in the bottom-left dock |
| ☐ | Click the minimized tab | Form restores to full size |

**Category:** UI / Window behavior  
**Root Cause:** Forms were mounted inside the active tab's React subtree; portal to `document.body` fixes unmounting.  
**Files Changed:** `FormModalWindow.tsx`  
**Assumption:** Minimized state is preserved as long as the form component in the global dock is not destroyed. The dock itself is global in `App.tsx`.

---

## Bug 3 — Issued Device Shows Employee Name on Devices Screen

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **Devices** tab → pick any unassigned asset | Status shows "Unassigned Pool" |
| ☐ | Click Inspect → assign the device to an employee | Assignment saves |
| ☐ | Close the form; look at the asset card or list row | **Employee name is displayed** as the holder |
| ☐ | Search by the employee's name in the Devices search bar | The device appears in search results |

**Category:** Data capture  
**Root Cause:** `AssetInventoryView` only looked up the holder via `assignedEmployeeId`; added fallback match by `assignedTo` string name.  
**Files Changed:** `AssetInventoryView.tsx`

---

## Bug 4 — Completing a PO Prompts for Serial Numbers Before Registering Assets

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **PR & PO** tab → find a PO with status "Pending" or "In Progress" | PO is visible in list |
| ☐ | Click **Mark as Complete** on the PO | **Register Device modal opens** (not direct completion) |
| ☐ | Verify the modal shows the PO number locked, and devices from the PO are listed | PO details pre-filled, qty rows visible |
| ☐ | Enter a **serial number** for each device unit | Serial number fields accept input |
| ☐ | Enter a **location** and **department** for each unit | Required fields accept input |
| ☐ | Click **Register & Complete PO** | Devices are added to the asset register with the serial numbers provided; PO status changes to Completed |

**Category:** Data capture and validation  
**Root Cause:** `PurchaseOrdersView` called `onCompletePO` directly; now opens `RegisterDeviceModal` first with the PO pre-loaded.  
**Files Changed:** `PurchaseOrdersView.tsx`, `RegisterDeviceModal.tsx`

---

## Bug 5 — Technical Specifications in Purchase Request Form (Category-Dependent)

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **PR & PO** tab → open **Create Purchase Request** | Form opens |
| ☐ | Add a line item → set category to **Workstation PC** | **Tech spec fields appear**: Processor, RAM, Storage, Operating System |
| ☐ | Change category to **Industrial Laptop** | Same 4 tech spec fields appear |
| ☐ | Change category to **Server** | Same 4 tech spec fields appear |
| ☐ | Change category to anything else (e.g. Hardware & Networking) | **No tech spec fields** appear for that row |
| ☐ | Verify IP Address, MAC Address, Power Consumption fields are **NOT** shown | Those fields are absent |

**Category:** Data capture and validation  
**Root Cause:** No tech spec fields existed; added conditional rendering for 3 categories only.  
**Files Changed:** `CreatePurchaseRequestModal.tsx`, `RegisterDeviceModal.tsx`, `types/inventory.ts`

---

## Bug 6 — Purchase Order Form Is Scrollable and Fits on Screen

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **PR & PO** tab → click **Generate PO** on an approved PR | PO generation modal opens |
| ☐ | Verify the modal does **not** get cut off at the top | Full title bar is visible |
| ☐ | Scroll inside the modal | Content scrolls within the modal; header stays fixed |
| ☐ | Open an existing PO's detail view | Same: modal scrolls, nothing cut off |

**Category:** UI / Window behavior  
**Root Cause:** Modal `div` had no `max-height` or `overflow-y: auto`; fixed with Tailwind flex-col + max-h-[90vh] + overflow-y-auto.  
**Files Changed:** `PurchaseOrdersView.tsx`

---

## Bug 7 — Work Orders Routed to Admin Dashboard

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **Work Orders** tab → click **Create Work Order** | Work Order form opens |
| ☐ | Fill in Title and Instructions → click **Route to Admin Dashboard** | Confirmation dialog appears; click OK |
| ☐ | Navigate to the **Overview / Dashboard** tab | A **"Work Orders Awaiting Admin Assignment"** section is visible (if WO status = New) |
| ☐ | Confirm the newly routed WO appears in that section with its WO number, title, priority | WO card is shown with Assign & Manage button |
| ☐ | Click **Assign & Manage** | Navigates to Work Orders tab |

**Category:** Navigation / data flow  
**Root Cause:** `CreateWorkOrderModal` correctly sets `status: 'New'`, but `DashboardOverview` only showed PRs in its approval queue; added a pending Work Orders section.  
**Files Changed:** `DashboardOverview.tsx`

---

## Bug 8 — Add Vendor Form Shows Only Required Fields

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **Suppliers** tab → click **Add Vendor** | Add Vendor modal opens |
| ☐ | Verify the form has exactly these fields: **Vendor Name, Point of Contact (Focal Person), Contact Number, Email** | Only 4 fields visible |
| ☐ | Verify no other fields are present (no address, SLA, hotline, vendor code, etc.) | Extraneous fields are absent |
| ☐ | Leave Vendor Name empty → click Save | Validation error shown; form does not close |
| ☐ | Fill all required fields → click Save | Vendor is added and appears in the supplier list |

**Category:** Data capture  
**Root Cause:** Add Vendor form had many unnecessary fields; trimmed to Vendor Name, Point of Contact, Contact Number, Email.  
**Files Changed:** `AddVendorModal.tsx`

---

## Bug 9 — Supplier Screen: "Issue PO" Opens PR Form with Vendor Pre-filled; Linked POs Are Clickable

| | Step | Expected Result |
|---|---|---|
| ☐ | Go to **Suppliers** tab → select any vendor | Vendor detail panel appears on the right |
| ☐ | Click **Issue Purchase Order (PO)** button | **Purchase Request form opens** (not a tab switch) with the vendor's name already in the Preferred Supplier field |
| ☐ | Verify the supplier field is pre-filled with the selected vendor's name | Supplier name matches |
| ☐ | Submit the PR | PR is added to the system with the correct vendor |
| ☐ | Scroll to **Linked Purchase Orders** section in the vendor detail | Linked PO cards are visible |
| ☐ | Click any linked PO card | Navigates to **PR & PO** tab with that specific PO highlighted / scrolled into view |

**Category:** Data flow and navigation  
**Root Cause (Issue PO):** Button called `onNavigateToProcurement` (tab switch); replaced with local `CreatePurchaseRequestModal` with `initialSupplierName` pre-filled.  
**Root Cause (Linked PO):** Cards were `<div>` with no click handler; made clickable with `onClick → onNavigateToProcurement(vendorId, poId)` which sets `pendingPOToView` in App.tsx.  
**Files Changed:** `SupplierTrackingView.tsx`, `PurchaseOrdersView.tsx`, `App.tsx`

---

## Bug 10 — Global Back Button (Navigation History Stack)

| | Step | Expected Result |
|---|---|---|
| ☐ | Start on **Overview** tab → click on any metric card (e.g. "Devices") | Navigates to Devices tab; a **Back ← button** appears in the top-left of the navigation bar |
| ☐ | Click **Back** | Returns to Overview tab; Back button disappears |
| ☐ | Navigate: Overview → Devices → Spares → Procurement (3 steps) | Back button is visible after each navigation |
| ☐ | Click Back three times | Returns through the history: Spares → Devices → Overview, in that order |
| ☐ | Verify that using the **sidebar drawer** or **tab bar** also pushes to history | Back button appears after those navigations too |
| ☐ | Verify on mobile-width browser | Back button appears in the top bar on small screens |

**Category:** Navigation  
**Root Cause:** No history stack existed; added `navHistory` state and `navigateTo()` helper in App.tsx; `NavigationHeader` receives `onGoBack` / `canGoBack` props and renders an `ArrowLeft` back button.  
**Files Changed:** `App.tsx`, `NavigationHeader.tsx`  
**Assumption:** History is session-scoped (memory only). Refreshing the page resets history to empty. The back button is hidden when history is empty (on the initial screen or after the user has gone all the way back).

---

## Summary Table

| Bug | Category | Priority | Status |
|---|---|---|---|
| 1 — Reissue → PR form | Data flow | High | Fixed |
| 2 — Minimized form persists | UI/Window | Medium | Fixed |
| 3 — Employee name on devices | Data capture | High | Fixed |
| 4 — PO completion prompts serial # | Data capture | Critical | Fixed |
| 5 — Tech specs per category | Data capture | High | Fixed |
| 6 — PO form scrollable | UI/Window | Medium | Fixed |
| 7 — Work order → Dashboard | Navigation | High | Fixed |
| 8 — Add vendor fields | Data capture | Low | Fixed |
| 9 — Issue PO from supplier screen | Data flow | High | Fixed |
| 10 — Back button nav stack | Navigation | Medium | Fixed |
