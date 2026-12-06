# Importe dans « Dans ma bulle » les fichiers déposés dans import_series/ (nouveautes_*.csv, sorties_*.csv) et prépare export_series/series.csv.
# Tourne sur GitHub Actions (voir .github/workflows/importer.yml) : n'a besoin ni de ton PC ni de Calibre.
# Les fichiers lus sont rangés dans import_series/traite/ ; le workflow enregistre ensuite les changements dans le dépôt.
# Identifiants lus dans les secrets GitHub : SUPABASE_URL, SUPABASE_ANON_KEY, BULLE_EMAIL, BULLE_PASSWORD.
import json, os, re, shutil, sys, unicodedata, uuid
import urllib.request, urllib.error, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']

def skey(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    return re.sub(r'\s+', ' ', ''.join(c for c in s if not unicodedata.combining(c))).strip()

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

auth = call('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['BULLE_EMAIL'], 'password': os.environ['BULLE_PASSWORD']})
tok = auth['access_token']
print('Connecté.')

def lire(table, cols):
    out, start = [], 0
    while True:
        r = call('GET', '/rest/v1/%s?select=%s&order=id&offset=%d&limit=1000' % (table, cols, start), token=tok)
        out += r
        if len(r) < 1000: return out
        start += 1000

def envoyer(table, rows, taille=400, upsert=False):
    suffixe = '?on_conflict=user_id,id' if upsert else ''
    extra = {'Prefer': 'resolution=merge-duplicates,return=minimal' if upsert else 'return=minimal'}
    for i in range(0, len(rows), taille):
        call('POST', '/rest/v1/' + table + suffixe, rows[i:i + taille], token=tok, extra=extra)
        print('  …', min(i + taille, len(rows)), '/', len(rows))

def uid(): return uuid.uuid4().hex[:8]
stats = {}
par_serie = {}
_prev = []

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
                                         'n': nettoyer_titre(titre or serie), 'e': champ(lg, 'editeur', 'publisher', 'maison d edition'), 'i': re.sub(r'[^0-9Xx]', '', champ(lg, 'isbn'))})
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
manganews_importe = any('manganews' in os.path.basename(f).lower() for f in fichiers)   # relevé du planning Manga-News déposé aujourd'hui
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

# ---------- Enregistrement des nouveautés dans le rapport de synchro (lu par l'accueil du site) ----------
try:
    info = dict((_prev[0].get('sync_info') or {})) if _prev else {}
    if stats.get('news') != (info.get('news') or {}) or manganews_importe:
        info['news'] = stats['news']
        if manganews_importe: info['manganews_at'] = _auj   # date du dernier relevé Manga-News (rappel sur l'accueil du site)
        call('POST', '/rest/v1/ml_settings?on_conflict=user_id', [{'user_id': auth['user']['id'], 'sync_info': info}], token=tok,
             extra={'Prefer': 'resolution=merge-duplicates,return=minimal'})
        print('Nouveautés enregistrées pour le site.')
except SystemExit as e:
    print('Nouveautés non enregistrées :', str(e)[:160])
