@echo off
setlocal
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1" %*
set "TAK_LAUNCH_EXIT=%ERRORLEVEL%"
if /i "%~1"=="-CheckOnly" exit /b %TAK_LAUNCH_EXIT%
if not "%TAK_LAUNCH_EXIT%"=="0" echo TAK Installer stopped. Exit code %TAK_LAUNCH_EXIT%.
pause
exit /b %TAK_LAUNCH_EXIT%
