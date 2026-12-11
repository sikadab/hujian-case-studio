@echo off
chcp 65001 >nul
title 护见 · 护理个案工坊
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   没有找到 Node.js。
  echo   请先安装 Node.js 18 或更高版本：https://nodejs.org
  echo   安装完成后重新双击本文件即可。
  echo.
  pause
  exit /b 1
)

echo.
echo   正在启动 护见 · 护理个案工坊 …
echo.
node server.mjs

echo.
echo   服务已停止。
pause
