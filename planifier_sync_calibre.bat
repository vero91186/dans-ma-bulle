@echo off
chcp 65001 >nul
echo.
echo  Synchronisation AUTOMATIQUE de "Dans ma bulle" : a l ouverture de session, puis toutes les 2 heures.
echo.
set "CFG=%~dp0sync_config.json"
if not exist "%CFG%" ( echo  sync_config.json est introuvable. & pause & exit /b 1 )
powershell -NoProfile -Command "$p=$env:CFG; $j=Get-Content -Raw -Encoding UTF8 $p | ConvertFrom-Json; if([string]::IsNullOrEmpty($j.password) -or $j.password -like 'ton mot de passe*'){ $s=Read-Host ('Mot de passe de '+$j.email) -AsSecureString; $j.password=[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); [IO.File]::WriteAllText($p, ($j | ConvertTo-Json), (New-Object Text.UTF8Encoding($false))) }"
schtasks /Create /F /SC HOURLY /MO 2 /TN "Dans ma bulle - sync Calibre" /TR "\"%~dp0lancer_sync_calibre.bat\" auto"
schtasks /Create /F /SC ONLOGON /TN "Dans ma bulle - sync Calibre (ouverture)" /TR "\"%~dp0lancer_sync_calibre.bat\" auto"
echo.
echo  C est fait : plus rien a lancer. Calibre doit rester accessible (lecteur Y:) et le PC allume.
echo  Pour arreter : schtasks /Delete /TN "Dans ma bulle - sync Calibre" /F
pause
