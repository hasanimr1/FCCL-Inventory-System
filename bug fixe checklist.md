# SQA Bug Fix and Completion Checklist

**Review date:** 30 November 2026  
**Status:** Review steps prepared; the items below have not been run as end-to-end SQA tests in this pass.

## Changes made in this pass

- [ ] Sign in as a **System Admin**, open the navigation drawer, and confirm **User Management** is available.
- [ ] Open **User Management** and confirm it loads the paginated user list and does not render a blank screen on API failure.
- [ ] As System Admin, create a user, edit the user, change the account status, and use the account unlock action. Confirm each result persists after reloading.
- [ ] Sign in as an **Auditor** and confirm **User Management** is not available in navigation; confirm audit access still works.
- [ ] Confirm the root `status.md` contains only the overall project status and readiness summary.

## Existing workflows changed in the current working tree

Run these checks against the configured .NET backend and a disposable/test data set. Confirm successful changes remain after a page reload, and that rejected requests display a useful error without showing a false success state.

- [ ] **Assets:** create, edit, issue, update status, search by assigned employee, export CSV, and import a valid and invalid CSV file. Confirm import errors identify the affected rows.
- [ ] **Stock and spares:** create and edit a spare, issue stock, and use the restock action to create a purchase request without directly increasing on-hand stock.
- [ ] **Procurement:** create and approve/reject a purchase request, create a purchase order, edit a pending order, and complete an order by registering the received assets and serial numbers.
- [ ] **Work orders:** create, edit, authorize, and update status; confirm invalid or incomplete input is rejected with a visible message.
- [ ] **Employees, vendors, and categories:** create, search, edit, and view audit history. Confirm new employee departments persist and appear in the department selector.
- [ ] **Audit trail:** exercise the search and filters, inspect entity audit history, and confirm empty or incomplete audit data does not blank the view.
- [ ] **Forms and dialogs:** verify cancel/save confirmation, Escape handling, focus behavior, and that closing a form with unsaved changes requires the expected confirmation.
- [ ] **Navigation:** minimize a form, switch tabs, restore it, and confirm entered values remain intact.
- [ ] **Backend and offline mode:** test both a healthy backend and a stopped backend. Confirm the status indicator is accurate and no failed server write is presented as persisted data.

## Open follow-up items

- [ ] Add server-side authorization policies to CRUD, audit, and administrative endpoints; verify direct unauthenticated and wrong-role requests are rejected.
- [ ] Remove the development JWT signing-key fallback and require a strong secret from deployment configuration.
- [ ] Reconcile backend-supported roles with the frontend `UserRole` type, login flow, and permission map. In particular, verify the Operator and Procurement Officer roles.
- [ ] Review the API client's mock-data fallbacks. Backend validation and authorization failures must be shown to the user rather than silently treated as successful local changes.
- [ ] Verify audit writes use one authoritative backend sequence in multi-user use; avoid presenting client-generated audit entries as tamper-evident persisted records.
- [ ] Test multi-collection procurement updates under failure and concurrent requests; the JSON file store does not provide a database transaction across those steps.
- [ ] Set and verify file size and row limits for CSV import, and test malformed, oversized, and duplicate-row input.
- [ ] Add server-side paging and search for large inventory and audit collections before production-scale use.
- [ ] Validate notification delivery configuration and failure reporting; a recorded notification attempt is not proof that email or webhook delivery succeeded.

## Review scope recorded

- Connected the existing Admin User Management view to the main app route and navigation.
- Restricted the User Management navigation entry to roles allowed by the route policy; removed the Auditor entry because the view is System Admin-only.
- Replaced the detailed root status report with a high-level overall status and readiness summary.
- Recorded manual SQA checks and unresolved security, persistence, and scale concerns above.
