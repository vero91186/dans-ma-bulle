# Synchronise la bibliothèque Calibre -> « Dans ma bulle » (en ligne, Supabase).
# Ajoute uniquement les NOUVEAUX livres (jamais de suppression ni de modification de tes fiches).
# Lecture seule sur une COPIE de metadata.db : Calibre peut rester ouvert.
# Lancement : double-clic sur lancer_sync_calibre.bat (ou : calibre-debug -e sync_calibre.py)
import json, os, re, shutil, sqlite3, sys, tempfile, unicodedata, uuid
import urllib.request, urllib.error, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
cfg_path = os.path.join(HERE, 'sync_config.json')
if not os.path.isfile(cfg_path):
    sys.exit('sync_config.json introuvable dans ' + HERE + ' (copie sync_config.exemple.json et remplis-le).')
cfg = json.load(open(cfg_path, encoding='utf-8-sig'))
URL = cfg['supabase_url'].rstrip('/'); KEY = cfg['anon_key']
src = cfg.get('calibre_metadata', r'Y:\metadata.db')
if os.path.isdir(src):
    src = os.path.join(src, 'metadata.db')
if not os.path.isfile(src):
    sys.exit('metadata.db introuvable : ' + src)

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

def call(method, path, body=None, token=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    req = urllib.request.Request(URL + path, method=method, headers=h,
                                 data=json.dumps(body).encode('utf-8') if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            t = r.read().decode('utf-8'); return json.loads(t) if t else None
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

def lire(table, cols):
    out, start = [], 0
    while True:
        r = call('GET', '/rest/v1/%s?select=%s&order=id&offset=%d&limit=1000' % (table, cols, start), token=tok)
        out += r
        if len(r) < 1000: return out
        start += 1000

series_en_ligne = lire('ml_series', 'id,name')
livres_en_ligne = lire('ml_books', 'id,title,authors,isbn,tome')
par_serie = {norm(s['name']): s['id'] for s in series_en_ligne}
cles = set()
for b in livres_en_ligne:
    cles.add(b['isbn'] or '')
    cles.add(norm(b['title']) + '|' + norm(b['authors']))  # sans le tome : reste valable après un classement fait dans le site
print(len(livres_en_ligne), 'livres déjà en ligne')

# 2. Lecture de Calibre (copie)
tmp = tempfile.mkdtemp(prefix='bulle_'); dst = os.path.join(tmp, 'metadata.db'); shutil.copy2(src, dst)
con = sqlite3.connect('file:' + dst.replace('\\', '/') + '?mode=ro', uri=True)
con.text_factory = lambda b: b.decode('utf-8', 'replace'); q = con.cursor()
def groupe(sql):
    d = {}
    for k, v in q.execute(sql): d.setdefault(k, []).append(v)
    return d
auteurs = groupe('select l.book, a.name from books_authors_link l join authors a on a.id = l.author order by l.id')
tags = groupe('select l.book, t.name from books_tags_link l join tags t on t.id = l.tag order by t.name')
series = dict(q.execute('select l.book, s.name from books_series_link l join series s on s.id = l.series'))
editeurs = dict(q.execute('select l.book, p.name from books_publishers_link l join publishers p on p.id = l.publisher'))
notes = dict(q.execute('select l.book, r.rating from books_ratings_link l join ratings r on r.id = l.rating'))
idents = groupe("select book, type || ':' || val from identifiers")
formats = groupe('select book, lower(format) from data')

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
def tags_avec_formats(tags_list, fmts):
    t = list(tags_list)
    for f in sorted(set(fmts)):
        if f not in [x.lower() for x in t]: t.append(f)
    return ', '.join(t) or None
def uid(): return uuid.uuid4().hex[:8]
nouveaux, nouvelles_series, toutes = [], [], []
for bid, titre, idx, pub in q.execute('select id, title, series_index, pubdate from books order by id').fetchall():
    ids = idents.get(bid, [])
    isbn = next((i.split(':', 1)[1] for i in ids if i.lower().startswith('isbn:')), '')
    isbn = re.sub(r'[^0-9Xx]', '', isbn)
    if len(isbn) not in (10, 13): isbn = ''
    auth_txt = ', '.join(auteurs.get(bid, []))
    sname = series.get(bid)
    tome = int(idx) if sname and idx and float(idx) == int(idx) and int(idx) > 0 else None
    cle_t = norm(titre) + '|' + norm(auth_txt)
    toutes.append((bid, isbn, cle_t, ', '.join(tags.get(bid, [])), editeurs.get(bid), formats.get(bid, []), tags.get(bid, [])))
    if (isbn and isbn in cles) or cle_t in cles: continue
    cles.add(cle_t)
    if isbn: cles.add(isbn)
    sid = None
    if sname:
        n = norm(sname)
        if n not in par_serie:
            par_serie[n] = uid(); nouvelles_series.append({'id': par_serie[n], 'name': sname.strip(), 'found': []})
        sid = par_serie[n]
    date = (pub or '')[:10]
    nouveaux.append({
        'id': uid(), 'title': titre, 'authors': auth_txt, 'series_id': sid, 'tome': tome, 'isbn': isbn or None,
        'status': 'toread', 'rating': (notes.get(bid) / 2) if notes.get(bid) else None,
        'publisher': editeurs.get(bid), 'pubdate': None if date.startswith('0101') else date[:10] or None,
        'tags': tags_avec_formats(tags.get(bid, []), formats.get(bid, [])),
        'kind': type_livre(', '.join(tags.get(bid, [])), editeurs.get(bid), formats.get(bid, []))})
con.close(); shutil.rmtree(tmp, ignore_errors=True)

# 2b. Mode --types : met à jour étiquettes (formats) et type des livres DÉJÀ en ligne
if '--types' in sys.argv:
    en_ligne = lire('ml_books', 'id,title,authors,isbn,tags,kind')
    par_isbn = {b['isbn']: b for b in en_ligne if b['isbn']}
    par_titre = {norm(b['title']) + '|' + norm(b['authors']): b for b in en_ligne}
    maj = []
    for bid, isbn, cle_t, tg, ed, fm, tl in toutes:
        b = par_isbn.get(isbn) or par_titre.get(cle_t)
        if not b: continue
        anciens = [x.strip() for x in (b.get('tags') or '').split(',') if x.strip()]
        tags_new = tags_avec_formats(anciens or tl, fm)
        kind = b.get('kind') or type_livre(tg, ed, fm)
        if (tags_new or None) != (b.get('tags') or None) or kind != b.get('kind'):
            maj.append({'id': b['id'], 'tags': tags_new, 'kind': kind})
    print(len(maj), 'livre(s) à mettre à jour (formats et type).')
    for i in range(0, len(maj), 400):
        call('POST', '/rest/v1/ml_books?on_conflict=user_id,id', maj[i:i + 400], token=tok, extra={'Prefer': 'resolution=merge-duplicates,return=minimal'})
    print('Terminé.'); sys.exit(0)

# 3. Envoi des nouveautés
def envoyer(table, rows, taille=400):
    for i in range(0, len(rows), taille):
        call('POST', '/rest/v1/' + table, rows[i:i + taille], token=tok, extra={'Prefer': 'return=minimal'})
envoyer('ml_series', nouvelles_series)
envoyer('ml_books', nouveaux)
print('%d nouveau(x) livre(s) et %d nouvelle(s) série(s) envoyé(s).' % (len(nouveaux), len(nouvelles_series)))
