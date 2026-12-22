@echo off
title SC Stream Companion (demo)
cd /d "%~dp0"

rem Demo mode: made-up game data on a loop, so you can try the widgets without Star Citizen running.
rem It keeps its own settings (config.mock.json) and its own address, so it can run beside the real app.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed to run SC Stream Companion.
  echo Install the LTS version from https://nodejs.org and run this file again.
  start "" https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: downloading what the app needs. This takes about a minute.
  call npm install --omit=dev --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo The download failed. Check your internet connection and run this file again.
    pause
    exit /b 1
  )
)

start "SC Stream Companion (demo)" /min cmd /c "node src\index.js --mock --port 8178 --open %* || pause"
