@echo off
rem LChat Mini one-click flash (default COM4). Usage: tools\flash.bat [COMx]
setlocal
set PORT=%1
if "%PORT%"=="" set PORT=COM4
pwsh -NoProfile -ExecutionPolicy Bypass -File "%~dp0flash.ps1" -Port %PORT%
pause
