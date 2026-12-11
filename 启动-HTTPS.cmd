@echo off
chcp 65001 >nul
title 护见 · 护理个案工坊（https）
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   没有找到 Node.js。
  echo   请先安装 Node.js 18 或更高版本：https://nodejs.org
  echo.
  pause
  exit /b 1
)

where pwsh >nul 2>nul
if errorlevel 1 (
  echo.
  echo   这个模式要用 PowerShell 7 生成证书，本机没有找到 pwsh。
  echo   安装：https://aka.ms/powershell
  echo.
  echo   装好后重新双击本文件；不想装也可以继续用普通模式（启动.cmd），
  echo   只是手机上装不了 App。
  echo.
  pause
  exit /b 1
)

echo.
echo   正在启动 https 模式 …
echo   （第一次会自动生成一张本机证书，浏览器可能弹一次确认）
echo.
pwsh -NoProfile -File "scripts\start-https.ps1"

echo.
echo   服务已停止。
pause
