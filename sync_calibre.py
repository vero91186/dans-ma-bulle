# Synchronise « Dans ma bulle » (en ligne, Supabase) <-> Calibre.
# SENS UNIQUE pour les fiches : le SITE fait foi. Calibre ne fournit que les NOUVEAUX livres (titre, auteurs, série, genre, couverture de départ).
# Ensuite, titre / auteurs / série / tome / genre (étiquette) / couverture sont ÉCRITS du site VERS Calibre (réglage « vers_calibre » : apercu ou ecrire).
# La lecture de Calibre se fait sur une COPIE de metadata.db ; l'écriture vers Calibre exige que Calibre soit FERMÉ et fait une sauvegarde avant.
# Lancement : double-clic sur lancer_sync_calibre.bat (ou : calibre-debug -e sync_calibre.py)
import json, os, re, shutil, sqlite3, sys, tempfile, unicodedata, uuid
import urllib.request, urllib.error, urllib.parse

print('Calibre démarré, le script commence (le premier affichage peut prendre quelques secondes)…', flush=True)
HERE = os.path.dirname(os.path.abspath(__file__))
cfg_path = os.path.join(HERE, 'sync_config.json')
if not os.path.isfile(cfg_path):
    sys.exit('sync_config.json introuvable dans ' + HERE + ' (copie sync_config.exemple.json et remplis-le).')
cfg = json.load(open(cfg_path, encoding='utf-8-sig'))
# Réglages sans mot de passe, modifiables depuis GitHub (fichier sync_options.json du dépôt, servi par le site) : ils passent avant ceux de sync_config.json
try:
    _opt = json.loads(urllib.request.urlopen(urllib.request.Request('https://dans-ma-bulle-lime.vercel.app/sync_options.json', headers={'Cache-Control': 'no-cache'}), timeout=15).read().decode('utf-8-sig'))
    for _k in ('vers_calibre', 'max_ecritures_calibre', 'couvertures', 'internet'):
        if _k in _opt: cfg[_k] = _opt[_k]
    print('Réglages lus depuis GitHub : vers_calibre =', cfg.get('vers_calibre', 'apercu'))
except Exception as _e:
    print('Réglages en ligne indisponibles, ceux de sync_config.json sont utilisés.')
URL = cfg['supabase_url'].rstrip('/'); KEY = cfg['anon_key']
src = cfg.get('calibre_metadata', r'Y:\metadata.db')
if os.path.isdir(src):
    src = os.path.join(src, 'metadata.db')
if not os.path.isfile(src):
    sys.exit('metadata.db introuvable : ' + src)

