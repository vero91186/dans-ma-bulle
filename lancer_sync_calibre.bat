@echo off
chcp 65001 >nul
echo.
echo  Synchronisation Calibre vers "Dans ma bulle" (en ligne)
echo.
set "CALIBRE=C:\Program Files\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" set "CALIBRE=C:\Program Files (x86)\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" (
  echo  ERREUR : calibre-debug.exe est introuvable.
  if not "%1"=="auto" pause
  exit /b 1
)
if not exist "%~dp0sync_config.json" (
  echo  ERREUR : sync_config.json est introuvable. Copie sync_config.exemple.json, renomme-le et remplis-le.
  if not "%1"=="auto" pause
  exit /b 1
)
set PYTHONUNBUFFERED=1
"%CALIBRE%" -e "%~dp0sync_calibre.py" 2>&1 | findstr /v /c:"SyntaxWarning" /c:"Did you mean" /c:"Initialized urlfixer"
echo.
echo  Termine.
if not "%1"=="auto" pause
