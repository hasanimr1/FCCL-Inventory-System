# FCCL Inventory System — Overall Status

**Last reviewed:** 02 December 2026

The system is currently undergoing a transition to a persistent MySQL database. While core inventory and user management are implemented, recent testing indicates that data persistence is currently limited primarily to the Assets module, with other modules (Spare Parts, Work Orders, etc.) requiring schema updates and controller refactoring to ensure full persistence.


---

## Modifications Summary (Post-Recent Commit)

- **Authentication Migration:** Successfully migrated user management and authentication from legacy mock services to **ASP.NET Core Identity**.
- **Backend Refactoring:** Refactored `UsersController` and `AuthController` to use `ApplicationDbContext` for direct MySQL persistence.
- **Bug Fixes:** Resolved all 10 high-priority bugs identified in `bug-fix-checklist.md`, including navigation issues, form persistence, and data capture errors.
- **Dependency Management:** Resolved compilation errors in `Program.cs` and `ApplicationDbContext` by correcting namespace imports and EF Core configuration.
- **Database Seeding:** Implemented `DbSeeder` and integrated it into startup for automated demo data population.
- **Persistence Regression (Bug 11):** Identified that non-asset modules (Spare Parts, Work Orders, etc.) are failing to persist to MySQL. Added to checklist for immediate resolution.


---

## Build & Deployment Instructions

### 1. Database Setup (MySQL)
1.  **Create Database:** `CREATE DATABASE fccldb;`
2.  **Environment Config:** Set `DefaultConnection` string in `appsettings.Development.json` (or via environment variables). Ensure `UseInMemoryDatabase: false`.
3.  **Run Migrations:**
    ```bash
    dotnet ef database update --project src/FCCL.Inventory.Infrastructure --startup-project src/FCCL.Inventory.Api
    ```

### 2. Build & Run Application
- **Build Backend:**
  ```bash
  dotnet build dotnet-backend/src/FCCL.Inventory.Api/FCCL.Inventory.Api.csproj
  ```
- **Run Backend:**
  ```bash
  cd dotnet-backend/src/FCCL.Inventory.Api
  dotnet run
  ```
- **Frontend:**
  Navigate to the `frontend` directory, install dependencies (`npm install`), and start the dev server (`npm run dev`).

---

## Docker & Deployment Notes
- **Containerization Readiness:** The project is structured with a decoupled backend and frontend. A `Dockerfile` can be placed at the root of `dotnet-backend` and `frontend` directories respectively.
- **Persistence:** Ensure MySQL container volume mapping for persistent data storage.
- **Vercel/CI:** The project is prepared for GitHub-to-Vercel CI/CD pipelines. Ensure environment variables (e.g., `ConnectionStrings__DefaultConnection`) are set in the Vercel dashboard.

---

## Future Roadmap
- **Scaling:** High-volume bulk imports may need background processing (e.g., Hangfire/RabbitMQ).
- **Security:** Move JWT secrets and DB credentials to a secure cloud vault (e.g., Azure KeyVault).
- **Monitoring:** Integrate comprehensive log aggregation (e.g., Serilog + Seq/ELK).
- **Backup:** Implement automated database snapshot/restore strategies.
