@echo off
chcp 65001 >nul
cd /d "%~dp0"
title hujian oneclick

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js was not found.
  echo   Install the LTS version from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)

node scripts\oneclick.cjs
if errorlevel 1 (
  echo.
  echo   Startup failed. See the message above.
  echo.
  pause
)
