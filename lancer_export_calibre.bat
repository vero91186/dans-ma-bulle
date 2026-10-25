@echo off
chcp 65001 >nul
echo.
echo  Export de la bibliotheque Calibre pour "Dans ma bulle"
echo  (ferme Calibre avant de continuer)
echo.
set "CALIBRE=C:\Program Files\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" set "CALIBRE=C:\Program Files (x86)\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" (
  echo  ERREUR : calibre-debug.exe est introuvable. Calibre est-il installe ailleurs ?
  pause
  exit /b 1
)
if not exist "%~dp0export_calibre.py" (
  echo  ERREUR : export_calibre.py doit etre dans le meme dossier que ce fichier.
  pause
  exit /b 1
)
if not exist "Y:\metadata.db" (
  echo  ERREUR : Y:\metadata.db est introuvable. Le lecteur Y: est-il connecte ?
  pause
  exit /b 1
)
"%CALIBRE%" -e "%~dp0export_calibre.py" -- "Y:\metadata.db" 2>&1 | findstr /v /c:"SyntaxWarning" /c:"Did you mean" /c:"Initialized urlfixer"
echo.
echo  Termine. Cherche catalogue_calibre.csv sur le Bureau (ou dans C:\Users\vpast).
pause
