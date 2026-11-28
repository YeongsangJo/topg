@echo off
chcp 65001 >nul
if not exist "%~dp0TOP G\install\windows.ps1" (
  echo.
  echo  Extract the zip first: right-click the zip file, choose "Extract All", then run "TOP G Setup.bat" in the extracted folder.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TOP G\install\windows.ps1"
echo.
pause
