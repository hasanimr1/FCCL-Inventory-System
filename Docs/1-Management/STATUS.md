# FCCL Inventory System — Project Status

**Last Updated:** November 26, 2026

## 1. Executive Summary
The system is **fully operational** as a standalone .NET 9 engine with direct JSON/JSONL persistence. Mock node servers have been decommissioned.

## 2. Recent Changes
- **Standalone Backend:** Migrated entirely to .NET 9 (Port 5140), handling all API endpoints.
- **Persistence:** Enabled dual `db.json` and `db_tables/*.jsonl` sync for real-time data consistency.
- **UI/UX Improvements:**
  - Implemented vertical minimized forms shelf.
  - Standardized "Actions" dropdown in Devices module.
  - Fixed duplicate button labels and implemented 3-letter category code validation.
- **Refactoring:** Moved detailed architectural/technical notes to `Docs/TECHNICAL_NOTES.md`.
  - **Bug Fixes:** Various fixes applied; details available in `bug-fix-checklist.md`.

## 3. Immediate Next Steps
- Implement login endpoint for JWT issuance.
- Develop integration tests for core API endpoints.
- Address outstanding enterprise requirements (LDAP, RFID drivers, Notifications).
- Transition from JSON file storage to SQL Server for production scalability.

## 4. Quick Run Guide

### Step 1: Start Backend (Port 5140)
```powershell
dotnet run --project dotnet-backend/src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj
```

### Step 2: Start Frontend (Port 3000)
```powershell
cd frontend
npm run dev
```
*Frontend automatically proxies `/api` requests to port 5140.*
