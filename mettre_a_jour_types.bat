@echo off
chcp 65001 >nul
echo.
echo  Mise a jour des formats et types des livres deja en ligne
echo.
set "CALIBRE=C:\Program Files\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" set "CALIBRE=C:\Program Files (x86)\Calibre2\calibre-debug.exe"
"%CALIBRE%" -e "%~dp0sync_calibre.py" -- --types 2>&1 | findstr /v /c:"SyntaxWarning" /c:"Did you mean" /c:"Initialized urlfixer"
echo.
echo  Termine.
pause
