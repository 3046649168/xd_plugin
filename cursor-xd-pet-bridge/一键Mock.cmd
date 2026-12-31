@echo off
setlocal
cd /d "%~dp0"
title xd-pet-cursor mock

REM ASCII-only. Points Cursor hooks at local web mock so no firmware flash.

set "PORT=18766"
set "URL=http://127.0.0.1:%PORT%"
set "CFG=%USERPROFILE%\.cursor\xd-pet-bridge.json"
set "INSTALL=%USERPROFILE%\.cursor\xd-pet-bridge"

echo.
echo === Cursor pet web mock ===
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [FAIL] node not found in PATH
  pause
  exit /b 1
)

if not exist "%INSTALL%\mock\server.mjs" (
  echo [..] runtime not installed yet, copying...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" -DeviceUrl "%URL%"
  if errorlevel 1 (
    echo [FAIL] install failed
    pause
    exit /b 1
  )
)

echo [..] write config deviceUrl=%URL%
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p='%CFG%'; $o=@{enabled=$true; deviceUrl='%URL%'; pushTimeoutMs=2500; doneTtlS=5; errorTtlS=3}; $u=New-Object System.Text.UTF8Encoding $false; [IO.File]::WriteAllText($p, (($o|ConvertTo-Json)+\"`n\"), $u)"

echo [..] sync runtime from this folder
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "robocopy '%~dp0' '%INSTALL%' /E /XD node_modules .git /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null"

echo [..] open browser %URL%/
start "" "%URL%/"

echo [..] start mock server  (close this window to stop)
echo.
cd /d "%INSTALL%"
node .\mock\server.mjs
echo.
echo mock stopped.
pause
exit /b 0
