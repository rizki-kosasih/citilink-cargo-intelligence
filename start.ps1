# Citilink Cargo Intelligence - one-click start for Windows PowerShell
# Usage (in this folder):  powershell -ExecutionPolicy Bypass -File .\start.ps1
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host "Node.js is not installed. Install the LTS version from https://nodejs.org and run this script again." -ForegroundColor Red; exit 1 }
Write-Host "Node.js $(node -v) detected" -ForegroundColor Green
if (-not (Test-Path "node_modules")) { Write-Host "Installing dependencies (first run only, 1-3 minutes)..." -ForegroundColor Cyan; npm install }
if (-not (Test-Path "client\dist\index.html")) { Write-Host "Building the web application..." -ForegroundColor Cyan; npm run build }
Start-Process "http://localhost:3000"
npm start
