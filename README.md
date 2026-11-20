# Dans ma bulle : site de gestion et de suivi de lecture

Site statique (aucun build) + base Supabase (comptes, synchro) + hébergement Vercel.
Fonctions : bibliothèque (grille/tableau, tri, recherche), scan ISBN, import Calibre/Goodreads/CSV/JSON/liste d'ISBN,
suivi de lecture (pages, séances, bilan annuel), séries, tomes manquants, sorties à venir (vérification automatique hebdomadaire),
alerte doublons, souhaits, objectif annuel, export JSON,
écran « À classer » (propose série et numéro de tome à partir des titres : « T01 », « Tome 3 », « Vol. 2 », « Série - 12 »…).

## 1. Préparer la base (5 min)
1. Deux possibilités. **Projet existant** (recommandé si tu as atteint la limite de 2 projets gratuits) : réutilise-le tel quel,
   les tables de MesLivres sont préfixées `ml_` et n'entrent pas en conflit avec tes autres tables.
   **Nouveau projet** : supabase.com → New project (région UE) ; le plan gratuit est limité à 2 projets actifs, mets-en un en pause si besoin.
2. **SQL Editor** → colle tout le contenu de `schema.sql` → **Run**. (Rejouable sans risque.)
3. **Project Settings → API** : copie **Project URL** et la clé **anon public**.
4. Ouvre `config.js` et renseigne `SUPABASE_URL` et `SUPABASE_ANON_KEY`.
   La clé *anon* est publique par conception ; la sécurité vient des règles RLS de `schema.sql`.
   N'utilise jamais la clé *service_role* ici.

