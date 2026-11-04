@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0engine\node.exe" (
  echo Place Collect diagnostics.cmd and collect-diagnostics.cjs beside Start TAK Installer.cmd.
  pause
  exit /b 1
)
"%~dp0engine\node.exe" "%~dp0collect-diagnostics.cjs"
pause
