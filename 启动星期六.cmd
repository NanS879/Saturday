@echo off
chcp 65001 >nul
setlocal
set "SATURDAY_APP=%~dp0outputs\星期六-Windows-x64\星期六-win32-x64\星期六.exe"
if exist "%SATURDAY_APP%" (
  start "" "%SATURDAY_APP%"
) else (
  echo Windows application not found. Please read README.md and run npm run build.
  pause
)
endlocal
