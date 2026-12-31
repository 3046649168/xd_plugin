@echo off
setlocal
cd /d "%~dp0"
title xd-pet-bridge install

REM ASCII-only batch (UTF-8 Chinese breaks cmd.exe on CN Windows).
REM All user-facing Chinese text is printed by install-windows.ps1.

set "LOG=%~dp0install-log.txt"
echo ==== %date% %time% ==== > "%LOG%"

if "%~1"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" -DeviceUrl auto >> "%LOG%" 2>&1
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" -DeviceUrl "%~1" >> "%LOG%" 2>&1
)
set "ERR=%ERRORLEVEL%"

echo.
type "%LOG%"
echo.
if not "%ERR%"=="0" (
  echo [FAIL] exit code %ERR%
  echo Log saved: %LOG%
) else (
  echo [OK] Log saved: %LOG%
)
echo.
echo Press any key to close...
pause >nul
exit /b %ERR%
