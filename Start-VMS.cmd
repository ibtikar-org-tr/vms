@echo off
title Ibtikar VMS - Localhost
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\open-local.ps1" %*
if errorlevel 1 (
  echo.
  echo Could not start VMS. See the message above.
  pause
)
