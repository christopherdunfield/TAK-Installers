@echo off
setlocal
if "%~1"=="" (
  echo Drag a standard TAK Server Docker ZIP onto this file.
  pause
  exit /b 2
)
"%~dp0engine\node.exe" "%~dp0app\dist\src\cli.js" inspect "%~f1"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
