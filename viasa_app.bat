@echo off
title VIASA System - Panaderia y Pasteleria Nueva Viasa, C.A.
cd /d "%~dp0"

set "APP_URL=http://localhost:3005"

if exist "%~dp0VIASA_System_V1.5\server_local_v1_5.js" (
    netstat -ano | findstr /R /C:":3005 .*LISTENING" >nul 2>&1
    if errorlevel 1 (
        pushd "%~dp0VIASA_System_V1.5"
        start "VIASA_System_V1.5_Server" /min cmd /c "node server_local_v1_5.js"
        popd
        timeout /t 3 /nobreak >nul 2>&1 || ping -n 4 127.0.0.1 >nul 2>&1
    )
) else (
    set "APP_URL=file:///%~dp0index.html"
)

:: 1. Intentar Google Chrome en modo aplicacion de escritorio (--app)
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app="%APP_URL%" --window-size=1440,900
    exit /b 0
)
if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --app="%APP_URL%" --window-size=1440,900
    exit /b 0
)
if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" --app="%APP_URL%" --window-size=1440,900
    exit /b 0
)

:: 2. Intentar Microsoft Edge en modo aplicacion de escritorio (--app)
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app="%APP_URL%" --window-size=1440,900
    exit /b 0
)
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" --app="%APP_URL%" --window-size=1440,900
    exit /b 0
)

:: 3. Fallback al navegador predeterminado del sistema
start "" "%APP_URL%"
exit /b 0
