@echo off
chcp 65001 >nul
echo.
echo  Recherche des ISBN manquants (BnF) pour les livres Calibre
echo  Un fichier isbn_trouves.csv est ecrit ici : rien n'est modifie dans Calibre.
echo  Pour tester sur peu de livres :  lancer_isbn_calibre.bat --limite 30
echo  Pour ecrire les ISBN surs dans Calibre (Calibre FERME) :  lancer_isbn_calibre.bat --appliquer
echo.
set "CALIBRE=C:\Program Files\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" set "CALIBRE=C:\Program Files (x86)\Calibre2\calibre-debug.exe"
if not exist "%CALIBRE%" ( echo  ERREUR : calibre-debug.exe est introuvable. & pause & exit /b 1 )
"%CALIBRE%" "%~dp0isbn_calibre.py" -- %*
pause
