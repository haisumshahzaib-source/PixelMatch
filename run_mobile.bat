@echo off
setlocal
:: ------------------------------------------------------------------
:: Run the PixelMatch Flutter app on a USB Android phone/emulator
:: against the backend on this PC (http://127.0.0.1:5000).
::
:: Works from any clone location. Optional settings:
::   PIXELMATCH_DEVICE_ID  adb/flutter device id (see: flutter devices)
::   FLUTTER               path to flutter.bat (default: flutter on PATH)
:: Put personal settings (device id, Gradle/TEMP folders, Flutter path)
:: in run_mobile.local.bat next to this file; it is git-ignored.
:: ------------------------------------------------------------------

if exist "%~dp0run_mobile.local.bat" call "%~dp0run_mobile.local.bat"
if "%FLUTTER%"=="" set "FLUTTER=flutter"

:: Port-forward the phone's 127.0.0.1:5000 to this PC's backend.
where adb >nul 2>nul
if errorlevel 1 (
  echo [run_mobile] adb not found on PATH - skipping "adb reverse". Install Android platform-tools if the app can't reach the backend.
) else (
  if "%PIXELMATCH_DEVICE_ID%"=="" (
    adb reverse tcp:5000 tcp:5000
  ) else (
    adb -s %PIXELMATCH_DEVICE_ID% reverse tcp:5000 tcp:5000
  )
)

cd /d "%~dp0mobile"
if "%PIXELMATCH_DEVICE_ID%"=="" (
  call "%FLUTTER%" run --dart-define=API_BASE_URL=http://127.0.0.1:5000/api/v1
) else (
  call "%FLUTTER%" run -d %PIXELMATCH_DEVICE_ID% --dart-define=API_BASE_URL=http://127.0.0.1:5000/api/v1
)
endlocal