## 2. Mettre en ligne sur Vercel
1. Crée un dépôt GitHub avec le contenu de ce dossier (à la racine), ou installe `vercel` et lance `vercel --prod` dans le dossier.
2. vercel.com → **Add New Project** → importe le dépôt. Framework : **Other**. Build command : vide. Output directory : vide.
3. Une fois l'URL obtenue (ex. `https://meslivres.vercel.app`) : Supabase → **Authentication → URL Configuration** → ajoute-la dans *Redirect URLs*.
   Si le projet est **partagé avec une autre appli**, ne modifie pas *Site URL* (elle sert à l'autre appli) : ajoute seulement la Redirect URL.

## 3. Premier lancement
1. Ouvre le site → **Créer le compte** (e-mail + mot de passe de 8 caractères min.), confirme l'e-mail, connecte-toi.
2. Projet réservé à MesLivres uniquement : tu peux désactiver **Allow new users to sign up** (Authentication → Sign In / Providers).
   Projet partagé avec une autre appli : laisse-le activé, sinon l'autre appli ne pourra plus créer de comptes.
   Les données restent de toute façon privées : chaque compte ne voit que ses propres lignes.
3. **Réglages → Importer des fiches** : ton export Calibre (CSV) ou Goodreads. Puis « Compléter couvertures et infos via ISBN ».
4. Si tu avais déjà des données dans la version locale sur cet appareil, le site propose de les envoyer vers ton compte.
5. Sur téléphone : menu du navigateur → **Ajouter à l'écran d'accueil**.

## Connexion Google (facultatif)
Supabase → Authentication → Providers → Google (identifiants OAuth Google Cloud), puis `GOOGLE: true` dans `config.js`.

## Bon à savoir
- Les données sont aussi gardées dans le navigateur : l'appli reste utilisable sans réseau et renvoie les modifications à la reconnexion.
- Indicateur de synchro en haut : « ☁ Synchronisé », « Modifications en attente… » ou « ⚠ Hors ligne ».
- Les sorties viennent de Google Books (sans clé : quota limité). L'appli ne vérifie que 8 séries par ouverture, les plus anciennement contrôlées.
- Sauvegarde : Réglages → Exporter (JSON). Le plan gratuit Supabase met un projet inactif en pause après 1 semaine sans activité ; un simple passage sur le site le réveille.
- Mettre à jour le site : remplace les fichiers et redéploie. Le service worker prend la nouvelle version à la visite suivante.

## Synchronisation automatique avec Calibre (mode en ligne)
1. Le site doit être en ligne (parties 1 à 3) et ton compte créé.
2. Dans le dossier du site, copie `sync_config.exemple.json` en `sync_config.json` et remplis : URL et clé *anon* Supabase, e-mail et mot de passe de ton compte « Dans ma bulle », chemin de `metadata.db`.
   Ce fichier contient ton mot de passe : ne le mets jamais en ligne (il est exclu par `.vercelignore`, ne le copie pas dans le dépôt GitHub).
3. Double-clique sur `lancer_sync_calibre.bat` pour tester. Les nouveaux livres de Calibre sont ajoutés à ton compte, rien n'est supprimé ni modifié.
4. Au premier lancement de `lancer_sync_calibre.bat`, le script programme tout seul : une synchro à l'ouverture de session et toutes les 2 h, et une « veille Calibre » (chaque minute) qui lance la synchro dès que `metadata.db` change ou qu'un fichier .csv arrive dans `import_series`. Ordinateur allumé, lecteur Y: connecté ; Calibre peut rester ouvert.
5. Dossiers d'échange : `export_series/series.csv` (liste des séries, écrite à chaque synchro) et `import_series/` (fichiers .csv de sorties, de statuts ou `nouveautes_AAAA-MM-JJ.csv`, lus puis rangés dans `traite`). Voir le LISEZMOI.txt de chaque dossier.
6. Réglages facultatifs dans `sync_config.json` : `google_books_key`, `delai_internet_jours` (30 par défaut), `max_internet_par_passage`, `veille` (false pour désactiver la veille).

Veille Calibre : au premier lancement, le script crée aussi une tâche Windows « Dans ma bulle - veille Calibre » (chaque minute, via `veille_calibre.ps1`). Dès que `metadata.db` change (et reste stable 20 s), la synchro se lance dans une fenêtre réduite. Pour l'arrêter : `schtasks /Delete /TN "Dans ma bulle - veille Calibre" /F`, et mettre `"veille": false` dans `sync_config.json`.

Depuis la v3, la synchro relie chaque fiche à son numéro Calibre : Calibre ne fait foi que pour le titre et les auteurs (et le type) ; tout le reste (série, tome, éditeur, ISBN, date, note, pages, couverture, résumé, statut, avis, prêts) est celui du site, complété par Internet. Pour un livre nouveau, la série et le tome de Calibre servent de départ.
Avant la première exécution, lancer dans SQL Editor : `alter table ml_books add column if not exists calibre_id int;`

## Lecteur pour tablette (EPUB, CBZ, PDF)
Le site contient un lecteur : sur la fiche d'un livre relié à Calibre, le bouton **📖 Lire** ouvre le livre en plein écran
(romans : texte réglable, thèmes clair/sépia/sombre, sommaire ; manga/BD : 1 ou 2 pages, sens manga ; PDF page par page).
La progression est enregistrée dans la fiche (bouton « Reprendre · 42 % »), le statut passe en « En cours » puis « Lu »,
et les pages lues alimentent les séances de lecture. Pour lire sans réseau : bouton ⬇ dans le lecteur (livre gardé sur la tablette).

Les fichiers ne sont pas dans Supabase : ils sont servis depuis ta bibliothèque Calibre par `serveur_calibre.py`
(lecture seule, aucune dépendance, protégé par un jeton).

1. **Lancer le serveur.** Sur le PC : `lancer_serveur_calibre.bat`. Sur le NAS (Docker) : `docker-compose.serveur.yml`.
   Il affiche (ou, sous Docker, reprend) le **jeton** à recopier sur la tablette.
2. **Adresse en HTTPS.** Le site étant en https, le navigateur refuse une adresse `http://` vers le NAS. Le plus simple :
   installer **Tailscale** sur le NAS (ou le PC) et sur la tablette, puis lancer sur le NAS `tailscale serve --bg 8787` :
   Tailscale donne une adresse `https://…ts.net` valable à la maison comme à l'extérieur, sans ouvrir de port.
   (Alternative : `--cert` et `--key` pour fournir son propre certificat.)
3. **Sur la tablette** : Réglages > Lecteur > coller l'adresse et le jeton > « Tester la connexion ».

Formats pris en charge : EPUB, CBZ, CBR, PDF. Les CBR sont lus dans le navigateur (libarchive). AZW3 et MOBI ne sont pas lisibles : convertis-les en CBZ / EPUB dans Calibre.
Les bibliothèques du lecteur (epub.js, JSZip, pdf.js) sont dans `lib/` : rien ne se charge depuis Internet.

### Lire sans le PC : serveur sur le NAS
Le dossier `nas/` contient un paquet Docker (Tailscale + serveur de fichiers) à lancer sur le NAS : les livres restent sur le NAS,
le site vient de Vercel (donc de GitHub), et plus rien ne dépend du PC. Voir `nas/LISEZMOI.txt`.
Lien personnel à ouvrir une fois sur chaque appareil : `https://<site>/#s=https://<adresse-tailscale-du-nas>&t=<jeton>` (règle adresse et jeton).
