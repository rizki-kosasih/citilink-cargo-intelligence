@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Install the LTS version from https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Installing dependencies... & call npm install)
if not exist client\dist\index.html (echo Building... & call npm run build)
start "" http://localhost:3000
call npm start
