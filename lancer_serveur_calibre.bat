@echo off
rem Serveur de fichiers pour le lecteur de tablette (laisse cette fenetre ouverte)
cd /d "%~dp0"
python serveur_calibre.py --biblio Y:\
pause
