# Offline Windows Server Docker & MySQL Deployment Summary

**Date:** 2026-12-02  
**Target Environment:** Windows Server (`10.0.26100`, 64-bit / `x86_64`) with Docker Engine `29.10.1` and Docker Compose `v5.8.1` (`OSType: windows`), running **100% offline** via USB transfer.

---

## 1. What Problems Are We Facing

1. **Server Docker only runs Windows containers (`OSType: windows`):**
   - Standalone Docker Engine on Windows Server does not have Docker Desktop's Linux VM / WSL2 switch (`-SwitchLinuxEngine`), so Linux-based images (`mysql:8.0`, `nginx:1.27-alpine`, `.NET` Linux) fail immediately with `image operating system "linux" cannot be used on this platform`.
2. **No official MySQL Windows container image exists:**
   - Docker Hub's `mysql` images are Linux-only, meaning MySQL cannot be run inside a standard Windows container.
3. **No official Node.js or Nginx Windows container images:**
   - Separate Windows frontend containers (IIS without offline ARR reverse-proxy plugins, or Node/Nginx) add unnecessary complexity for offline builds.
4. **Offline environment constraints:**
   - The target Windows Server has no internet access, so installers (MySQL), NuGet/npm builds, and Docker images must be prepared on an online machine and transferred via USB.
   - Localhost-only MySQL accounts (`root@localhost`) cannot accept connections from inside a Docker container without a host-accessible user and firewall rule on port `3306`.

---

## 2. What Needs to Be Done

We adopted a **Hybrid Windows Architecture**:
- **MySQL 8.0** runs **natively on the Windows Server host** (installed offline from the full non-web `mysql-installer-community-...msi` installer, listening on port `3306`).
- **Backend + Frontend** run together inside **one Windows-native Docker container (`fccl-app:windows`)** on port `3000`, where ASP.NET Core serves both `/api/...` and the pre-built `frontend/dist` static files (`wwwroot/`).
- The container connects to the host's MySQL instance via `host.docker.internal:3306` using a dedicated MySQL user (`fccl@'%'`).

---

## 3. What Changes Did We Make Since Our Last Commit

- **Modified [`dotnet-backend/src/FCCL.Inventory.Api/Program.cs`](../../dotnet-backend/src/FCCL.Inventory.Api/Program.cs):**
  - Added `app.UseDefaultFiles()`, `app.UseStaticFiles()`, and `app.MapFallbackToFile("index.html")` so the .NET API serves the compiled React SPA from `wwwroot/` alongside API controllers.
- **Modified [`.dockerignore`](../../.dockerignore):**
  - Removed `frontend/dist/` from `.dockerignore` so `Dockerfile.windows` can copy the compiled frontend build into the Windows container image.
- **Added [`Dockerfile.windows`](../../Dockerfile.windows):**
  - Multi-stage Windows-native Dockerfile (`mcr.microsoft.com/dotnet/sdk:9.0` → `mcr.microsoft.com/dotnet/aspnet:9.0`) that compiles and publishes the .NET 9 backend in Stage 1 and copies only the published output + `frontend/dist` (`./wwwroot`) into Stage 2.
- **Added [`docker-compose.windows.yml`](../../docker-compose.windows.yml):**
  - Defines the `app` service (`image: fccl-app:windows`) mapped to port `3000:8080`, configured with `extra_hosts: ["host.docker.internal:host-gateway"]` and `ConnectionStrings__DefaultConnection` pointing to `Server=host.docker.internal;Port=3306;Database=fccldb;Uid=fccl;...`.

*(Note: Running `dotnet build` also updated untracked/modified build outputs in `dotnet-backend/src/*/bin/` and `obj/`.)*

---

## 4. What Are the Next Steps

### Step 1: Prepare the USB Drive (On an Online PC)
1. **Verify `frontend/dist` is up to date:**
   ```powershell
   cd frontend
   npm run build
   ```
2. **Build and export the Windows Docker image** (requires a Windows machine with Docker in `windows` mode):
   ```powershell
   docker compose -f docker-compose.windows.yml build
   docker save -o fccl-app-windows.tar fccl-app:windows
   ```
3. **Copy to USB:**
   - `fccl-app-windows.tar`
   - `docker-compose.windows.yml`
   - Full offline MySQL installer (`mysql-installer-community-8.0.xx.msi`, ~300–450 MB, **not** the `web` installer)
   - `vc_redist.x64.exe` (Visual C++ 2015–2022 Redistributable, in case the server lacks it)

### Step 2: Set Up MySQL on the Offline Windows Server
1. Install MySQL Server 8.0 from the offline `.msi` on the USB.
2. In MySQL Workbench or MySQL Shell on the server, create the database and container user:
   ```sql
   CREATE DATABASE IF NOT EXISTS fccldb;
   CREATE USER IF NOT EXISTS 'fccl'@'%' IDENTIFIED BY 'ChangeMe_Pass123!';
   GRANT ALL PRIVILEGES ON fccldb.* TO 'fccl'@'%';
   FLUSH PRIVILEGES;
   ```
3. Ensure Windows Defender Firewall on the server allows inbound TCP port `3306` from the local Docker container network.

### Step 3: Load and Start the Container on the Server
1. Copy `fccl-app-windows.tar` and `docker-compose.windows.yml` from the USB into a folder on the server and run:
   ```powershell
   docker load -i fccl-app-windows.tar
   $env:MYSQL_APP_PASSWORD="ChangeMe_Pass123!"
   docker compose -f docker-compose.windows.yml up -d
   ```
2. Open `http://localhost:3000` in the browser. On first startup, `DbSeeder` will automatically create all tables in `fccldb` and seed the default `Admin` user (`admin@fccl.com` / `Password123!`).
