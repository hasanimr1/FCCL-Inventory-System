# FCCL Inventory System — Technical & Architectural Notes

This document preserves the detailed technical implementation details previously found in the Status report.

## 1. Persistence Engine (`JsonDatabaseService`)
- **Dual Persistence:** Atomic writes to `db.json` with real-time mapping to `db_tables/*.jsonl`.
- **JSONL Lens Compatibility:** Consolidates all 14 collections into `db_tables/all_tables.jsonl` with schema normalization for tabular viewing.
- **Thread Safety:** Uses non-locking `FileShare.ReadWrite` streams to allow concurrent viewing in VS Code.

## 2. Frontend UX Details
- **Minimized Shelf:** Vertically fans out from the bottom-left on hover (`FormModalWindow.tsx`).
- **Collision Avoidance:** Automatically derives and validates 3-letter category codes (`CreateItemCategoryModal.tsx`).
- **Unified Actions:** Single "Actions ▾" dropdown in `AssetInventoryView.tsx` replacing multiple buttons.

## 3. Future Enterprise Considerations
- **Concurrency:** Transition to SQL Server/PostgreSQL for multi-instance scaling.
- **I/O Optimization:** Partitioning audit logs by month to reduce write overhead.
- **Integrations:** LDAP/SSO for auth, WebUSB for RFID scanners, and SMTP/Twilio for notifications.
