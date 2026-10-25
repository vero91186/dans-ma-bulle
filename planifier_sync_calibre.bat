@echo off
chcp 65001 >nul
echo.
echo  Synchronisation automatique tous les jours a 20h00
schtasks /Create /F /SC DAILY /ST 20:00 /TN "Dans ma bulle - sync Calibre" /TR "\"%~dp0lancer_sync_calibre.bat\" auto"
echo.
echo  Pour l'arreter : schtasks /Delete /TN "Dans ma bulle - sync Calibre" /F
pause
