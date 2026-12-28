@echo off
title ADB Touch Overlay Server
cd /d "%~dp0"
echo Starting ADB Touch Overlay Server...
echo.
start "" http://127.0.0.1:8765/
node server.js
echo.
echo Cleaning up ADB server...
adb disconnect >nul 2>&1
adb kill-server >nul 2>&1
pause
