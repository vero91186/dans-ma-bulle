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
    gbudget = [int(os.environ.get('MAX_GOOGLE', '600') or 600)]  # requêtes Google max par passage : le reste du quota quotidien (1000) sert aux ⟳ de la journée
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
        if not gdown[0] and gbudget[0] > 0:
            gbudget[0] -= 1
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


# ---------- Résumés par série via Wikipédia en français (synopsis) : Google n'a presque rien pour les mangas français ----------
# Un seul résumé de série est cherché, puis appliqué aux tomes de la série qui n'ont pas de résumé. Source notée « Wikipédia ».
if cfg.get('internet', True) and os.environ.get('WIKIPEDIA', '1') != '0':
    import time as _tw
    MAX_WP = int(os.environ.get('MAX_WIKIPEDIA', '400') or 400)
    UA = {'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle; https://github.com/vero91186/dans-ma-bulle)'}
    TYPE_OK = re.compile(r'manga|bande dessin|comics|manhwa|manhua|webtoon|light novel|roman graphique|s[ée]rie (de )?(bd|b\.d)|album|s[ée]rie d.?animation|roman', re.I)
    wp_erreurs = []
    class ErreurWP(Exception): pass
    def wp_get(params):
        u = 'https://fr.wikipedia.org/w/api.php?format=json&' + urllib.parse.urlencode(params)
        for essai in (1, 2, 3):
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
                    return json.loads(r.read().decode('utf-8'))
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504) and essai < 3: _tw.sleep(4 * essai); continue
                if len(wp_erreurs) < 5: wp_erreurs.append('HTTP %s' % e.code)
                raise ErreurWP('HTTP %s' % e.code)
            except Exception as e:
                if essai < 3: _tw.sleep(3 * essai); continue
                if len(wp_erreurs) < 5: wp_erreurs.append(type(e).__name__ + ' ' + str(e)[:80])
                raise ErreurWP(str(e))
    def nettoyer_synopsis(txt, maxi=900):
        t = re.sub(r'\[\d+\]', '', txt or ''); t = re.sub(r'\s*\n\s*', ' ', t); t = re.sub(r'\s+', ' ', t).strip()
        if len(t) <= maxi: return t
        cut = t[:maxi]; k = max(cut.rfind('. '), cut.rfind('! '), cut.rfind('? '))
        return (cut[:k + 1] if k > 300 else cut.rsplit(' ', 1)[0] + '…')
    def resume_wikipedia(nom):
        nn = norm(nom)
        if len(nn) < 3: return None
        for suffixe in (' manga', ' bande dessinée'):
            try:
                o = wp_get({'action': 'query', 'generator': 'search', 'gsrsearch': nom + suffixe, 'gsrlimit': 4, 'prop': 'description', 'gsrnamespace': 0})
            except ErreurWP: raise
            except Exception: continue
            pages = sorted((o.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
            for p in pages:
                titre = re.sub(r'\s*\([^)]*\)\s*$', '', p.get('title', ''))
                if norm(titre) != nn and not norm(titre).startswith(nn + ' '): continue          # le titre de la page doit être la série
                if not TYPE_OK.search((p.get('description') or '') + ' ' + p.get('title', '')): continue   # et c'est bien une œuvre (manga, BD, roman…)
                try:
                    x = wp_get({'action': 'query', 'prop': 'extracts', 'explaintext': 1, 'exsectionformat': 'wiki', 'pageids': p['pageid']})
                    texte = ((x.get('query') or {}).get('pages', {}).get(str(p['pageid'])) or {}).get('extract', '')
                except ErreurWP: raise
                except Exception: continue
                m = re.search(r'==\s*(Synopsis|Résumé|Histoire|Intrigue|Trame|Présentation)[^=\n]*==\s*([\s\S]*?)(?=\n==[^=])', texte, re.I)
                if m and len(m.group(2).strip()) > 120: return nettoyer_synopsis(m.group(2))
                intro = texte.split('\n==')[0].strip()
                if len(intro) > 150: return nettoyer_synopsis(intro, 600)
        return None
    try:
        noms = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
        livres = lire('ml_books', 'id,series_id,summary,extra')
        auj = _dtm.date.today(); limite = (auj - _dtm.timedelta(days=60)).isoformat()
        par_serie_wp = {}
        for b in livres:
            if (b.get('summary') or '').strip() or (b.get('extra') or {}).get('removed') or not b.get('series_id') or b['series_id'] not in noms: continue
            par_serie_wp.setdefault(b['series_id'], []).append(b)
        # séries dont aucun tome n'a été cherché sur Wikipédia depuis 60 jours
        a_chercher = [sid for sid, bl in par_serie_wp.items() if all((b.get('extra') or {}).get('wp', '') < limite for b in bl)]
        print('Wikipédia : %d série(s) sans résumé à chercher (jusqu’à %d ce passage).' % (len(a_chercher), MAX_WP))
        a_chercher = a_chercher[:MAX_WP]
        def chercher_wp(sid):
            try: r = resume_wikipedia(noms[sid])
            except ErreurWP: r = False          # erreur réseau : on ne marque pas la série comme cherchée
            _tw.sleep(0.5); return sid, r
        lot, trouves, traites, erreurs_wp = [], 0, 0, 0
        with concurrent.futures.ThreadPoolExecutor(2) as ex:
            for sid, texte in ex.map(chercher_wp, a_chercher):
                if texte is False: erreurs_wp += 1; continue
                traites += 1
                for b in par_serie_wp[sid]:
                    e = dict(b.get('extra') or {}, wp=auj.isoformat())
                    l = {'id': b['id'], 'extra': e}
                    if texte: l['summary'] = texte; l['extra'] = avec_src(e, summary='Wikipédia')
                    lot.append(l)
                trouves += 1 if texte else 0
                if len(lot) >= 200: envoyer('ml_books', [dict(x, **({} if 'summary' in x else {'summary': ''})) for x in lot], upsert=True); lot = []
        if lot: envoyer('ml_books', [dict(x, **({} if 'summary' in x else {'summary': ''})) for x in lot], upsert=True)
        print('Wikipédia : %d série(s) cherchée(s), %d résumé(s) trouvé(s), %d erreur(s) réseau (réessayées au prochain passage)%s.' % (traites, trouves, erreurs_wp, (' : ' + ', '.join(wp_erreurs)) if wp_erreurs else ''))
    except SystemExit as e:
        print('Wikipédia : arrêt (%s)' % str(e)[:160])


# ---------- Bubble (bubblebd.com) : statut (terminée / en cours) et nombre de tomes des séries de BD, comics et mangas ----------
# Le robots.txt de Bubble autorise ce type d'accès hors pages de recherche : on lit le plan du site (sitemaps) puis la page de la série, 2 s entre deux requêtes.
if cfg.get('internet', True) and os.environ.get('BUBBLE', '1') != '0':
    try:
        import time as _tb, html as _hb
        UAB = {'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)'}
        def bub(u):
            _tb.sleep(2)
            with urllib.request.urlopen(urllib.request.Request(u, headers=UAB), timeout=30) as r: return r.read().decode('utf-8', 'replace')
        def slug_nom(n): return norm(n).replace(' ', '-')
        sb = {s_['id']: s_ for s_ in lire('ml_series', 'id,name,total,pub_status')}
        ids_b = {b['series_id'] for b in lire('ml_books', 'series_id,kind') if b.get('kind') in ('bd', 'comics', 'manga') and b.get('series_id')}
        cibles_b = [sb[i] for i in ids_b if i in sb and not (sb[i].get('pub_status') or '').strip()][:int(os.environ.get('MAX_BUBBLE', '150') or 150)]
        print('Bubble : %d série(s) sans statut à chercher.' % len(cibles_b), flush=True)
        if cibles_b:
            urls_serie = {}
            for k in range(1, 13):
                try: xml_ = bub('https://www.bubblebd.com/sitemaps/sitemap-series-%d.xml' % k)
                except urllib.error.HTTPError as e:
                    print('Bubble : plan du site %d refusé (HTTP %s) : arrêt.' % (k, e.code), flush=True); urls_serie = None; break
                for u in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', xml_):
                    m_ = re.match(r'https://www\.bubblebd\.com/([^/]+)/serie/', u)
                    if m_: urls_serie.setdefault(m_.group(1), set()).add(u)
            lot_b, vus, ambigu, sans = [], 0, 0, 0
            for s_ in (cibles_b if urls_serie else []):
                us = urls_serie.get(slug_nom(s_['name']))
                if not us: sans += 1; continue
                if len(us) > 1: ambigu += 1; continue
                try: page = bub(list(us)[0])
                except Exception: continue
                vus += 1
                h1 = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S)
                if not h1 or norm(_hb.unescape(re.sub(r'<[^>]+>', ' ', h1.group(1)))) != norm(s_['name']): continue
                lignes = [l.strip() for l in _hb.unescape(re.sub(r'<[^>]+>', '\n', page)).split('\n') if l.strip()]
                statut = next((l for l in lignes[:150] if l in ('Terminée', 'En cours')), None)
                if not statut: continue
                n_ = next((int(m.group(1)) for l in lignes[:200] for m in [re.match(r'^(\d+) tomes?$', l)] if m), None)
                row = {'id': s_['id'], 'name': s_['name'], 'pub_status': 'finished' if statut == 'Terminée' else 'ongoing', 'total': s_.get('total') or (n_ if statut == 'Terminée' else None)}
                lot_b.append(row)
            if lot_b: envoyer('ml_series', lot_b, upsert=True)
            print('Bubble : %d série(s) mise(s) à jour (%d page(s) lues, %d sans page, %d ambiguës ignorées).' % (len(lot_b), vus, sans, ambigu), flush=True)
    except SystemExit as e:
        print('Bubble : arrêt (%s)' % str(e)[:160])
    except Exception as e:
        print('Bubble : erreur (%s)' % str(e)[:160], flush=True)


# ---------- Séries de BD / comics : statut (en cours / terminée) et nombre d'albums via Wikipédia + Wikidata (AniList ne couvre que les mangas) ----------
if cfg.get('internet', True) and os.environ.get('WIKIPEDIA', '1') != '0' and 'wp_get' in globals():
    try:
        sbd = {s_['id']: s_ for s_ in lire('ml_series', 'id,name,total,pub_status')}
        ids_bd = {b['series_id'] for b in lire('ml_books', 'series_id,kind') if b.get('kind') in ('bd', 'comics') and b.get('series_id')}
        cibles_bd = [sbd[i] for i in ids_bd if i in sbd and not (sbd[i].get('pub_status') or '').strip()]
        print('BD : %d série(s) sans statut à chercher sur Wikipédia / Wikidata.' % len(cibles_bd))
        def wd_get(qid):
            u = 'https://www.wikidata.org/w/api.php?format=json&action=wbgetentities&props=claims&ids=' + qid
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return json.loads(r.read().decode('utf-8'))
        def statut_bd(nom):
            nn = norm(nom)
            if len(nn) < 3: return None
            o = wp_get({'action': 'query', 'generator': 'search', 'gsrsearch': nom + ' bande dessinée', 'gsrlimit': 4, 'prop': 'pageprops|description', 'ppprop': 'wikibase_item', 'gsrnamespace': 0})
            for p in sorted((o.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 99)):
                titre = re.sub(r'\s*\([^)]*\)\s*$', '', p.get('title', ''))
                if norm(titre) != nn and not norm(titre).startswith(nn + ' '): continue
                if not re.search(r'bande dessin|comics|s[ée]rie (de )?(bd|b\.d)|album|roman graphique', (p.get('description') or '') + ' ' + p.get('title', ''), re.I): continue
                total, fin = None, False
                print('BD diag : page « %s » (%s)' % (p.get('title'), (p.get('description') or '')[:60]), flush=True)
                qid = (p.get('pageprops') or {}).get('wikibase_item')
                if qid:
                    try:
                        cl = ((wd_get(qid).get('entities') or {}).get(qid) or {}).get('claims') or {}
                        for c in cl.get('P2437', []):
                            try: total = int(float(c['mainsnak']['datavalue']['value']['amount']))
                            except Exception: pass
                        fin = bool(cl.get('P582'))
                    except Exception: pass
                try:
                    x = wp_get({'action': 'parse', 'pageid': p['pageid'], 'prop': 'wikitext', 'section': 0})
                    w = ((x.get('parse') or {}).get('wikitext') or {}).get('*', '')
                except ErreurWP: raise
                except Exception: w = ''
                if total is None:
                    m = re.search(r'\|\s*(?:nombre\s+d.?albums|nombre\s+de\s+tomes|nb\.?\s*albums|albums|tomes|volumes)\s*=\s*(\d+)', w, re.I)
                    if m: total = int(m.group(1))
                if not fin and re.search(r'\|\s*(?:fin|date\s+de\s+fin)\s*=\s*[^\n|]*\d{4}', w, re.I): fin = True
                if not fin and re.search(r'\|\s*statut\s*=\s*[^\n|]*(termin|achev|fini)', w, re.I): fin = True
                en_cours = bool(re.search(r'\|\s*(?:fin|date\s+de\s+fin)\s*=\s*(?:en\s+cours|\s*(?:\||\n))|\|\s*statut\s*=\s*[^\n|]*en\s+cours', w, re.I))
                print('BD diag : %s -> wikidata=%s total=%s fin=%s' % (nom, qid, total, fin), flush=True)
                if fin: return {'pub_status': 'finished', 'total': total}
                if en_cours: return {'pub_status': 'ongoing'}
                return {}
            return None
        lot_bd, ok_bd, err_bd = [], 0, 0
        for s_ in cibles_bd[:100]:
            try: r = statut_bd(s_['name'])
            except ErreurWP: err_bd += 1; continue
            except Exception: err_bd += 1; continue
            _tw.sleep(0.5)
            if r is None: print('BD diag : %s -> aucune page de BD trouvée' % s_['name'], flush=True)
            if r and r.get('pub_status'):
                row = {'id': s_['id'], 'name': s_['name'], 'pub_status': r['pub_status'], 'total': s_.get('total') or r.get('total')}   # mêmes colonnes pour toutes les lignes
                lot_bd.append(row); ok_bd += 1
        if lot_bd: envoyer('ml_series', lot_bd, upsert=True)
        print('BD : %d série(s) mise(s) à jour (statut%s), %d erreur(s).' % (ok_bd, ' et nombre d\'albums si connu', err_bd))
    except SystemExit as e:
        print('BD : arrêt (%s)' % str(e)[:160])


# ---------- Sous-genre des romans : Google Books (catégories), BnF (sujets, sans quota), puis résumé ----------
if cfg.get('internet', True) and os.environ.get('SOUSGENRE', '1') != '0':
    try:
        import time as _tw, xml.etree.ElementTree as _ET
        MAX_SG = int(os.environ.get('MAX_SOUSGENRE', '600') or 600)
        def deviner_sub(txt):
            t = ' ' + norm(txt) + ' '
            for sub, motifs in (
                    ('horreur', ('horreur', 'horror', 'epouvante', ' gore ')),
                    ('erotique', ('erotic', 'erotique', 'bdsm')),
                    ('superheros', ('super heros', 'superhero', 'superheros')),
                    ('fantasy', ('fantasy', 'fantastique', 'paranormal')),
                    ('postapo', ('post apocalyp', 'postapocalyp', 'apocalyp')),
                    ('steampunk', ('steampunk',)),
                    ('sf', ('science fiction', ' sf ', 'dystop', 'cyberpunk')),
                    ('espionnage', ('espionnage', ' spy ', 'espion')),
                    ('policierhisto', ('historical mystery', 'historical thriller', 'policier historique', 'polar historique')),
                    ('policier', ('thriller', 'suspense', 'mystery', 'detective', 'policier', 'crime', ' noir ')),
                    ('chicklit', ('chick lit', 'feel good', 'comedie romantique', 'romantic comedy')),
                    ('romance', ('romance', 'love stor', 'sentimental', 'roman d amour', 'romans d amour')),
                    ('ya', ('young adult', ' ya ')),
                    ('jeunesse', ('juvenile', 'jeunesse', 'children', 'enfant')),
                    ('uchronie', ('uchronie', 'alternate history', 'alternative history')),
                    ('saga', ('saga familiale', 'family saga')),
                    ('historique', ('historical', 'roman historique', 'romans historiques')),
                    ('guerre', (' war ', 'guerre', 'military', 'militaire')),
                    ('epistolaire', ('epistolaire', 'epistolary')),
                    ('classique', ('classique', 'classics', ' classic ')),
                    ('western', ('western', 'far west')),
                    ('mythologie', ('mythologi', 'mythology', 'fairy tale', 'legende')),
                    ('humour', ('humour', 'humor', 'satire', 'comic fiction')),
                    ('terroir', ('terroir', 'roman regional', 'regional fiction')),
                    ('contemporain', ('contemporain', 'contemporary', 'litterature generale', 'general fiction')),
                    ('poesie', ('poesie', 'poetry', 'poeme', 'theatre', ' play ', ' plays ')),
                    ('psychologie', ('psycholog',)),
                    ('sante', ('sante', 'medecine', 'medical', ' health ', 'nutrition')),
                    ('devperso', ('developpement personnel', 'self help', 'bien etre')),
                    ('biographie', ('biograph', 'autobiograph', 'memoires', 'temoignage', 'memoir')),
                    ('aventure', ('aventure', 'adventure', 'survival')),
                    ('nouvelles', ('nouvelles', 'short stories', 'recueil', 'anthology')),
                    ('graphique', ('graphic novel', 'roman graphique')),
                    ('lightnovel', ('light novel',)),
                    ('philosophie', ('philosoph',)),
                    ('religion', ('religion', 'spiritualit', 'theolog', ' bible ')),
                    ('sciences', ('science nature', 'science ', 'sciences', 'physique', 'biologie', 'astronomie', 'vulgarisation')),
                    ('voyage', ('travel', 'recit de voyage', 'carnet de voyage')),
                    ('art', ('beaux arts', ' art ', 'peinture', 'photograph', 'architecture')),
                    ('cuisine', ('cuisine', 'cooking', 'recette', 'gastronom')),
                    ('droit', ('droit', ' law ', 'fiscal', 'juridique')),
                    ('economie', ('economi', 'gestion', 'management', 'business', 'finance', 'marketing')),
                    ('informatique', ('informatique', 'computer', 'programming', 'programmation', 'software')),
                    ('sport', (' sport ', ' sports ', 'football', 'rugby', 'cyclisme', 'running', 'fitness')),
                    ('nature', ('animaux', 'animals', 'ecologie', 'ornitholog', 'botanique', ' nature ')),
                    ('jardinage', ('jardin', 'gardening', 'loisirs creatifs', 'bricolage', 'crafts', ' diy ', 'tricot', 'couture')),
                    ('education', ('education', 'pedagogie', 'enseignement', 'scolaire', 'parascolaire', 'study aids')),
                    ('politique', ('politi', 'sociolog')),
                    ('livrejeu', ('livre jeu', 'gamebook', 'game book', 'dont vous etes le heros', 'jeu de role')),
                    ('activites', ('coloriage', 'activites', 'activity book', 'mots croises', 'sudoku', 'cahier de vacances')),
                    ('dico', ('dictionnaire', 'encyclop', 'dictionary', 'lexique', ' atlas ')),
                    ('pratique', ('guide pratique', 'how to', 'manuel', 'mode d emploi')),
                    ('histoire', (' history ', 'histoire de', 'histoire du', 'histoire des')),
                    ('essai', ('essai', 'essay', 'document'))):
                if any(m in t for m in motifs): return sub
            return ''
        INDICES = {'policier': r'enquete|meurtre|assassin|detective|commissaire|tueur|crime|cadavre|police|disparition|suspect', 'fantasy': r'magie|magique|sorcier|sorciere|dragon|royaume|elfe|prophetie|epee|demon|vampire|sortil',
                   'sf': r'vaisseau|galaxie|planete|robot|intelligence artificielle|extraterrestre|cyber|androide', 'romance': r'amour|desir|passion|seduction|sexe|couple|coeur|amants?|attirance|romance',
                   'historique': r'xviie|xviiie|xixe|moyen age|seconde guerre|premiere guerre|revolution francaise', 'jeunesse': r'collegien|lycee|adolescent|ecole de magie',
                   'biographie': r"biograph|autobiograph|memoires|temoignage|souvenirs d|portrait de|la vie d[e' ]|destin de|ce livre raconte",
                   'histoire': r"monarchie|regne|dynastie|empire|republique|historien|siecle|l'histoire|l histoire",
                   'sciences': r'scientifique|chercheurs?|decouverte|physique|biologie|cerveau|evolution|climat|especes?',
                   'cuisine': r'recettes?|cuisine|ingredients|gastronom',
                   'sante': r'maladie|medecin|therapie|symptome|patients?|sante',
                   'economie': r'entreprises?|economi|investissement|finance|gestion',
                   'politique': r'gouvernement|election|democratie|politique|societe'}
        def deviner_resume(txt):
            t = ' ' + norm(txt) + ' '
            sc = sorted(((len(re.findall(rx, t)), k) for k, rx in INDICES.items()), reverse=True)
            return sc[0][1] if sc[0][0] >= 5 and sc[0][0] - (sc[1][0] if len(sc) > 1 else 0) >= 3 else ''   # très prudent : 5 indices au moins et 3 de plus que le suivant, sinon on laisse vide
        def sujets_bnf(isbn):
            try:
                u = 'https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=1&query=' + urllib.parse.quote('bib.isbn any "%s"' % isbn)
                x = web(u, brut=True)
                if not x: return ''
                racine = _ET.fromstring(x); DC = '{http://purl.org/dc/elements/1.1/}'
                return ' / '.join((e.text or '').strip() for e in racine.iter() if e.tag in (DC + 'subject', DC + 'type') and e.text)
            except Exception: return ''
        auj = _dtm.date.today(); limite_sg = (auj - _dtm.timedelta(days=60)).isoformat()
        etat_sg = lire('ml_books', 'id,title,authors,isbn,kind,tags,summary,extra')
        cibles = [b for b in etat_sg if b.get('kind') == 'roman' and not (b.get('extra') or {}).get('sub') and (b.get('extra') or {}).get('subtry', '') < limite_sg][:MAX_SG]
        lot, trouves, traites, erreurs, google_ok = [], 0, 0, 0, not gdown[0]
        for b in cibles:
            isbn = re.sub(r'[^0-9Xx]', '', b.get('isbn') or ''); cats = ''
            if google_ok and gbudget[0] <= 0: google_ok = False
            if google_ok:
                gbudget[0] -= 1
                if isbn: q = 'isbn:' + isbn
                elif b.get('title'): q = 'intitle:"%s"' % b['title'].replace('"', '') + (' inauthor:"%s"' % b['authors'].split(',')[0].strip().replace('"', '') if b.get('authors') else '')
                else: q = ''
                if q:
                    j = web('https://www.googleapis.com/books/v1/volumes?maxResults=3&q=%s%s' % (urllib.parse.quote(q), '&key=' + GKEY if GKEY else ''))
                    if j is None or 'error' in j:
                        erreurs += 1
                        if erreurs >= 8: google_ok = False; print('Sous-genre : Google limité, on continue avec la BnF et les résumés.')
                    else:
                        erreurs = 0
                        cats = ' '.join(' / '.join((it.get('volumeInfo') or {}).get('categories') or []) for it in (j.get('items') or [])[:2] if isbn or norm(b['title']) in norm((it.get('volumeInfo') or {}).get('title')))
                    _tw.sleep(0.25)
            g = deviner_sub(cats + ' ' + (b.get('tags') or ''))
            if not g and isbn:
                g = deviner_sub(sujets_bnf(isbn)); _tw.sleep(0.3)
            if not g: g = deviner_resume((b.get('summary') or '') + ' ' + (b.get('title') or ''))
            e = dict(b.get('extra') or {}, subtry=auj.isoformat())
            if g: e['sub'] = g; trouves += 1
            lot.append({'id': b['id'], 'extra': e}); traites += 1
            if len(lot) >= 200: envoyer('ml_books', lot, upsert=True); lot = []
        if lot: envoyer('ml_books', lot, upsert=True)
        print('Sous-genre des romans : %d roman(s) cherché(s), %d sous-genre(s) trouvé(s).' % (traites, trouves))
    except SystemExit as e:
        print('Sous-genre : arrêt (%s)' % str(e)[:160])
