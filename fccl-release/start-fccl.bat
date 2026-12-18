@echo off
cd /d "%~dp0"
echo Starting FCCL Inventory System on http://0.0.0.0:3000 ...
FCCL.Inventory.Api.exe --urls "http://0.0.0.0:3000"
pause
