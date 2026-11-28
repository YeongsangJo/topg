@echo off
chcp 65001 >nul
if not exist "%~dp0TOP G\install\windows.ps1" (
  echo.
  echo  Extract the zip first: right-click the zip file, choose "Extract All", then run "TOP G Setup.bat" in the extracted folder.
  echo  zip 파일을 먼저 풀어 주세요: zip을 오른쪽 클릭해 "압축 풀기"를 한 뒤, 풀린 폴더의 "TOP G Setup.bat"을 실행하세요.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TOP G\install\windows.ps1"
echo.
pause
