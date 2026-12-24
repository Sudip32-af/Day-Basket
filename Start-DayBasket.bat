@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js 24 or later is required. Download it from https://nodejs.org/
 pause
 exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)" 
if errorlevel 1 (
 echo Please install Node.js 24 or later from https://nodejs.org/
 pause
 exit /b 1
)
node scripts\build-worker.mjs
if errorlevel 1 (
 echo Build failed.
 pause
 exit /b 1
)
node local\server.mjs --open
pause
