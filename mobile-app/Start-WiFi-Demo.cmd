@echo off
title Ibtikar WiFi Demo
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-wifi.ps1" %*
if errorlevel 1 pause
