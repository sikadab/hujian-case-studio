@echo off
chcp 65001 >nul
cd /d "%~dp0"
title hujian https

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js was not found. Install the LTS version from https://nodejs.org first.
  echo.
  pause
  exit /b 1
)

where pwsh >nul 2>nul
if errorlevel 1 (
  echo.
  echo   This mode needs PowerShell 7 to create the local certificate.
  echo   Install it: https://aka.ms/powershell
  echo.
  echo   Or just use the normal mode (double-click the one-click launcher) - it works,
  echo   only the phone cannot "install" the app then.
  echo.
  pause
  exit /b 1
)

pwsh -NoProfile -File "scripts\start-https.ps1"

echo.
pause