# Verrou anti-doublon : deux synchros lancées en même temps (tâche planifiée + ouverture de session + veille) créaient chacune les mêmes nouveaux livres.
# Si une autre synchro tourne déjà (verrou de moins de 3 h), celle-ci s'arrête sans rien écrire.
import atexit, time
_verrou = os.path.join(tempfile.gettempdir(), 'dans_ma_bulle_sync.lock')
try:
    if os.path.exists(_verrou) and time.time() - os.path.getmtime(_verrou) > 3 * 3600:
        os.remove(_verrou)   # verrou périmé (synchro précédente interrompue)
    _fd = os.open(_verrou, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    os.write(_fd, str(os.getpid()).encode()); os.close(_fd)
    atexit.register(lambda: os.path.exists(_verrou) and os.remove(_verrou))
except FileExistsError:
    sys.exit('Une autre synchronisation est déjà en cours : celle-ci est annulée (pas de doublons).')
except OSError:
    pass   # verrou impossible à poser : on continue comme avant

def skey(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    return re.sub(r'\s+', ' ', ''.join(c for c in s if not unicodedata.combining(c))).strip()  # garde la ponctuation : « Harmony » != « <harmony/> »

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

def call(method, path, body=None, token=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip'}   # réponses compressées : divise le trafic sortant Supabase (egress) par 5 à 10
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    req = urllib.request.Request(URL + path, method=method, headers=h,
                                 data=json.dumps(body).encode('utf-8') if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            if r.headers.get('Content-Encoding') == 'gzip': raw = __import__('gzip').decompress(raw)
            t = raw.decode('utf-8'); return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        sys.exit('Erreur Supabase %s %s : %s' % (e.code, path, e.read().decode('utf-8', 'replace')[:400]))

# 1. Connexion avec ton compte « Dans ma bulle »
email = str(cfg.get('email', '')).strip(); mdp = str(cfg.get('password', ''))
if 'exemple' in email or not email:
    sys.exit("sync_config.json : l'e-mail est encore celui de l'exemple (« %s »). Mets le tien." % email)
if not mdp or mdp.startswith('ton mot de passe'):
    mdp = input('Mot de passe de %s : ' % email)  # saisi à la main (fonctionne en double-clic, pas en tâche planifiée)
print('E-mail utilisé : %s | mot de passe : %d caractères (commence par « %s », finit par « %s »)' % (email, len(mdp), mdp[:1], mdp[-1:]))
auth = call('POST', '/auth/v1/token?grant_type=password', {'email': email, 'password': mdp})
tok = auth['access_token']
print('Connecté :', email)

# Automatisation : mot de passe retenu (sur ton PC uniquement) + tâche planifiée Windows créée une seule fois
try:
    if not str(cfg.get('password', '')) or str(cfg.get('password')).startswith('ton mot de passe'):
        cfg['password'] = mdp
        with open(cfg_path, 'w', encoding='utf-8') as f: json.dump(cfg, f, ensure_ascii=False, indent=2)
        print('Mot de passe enregistré dans sync_config.json (sur ton PC) pour les synchros automatiques.')
    if os.name == 'nt':
        import subprocess
        bat = os.path.join(HERE, 'lancer_sync_calibre.bat'); nom = 'Dans ma bulle - sync Calibre'
        if os.path.isfile(bat) and subprocess.call(['schtasks', '/Query', '/TN', nom], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) != 0:
            tr = '"%s" auto' % bat
            r1 = subprocess.call(['schtasks', '/Create', '/F', '/SC', 'HOURLY', '/MO', '2', '/TN', nom, '/TR', tr], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            subprocess.call(['schtasks', '/Create', '/F', '/SC', 'ONLOGON', '/TN', nom + ' (ouverture)', '/TR', tr], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            print('Synchronisation automatique programmée (ouverture de session + toutes les 2 h).' if r1 == 0 else 'Impossible de programmer la tâche automatique (lance planifier_sync_calibre.bat).')
    # Veille : synchro dans la minute qui suit une modification dans Calibre (tâche Windows chaque minute, fenêtre réduite)
    if os.name == 'nt' and cfg.get('veille', True):
        import subprocess
        ps1 = os.path.join(HERE, 'veille_calibre.ps1')
        try:
            u = str(cfg.get('site_url', 'https://dans-ma-bulle-lime.vercel.app/')).rstrip('/') + '/veille_calibre.ps1'
            d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'DansMaBulle/1.0'}), timeout=20).read()
            if b'Veille Calibre' in d[:200]:
                with open(ps1, 'wb') as f: f.write(d)
        except Exception:
            pass
        nom_v = 'Dans ma bulle - veille Calibre'
        if os.path.isfile(ps1) and subprocess.call(['schtasks', '/Query', '/TN', nom_v], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) != 0:
            tr = 'conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%s"' % ps1
            r3 = subprocess.call(['schtasks', '/Create', '/F', '/SC', 'MINUTE', '/MO', '1', '/TN', nom_v, '/TR', tr], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            print('Veille Calibre programmée : la synchro se lance dans la minute qui suit une modification dans Calibre.' if r3 == 0 else 'Impossible de programmer la veille Calibre (la synchro reste toutes les 2 h).')
    # Raccourci « Dans ma bulle » sur le bureau : ouvre le site ET lance la synchro en arrière-plan
    if os.name == 'nt':
        import subprocess
        bureau = subprocess.check_output(['powershell', '-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"]).decode('utf-8', 'replace').strip()
        site = cfg.get('site_url', 'https://dans-ma-bulle-lime.vercel.app/')
        cible = os.path.join(bureau, 'Dans ma bulle.bat')
        if bureau and os.path.isdir(bureau) and not os.path.isfile(cible):
            with open(cible, 'w', encoding='utf-8', newline='\r\n') as f:
                f.write('@echo off\nstart "" "%s"\nstart "" /min "%s" auto\n' % (site, os.path.join(HERE, 'lancer_sync_calibre.bat')))
            print('Raccourci « Dans ma bulle » créé sur le bureau : il ouvre le site et synchronise Calibre en même temps.')
except Exception as e:
    print('Automatisation non configurée :', e)

def _lire_brut(table, cols):
    out, start = [], 0
    while True:
        r = call('GET', '/rest/v1/%s?select=%s&order=id&offset=%d&limit=1000' % (table, cols, start), token=tok)
        out += r
        if len(r) < 1000: return out
        start += 1000

# Économie de bande passante Supabase : la table est lue UNE seule fois par passage (colonnes utiles d'un coup, SANS le résumé : 4,6 Mo sur 12 Mo, lu seulement pour les nouveaux livres),
# les lectures suivantes réutilisent cette copie. Toute écriture (POST/DELETE) sur la table invalide la copie.
_appel_brut = call
_copie = {}
def call(method, path, body=None, token=None, extra=None):
    if method != 'GET':
        for _t in ('ml_books', 'ml_series', 'ml_sessions'):
            if '/rest/v1/' + _t in path: _copie.pop(_t, None)
    return _appel_brut(method, path, body, token, extra)
COLS_COMPLETES = {
    'ml_books': 'id,calibre_id,title,authors,isbn,series_id,tome,publisher,pubdate,rating,tags,kind,extra,status,review,start_date,end_date,page,pages,fav,loan,cover',
    'ml_series': 'id,name,total,found,pub_status',
}
# Quota Supabase (5 Go/mois en gratuit) : la bibliothèque en ligne est gardée en copie sur le PC (sync_cache_livres.json).
# À chaque passage on ne télécharge que les livres modifiés depuis la dernière fois (colonne updated_at, mise à jour
# par un déclencheur) + la liste des identifiants (pour voir les suppressions). Relecture complète une fois par jour par sécurité.
CACHE_LIVRES = os.path.join(HERE, 'sync_cache_livres.json')
def _lire_livres(cols):
    import time as _tl
    c = None
    try:
        with open(CACHE_LIVRES, encoding='utf-8') as f: c = json.load(f)
        if c.get('cols') != cols or c.get('email') != email or _tl.time() - c.get('complet', 0) > 86400: c = None
    except Exception:
        c = None
    try:
        if c is None:
            rows = _lire_brut('ml_books', cols + ',updated_at'); complet = _tl.time()
            print('Bibliothèque en ligne lue en entier (%d livres).' % len(rows))
        else:
            par_id = {r['id']: r for r in c['rows']}
            q = urllib.parse.quote(c['depuis'])
            out, start = [], 0
            while True:
                r = call('GET', '/rest/v1/ml_books?select=%s,updated_at&updated_at=gte.%s&order=id&offset=%d&limit=1000' % (cols, q, start), token=tok)
                out += r
                if len(r) < 1000: break
                start += 1000
            for r in out: par_id[r['id']] = r
            ids = set(r['id'] for r in _lire_brut('ml_books', 'id'))
            rows = [r for i, r in par_id.items() if i in ids]
            if len(rows) != len(ids):   # un livre manque dans la copie : on relit tout
                return _lire_livres_complet(cols)
            complet = c.get('complet', 0)
            print('Bibliothèque en ligne : %d livre(s) modifié(s) depuis la dernière synchro.' % len(out))
        # marge de 10 min : un enregistrement peut porter l'heure du début de sa transaction
        mx = max((r.get('updated_at') or '' for r in rows), default='')
        depuis = (_dtm_parse(mx) - 600) if mx else 0
        tmp = CACHE_LIVRES + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump({'cols': cols, 'email': email, 'complet': complet, 'depuis': _dtm_iso(depuis), 'rows': rows}, f, ensure_ascii=False)
        os.replace(tmp, CACHE_LIVRES)
        return [{k: v for k, v in r.items() if k != 'updated_at'} for r in rows]
    except SystemExit:
        raise
    except Exception as e:
        print('Copie locale de la bibliothèque inutilisable (%s) : lecture complète.' % e)
        return _lire_brut('ml_books', cols)
def _lire_livres_complet(cols):
    try: os.remove(CACHE_LIVRES)
    except OSError: pass
    return _lire_livres(cols)
def _dtm_parse(s):
    import datetime as _d
    m = re.match(r'(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)', s)   # fractions de seconde et fuseau ignorés (Supabase renvoie de l'UTC, marge de 10 min)
    s = m.group(1) + '+00:00'
    return _d.datetime.fromisoformat(s).timestamp()
def _dtm_iso(t):
    import datetime as _d
    return _d.datetime.fromtimestamp(t, _d.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S+00:00')
def lire(table, cols):
    want = [c.strip() for c in cols.split(',')]
    full = COLS_COMPLETES.get(table)
    if not full or not set(want) <= set(full.split(',')):
        return _lire_brut(table, cols)
    if table not in _copie:
        try:
            _copie[table] = _lire_livres(full) if table == 'ml_books' else _lire_brut(table, full)
        except SystemExit:   # colonne absente (ancienne base) : lecture directe des seules colonnes demandées
            return _lire_brut(table, cols)
    return __import__('copy').deepcopy([{c: r.get(c) for c in want if c in r} for r in _copie[table]])   # copie indépendante (les valeurs imbriquées comme « extra » peuvent être modifiées par l'appelant)

def uid(): return uuid.uuid4().hex[:8]
PUB_MANGA = re.compile(r'\b(kana|ki oon|pika|kurokawa|kaze|ototo|doki doki|tonkam|akata|meian|mangetsu|nobi nobi|vega|taifu|crunchyroll|noeve|isan|glenat manga|soleil manga|panini manga|shonen|shojo|seinen)\b')
PUB_BD = re.compile(r'\b(dargaud|dupuis|lombard|casterman|delcourt|soleil|bamboo|vents d ouest|fluide glacial|futuropolis|drakoo|rue de sevres|sarbacane)\b')
PUB_COMICS = re.compile(r'\b(urban comics|panini comics|marvel|dc comics|image comics|dark horse|hi comics|vestron)\b')
def type_livre(tags_txt, editeur, fmts=()):
    t = ' ' + norm(tags_txt) + ' '; p = norm(editeur)
    if re.search(r' (manga|mangas|shonen|shojo|seinen|josei|webtoon|manhwa|manhua|light novel) ', t):
        return 'roman' if 'light novel' in t else 'manga'
    if re.search(r' (comics|comic|marvel|dc comics|superheros?) ', t): return 'comics'
    if re.search(r' (bd|bande dessinee|bandes dessinees|franco belge|album|humour bd|graphic novel) ', t): return 'bd'
    if re.search(r' (roman|romans|novel|fiction|polar|thriller|fantasy|science fiction|policier|litterature|nouvelles?|essai|biographie|historique) ', t): return 'roman'
    if PUB_MANGA.search(p): return 'manga'
    if PUB_COMICS.search(p): return 'comics'
    if PUB_BD.search(p): return 'bd'
    illustre = any(f in ('cbz', 'cbr', 'cb7') for f in fmts)
    if fmts and not illustre: return 'roman'   # epub, mobi, pdf… : livre texte
    return None                                 # cbz/cbr : manga, BD ou comics -> tranché sur le site (AniList)
GENRES_TAG = {'manga': 'manga', 'mangas': 'manga', 'bd': 'bd', 'bande dessinee': 'bd', 'bandes dessinees': 'bd', 'comics': 'comics', 'comic': 'comics',
              'roman': 'roman', 'romans': 'roman', 'autre': 'autre', 'autres': 'autre'}
def genre_depuis_tags(tags_list):
    """Genre du site (manga / bd / comics / roman / autre) imposé par une étiquette Calibre portant exactement ce nom. Calibre fait foi."""
    for t in tags_list:
        g = GENRES_TAG.get(norm(t))
        if g: return g
    return None
EXT_FORMATS = {'cbz', 'cbr', 'cb7', 'epub', 'pdf', 'mobi', 'azw3', 'azw', 'txt', 'docx', 'doc', 'fb2', 'lit', 'rar', 'zip', 'original_epub'}
ANCIENNES_ETIQ = {'a traiter', 'inexistant'}   # anciennes étiquettes de travail : retirées du site et de Calibre
def tags_avec_formats(tags_list, fmts):
    """Étiquettes SANS les extensions de fichiers (le format est gardé à part dans extra.fmt) ni les anciennes étiquettes de travail."""
    t = [x for x in tags_list if x.strip().lower() not in EXT_FORMATS and norm(x) not in ANCIENNES_ETIQ]
    return ', '.join(t) or None
def fmt_txt(fmts): return ','.join(sorted(set(f.lower() for f in fmts))) or None

# ---------- Dossiers d'échange pour les séries : export_series (sortie) et import_series (entrée) ----------
import csv, glob, datetime as _dtm
DIR_EXP = os.path.join(HERE, 'export_series'); DIR_IMP = os.path.join(HERE, 'import_series'); DIR_TRAITE = os.path.join(DIR_IMP, 'traite')
for _d in (DIR_EXP, DIR_IMP, DIR_TRAITE): os.makedirs(_d, exist_ok=True)
STATUTS_CSV = {'en cours': 'ongoing', 'encours': 'ongoing', 'en cours de parution': 'ongoing', 'ongoing': 'ongoing',
               'terminee': 'finished', 'terminees': 'finished', 'finie': 'finished', 'fini': 'finished', 'finished': 'finished',
               'abandonnee': 'dropped', 'abandonne': 'dropped', 'abandon': 'dropped', 'dropped': 'dropped'}
LIB_STATUT = {'ongoing': 'en cours', 'finished': 'terminée', 'dropped': 'abandonnée'}
def statut_csv(v):
    """Statut de série écrit dans un fichier -> ongoing / finished / dropped (None si vide ou inconnu)."""
    return STATUTS_CSV.get(norm(v))
def date_csv(v):
    """Date AAAA-MM-JJ, AAAA-MM, AAAA ou JJ/MM/AAAA -> forme AAAA-MM-JJ / AAAA-MM / AAAA (None si illisible)."""
    v = str(v or '').strip()
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', v)
    if m: v = '%s-%02d-%02d' % (m.group(3), int(m.group(2)), int(m.group(1)))
    m = re.fullmatch(r'(\d{1,2})/(\d{4})', v)
    if m: v = '%s-%02d' % (m.group(2), int(m.group(1)))
    return v if re.fullmatch(r'\d{4}(-\d{2}(-\d{2})?)?', v) else None
def fusionner_sorties(found, serie, tome, date, isbn='', titre=''):
    """Ajoute ou remplace la sortie du tome dans la liste `found` d'une série (sortie annoncée à la main : jamais écrasée par la détection automatique)."""
    out = [f for f in (found or []) if f.get('tome') != tome]
    out.append({'tome': tome, 'title': titre or '%s T%d' % (serie, tome), 'date': date, 'isbn': isbn or '', 'manual': True, 'src': 'import'})
    return sorted(out, key=lambda f: f.get('tome') or 0)
TYPES_NEWS = {'manga': 'manga', 'mangas': 'manga', 'bd': 'bd', 'bande dessinee': 'bd', 'comics': 'comics', 'comic': 'comics', 'roman': 'roman', 'romans': 'roman', 'autre': 'autre'}
def lignes_nouveautes(lignes, aujourdhui):
    """Lignes d'un fichier nouveautes_*.csv -> {jour: [ {k, s, t, n, e, i} ]} (type, série, tome, titre, éditeur, isbn). Un jour par date de la colonne « date »."""
    out = {}
    for lg in lignes:
        titre = champ(lg, 'titre', 'title'); serie = champ(lg, 'serie', 'series')
        if not (titre or serie): continue
        jour = date_csv(champ(lg, 'date', 'date de sortie', 'sortie')) or aujourdhui
        if len(jour) != 10: continue
        tome = re.sub(r'\D', '', champ(lg, 'tome', 'numero'))
        out.setdefault(jour, []).append({'k': TYPES_NEWS.get(norm(champ(lg, 'type', 'genre')), 'autre'), 's': serie, 't': int(tome) if tome else None,
                                         'n': titre or serie, 'e': champ(lg, 'editeur', 'publisher', 'maison d edition'), 'i': re.sub(r'[^0-9Xx]', '', champ(lg, 'isbn'))})
    return out
def champ(ligne, *noms):
    for k, v in ligne.items():
        if norm(k) in noms: return (v or '').strip()
    return ''
def a_paraitre_txt(found, auj):
    futurs = sorted((f for f in (found or []) if f.get('date') and f['date'] > auj), key=lambda f: f['date'])
    return ' | '.join('T%s=%s' % (f['tome'], f['date']) for f in futurs)

def avec_src(extra, **kv):
    e = dict(extra or {}); e['src'] = dict(e.get('src') or {}, **kv); return e

# ---------- Calibre (copie en lecture seule) ----------
print('Copie de metadata.db depuis %s (peut prendre un moment sur un lecteur réseau)…' % src, flush=True)
tmp = tempfile.mkdtemp(prefix='bulle_'); dst = os.path.join(tmp, 'metadata.db'); shutil.copy2(src, dst)
print('Lecture de la bibliothèque Calibre…', flush=True)
con = sqlite3.connect('file:' + dst.replace('\\', '/') + '?mode=ro', uri=True)
con.text_factory = lambda b: b.decode('utf-8', 'replace'); q = con.cursor()
def groupe(sql):
    d = {}
    for k, v in q.execute(sql): d.setdefault(k, []).append(v)
    return d
auteurs_tri = groupe('select l.book, a.sort from books_authors_link l join authors a on a.id = l.author order by l.id')
auteurs = groupe('select l.book, a.name from books_authors_link l join authors a on a.id = l.author order by l.id')
tags = groupe('select l.book, t.name from books_tags_link l join tags t on t.id = l.tag order by t.name')
series = dict(q.execute('select l.book, s.name from books_series_link l join series s on s.id = l.series'))
editeurs = dict(q.execute('select l.book, p.name from books_publishers_link l join publishers p on p.id = l.publisher'))
notes = dict(q.execute('select l.book, r.rating from books_ratings_link l join ratings r on r.id = l.rating'))
idents = groupe("select book, type || ':' || val from identifiers")
formats = groupe('select book, lower(format) from data')
chemins = dict(q.execute('select id, path from books'))
commentaires = dict(q.execute('select book, text from comments'))
def epoch(t):
    try: return _dtm.datetime.fromisoformat(str(t).replace(' ', 'T')[:19]).replace(tzinfo=_dtm.timezone.utc).timestamp()
    except Exception: return 0

# ---------- Nombre de pages lu dans les FICHIERS (CBZ, PDF, EPUB) : pas besoin d'ISBN ni d'Internet ----------
#### PAGES_DEBUT
import zipfile as _zf
_IMG = ('.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp')
def compter_pages(fichier, fmt):
    """Nombre de pages d'un fichier (None si impossible). CBZ : images ; PDF : pages ; EPUB : images (BD) ou estimation d'après le texte."""
    try:
        if fmt in ('cbz', 'zip', 'cbr', 'epub'):
            if not _zf.is_zipfile(fichier): return None
            with _zf.ZipFile(fichier) as z:
                infos = [i for i in z.infolist() if not i.is_dir()]
                imgs = sum(1 for i in infos if i.filename.lower().endswith(_IMG))
                if fmt != 'epub': return imgs or None
                texte = sum(i.file_size for i in infos if i.filename.lower().endswith(('.xhtml', '.html', '.htm', '.xml')) and 'toc' not in i.filename.lower() and not i.filename.lower().endswith(('.opf', '.ncx')))
                pages_texte = texte // 1800
                if imgs >= 20 and pages_texte < imgs * 2: return imgs          # EPUB de BD / manga : une image = une page
                return max(1, pages_texte) if texte else None
        if fmt == 'pdf':
            try:
                from pypdf import PdfReader
                return len(PdfReader(fichier).pages) or None
            except Exception: pass
            import mmap
            with open(fichier, 'rb') as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
                n = len(re.findall(rb'/Type\s*/Page(?![s\w])', m))
                if n: return n
                c = [int(x) for x in re.findall(rb'/Type\s*/Pages[^>]{0,200}?/Count\s+(\d+)', m)]
                return max(c) if c else None
    except Exception:
        return None
    return None
#### PAGES_FIN
RACINE = os.path.dirname(src)
fichiers_livre = groupe("select book, lower(format) || '|' || name from data")
cache_pages_path = os.path.join(HERE, 'pages_cache.json')
try: cache_pages = json.load(open(cache_pages_path, encoding='utf-8'))
except Exception: cache_pages = {}
PAGES_ON = cfg.get('pages', True); PAGES_MAX = int(cfg.get('pages_par_synchro', 6000)); pages_calcules = [0]
def pages_du_livre(c):
    """Pages d'un livre Calibre d'après ses fichiers, avec cache (taille du fichier) et plafond par synchro pour que la 1re fois reste raisonnable."""
    if not PAGES_ON: return None
    cle = str(c['cid']); entrees = {}
    for e in fichiers_livre.get(c['cid'], []):
        fmt, _, nom = e.partition('|'); entrees[fmt] = nom
    for fmt in ('cbz', 'zip', 'cbr', 'pdf', 'epub'):
        if fmt not in entrees: continue
        chemin = os.path.join(RACINE, c['path'] or '', entrees[fmt] + '.' + fmt)
        try: taille = os.path.getsize(chemin)
        except OSError: continue
        v = cache_pages.get(cle)
        if v and v.get('t') == taille and v.get('f') == fmt: return v.get('p') or None
        if pages_calcules[0] >= PAGES_MAX: return None
        pages_calcules[0] += 1
        if pages_calcules[0] % 250 == 0: print('  pages lues dans les fichiers :', pages_calcules[0], flush=True)
        n = compter_pages(chemin, fmt)
        cache_pages[cle] = {'t': taille, 'f': fmt, 'p': n or 0}
        if n: return n
    return None

def auteur_inconnu(a):
    """Auteur « Inconnu / Unknown / Anonyme… » (ou un seul dans une liste) = auteur manquant."""
    parts = [p for p in re.split(r'\s*[,;&]\s*', a or '') if p.strip()]
    ph = ('inconnu', 'inconnue', 'unknown', 'anonyme', 'anonymous', 'auteur inconnu', 'unknown author', 'na', 'n a')
    return not parts or any(re.sub(r'[^a-zà-ÿ ]', '', p.lower()).strip() in ph for p in parts)

calibre = []
for bid, titre, idx, pub, ajoute, modif in q.execute('select id, title, series_index, pubdate, timestamp, last_modified from books order by id').fetchall():
    ids = idents.get(bid, [])
    isbn = re.sub(r'[^0-9Xx]', '', next((i.split(':', 1)[1] for i in ids if i.lower().startswith('isbn:')), ''))
    if len(isbn) not in (10, 13): isbn = ''
    sname = series.get(bid)
    date = (pub or '')[:10]
    calibre.append({'cid': bid, 'title': titre, 'authors': ', '.join(a for a in auteurs.get(bid, []) if not auteur_inconnu(a)), 'isbn': isbn,
                    'series': sname, 'tome': int(idx) if sname and idx and float(idx) == int(idx) and int(idx) > 0 else None,
                    'publisher': editeurs.get(bid), 'rating': (notes.get(bid) / 2) if notes.get(bid) else None,
                    'pubdate': None if date.startswith('0101') else (date or None),
                    'asort': ' & '.join(x for x in auteurs_tri.get(bid, []) if x), 'tl': tags.get(bid, []), 'fm': formats.get(bid, []), 'added': (ajoute or '')[:10] if (ajoute or '')[:4] > '1990' else None, 'path': chemins.get(bid), 'comment': commentaires.get(bid), 'modif': epoch(modif)})
con.close(); shutil.rmtree(tmp, ignore_errors=True)
print(len(calibre), 'livres dans Calibre')

# ---------- Supabase : état actuel ----------
series_en_ligne = lire('ml_series', 'id,name')
par_serie = {skey(s['name']): s['id'] for s in series_en_ligne}
try:
    en_ligne = lire('ml_books', 'id,calibre_id,title,authors,isbn,series_id,tome,publisher,pubdate,rating,tags,kind,extra,status,review,start_date,end_date,page,pages,fav,loan')
except SystemExit as e:
    if 'extra' in str(e):
        sys.exit("La colonne « extra » manque dans Supabase. Dans SQL Editor, lance :\n  alter table ml_books add column if not exists extra jsonb not null default '{}'::jsonb;\npuis relance la synchro.")
    raise
print(len(en_ligne), 'livres déjà en ligne')
par_cid = {b['calibre_id']: b for b in en_ligne if b.get('calibre_id')}
libres_isbn, libres_titre, libres_souple = {}, {}, {}      # fiches pas encore reliées à un livre Calibre
_RE_TOME = re.compile(r'(?:[\s,:\-–(]+(?:t(?:ome)?|vol(?:ume)?|n[°o]?|#)\.?\s*0*(\d{1,3})\)?\s*$)|(?:[\s\-–]+0*(\d{1,3})\s*$)', re.I)
def titre_et_tome(titre, tome=None):
    """« Antartica T01 » / « Antartica - Tome 1 » / « Antartica 1 » -> ('antartica', 1). Sans numéro : (titre normalisé, tome donné ou None)."""
    t = (titre or '').strip(); m = _RE_TOME.search(t)
    if m and norm(t[:m.start()]):
        return norm(t[:m.start()]), int(m.group(1) or m.group(2))
    return norm(t), (int(tome) if tome else None)
def cle_souple(titre, tome=None):
    base, n = titre_et_tome(titre, tome)
    return base + '|' + (str(n) if n else '')
for b in en_ligne:
    if b.get('calibre_id'): continue
    if b['isbn']: libres_isbn.setdefault(b['isbn'], []).append(b)
    libres_titre.setdefault(norm(b['title']) + '|' + norm(b['authors']), []).append(b)
    libres_souple.setdefault(cle_souple(b['title'], b.get('tome')), []).append(b)   # même livre malgré « T01 » ajouté au titre par le site
def prendre(liste, b):
    if b in liste: liste.remove(b)
def reliee(c):
    """Fiche en ligne correspondant à ce livre Calibre (par numéro, sinon par ISBN, sinon par titre+auteur)."""
    if c['cid'] in par_cid: return par_cid[c['cid']]
    for lst in (libres_isbn.get(c['isbn']) if c['isbn'] else None, libres_titre.get(norm(c['title']) + '|' + norm(c['authors'])),
                libres_souple.get(cle_souple(c['title'], c.get('tome')))):
        if lst:
            b = lst[0]
            for d in (libres_isbn.get(b['isbn'], []), libres_titre.get(norm(b['title']) + '|' + norm(b['authors']), []), libres_souple.get(cle_souple(b['title'], b.get('tome')), [])): prendre(d, b)
            return b
    return None

def serie_id(nom):
    if not nom: return None
    n = skey(nom)
    if n not in par_serie:
        par_serie[n] = uid(); nouvelles_series.append({'id': par_serie[n], 'name': nom.strip(), 'found': []})
    return par_serie[n]

# ---------- Nettoyage des titres à l'import (règle permanente) ----------
_NT_PETITS = {'le','la','les','l','de','du','des','d','un','une','et','en','au','aux','à','a','sur','dans','the','of','and','to','in','a','an','or'}
_NT_ACC = {"cle": "clé", "cles": "clés", "pere": "père", "mere": "mère", "frere": "frère", "foret": "forêt", "ete": "été", "etre": "être", "tete": "tête", "fete": "fête", "ile": "île", "iles": "îles", "reve": "rêve", "reves": "rêves", "derniere": "dernière", "dernieres": "dernières", "premiere": "première", "premieres": "premières", "lumiere": "lumière", "riviere": "rivière", "ecole": "école", "eleve": "élève", "eleves": "élèves", "etoile": "étoile", "etoiles": "étoiles", "etrange": "étrange", "etranger": "étranger", "epee": "épée", "ame": "âme", "ames": "âmes", "mystere": "mystère", "meme": "même", "apres": "après", "deja": "déjà", "voila": "voilà", "tres": "très", "zero": "zéro", "heros": "héros", "heroine": "héroïne", "legende": "légende", "legendes": "légendes", "creature": "créature", "creatures": "créatures", "epoque": "époque", "eternel": "éternel", "eternite": "éternité", "enigme": "énigme", "enquete": "enquête", "equipe": "équipe", "espece": "espèce", "evasion": "évasion", "evenement": "événement", "fantome": "fantôme", "fantomes": "fantômes", "gout": "goût", "hopital": "hôpital", "hotel": "hôtel", "interieur": "intérieur", "memoire": "mémoire", "memoires": "mémoires", "metier": "métier", "noel": "noël", "opera": "opéra", "paques": "pâques", "pecheur": "pêcheur", "peche": "péché", "republique": "république", "siecle": "siècle", "siecles": "siècles", "tempete": "tempête", "theatre": "théâtre", "tresor": "trésor", "tresors": "trésors", "verite": "vérité", "mysteres": "mystères", "genie": "génie", "deesse": "déesse", "demon": "démon", "demons": "démons", "desir": "désir", "desert": "désert", "detective": "détective", "echo": "écho", "eclipse": "éclipse", "ecrivain": "écrivain", "elu": "élu", "epoux": "époux", "etat": "état", "etudiant": "étudiant", "evangile": "évangile", "fievre": "fièvre", "fleche": "flèche", "frontiere": "frontière", "guerriere": "guerrière", "idee": "idée", "ideal": "idéal", "lecon": "leçon", "lecons": "leçons", "liberte": "liberté", "mediterranee": "méditerranée", "ocean": "océan", "pensee": "pensée", "pensees": "pensées", "piece": "pièce", "poeme": "poème", "poesie": "poésie", "proces": "procès", "quete": "quête", "reponse": "réponse", "resistance": "résistance", "reveil": "réveil", "revolution": "révolution", "sauvee": "sauvée", "sauve": "sauvé", "tenebres": "ténèbres", "traitre": "traître"}
_NT_SCENE = re.compile(r'(?i)(?<![A-Za-zÀ-ÿ])((?:19|20)\d{2}|FRENCH|TRUEFRENCH|VF|FR|HYBRID|HYBRiD|COMIC|COMiC|CBZ|CBR|EPUB|PDF|EBOOK|eBook|SCAN|DIGITAL|MANGA|INTERNAL)(?![A-Za-zÀ-ÿ])')
def nettoyer_titre(t):
    """Titre propre à l'import : entités HTML, noms de fichiers « scène », étiquettes [..], tome en « T01 », points/underscores, MAJUSCULES, majuscule initiale."""
    import html as _h
    t = _h.unescape(str(t or '')).strip()
    if not t: return t
    t = re.sub(r'^(?:Zz|ZZz|ZZ(?=[A-ZÀ-Ý][a-zà-ÿœ]))(?=[#A-ZÀ-Ý])', '', t).lstrip('#').strip()                # « Zz » : marqueur de tri, pas du titre
    if ' ' not in t and re.fullmatch(r'[A-Za-zÀ-ÿ0-9\'’-]+\.+', t): t = t.rstrip('.')
    t = re.sub(r'(?i)[\s_-]*(?:v\d+[-_]?)?\d{0,3}[a-z]?\.(?:jpe?g|png|webp|gif)$', '', t)   # nom de fichier image (« 00a.jpg », « v2-000.jpg »)
    t = re.sub(r'(?i)\.(cbz|cbr|epub|pdf|mobi|azw3?)$', '', t)
    t = re.sub(r'\[T0*(\d{1,3})\]', (lambda m: '.T%s.' % m.group(1)) if ' ' not in t else (lambda m: ' T%s ' % m.group(1)), t)                                   # « [T09] » : le tome est gardé
    t = re.sub(r'(?i)^manga\.fr\.-\.', '', t)
    t = re.sub(r'\s*\[\s*(?=T\d+$)', ' ', t)                                           # « Part 09 [ T01 »
    scan = bool(re.search(r'\s\[[^\]]*\]', t)) or bool(re.search(r'\.\[[^\]]*\]', t))
    t = re.sub(r'[\s.]*\[[^\]]*\]', '', t) if scan else t            # [Digital-1598], [Manga FR], [CBZ] (pas « America[s] » : collé au mot)
    if scan: t = re.sub(r'\s*\([^)]*\)', '', t)    # (Auteur) des noms de scan
    t = re.sub(r'(?i)\s*\((?:VF|FR|French)\)', '', t)
    if ' ' not in t and re.search(r'[A-Za-zÀ-ÿ0-9]\.[A-Za-zÀ-ÿ0-9]', t):
        mk = re.search(r'(?i)\.(?:FRENCH|TRUEFRENCH|FR|HYBRID|COMIC|CBZ|CBR|PDF|EPUB|EBOOK|INTERNAL)\b', t)
        if mk: t = re.sub(r'\.(?:19|20)\d{2}$', '', t[:mk.start()])        # tout ce qui suit est du bruit de release (année, groupe…)
        t = t.replace('.', ' ')
        t = _NT_SCENE.sub(' ', t)
    t = t.replace('_', ' ')
    t = re.sub(r'(?<=[A-Za-zÀ-ÿ]{2})\.(?=[A-Za-zÀ-ÿ]{2})', ' ', t)             # « SOS.Love » -> « SOS Love »
    t = re.sub(r'([A-Za-zÀ-ÿ]{3,})\.(?=\s*T\d+$)', lambda m: m.group(0) if m.group(1).lower() in ('ltd','inc','vs','jr','sr','mme','mlle','bros','cie','co') else m.group(1), t)                      # « SOS Love. T02 »
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s\.(?=\s)', '', t)                                             # « Mon destin . entre » -> « Mon destin entre »
    t = re.sub(r"^(.*?)\s*\((Le|La|Les|Un|Une|L'|L)\)(\s+T\d+)?$", lambda m: ((m.group(2) if m.group(2) != 'L' else "L'") + ('' if m.group(2) in ("L'", 'L') else ' ') + m.group(1) + (m.group(3) or '')).strip(), t)   # « Fin du système (La) T03 » -> « La Fin du système T03 »
    t = re.sub(r'(?:\s*[-–])+$', '', t).strip()
    # tome : « Tome 5 », « Volume 09 », « Vol. 3 » -> « T05 » ; numéro nu en fin de nom de scan -> « T08 »
    t = re.sub(r'(?i)\s*[-–]?\s*\b(?:tome|volume|vol)\.?\s*0*(\d{1,3})\b', lambda m: ' T%02d' % int(m.group(1)), t, count=1) if re.search(r'\S\s*[-–]?\s*\b(?:tome|volume|vol)\.?\s*\d', t, re.I) else t
    t = re.sub(r'(?<=\S)\s+-\s+0*(\d{1,3})$', lambda m: ' T%02d' % int(m.group(1)), t)                  # « Great Pacific - 01 » -> « Great Pacific T01 »
    if scan: t = re.sub(r'\s*-\s*0*(\d{1,3})\s*-?\s*$', lambda m: ' T%02d' % int(m.group(1)), t)
    if scan: t = re.sub(r'(?<=\S)\s+0*(\d{1,3})$', lambda m: ' T%02d' % int(m.group(1)), t)
    t = re.sub(r'(?i)\b(T)0*(\d{1,3})\b', lambda m: 'T%02d' % int(m.group(2)), t)
    t = re.sub(r'\s*[-–]\s*$', '', t).strip()
    base = re.sub(r'\s*T\d+$', '', t)
    letters = re.sub(r'[^A-Za-zÀ-ÿ]', '', base)
    sigle = ' ' not in base and (len(letters) <= 4 or not re.search(r'[AEIOUYÀ-ÿaeiouy]', letters))   # GTO, BUG, RIP, PPPPPP : on ne touche pas
    if len(letters) >= 4 and letters == letters.upper() and not sigle:       # TOUT EN MAJUSCULES -> Casse de titre
        mots = t.split(' ')
        def _mot(m, i):
            if re.search(r'\d', m): return m
            if "'" in m or '’' in m:
                a, b = re.split(r"['’]", m, maxsplit=1); sep = m[len(a)]
                return (a.lower() if i else a[:1].upper() + a[1:].lower()) + sep + (b.lower() if b.lower() in _NT_PETITS else b[:1].upper() + b[1:].lower())
            if m.lower() in _NT_ACC: m = _NT_ACC[m.lower()]
            return m.lower() if (i and m.lower() in _NT_PETITS) else m[:1].upper() + m[1:].lower()
        t = ' '.join(_mot(m, i) for i, m in enumerate(mots))
        t = re.sub(r"^A (?=(?:la|le|les|l'|au|aux)\b)", 'À ', t); t = re.sub(r" a (?=(?:la|le|les|l'|au|aux)\b)", ' à ', t)
    return t[:1].upper() + t[1:] if t else t

nouvelles_series, nouveaux, maj = [], [], []
nom_serie = {x['id']: x['name'] for x in series_en_ligne}
def titre_manga(titre, kind, sid, tome):
    """Mangas : titre toujours « Nom de la série T01 »."""
    nom = nom_serie.get(sid) or next((x['name'] for x in nouvelles_series if x['id'] == sid), None)
    if kind != 'manga' or not nom or not tome: return titre
    try: return '%s T%02d' % (nom.strip(), int(tome))
    except (TypeError, ValueError): return titre
for c in calibre:
    b = reliee(c)
    tags_new = tags_avec_formats(c['tl'], c['fm'])
    if b is None:
        nouveaux.append({'id': uid(), 'calibre_id': c['cid'], 'title': nettoyer_titre(c['title']), 'authors': c['authors'], 'series_id': None,   # la série ne vient jamais de Calibre : elle est créée par le site d'après le titre
                         'tome': None, 'isbn': c['isbn'] or None, 'status': 'toread', 'rating': c['rating'], 'publisher': c['publisher'],
                         'pubdate': c['pubdate'], 'extra': dict({'format': 'Ebook'}, **({'fmt': fmt_txt(c['fm'])} if c['fm'] else {}), **({'added': c['added']} if c['added'] else {}), **({'asort': c['asort']} if c['asort'] else {})), 'tags': tags_new, 'pages': pages_du_livre(c), 'kind': genre_depuis_tags(c['tl'])})
        continue
    # Livre déjà sur le site : le SITE décide de tout. Calibre ne sert qu'à poser le lien calibre_id ; rien d'autre n'est repris de Calibre.
    if b.get('calibre_id') != c['cid']:   # seul le lien calibre_id est posé : la série ne vient jamais de Calibre
        ligne = {k: b.get(k) for k in ('id', 'title', 'authors', 'series_id', 'tome', 'publisher', 'isbn', 'pubdate', 'rating', 'tags', 'pages', 'kind', 'extra')}
        ligne['calibre_id'] = c['cid']
        maj.append(ligne)

def envoyer(table, rows, taille=400, upsert=False):
    # Règle permanente : titre de livre et nom de série commencent toujours par une majuscule
    for _r in rows:
        for _k in ('title', 'name'):
            _v = _r.get(_k)
            if isinstance(_v, str) and _v[:1].islower(): _r[_k] = _v[0].upper() + _v[1:]
    suffixe = '?on_conflict=user_id,id' if upsert else ''
    extra = {'Prefer': 'resolution=merge-duplicates,return=minimal' if upsert else 'return=minimal'}
    for i in range(0, len(rows), taille):
        call('POST', '/rest/v1/' + table + suffixe, rows[i:i + taille], token=tok, extra=extra)
        print('  …', min(i + taille, len(rows)), '/', len(rows))
# Livres supprimés de Calibre : supprimés aussi du site (fiche + séances de lecture). Garde-fous : rien si Calibre paraît vide ou amputé (lecteur Y: déconnecté, base abîmée) ; 200 suppressions maximum par synchro.
ids_calibre = {c['cid'] for c in calibre}
reliees = [b for b in en_ligne if b.get('calibre_id')]
disparus = [b for b in reliees if b['calibre_id'] not in ids_calibre]
retires, supprimes = [], []
MAX_SUPPR = 200
if disparus:
    if len(ids_calibre) >= 0.9 * len(reliees):
        supprimes = disparus[:MAX_SUPPR]
        print('%d fiche(s) supprimées de Calibre : supprimées aussi du site.%s' % (len(supprimes), (' Il en reste %d, elles partiront à la prochaine synchro.' % (len(disparus) - MAX_SUPPR)) if len(disparus) > MAX_SUPPR else ''))
        for i in range(0, len(supprimes), 50):
            ids = ','.join(b['id'] for b in supprimes[i:i + 50])
            call('DELETE', '/rest/v1/ml_sessions?book_id=in.(%s)' % ids, token=tok, extra={'Prefer': 'return=minimal'})
            call('DELETE', '/rest/v1/ml_books?id=in.(%s)' % ids, token=tok, extra={'Prefer': 'return=minimal'})
    else:
        print('ATTENTION : %d fiches ne sont plus dans Calibre mais la base Calibre semble incomplète (%d livres pour %d reliés) : rien n’est supprimé.' % (len(disparus), len(ids_calibre), len(reliees)))
# Règle permanente : une fiche du site sans lien avec Calibre (pas de calibre_id) est supprimée du site à la synchro. Exception : la liste d'envies (statut « wish »), qui par nature n'est pas dans Calibre. 200 suppressions maximum par passage.
sans_lien = [b for b in en_ligne if not b.get('calibre_id') and b.get('status') != 'wish'][:MAX_SUPPR]
if sans_lien:
    print('%d fiche(s) du site sans lien avec Calibre : supprimées du site (%s).' % (len(sans_lien), ' ; '.join((b.get('title') or '?')[:40] for b in sans_lien[:5]) + (' …' if len(sans_lien) > 5 else '')))
    for i in range(0, len(sans_lien), 50):
        ids = ','.join(b['id'] for b in sans_lien[i:i + 50])
        call('DELETE', '/rest/v1/ml_sessions?book_id=in.(%s)' % ids, token=tok, extra={'Prefer': 'return=minimal'})
        call('DELETE', '/rest/v1/ml_books?id=in.(%s)' % ids, token=tok, extra={'Prefer': 'return=minimal'})
    supprimes = supprimes + sans_lien
for r in nouveaux:
    k = {n: 'Calibre' for n in ('publisher', 'pubdate') if r.get(n)}
    if k: r['extra'] = avec_src(r['extra'], **k)
try:
    with open(cache_pages_path, 'w', encoding='utf-8') as f: json.dump(cache_pages, f)
except Exception: pass
if PAGES_ON: print('Pages : %d fichier(s) analysé(s) cette fois (plafond %d par synchro ; relance pour continuer).' % (pages_calcules[0], PAGES_MAX))
stats = {'version': 2}
envoyer('ml_series', nouvelles_series)
envoyer('ml_books', nouveaux)
envoyer('ml_books', maj, upsert=True)
envoyer('ml_books', retires, upsert=True)
stats.update(calibre=len(calibre), nouveaux=len(nouveaux), maj=len(maj), retires=len(retires), supprimes=len(supprimes))
print('%d nouveau(x) livre(s), %d fiche(s) mise(s) à jour, %d nouvelle(s) série(s), %d livre(s) supprimé(s) du site car retiré(s) de Calibre.' % (len(nouveaux), len(maj), len(nouvelles_series), len(supprimes)))

# ---------- Importation / mise à jour des séries depuis les fichiers CSV du dossier import_series ----------
# Nouveautés du jour : fichiers nouveautes_*.csv (cherchés chaque jour par Claude) -> conservés 3 semaines dans le rapport de synchro, lus par le site
try:
    _prev = call('GET', '/rest/v1/ml_settings?select=sync_info', token=tok) or []
    news = dict(((_prev[0].get('sync_info') or {}).get('news') or {})) if _prev else {}
except SystemExit:
    news = {}
_auj = _dtm.date.today().isoformat()
for fich in sorted(glob.glob(os.path.join(DIR_IMP, 'nouveautes*.csv'))):
    with open(fich, encoding='utf-8-sig', newline='') as f:
        echant = f.read(4096); f.seek(0)
        par_jour = lignes_nouveautes(list(csv.DictReader(f, delimiter=';' if echant.count(';') >= echant.count(',') else ',')), _auj)
    for jour, items in par_jour.items(): news[jour] = items[:400]
    shutil.move(fich, os.path.join(DIR_TRAITE, _dtm.datetime.now().strftime('%Y-%m-%d_%Hh%M') + '_' + os.path.basename(fich)))
    print('Nouveautés importées : %s (%d sortie(s))' % (os.path.basename(fich), sum(len(v) for v in par_jour.values())))
_limite = (_dtm.date.today() - _dtm.timedelta(days=21)).isoformat()
news = {j: v for j, v in news.items() if j >= _limite}
stats['news'] = news
fichiers = [f for f in sorted(glob.glob(os.path.join(DIR_IMP, '*.csv'))) if not os.path.basename(f).lower().startswith('nouveautes')]
if fichiers:
    try:
        series_full = lire('ml_series', 'id,name,total,found,pub_status'); col_statut = True
    except SystemExit:
        series_full = lire('ml_series', 'id,name,total,found'); col_statut = False
    par_nom = {skey(x['name']): x for x in series_full}
    touchees, nb_neuves, nb_sorties, nb_statuts, nb_totaux, ignorees = {}, 0, 0, 0, 0, []
    for fich in fichiers:
        print('Fichier de séries :', os.path.basename(fich))
        with open(fich, encoding='utf-8-sig', newline='') as f:
            echant = f.read(4096); f.seek(0)
            lignes = list(csv.DictReader(f, delimiter=';' if echant.count(';') >= echant.count(',') else ','))
        for n, lg in enumerate(lignes, 2):
            nom = champ(lg, 'serie', 'series', 'nom', 'nom de la serie')
            if not nom: continue
            x = par_nom.get(skey(nom))
            if x is None:
                x = {'id': uid(), 'name': nom, 'total': None, 'found': [], 'pub_status': None}; par_nom[skey(nom)] = x; par_serie[skey(nom)] = x['id']; nb_neuves += 1
            x['found'] = x.get('found') or []
            st = champ(lg, 'statut', 'statut de la serie', 'etat')
            if st:
                if statut_csv(st) and col_statut: x['pub_status'] = statut_csv(st); nb_statuts += 1
                elif not statut_csv(st): ignorees.append('ligne %d : statut « %s » inconnu (en cours / terminée / abandonnée)' % (n, st))
            tot = re.sub(r'\D', '', champ(lg, 'total', 'nombre de tomes', 'nb tomes'))
            if tot: x['total'] = int(tot); nb_totaux += 1
            tome = re.sub(r'\D', '', champ(lg, 'tome', 'numero', 'numero du tome', 'n'))
            dat = champ(lg, 'date', 'date de sortie', 'sortie')
            if tome and dat:
                d = date_csv(dat)
                if d: x['found'] = fusionner_sorties(x['found'], x['name'], int(tome), d, re.sub(r'[^0-9Xx]', '', champ(lg, 'isbn')), champ(lg, 'titre')); nb_sorties += 1
                else: ignorees.append('ligne %d : date « %s » illisible (AAAA-MM-JJ, AAAA-MM, AAAA ou JJ/MM/AAAA)' % (n, dat))
            touchees[x['id']] = x
    lignes_envoi = [dict({'id': x['id'], 'name': x['name'], 'total': x.get('total'), 'found': x.get('found') or []}, **({'pub_status': x.get('pub_status')} if col_statut else {})) for x in touchees.values()]
    envoyer('ml_series', lignes_envoi, upsert=True)
    horo = _dtm.datetime.now().strftime('%Y-%m-%d_%Hh%M')
    for fich in fichiers:
        shutil.move(fich, os.path.join(DIR_TRAITE, horo + '_' + os.path.basename(fich)))
    print('Séries importées : %d série(s) touchée(s), %d nouvelle(s), %d sortie(s) datée(s), %d statut(s), %d total(aux). Fichier(s) rangé(s) dans import_series\\traite.' % (len(touchees), nb_neuves, nb_sorties, nb_statuts, nb_totaux))
    if not col_statut: print('Statuts non enregistrés : lance dans Supabase  alter table ml_series add column if not exists pub_status text;')
    for m in ignorees[:20]: print('  ignoré,', m)
    stats['series_importees'] = len(touchees)

# ---------- Résumés et couvertures venant de Calibre (uniquement là où le site n'a rien) ----------
import html as _html, threading, concurrent.futures
def propre(t):
    t = re.sub(r'(?i)<\s*(br|/p|/div|/li)\s*/?>', '\n', t or '')
    t = _html.unescape(re.sub(r'<[^>]+>', '', t))
    return re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+', ' ', t)).strip()[:4000]
par_cid_calibre = {c['cid']: c for c in calibre}
ids_nouveaux = {r['id'] for r in nouveaux}   # seuls les livres arrivés de Calibre dans cette synchro reçoivent résumé/couverture de Calibre
etat = lire('ml_books', 'id,calibre_id,cover,extra')
_resumes = {}   # le résumé (lourd) n'est lu que pour les livres arrivés dans cette synchro
_nv = sorted(ids_nouveaux)
for _i in range(0, len(_nv), 50):
    for _r in call('GET', '/rest/v1/ml_books?select=id,summary&id=in.(%s)' % ','.join(_nv[_i:_i + 50]), token=tok): _resumes[_r['id']] = _r.get('summary')
for _b in etat: _b['summary'] = _resumes.get(_b['id'])
a_resumer = []
for b in etat:
    c = par_cid_calibre.get(b.get('calibre_id'))
    if c and b['id'] in ids_nouveaux:
        t = propre(c['comment'])
        if len(t) >= 20 and not (b.get('summary') or '').strip(): a_resumer.append({'id': b['id'], 'summary': t, 'extra': avec_src(b.get('extra'), summary='Calibre')})
envoyer('ml_books', a_resumer, upsert=True)
stats['resumes'] = len(a_resumer)
print('%d résumé(s) repris de Calibre (nouveaux ou modifiés).' % len(a_resumer))

if cfg.get('couvertures', True):
    racine = os.path.dirname(src); user_id = auth['user']['id']
    BUCKET = 'couvertures'
    def mini(data):
        try:
            from calibre.utils.img import scale_image
            return scale_image(data, 240, 360, compression_quality=82)[2]
        except Exception:
            pass
        try:
            from PIL import Image; import io
            im = Image.open(io.BytesIO(data)).convert('RGB'); im.thumbnail((240, 360)); o = io.BytesIO(); im.save(o, 'JPEG', quality=82); return o.getvalue()
        except Exception:
            return data if len(data) < 120000 else None
    def televerser(b):
        c = par_cid_calibre[b['calibre_id']]
        f = os.path.join(racine, c['path'] or '', 'cover.jpg')
        if not os.path.isfile(f): return None
        d = mini(open(f, 'rb').read())
        if not d: return None
        chemin = '%s/%d.jpg' % (user_id, c['cid'])
        req = urllib.request.Request('%s/storage/v1/object/%s/%s' % (URL, BUCKET, chemin), data=d, method='POST',
            headers={'apikey': KEY, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'image/jpeg', 'x-upsert': 'true'})
        try:
            urllib.request.urlopen(req, timeout=60).read()
        except urllib.error.HTTPError as e:
            raise RuntimeError('Stockage refusé (%s) : %s' % (e.code, e.read().decode('utf-8', 'replace')[:200]))
        return {'id': b['id'], 'extra': avec_src(b.get('extra'), cover='Calibre'), 'cover': '%s/storage/v1/object/public/%s/%s?v=%d' % (URL, BUCKET, chemin, int(os.path.getmtime(f)))}
    def cover_changee(b):
        # couverture venant de Calibre (…/couvertures/…?v=date) : renvoyée si la couverture a changé dans Calibre depuis
        u = b.get('cover') or ''
        if '/couvertures/' not in u: return False
        m = re.search(r'[?&]v=(\d+)', u); v = int(m.group(1)) if m else 0
        c = par_cid_calibre[b['calibre_id']]
        if not c['modif'] or c['modif'] <= v: return False
        f = os.path.join(racine, c['path'] or '', 'cover.jpg')
        try: return int(os.path.getmtime(f)) > v
        except OSError: return False
    a_couvrir = [b for b in etat if b['id'] in ids_nouveaux and b.get('calibre_id') in par_cid_calibre and (not (b.get('cover') or '').strip() or cover_changee(b))]
    print('%d couverture(s) à envoyer depuis Calibre (manquantes ou modifiées)…' % len(a_couvrir))
    fait, lot, envoyees = 0, [], 0
    try:
        with concurrent.futures.ThreadPoolExecutor(6) as ex:
            for r in ex.map(lambda b: televerser(b), a_couvrir):
                if r: lot.append(r); envoyees += 1
                fait += 1
                if len(lot) >= 100:
                    envoyer('ml_books', lot, upsert=True); lot = []
                if fait % 200 == 0: print('  couvertures traitées :', fait, '/', len(a_couvrir))
    except RuntimeError as e:
        print('ARRÊT couvertures :', e)
        print("Si le message parle d'un « bucket » ou d'une règle : lance le SQL « couvertures » (voir README / schema.sql) dans Supabase, puis relance.")
    if lot: envoyer('ml_books', lot, upsert=True)
    stats['couvertures'] = envoyees
    print('Couvertures de Calibre envoyées.')

# ---------- Compléter avec Internet (BnF, Open Library, Google Books) ce que Calibre n'a pas ----------
if cfg.get('internet', True):
    import time, xml.etree.ElementTree as ET, datetime
    MAX = int(cfg.get('max_internet_par_passage', 2000)); GKEY = str(cfg.get('google_books_key', '') or '')
    gdown = [False]
    if GKEY:
        import time as _t
        test_url = 'https://www.googleapis.com/books/v1/volumes?q=isbn:9782070612758&key=' + GKEY
        for essai in (1, 2, 3):
            try:
                urllib.request.urlopen(test_url, timeout=20).read()
                print('Clé Google Books : prise en compte et acceptée par Google (%d caractères).' % len(GKEY), flush=True)
                break
            except urllib.error.HTTPError as e:
                try: m = json.loads(e.read().decode('utf-8', 'replace')).get('error', {}).get('message', '')
                except Exception: m = ''
                if e.code in (400, 403):
                    print('Clé Google Books : trouvée dans sync_config.json mais REFUSÉE par Google (HTTP %s). %s' % (e.code, m[:150]), flush=True)
                    gdown[0] = True
                    break
                if essai < 3: _t.sleep(3); continue
                print('Clé Google Books : bien trouvée dans sync_config.json, mais Google est momentanément indisponible (HTTP %s) : sa validité n’a pas pu être testée, réessaie plus tard.' % e.code, flush=True)
            except Exception as e:
                if essai < 3: _t.sleep(3); continue
                print('Clé Google Books : trouvée dans sync_config.json, mais test impossible (%s).' % type(e).__name__, flush=True)
    else:
        print('Clé Google Books : absente de sync_config.json (ajoute google_books_key).', flush=True)
    def web(url, timeout=25, brut=False):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                d = r.read(); return d if brut else json.loads(d.decode('utf-8', 'replace'))
        except Exception:
            return None
    def annee(t):
        m = re.search(r'(1[5-9]\d\d|20\d\d)', str(t or '')); return m.group(1) if m else None
    def francais(t):
        w = ' ' + norm(t) + ' '
        fr = sum(w.count(x) for x in (' le ', ' la ', ' les ', ' des ', ' est ', ' une ', ' dans ', ' qui ', ' et '))
        en = sum(w.count(x) for x in (' the ', ' and ', ' of ', ' is ', ' with ', ' his ', ' her ', ' to '))
        return fr >= en
    def img_ok(u):
        try:
            req = urllib.request.Request(u, headers={'User-Agent': 'DansMaBulle/1.0'})
            with urllib.request.urlopen(req, timeout=20) as r: return r.status == 200 and int(r.headers.get('Content-Length') or 2000) > 1500
        except Exception: return False
    def par_isbn(isbn):
        r = {}; S = r.setdefault('_s', {})
        def put(k, v, n): r[k] = v; S[k] = n
        if not gdown[0]:
            j = web('https://www.googleapis.com/books/v1/volumes?q=isbn:%s%s' % (isbn, '&key=' + GKEY if GKEY else ''))
            if j and j.get('error'):
                gdown[0] = True
            elif j and j.get('items'):
                v = j['items'][0].get('volumeInfo', {})
                if v.get('description') and francais(v['description']): put('summary', v['description'], 'Google Books')
                if v.get('imageLinks', {}).get('thumbnail'): put('cover', v['imageLinks']['thumbnail'].replace('http://', 'https://'), 'Google Books')
                if v.get('pageCount'): put('pages', int(v['pageCount']), 'Google Books')
                if v.get('publisher'): put('publisher', v['publisher'], 'Google Books')
                if annee(v.get('publishedDate')): put('pubdate', annee(v['publishedDate']), 'Google Books')
        x = web('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=1&query=' +
                urllib.parse.quote('bib.isbn adj "%s"' % isbn), brut=True)
        if x:
            try:
                for e in ET.fromstring(x).iter():
                    t = (e.text or '').strip(); n = e.tag.split('}')[-1]
                    if n == 'publisher' and t and 'publisher' not in r: put('publisher', re.split(r'\s*[,;(]', t)[0].strip(' :'), 'BnF')
                    elif n == 'date' and annee(t) and 'pubdate' not in r: put('pubdate', annee(t), 'BnF')
                    elif n == 'format' and 'pages' not in r:
                        m = re.search(r'(\d+)\s*p\b', t)
                        if m: put('pages', int(m.group(1)), 'BnF')
            except ET.ParseError: pass
        j = web('https://openlibrary.org/api/books?bibkeys=ISBN:%s&format=json&jscmd=data' % isbn)
        v = (j or {}).get('ISBN:' + isbn)
        if v:
            if v.get('cover', {}).get('medium') and 'cover' not in r: put('cover', v['cover']['medium'], 'Open Library')
            if v.get('number_of_pages') and 'pages' not in r: put('pages', int(v['number_of_pages']), 'Open Library')
            if v.get('publishers') and 'publisher' not in r: put('publisher', v['publishers'][0].get('name'), 'Open Library')
            if annee(v.get('publish_date')) and 'pubdate' not in r: put('pubdate', annee(v['publish_date']), 'Open Library')
        if 'cover' not in r:
            u = 'https://covers.openlibrary.org/b/isbn/%s-M.jpg?default=false' % isbn
            if img_ok(u): put('cover', u, 'Open Library')
        if 'summary' not in r:
            e = web('https://openlibrary.org/isbn/%s.json' % isbn)
            w = web('https://openlibrary.org%s.json' % e['works'][0]['key']) if e and e.get('works') else None
            d = (w or e or {}).get('description')
            d = d.get('value') if isinstance(d, dict) else d
            if d and len(d) > 30 and francais(d): put('summary', d.strip(), 'Open Library')
        return r
    def par_titre(base, tome, auteur):
        u = 'https://openlibrary.org/search.json?limit=10&fields=title,cover_i&title=%s%s' % (urllib.parse.quote((base + ' ' + str(tome)).strip()), '&author=' + urllib.parse.quote(auteur.split(',')[0].strip()) if auteur else '')
        j = web(u); nb = norm(base)
        for d in (j or {}).get('docs', []):
            t = norm(d.get('title', ''))
            if not d.get('cover_i') or nb not in t: continue
            if tome and not re.search(r'(^| )(t|tome|vol|volume|no|n)?0*%d( |$)' % tome, t): continue
            return {'cover': 'https://covers.openlibrary.org/b/id/%d-M.jpg' % d['cover_i'], '_s': {'cover': 'Open Library'}}
        return {}
    noms_series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
    etat = lire('ml_books', 'id,title,authors,isbn,series_id,tome,cover,summary,pages,publisher,pubdate,extra')
    maintenant = datetime.date.today(); DELAI = int(cfg.get('delai_internet_jours', 30)); il_y_a_30j = (maintenant - datetime.timedelta(days=DELAI)).isoformat()
    def manque(b): return not (b.get('cover') or '').strip() or not (b.get('summary') or '').strip() or not b.get('pages') or not (b.get('publisher') or '').strip() or not b.get('pubdate')
    cibles = [b for b in etat if manque(b) and not (b.get('extra') or {}).get('removed') and (b.get('extra') or {}).get('net', '') < il_y_a_30j]
    print('%d fiche(s) incomplète(s) à chercher sur Internet (jusqu’à %d ce passage)…' % (len(cibles), MAX))
    n_cibles = len(cibles); cibles = cibles[:MAX]
    def chercher(b):
        r = {}
        if b.get('isbn'):
            r = par_isbn(b['isbn'])
        if 'cover' not in r and not (b.get('cover') or '').strip():
            sn = noms_series.get(b.get('series_id')); base = sn or re.sub(r'\s*[-–:]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$', '', b['title'], flags=re.I).strip()
            if base:
                t = par_titre(base, b.get('tome'), b.get('authors') or ''); r.update({k: v for k, v in t.items() if k != '_s'}); r.setdefault('_s', {}).update(t.get('_s', {}))
        time.sleep(0.3)
        ligne = {'id': b['id']}
        for k in ('cover', 'summary', 'pages', 'publisher', 'pubdate'):
            actuel = b.get(k)
            ligne[k] = actuel if (actuel not in (None, '', 0)) else r.get(k, actuel)
        gagne = sum(1 for k in ('cover', 'summary', 'pages', 'publisher', 'pubdate') if b.get(k) in (None, '', 0) and ligne[k] not in (None, '', 0))
        nouv = {k: r['_s'][k] for k in ('cover', 'summary', 'pages', 'publisher', 'pubdate') if b.get(k) in (None, '', 0) and ligne[k] not in (None, '', 0) and k in r.get('_s', {})}
        ligne['extra'] = avec_src(dict(b.get('extra') or {}, net=maintenant.isoformat()), **nouv)
        return ligne, gagne
    lot, fait, gagnes = [], 0, 0
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for ligne, g in ex.map(chercher, cibles):
            lot.append(ligne); fait += 1; gagnes += g
            if len(lot) >= 100: envoyer('ml_books', lot, upsert=True); lot = []
            if fait % 200 == 0: print('  Internet :', fait, '/', len(cibles), '—', gagnes, 'info(s) trouvée(s)')
    if lot: envoyer('ml_books', lot, upsert=True)
    stats.update(internet=fait, infos=gagnes, reste=max(0, n_cibles - fait))
    print('Internet : %d fiche(s) traitée(s), %d information(s) ajoutée(s).%s' % (fait, gagnes, ' Google Books était limité : ajoute google_books_key dans sync_config.json.' if gdown[0] else ''))
    if n_cibles > MAX: print('Il en reste %d à chercher : relance la synchro pour continuer (ou monte max_internet_par_passage).' % (n_cibles - MAX))
    else: print('Rien d’autre à chercher pour le moment (les fiches déjà cherchées ne sont revérifiées qu’après %d jour(s) : réglage delai_internet_jours)' % DELAI + '.')


# ---------- Site -> Calibre : titre, auteurs, série, tome, genre (étiquette) et couverture ----------
# « apercu » (par défaut) : écrit seulement rapport_vers_calibre.txt, ne touche pas à Calibre. « ecrire » : modifie vraiment la bibliothèque.
MODE_VC = str(cfg.get('vers_calibre', 'apercu')).lower()
if MODE_VC in ('apercu', 'ecrire'):
  try:
    import datetime as _d2, subprocess
    LABEL_GENRE = {'manga': 'Manga', 'bd': 'BD', 'comics': 'Comics', 'roman': 'Roman', 'autre': 'Autre'}
    noms_s = {x['id']: x['name'] for x in lire('ml_series', 'id,name')}
    site = {b['calibre_id']: b for b in lire('ml_books', 'id,calibre_id,title,authors,series_id,tome,kind,cover,extra') if b.get('calibre_id')}
    def liste_auteurs(t): return [a.strip() for a in re.split(r',|;| & ', t or '') if a.strip()]
    def genres_tags(tl): return [t for t in tl if GENRES_TAG.get(norm(t))]
    chg = []
    for c in calibre:
        b = site.get(c['cid'])
        if not b: continue
        d = {}
        t = (b.get('title') or '').strip()
        if t and t != c['title']: d['title'] = t
        a = liste_auteurs(b.get('authors')) if not auteur_inconnu(b.get('authors')) else ''
        if a and [norm(x) for x in a] != [norm(x) for x in liste_auteurs(c['authors'])]: d['authors'] = a   # comparaison sans casse ni accents : Calibre garde « FUKAMI » quand on lui écrit « Fukami », ce qui bouclait à chaque synchro
        sn = noms_s.get(b.get('series_id'))
        if sn:
            if sn != (c['series'] or ''): d['series'] = sn
            if b.get('tome') and b['tome'] != c['tome']: d['tome'] = int(b['tome'])
        g = b.get('kind')
        voulu = [LABEL_GENRE[g]] if g in LABEL_GENRE else genres_tags(c['tl'])
        actuel = genres_tags(c['tl'])
        base = [x for x in c['tl'] if norm(x) not in ANCIENNES_ETIQ]
        if g in LABEL_GENRE and sorted(norm(x) for x in voulu) != sorted(norm(x) for x in actuel):
            d['tags'] = [x for x in base if not GENRES_TAG.get(norm(x))] + voulu
        elif len(base) != len(c['tl']):
            d['tags'] = base
        cv = (b.get('cover') or '').strip()
        if cv and (b.get('extra') or {}).get('calcov') != cv and (b.get('extra') or {}).get('calcov_echec') != cv and ((b.get('extra') or {}).get('src') or {}).get('cover') != 'Calibre': d['cover'] = cv
        if d: chg.append((c, b, d))
    cap = int(cfg.get('max_ecritures_calibre', 300) or 300)
    nb_titre = sum(1 for _, _, d in chg if 'title' in d)
    rap = ['Mode : %s | %d livre(s) à mettre à jour dans Calibre (plafond %d par passage) | titres : %d' % (MODE_VC, len(chg), cap, nb_titre), '']
    for c, b, d in chg[:2000]:
        rap.append('#%s %s' % (c['cid'], c['title']) + ''.join('\n    %s : %s' % (k, ('(nouvelle couverture)' if k == 'cover' else v)) for k, v in d.items()))
    open(os.path.join(HERE, 'rapport_vers_calibre.txt'), 'w', encoding='utf-8').write('\n'.join(rap))
    print('Vers Calibre : %d livre(s) à mettre à jour (détail dans rapport_vers_calibre.txt).' % len(chg))
    stats['vers_calibre'] = len(chg)
    attente = [b['id'] for c, b, d in chg]   # livres du site dont les infos ne sont pas (encore) dans Calibre : lus par le site pour le décompte et le filtre
    ok_ids = set()
    stats['vers_calibre_reste'] = len(attente); stats['vers_calibre_ids'] = attente[:1500]
    if MODE_VC == 'ecrire' and chg:
        ouvert = False
        try:
            if os.name == 'nt': ouvert = 'calibre.exe' in subprocess.run(['tasklist', '/FI', 'IMAGENAME eq calibre.exe'], capture_output=True, text=True).stdout.lower()
        except Exception: pass
        if ouvert:
            print('Calibre est OUVERT : ferme-le pour que les modifications soient écrites (rien n’a été modifié).')
        else:
            horo = _d2.datetime.now().strftime('%Y%m%d_%H%M')
            sauv = os.path.join(os.path.dirname(src), 'metadata_avant_synchro_%s.db' % horo)
            shutil.copy2(src, sauv)
            vieux = sorted(f for f in os.listdir(os.path.dirname(src)) if f.startswith('metadata_avant_synchro_'))[:-5]
            for f in vieux:
                try: os.remove(os.path.join(os.path.dirname(src), f))
                except OSError: pass
            print('Sauvegarde de metadata.db :', sauv)
            from calibre.library import db as _caldb
            ldb = _caldb(os.path.dirname(src)); api = ldb.new_api
            faits, echecs, covers_ok, covers_ko = 0, 0, {}, {}
            try:
                for c, b, d in chg[:cap]:
                    try:
                        i = c['cid']
                        if 'title' in d: api.set_field('title', {i: d['title']})
                        if 'authors' in d: api.set_field('authors', {i: d['authors']})
                        if 'series' in d: api.set_field('series', {i: d['series']})
                        if 'tome' in d or 'series' in d:
                            if d.get('tome') or b.get('tome'): api.set_field('series_index', {i: float(d.get('tome') or b['tome'])})
                        if 'tags' in d: api.set_field('tags', {i: d['tags']})
                        if 'cover' in d:
                            try:
                                rq = urllib.request.Request(d['cover'], headers={'User-Agent': 'Mozilla/5.0 DansMaBulle'})
                                data = urllib.request.urlopen(rq, timeout=30).read()
                                if len(data) > 2000 and data[:3] in (b'\xff\xd8\xff', b'\x89PN', b'GIF', b'RIF'):
                                    api.set_cover({i: data}); covers_ok[b['id']] = (d['cover'], b.get('extra'))
                                else:
                                    print('  couverture non écrite pour #%s : le lien ne donne pas une image' % i); covers_ko[b['id']] = (d['cover'], b.get('extra'))
                            except Exception as e:
                                print('  couverture non écrite pour #%s : %s' % (i, str(e)[:80])); covers_ko[b['id']] = (d['cover'], b.get('extra'))
                        faits += 1; ok_ids.add(b['id'])
                    except Exception as e:
                        echecs += 1; print('  échec #%s : %s' % (c['cid'], str(e)[:120]))
            finally:
                try: ldb.close()
                except Exception: pass
            if covers_ok:   # mémorise la couverture déjà envoyée à Calibre, pour ne pas la renvoyer à chaque synchro
                envoyer('ml_books', [{'id': k, 'extra': dict(ex or {}, calcov=u)} for k, (u, ex) in covers_ok.items()], upsert=True)
            if covers_ko:   # lien de couverture inutilisable : on le note pour ne pas le retenter à chaque synchro
                envoyer('ml_books', [{'id': k, 'extra': dict(ex or {}, calcov_echec=u)} for k, (u, ex) in covers_ko.items()], upsert=True)
            print('Vers Calibre : %d livre(s) écrit(s), %d échec(s)%s. Rouvre Calibre pour les voir.' % (faits, echecs, ' ; il en reste %d (relance)' % (len(chg) - cap) if len(chg) > cap else ''))
            stats['vers_calibre_ecrits'] = faits
            stats['vers_calibre_reste'] = len(attente) - len(ok_ids); stats['vers_calibre_ids'] = [x for x in attente if x not in ok_ids][:1500]
  except SystemExit: raise
  except Exception as e:
    print('Écriture vers Calibre impossible :', str(e)[:200])

# ---------- Série : un tome sans auteur reprend celui du tome 1 (quand il est renseigné) ----------
try:
    _liv = lire('ml_books', 'id,series_id,tome,authors')
    _t1 = {b['series_id']: b['authors'] for b in _liv if b.get('series_id') and b.get('tome') == 1 and not auteur_inconnu(b.get('authors'))}
    _lot = [{'id': b['id'], 'authors': _t1[b['series_id']]} for b in _liv if b.get('series_id') in _t1 and b.get('tome') != 1 and auteur_inconnu(b.get('authors'))]
    if _lot: envoyer('ml_books', _lot, upsert=True)
    print('Auteurs de série : %d tome(s) complété(s) d’après le tome 1.' % len(_lot))
except Exception as e:
    print('Auteurs de série : ignoré (%s)' % str(e)[:120])

# ---------- Export des séries vers export_series/series.csv (à m'envoyer pour chercher les dates de sortie) ----------
try:
    try:
        sl = lire('ml_series', 'id,name,total,found,pub_status')
    except SystemExit:
        sl = lire('ml_series', 'id,name,total,found')
    poss = {}
    genres = {}
    for b in lire('ml_books', 'series_id,tome,status,kind'):
        if b.get('series_id') and b.get('status') != 'wish':
            poss.setdefault(b['series_id'], []).append(b.get('tome'))
            if b.get('kind'): genres.setdefault(b['series_id'], {}).setdefault(b['kind'], 0); genres[b['series_id']][b['kind']] += 1
    auj = _dtm.date.today().isoformat(); n_exp = 0
    with open(os.path.join(DIR_EXP, 'series.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f, delimiter=';')
        w.writerow(['serie', 'type', 'statut', 'total', 'tomes_possedes', 'dernier_tome_possede', 'dernier_tome_paru_connu', 'a_paraitre', 'a_chercher'])
        for x in sorted(sl, key=lambda r: skey(r['name'])):
            tomes = [t for t in poss.get(x['id'], [])]
            if not tomes: continue
            nums = [t for t in tomes if t]
            parus = max([0] + nums + [fx.get('tome') or 0 for fx in (x.get('found') or []) if not (fx.get('date') and fx['date'] > auj)])
            st = x.get('pub_status') or ''
            g = genres.get(x['id']) or {}; typ = max(g, key=g.get) if g else ''
            w.writerow([x['name'], typ, LIB_STATUT.get(st, ''), x.get('total') or '', len(tomes), max(nums) if nums else '', parus or '', a_paraitre_txt(x.get('found'), auj), 'non' if st in ('finished', 'dropped') else 'oui'])
            n_exp += 1
    print('Séries exportées : %d série(s) dans export_series\\series.csv' % n_exp)
    for nom_modele, contenu in (('LISEZMOI.txt', "Ce dossier reçoit series.csv : la liste de tes séries (statut, tomes possédés, sorties connues).\nEnvoie ce fichier à Claude pour qu'il cherche les dates de prochaine sortie, puis dépose le fichier qu'il te rend dans le dossier import_series.\nColonne a_chercher = oui pour les séries en cours ou sans statut.\n"),):
        fm = os.path.join(DIR_EXP, nom_modele)
        if not os.path.isfile(fm): open(fm, 'w', encoding='utf-8').write(contenu)
    fm = os.path.join(DIR_IMP, 'LISEZMOI.txt')
    if not os.path.isfile(fm):
        open(fm, 'w', encoding='utf-8').write("Dépose ici un fichier .csv (séparateur ; ou ,) : la synchro le lit, met à jour le site, puis le range dans le sous-dossier traite.\n\n"
            "Colonnes (la première ligne est l'en-tête) :\n  serie    nom de la série (une série inconnue est créée)\n  statut   en cours / terminée / abandonnée (facultatif)\n  total    nombre total de tomes (facultatif)\n  tome     numéro du tome qui va sortir (facultatif)\n  date     date de sortie : AAAA-MM-JJ, AAAA-MM, AAAA ou JJ/MM/AAAA (avec tome)\n  isbn, titre   facultatifs\n\n"
            "Une ligne par tome à paraître. Les sorties importées ne sont jamais écrasées par la détection automatique.\n")
except SystemExit as e:
    print('Export des séries impossible :', str(e)[:160])

# ---------- Rapport pour la page « Contrôle de santé » du site ----------
try:
    import datetime as _dt
    stats['at'] = _dt.datetime.now(_dt.timezone.utc).isoformat()
    call('POST', '/rest/v1/ml_settings?on_conflict=user_id', [{'user_id': auth['user']['id'], 'sync_info': stats}], token=tok,
         extra={'Prefer': 'resolution=merge-duplicates,return=minimal'})
    print('Rapport de synchro enregistré (page « Contrôle de santé » du site).')
except SystemExit as e:
    print('Rapport non enregistré (lance le SQL du contrôle de santé dans Supabase) :', str(e)[:160])
