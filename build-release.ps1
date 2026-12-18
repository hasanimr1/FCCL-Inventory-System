$ErrorActionPreference = "Stop"

Write-Host "1. Building React frontend..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\frontend"
try {
    npm install
    npm run build
} finally {
    Pop-Location
}

Write-Host "2. Publishing .NET 9 backend (win-x64 self-contained)..." -ForegroundColor Cyan
$releaseDir = "$PSScriptRoot\fccl-release"
dotnet publish "$PSScriptRoot\dotnet-backend\src\FCCL.Inventory.Api\FCCL.Inventory.Api.csproj" `
    -c Release `
    -r win-x64 `
    --self-contained true `
    -p:DebugType=None `
    -p:DebugSymbols=false `
    -o $releaseDir

Write-Host "3. Copying frontend/dist into wwwroot..." -ForegroundColor Cyan
$wwwroot = Join-Path $releaseDir "wwwroot"
if (Test-Path $wwwroot) { Remove-Item -Path $wwwroot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $wwwroot | Out-Null
Copy-Item -Path "$PSScriptRoot\frontend\dist\*" -Destination $wwwroot -Recurse -Force

Remove-Item -Path "$releaseDir\*.pdb" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$releaseDir\appsettings.Development.json" -Force -ErrorAction SilentlyContinue

Write-Host "4. Configuring release appsettings.json & server scripts..." -ForegroundColor Cyan
$appSettingsPath = Join-Path $releaseDir "appsettings.json"
$appSettings = Get-Content -Path $appSettingsPath -Raw | ConvertFrom-Json
$appSettings.UseInMemoryDatabase = $false
$appSettings.ConnectionStrings.DefaultConnection = "Server=localhost;Port=3306;Database=fccldb;Uid=fccl;Pwd=ChangeMe_Pass123!;"
$appSettings.Jwt.Key = "FCCL_Prod_9f3c7e2a8b1d4f609a2c5e8b7d1f3a6c9e0b2d4f6a8c1e3b5d7f9a0c"
$appSettings | ConvertTo-Json -Depth 10 | Set-Content -Path $appSettingsPath -Encoding UTF8

@"
@echo off
cd /d "%~dp0"
echo Starting FCCL Inventory System on http://0.0.0.0:3000 ...
FCCL.Inventory.Api.exe --urls "http://0.0.0.0:3000"
pause
"@ | Set-Content -Path (Join-Path $releaseDir "start-fccl.bat") -Encoding ASCII

@"
CREATE DATABASE IF NOT EXISTS fccldb;
CREATE USER IF NOT EXISTS 'fccl'@'localhost' IDENTIFIED BY 'ChangeMe_Pass123!';
GRANT ALL PRIVILEGES ON fccldb.* TO 'fccl'@'localhost';
FLUSH PRIVILEGES;
"@ | Set-Content -Path (Join-Path $releaseDir "setup-mysql.sql") -Encoding ASCII

Write-Host "Done! Release package ready at: $releaseDir" -ForegroundColor Green
