@echo off
setlocal
set "PID_FILE=%~dp0server\data\server.pid"

if not exist "%PID_FILE%" (
  echo Сервер не запущений ^(файл server.pid не знайдено^).
  pause
  exit /b 0
)

set /p SERVER_PID=<"%PID_FILE%"
taskkill /PID %SERVER_PID% /T /F >nul 2>&1
del /Q "%PID_FILE%" >nul 2>&1
echo Сервер Manga Archiver ^(PID %SERVER_PID%^) зупинено.
pause
