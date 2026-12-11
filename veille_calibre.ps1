# Veille Calibre : lance la synchro des que metadata.db change.
# Appele chaque minute par le Planificateur de taches Windows ("Dans ma bulle - veille Calibre").
# Si rien n'a change, il s'arrete en une seconde sans rien afficher.
$ErrorActionPreference = 'SilentlyContinue'
$dir = $PSScriptRoot
$meta = 'Y:\metadata.db'
try {
  $cfg = Get-Content -Raw -Encoding UTF8 (Join-Path $dir 'sync_config.json') | ConvertFrom-Json
  if ($cfg.calibre_metadata) { $meta = [string]$cfg.calibre_metadata }
} catch { }
if (Test-Path -LiteralPath $meta -PathType Container) { $meta = Join-Path $meta 'metadata.db' }
$bat = Join-Path $dir 'lancer_sync_calibre.bat'
# Un fichier .csv depose dans import_series (pose depuis plus de 10 s) declenche aussi la synchro
$imports = @(Get-ChildItem -LiteralPath (Join-Path $dir 'import_series') -Filter *.csv -File -ErrorAction SilentlyContinue | Where-Object { ((Get-Date) - $_.LastWriteTime).TotalSeconds -gt 10 })
$essai = Join-Path $dir 'sync_import_essai.txt'
if ($imports.Count -gt 0) {
  # en cas d'echec, on ne reessaie qu'au bout de 5 minutes
  if ((Test-Path -LiteralPath $essai) -and (((Get-Date) - (Get-Item -LiteralPath $essai).LastWriteTime).TotalMinutes -lt 5)) { exit 0 }
  Set-Content -LiteralPath $essai -Value (Get-Date).ToString('s') -Encoding ASCII
  Start-Process -FilePath 'cmd.exe' -ArgumentList ('/c ""{0}" auto"' -f $bat) -WindowStyle Minimized -Wait
  exit 0
}
if (-not (Test-Path -LiteralPath $meta -PathType Leaf)) { exit 0 }   # lecteur Y: absent : on reessaiera
$fichier = Get-Item -LiteralPath $meta
# On attend que Calibre ait fini d'ecrire (20 s sans modification) avant de synchroniser
if (((Get-Date).ToUniversalTime() - $fichier.LastWriteTimeUtc).TotalSeconds -lt 20) { exit 0 }
$empreinte = '{0}|{1}' -f $fichier.LastWriteTimeUtc.Ticks, $fichier.Length
$etat = Join-Path $dir 'sync_veille.txt'
$ancien = ''
if (Test-Path -LiteralPath $etat) { $ancien = (Get-Content -LiteralPath $etat -Raw).Trim() }
if ($empreinte -eq $ancien) { exit 0 }
# Au plus une synchro automatique toutes les 15 minutes (chaque synchro relit la bibliotheque en ligne : quota Supabase) (evite les rafales : chaque synchro relit toute la bibliotheque en ligne)
$dernier = Join-Path $dir 'sync_veille_dernier.txt'
if ((Test-Path -LiteralPath $dernier) -and (((Get-Date) - (Get-Item -LiteralPath $dernier).LastWriteTime).TotalMinutes -lt 15)) { exit 0 }
Set-Content -LiteralPath $dernier -Value (Get-Date).ToString('s') -Encoding ASCII
# Changement detecte : on le note tout de suite (repris apres la synchro, voir plus bas)
Set-Content -LiteralPath $etat -Value $empreinte -Encoding ASCII
Start-Process -FilePath 'cmd.exe' -ArgumentList ('/c ""{0}" auto"' -f $bat) -WindowStyle Minimized -Wait
# La synchro ecrit elle-meme dans Calibre (metadata.db change) : on reprend l'empreinte APRES la synchro,
# sinon la veille se relancait toute seule toutes les 15 minutes (quota Supabase depasse).
# Une modification faite pendant la synchro sera reprise par la synchro automatique des 2 heures.
$fichier = Get-Item -LiteralPath $meta
Set-Content -LiteralPath $etat -Value ('{0}|{1}' -f $fichier.LastWriteTimeUtc.Ticks, $fichier.Length) -Encoding ASCII
