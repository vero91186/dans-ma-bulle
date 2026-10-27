# Complète en ligne (BnF, Open Library, Google Books) les fiches « Dans ma bulle » où il manque couverture, résumé, pages, éditeur ou date.
# Tourne sur GitHub Actions (voir .github/workflows/internet.yml) : n'a besoin ni de Calibre ni de ton PC.
# Identifiants lus dans les secrets GitHub : SUPABASE_URL, SUPABASE_ANON_KEY, BULLE_EMAIL, BULLE_PASSWORD, GOOGLE_BOOKS_KEY (facultatif).
import json, os, re, sys, unicodedata
import urllib.request, urllib.error, urllib.parse
import datetime as _dtm, concurrent.futures

cfg = {'internet': True, 'google_books_key': os.environ.get('GOOGLE_BOOKS_KEY', ''),
       'max_internet_par_passage': int(os.environ.get('MAX_INTERNET', '2000') or 2000),
       'delai_internet_jours': int(os.environ.get('DELAI_JOURS', '30') or 30)}
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']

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

def avec_src(extra, **kv):
    e = dict(extra or {}); e['src'] = dict(e.get('src') or {}, **kv); return e

def envoyer(table, rows, taille=400, upsert=False):
    suffixe = '?on_conflict=user_id,id' if upsert else ''
    extra = {'Prefer': 'resolution=merge-duplicates,return=minimal' if upsert else 'return=minimal'}
    for i in range(0, len(rows), taille):
        call('POST', '/rest/v1/' + table + suffixe, rows[i:i + taille], token=tok, extra=extra)
        print('  …', min(i + taille, len(rows)), '/', len(rows))

stats = {}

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
