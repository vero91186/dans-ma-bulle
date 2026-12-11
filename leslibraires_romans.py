# Compléter les romans avec leslibraires.fr (titre, auteur, éditeur, date, ISBN, pages, couverture, résumé, rayon → sous-genre).
# La fiche leslibraires est retrouvée par l'ISBN (adresse /livre/<ISBN>, autorisée par leur robots.txt ; leur page de recherche, elle, est interdite aux robots).
# Roman sans ISBN : l'ISBN est cherché dans le catalogue de la BnF (titre + auteur), puis vérifié sur leslibraires (titre et auteur doivent correspondre).
# Les valeurs de la fiche sont REMPLACÉES (jamais de champ vidé). Essai à blanc par défaut (DRY_RUN=1). 5 s entre deux pages leslibraires (Crawl-delay du site).
import html, json, os, re, sys, time, unicodedata, urllib.request, urllib.error, urllib.parse
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']
DRY = os.environ.get('DRY_RUN', '1') != '0'; MAX = int(os.environ.get('MAX_LIVRES', '10') or 10)
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; bibliotheque personnelle)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def call(method, path, body=None, token=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    req = urllib.request.Request(URL + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: t = r.read().decode(); return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        if e.code == 401 and token and not getattr(call, 'relogin', False):   # session expirée (~1 h) : reconnexion automatique
            call.relogin = True
            try:
                global tok; tok = call('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['BULLE_EMAIL'], 'password': os.environ['BULLE_PASSWORD']})['access_token']
                return call(method, path, body, token=tok, extra=extra)
            finally: call.relogin = False
        sys.exit('Erreur Supabase %s %s : %s' % (e.code, path, e.read().decode('utf-8', 'replace')[:300]))
tok = call('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['BULLE_EMAIL'], 'password': os.environ['BULLE_PASSWORD']})['access_token']
def lire(table, cols, filtre=''):
    out, start = [], 0
    while True:
        r = call('GET', '/rest/v1/%s?select=%s%s&order=id&offset=%d&limit=1000' % (table, cols, filtre, start), token=tok); out += r
        if len(r) < 1000: return out
        start += 1000
def ascii_(s): return unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode()
VIDES = {'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'the', 'of', 'and', 'tome', 'vol', 'volume', 'roman', 'en', 'au', 'aux', 'a'}
def mots(s): return set(w for w in re.sub(r'[^a-z0-9 ]', ' ', ascii_(s).lower()).split() if len(w) > 1 and w not in VIDES)
def texte(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', h or ''))).replace('´', "'").strip()   # « qu´elle » → « qu'elle »
_dernier = [0.0]; panne = [False]
def get(u, delai=5.0):
    """delai : pause minimale entre deux pages du même site (leslibraires demande 5 s)."""
    attente = _dernier[0] + delai - time.time()
    if attente > 0: time.sleep(attente)
    for essai in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=15) as r:
                _dernier[0] = time.time(); return r.status, r.geturl(), r.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            _dernier[0] = time.time()
            if e.code in (429, 503) and essai < 2: print('    (leslibraires répond %s, nouvel essai dans %d s)' % (e.code, (4, 15)[essai]), flush=True); time.sleep((4, 15)[essai]); continue   # site surchargé : courte pause puis nouvel essai
            return e.code, u, ''
        except Exception:
            _dernier[0] = time.time()
            if essai < 2: print('    (leslibraires ne répond pas, nouvel essai)', flush=True); time.sleep(3); continue
            return 0, u, ''
def isbn13(e):
    e = re.sub(r'[^0-9Xx]', '', e or '').upper()
    if len(e) == 10:   # ISBN-10 → ISBN-13
        e = '978' + e[:9]; e += str((10 - sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(e)) % 10) % 10)
    return e if len(e) == 13 and e.isdigit() and e[:3] in ('978', '979') else ''
def fiche_ll(ean):
    """Lit la fiche leslibraires.fr d'un ISBN (ou d'une adresse /livre/… collée à la main). None si le livre n'y est pas."""
    c, fin, h = get(('https://www.leslibraires.fr' + re.sub(r'^https?://(?:www\.)?leslibraires\.fr', '', ean).split('?')[0].split('#')[0]) if '/livre/' in ean else 'https://www.leslibraires.fr/livre/%s/' % ean)
    if c in (0, 429, 503): panne[0] = True   # leslibraires ne répond pas (pas un vrai « introuvable »)
    if c != 200 or '/livre/' not in fin or 'product-details' not in h: essais.append('leslibraires %s → %s' % (ean, c or 'erreur')); return None
    d = {'url': fin.split('?')[0], 'isbn': ''}
    m = re.search(r'itemprop="gtin13"[^>]*>\s*(\d{13})', h) or re.search(r'itemprop="gtin13" content="(\d{13})"', h); d['isbn'] = m.group(1) if m else ean
    fil = []
    for x in re.findall(r'(?is)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', h):
        try:
            o = json.loads(x)
            for b in (o if isinstance(o, list) else [o]):
                if isinstance(b, dict) and b.get('@type') == 'BreadcrumbList':
                    noms = [e.get('name') for e in sorted(b.get('itemListElement') or [], key=lambda e: e.get('position', 0))]
                    if len(noms) >= 2 and noms[1] == 'Livres': fil = noms; break
                    if not fil: fil = noms
        except Exception: pass
    d['nom'] = (fil[-1] if fil else '') or texte((re.search(r'(?s)<h1[^>]*>(.*?)</h1>', h) or [None, ''])[1])
    d['sous_titre'] = texte((re.search(r'(?s)product-details__subtitle">(.*?)</h2>', h) or [None, ''])[1])
    rayons = fil[2:-1] if len(fil) >= 4 and fil[1] == 'Livres' else []
    d['rayon'] = (rayons[1] if len(rayons) > 1 and rayons[0].startswith('Littérature') else rayons[0]) if rayons else ''   # « Policier & Thriller », « Science-fiction, Fantastique & Fantasy »… (pour la littérature générale, le niveau suivant)
    d['rayons'] = rayons
    au = re.search(r'(?s)product-details__author"[^>]*>(.*?)</h2>', h)
    d['auteurs'] = [texte(a) for a in re.findall(r'(?s)<a[^>]*>(.*?)</a>', au.group(1))] if au else []   # « De … » (les traducteurs sont à part)
    if au and not d['auteurs'] and texte(au.group(1)): d['auteurs'] = [x.strip() for x in re.split(r'\s*(?:,|;| et )\s*', re.sub(r'^De\s+', '', texte(au.group(1)))) if x.strip()]   # auteur écrit sans lien
    if not d['auteurs']:   # autre mise en page : liens « author » de la page, sans les traducteurs/illustrateurs
        h2 = re.split(r'(?i)Traduit par|Illustr', h, maxsplit=1)[0]
        d['auteurs'] = list(dict.fromkeys(texte(a) for a in re.findall(r'(?s)<a[^>]*itemprop="author"[^>]*>(.*?)</a>', h2) if texte(a)))
    if not d['auteurs'] and os.environ.get('DEBUG'): print('    [debug auteur]', re.sub(r'\s+', ' ', (re.search(r'(?s)<h1.{0,1500}', h) or [''])[0])[:1500], flush=True)
    d['auteur'] = ', '.join(d['auteurs'])
    m = re.search(r'(?s)itemprop="publisher"[^>]*>(.*?)</', h); d['editeur'] = texte(m.group(1)) if m else ''
    m = re.search(r'itemprop="datePublished"[^>]*datetime="([\d-]+)"', h); d['date'] = m.group(1) if m else ''
    m = re.search(r'itemprop="numberOfPages"[^>]*>\s*(\d+)', h); d['pages'] = int(m.group(1)) if m else 0
    m = re.search(r'<img[^>]*itemprop="image"[^>]*src="([^"]+)"', h); d['cover'] = ('https:' + m.group(1) if m.group(1).startswith('//') else m.group(1)) if m else ''
    if 'placeholder' in d['cover'] or 'no-cover' in d['cover'] or 'static.leslibraires.fr' in d['cover']: d['cover'] = ''   # image « pas de couverture » du site
    m = re.search(r'(?s)<p itemprop="description">(.*?)</p>\s*</div>', h) or re.search(r'(?s)itemprop="description">(.*?)</div>', h)
    d['resume'] = texte(re.sub(r'(?i)<br\s*/?>', '\n', m.group(1)))[:4000] if m else ''
    m = re.search(r'(?s)Série</th>\s*<td>\s*<a[^>]*>(.*?)</a>\s*\((\d+)\)', h); d['serie'], d['serie_tome'] = (texte(m.group(1)), int(m.group(2))) if m else ('', 0)
    m = re.search(r'(?s)Série</th>\s*<td>\s*<a[^>]*href="(/serie/[^"]+)"', h); d['serie_url'] = m.group(1) if m else ''
    m = re.search(r'itemprop="inLanguage"[^>]*content="(\w+)"', h); d['langue'] = m.group(1) if m else ''
    return d
def bnf_isbns(titre, auteur):
    """ISBN de livres imprimés trouvés au catalogue de la BnF pour ce titre et cet auteur (du plus récent au plus ancien)."""
    nom = sorted(mots(auteur.split(',')[0]), key=len)[-1:] if auteur else []
    mt = ' '.join(sorted(mots(titre), key=len, reverse=True)[:5])
    if not mt: return []
    q = 'bib.title all "%s"' % mt + (' and bib.author all "%s"' % nom[0] if nom else '') + ' and bib.doctype any "a"'
    c, _, x = get('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=20&query=' + urllib.parse.quote(q), delai=1.5)
    if c != 200: essais.append('BnF → %s' % (c or 'erreur')); return []
    out = []
    for rec in re.findall(r'(?s)<oai_dc:dc[^>]*>(.*?)</oai_dc:dc>', x):
        if 'texte imprimé' not in rec.lower(): continue
        an = re.search(r'<dc:date>\D*(\d{4})', rec); an = int(an.group(1)) if an else 0
        for i in re.findall(r'<dc:identifier>ISBN\s*([0-9Xx-]+)', rec):
            e = isbn13(i)
            if e: out.append((an, e))
    vus = []
    for an, e in sorted(out, reverse=True):
        if e not in vus: vus.append(e)
    if not vus: essais.append('BnF : aucun ISBN pour « %s » / %s' % (mt, ' '.join(nom) or '?'))
    return vus
GKEY = os.environ.get('GOOGLE_BOOKS_KEY', '').strip()
def autres_isbns(titre, auteur, tome=0):
    """ISBN proposés par Google Books (clé) et Open Library pour ce titre et cet auteur, titre et auteur déjà vérifiés (livres récents ou absents de la BnF)."""
    out = []
    nom = sorted(mots(auteur.split(',')[0]), key=len)[-1:] if auteur else []
    def ok(t, a): return meme_titre(titre, t) and (not nom or nom[0] in mots(a))
    if GKEY:
        q = 'intitle:%s' % titre + (' inauthor:%s' % nom[0] if nom else '')
        c, _, x = get('https://www.googleapis.com/books/v1/volumes?maxResults=20&printType=books&q=' + urllib.parse.quote(q) + '&key=' + GKEY, delai=1.0)
        if c == 200:
            for it in (json.loads(x).get('items') or []):
                v = it.get('volumeInfo') or {}; t = (v.get('title') or '') + ' ' + (v.get('subtitle') or '')
                if not ok(t, ' '.join(v.get('authors') or [])): continue
                if tome and not re.search(r'(?<!\d)0*%d(?!\d)' % tome, t): continue
                for i in v.get('industryIdentifiers') or []:
                    e = isbn13(i.get('identifier')) if i.get('type') in ('ISBN_13', 'ISBN_10') else ''
                    if e: out.append(e)
        else: essais.append('Google Books → %s' % (c or 'erreur'))
    c, _, x = get('https://openlibrary.org/search.json?limit=10&fields=title,subtitle,author_name,isbn&title=' + urllib.parse.quote(titre) + ('&author=' + urllib.parse.quote(nom[0]) if nom else ''), delai=1.0)
    if c == 200:
        for v in json.loads(x).get('docs') or []:
            t = (v.get('title') or '') + ' ' + (v.get('subtitle') or '')
            if not ok(t, ' '.join(v.get('author_name') or [])): continue
            if tome and not re.search(r'(?<!\d)0*%d(?!\d)' % tome, t): continue
            out += [e for e in (isbn13(i) for i in v.get('isbn') or []) if e]
    vus = []
    for e in sorted(out, key=lambda e: not e.startswith(('9782', '97910', '97911', '97912'))):   # ISBN français d'abord
        if e not in vus: vus.append(e)
    if not vus: essais.append('Google Books / Open Library : aucun ISBN')
    return vus
TT = re.compile(r'\s*[-–—,:(]?\s*(?:tome|vol\.?|volume|t\.?)\s*\d+.*$', re.I)
def meme_titre(a, b):
    ma, mb = mots(TT.sub('', a or '')), mots(b)
    return bool(ma) and (ma <= mb or (len(ma & mb) >= max(2, int(0.7 * len(ma)))))
def meme_auteur(a, b): return bool(mots(a) & mots(b))
def chercher(b, serie_nom):
    """Fiche leslibraires du roman : d'abord par son ISBN, sinon par un ISBN trouvé à la BnF (titre + auteur vérifiés)."""
    global essais; essais = []; panne[0] = False
    e = isbn13(b.get('isbn'))
    if e:
        d = fiche_ll(e)
        if d:   # même ISBN : on vérifie quand même que le titre OU l'auteur correspond (sinon ISBN faux dans la fiche)
            fa = '' if re.search(r'inconnu|unknown', b.get('authors') or '', re.I) else (b.get('authors') or '')
            tf = TT.sub('', b.get('title') or '') or (b.get('title') or '')
            if meme_titre(tf, d['nom'] + ' ' + d['sous_titre'] + ' ' + d['serie']) or meme_titre(d['nom'], tf) or (fa and meme_auteur(d['auteur'], fa)) or (serie_nom and meme_titre(serie_nom, d['nom'] + ' ' + d['serie'])):
                if d['rayons'][:1] == ['BD, Comics & Manga']: essais.append('ISBN %s : c’est une BD sur leslibraires (adaptation ?), rien écrit' % e); return None
                d['via'] = 'ISBN de la fiche'; return d
            essais.append('ISBN %s : « %s » de %s, ni le titre ni l’auteur ne correspondent' % (e, d['nom'][:40], d['auteur'][:30] or '?'))
    titre = TT.sub('', b.get('title') or '').strip() or (b.get('title') or '')
    if serie_nom and b.get('tome') and mots(titre) <= mots(serie_nom): titre = serie_nom   # « Silo T02 » → cherché comme « Silo »
    auteur = '' if re.search(r'inconnu|unknown', b.get('authors') or '', re.I) else (b.get('authors') or '')
    if not auteur: essais.append('pas d’ISBN ni d’auteur : recherche impossible'); return None
    bnf_ = bnf_isbns(titre, auteur)[:8 if b.get('tome') else 4]; vus_ = set(bnf_) | {e}
    def candidats():   # d'abord la BnF ; Google Books / Open Library seulement si la BnF n'a rien donné de bon (livres récents, petits éditeurs)
        yield from bnf_
        for i in [x for x in autres_isbns(titre, auteur, int(b.get('tome') or 0) if serie_nom else 0) if x not in vus_][:4]: yield i
    for i in candidats():
        if i == e or panne[0]: continue
        d = fiche_ll(i)
        if not d: continue
        sans_auteur = not d['auteur'].strip()   # fiche leslibraires sans auteur : on n'accepte que si le titre correspond exactement (dans les deux sens)
        if sans_auteur and not (meme_titre(titre, d['nom'] + ' ' + d['sous_titre']) and meme_titre(d['nom'], titre)): essais.append('%s : sans auteur et titre « %s » différent' % (i, d['nom'][:40])); continue
        if not sans_auteur and not meme_auteur(d['auteur'], auteur): essais.append('%s : auteur « %s » ≠ fiche' % (i, d['auteur'][:30])); continue
        if not (meme_titre(titre, d['nom'] + ' ' + d['sous_titre'] + ' ' + d['serie'])): essais.append('%s : titre « %s » ≠ fiche' % (i, d['nom'][:40])); continue
        if b.get('tome') and d['serie_tome'] and d['serie_tome'] != int(b['tome']): essais.append('%s : tome %s ≠ %s' % (i, d['serie_tome'], b['tome'])); continue
        if d['rayons'][:1] == ['BD, Comics & Manga']: essais.append('%s : BD, pas un roman' % i); continue
        if i not in bnf_:   # ISBN venu de Google Books / Open Library : contrôle plus strict (même titre dans les deux sens + même nom de famille)
            nf = [w for w in re.sub(r'[^a-z0-9 ]', ' ', ascii_(auteur.split(',')[0]).lower()).split() if len(w) > 1][-1:]   # nom de famille = dernier mot (« Claudia Lupien » → lupien)
            if not (meme_titre(d['nom'], titre) and meme_titre(titre, d['nom'] + ' ' + d['sous_titre']) and nf and nf[0] in mots(d['auteur'])): essais.append('%s : « %s » de %s, pas assez sûr' % (i, d['nom'][:40], d['auteur'][:30] or '?')); continue
        d['via'] = 'ISBN trouvé à la BnF' if i in bnf_ else 'ISBN trouvé sur Google Books / Open Library'; return d
    return None


COLS_PLEINES = 'id,title,series_id,tome,authors,isbn,summary,publisher,pubdate,pages,cover,extra'
_LID = os.environ.get('LIVRE_ID', '').strip(); _SID = os.environ.get('SERIE_ID', '').strip()
_flt = '&kind=eq.roman' + ('&id=eq.' + urllib.parse.quote(_LID) if _LID else '&series_id=eq.' + urllib.parse.quote(_SID) if _SID else '')   # un livre ou une série : on ne lit que lui (bien plus rapide)
tous = lire('ml_books', 'id,title,series_id,tome,status,ll:extra->leslibraires,le:extra->leslibraires_essai', _flt)
_sids = sorted({str(b['series_id']) for b in tous if b.get('series_id')})
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name', '&id=in.(%s)' % ','.join('"%s"' % urllib.parse.quote(x) for x in _sids))} if _sids and (_LID or _SID) else ({} if (_LID or _SID) else {s['id']: s['name'] for s in lire('ml_series', 'id,name')})
for _b in tous: _b['extra'] = {k: v for k, v in (('leslibraires', _b.pop('ll', None)), ('leslibraires_essai', _b.pop('le', None))) if v}
livres = [b for b in tous if b.get('status') != 'wish' and (b.get('title') or '').strip()]
TITRE = os.environ.get('TITRE', '').strip().lower(); LIVRE_ID = os.environ.get('LIVRE_ID', '').strip(); SERIE_ID = os.environ.get('SERIE_ID', '').strip()
if LIVRE_ID: cibles = [b for b in tous if b['id'] == LIVRE_ID]
elif SERIE_ID: cibles = [b for b in livres if str(b.get('series_id')) == SERIE_ID]
elif TITRE: cibles = [b for b in livres if TITRE in ((b.get('title') or '') + ' ' + series.get(b.get('series_id'), '')).lower()]
elif os.environ.get('REESSAYER') == '1': cibles = [b for b in livres if not b['extra'].get('leslibraires') and b['extra'].get('leslibraires_essai') and not re.search(r'buffy', series.get(b.get('series_id'), '') or '', re.I)]   # Buffy (romans Fleuve noir épuisés, sans ISBN) : laissé de côté à sa demande ; on le relance seul avec TITRE=buffy   # repasser les romans « sans résultat »
else: cibles = [b for b in livres if not b['extra'].get('leslibraires') and not b['extra'].get('leslibraires_essai')]
cibles.sort(key=lambda b: ((series.get(b.get('series_id'), '') or b.get('title') or '').lower(), int(b.get('tome') or 0)))   # ordre : série / titre (A→Z) puis tome
print('%d roman(s) ; %d à traiter dans cette sélection ; on en traite %d.' % (len(livres), len(cibles), min(MAX, len(cibles))), flush=True)
LIEN = os.environ.get('LIEN', '').strip(); LIENS = {}   # lien leslibraires collé à la main (avec LIVRE_ID) : lu directement, sans contrôle ; si c'est un tome 1, les autres tomes de la série suivent
if LIEN and LIVRE_ID and cibles:
    b0 = cibles[0]; LIENS[b0['id']] = LIEN
    if b0.get('series_id') and int(b0.get('tome') or 0) == 1:
        serie_l = lire('ml_books', 'id,title,series_id,tome,status,ll:extra->leslibraires,le:extra->leslibraires_essai', '&kind=eq.roman&series_id=eq.' + urllib.parse.quote(str(b0['series_id'])))
        for _b in serie_l: _b['extra'] = {k: v for k, v in (('leslibraires', _b.pop('ll', None)), ('leslibraires_essai', _b.pop('le', None))) if v}
        autres = sorted([x for x in serie_l if x.get('status') != 'wish' and x.get('series_id') == b0.get('series_id') and x['id'] != b0['id'] and x.get('tome')], key=lambda x: int(x['tome']))
        if autres:
            d0 = fiche_ll(LIEN); vus = set()
            if d0 and d0.get('serie_url'):
                _c, _f, hs = get('https://www.leslibraires.fr' + d0['serie_url'])
                voulus = {int(x['tome']): x for x in autres}
                for u in list(dict.fromkeys(re.findall(r'href="(/livre/\d+-[^"#?]+)"', hs)))[:80]:
                    if not voulus: break
                    dx = fiche_ll(u)
                    if dx and dx['serie_tome'] in voulus and dx['serie_tome'] not in vus: vus.add(dx['serie_tome']); LIENS[voulus.pop(dx['serie_tome'])['id']] = dx['url']
                print('Série leslibraires « %s » : %d autre(s) tome(s) retrouvé(s) sur %d.' % (d0.get('serie') or '?', len(vus), len(autres)), flush=True)
            cibles = [b0] + [x for x in autres if x['id'] in LIENS]; MAX = max(MAX, len(cibles))
lot = cibles[:MAX]
for i in range(0, len(lot), 50):   # fiches complètes des seuls romans traités (économie de données Supabase)
    ids = ','.join('"%s"' % x['id'] for x in lot[i:i + 50])
    pleins = {r['id']: r for r in call('GET', '/rest/v1/ml_books?select=%s&id=in.(%s)' % (COLS_PLEINES, ids), token=tok)}
    for x in lot[i:i + 50]: x.update(pleins.get(x['id'], {}))
sur = introuvable = pannes = 0; plan = []; aujourdhui = time.strftime('%Y-%m-%d')
def ecrire(bid, maj):
    if DRY: return
    call('PATCH', '/rest/v1/ml_books?id=eq.%s' % bid, maj, token=tok, extra={'Prefer': 'return=minimal'})
for n, b in enumerate(lot, 1):
    snom = series.get(b.get('series_id'), '')
    d = None
    if b['id'] in LIENS:
        essais = []; d = fiche_ll(LIENS[b['id']])
        if d: d['via'] = 'lien collé à la main'
    if not d: d = chercher(b, snom)
    if not d and panne[0]:   # leslibraires ne répond pas : on n'écrit rien (le roman sera repris au prochain lot)
        pannes += 1; print('  … %-40s : leslibraires ne répond pas, rien écrit' % (b.get('title') or '')[:40], flush=True)
        if pannes >= 3: print('leslibraires ne répond plus (3 romans de suite) : arrêt du lot, à relancer plus tard.', flush=True); break
        continue
    pannes = 0
    if not d:
        introuvable += 1; ex = dict(b.get('extra') or {}); ex['leslibraires_essai'] = {'date': aujourdhui, 'resultat': 'introuvable'}
        ecrire(b['id'], {'extra': ex}); print('  ? %-40s : introuvable ; %s' % ((b.get('title') or '')[:40], ' | '.join(essais) or '-'), flush=True); continue
    sur += 1; maj = {}; ancien = {}
    def remplacer(champ, valeur):
        if valeur not in (None, '', 0) and valeur != b.get(champ): ancien[champ] = b.get(champ); maj[champ] = valeur   # leslibraires remplace la valeur de la fiche, mais ne vide jamais un champ
    ed = d['editeur']
    if ed and ed == ed.upper() and len(ed) > 3:   # éditeur en MAJUSCULES (parfois tronqué) sur leslibraires : on garde celui de la fiche s'il existe
        ed = '' if (b.get('publisher') or '').strip() else ed.title()
    remplacer('summary', d['resume']); remplacer('publisher', ed); remplacer('pubdate', d['date']); remplacer('isbn', d['isbn']); remplacer('pages', d['pages'])
    if '/storage/v' not in (b.get('cover') or ''): remplacer('cover', d['cover'])   # une couverture que tu as toi-même enregistrée est gardée
    fa = b.get('authors') or ''
    _nf = [w for w in re.sub(r'[^a-z0-9 ]', ' ', ascii_(fa.split(',')[0]).lower()).split() if len(w) > 1][-1:]
    if d['auteurs'] and not (mots(fa) and any(mots(fa) <= mots(x) or mots(x) <= mots(fa) or _nf and _nf[0] in mots(x) for x in d['auteurs'])): remplacer('authors', d['auteurs'][0])   # même nom de famille : l'auteur de la fiche est gardé (« Claudia Lupien » ≠ « Lupien Sandra »)   # l'auteur de leslibraires remplace celui de la fiche (gardé s'il y figure déjà)
    if not b.get('series_id'):   # roman sans série : le titre de leslibraires remplace celui de la fiche (majuscule au début), seulement si c'est bien le même titre (accents, majuscules, sous-titre) ; avec un lien collé, il remplace aussi un titre différent (mais un sous-titre seul ne change pas le titre)
        t = re.sub(r'\s*\([^)]*\)\s*$', '', d['nom']).strip(); t = re.sub(r'\s*[,:]\s*roman\s*$', '', t, flags=re.I).strip()   # sans « (Dark Romance) », « , roman »
        if d['serie_tome']: t = re.sub(r'^%d\s*,\s*' % d['serie_tome'], '', t).strip()
        tf = TT.sub('', b.get('title') or '') or (b.get('title') or '')
        if t and len(t) > 1 and 'occasion' not in t.lower() and not re.search(r',\s*tome\s*\d', t, re.I) and (meme_titre(tf, t) and meme_titre(t, tf) or b['id'] in LIENS and not meme_titre(tf, t)): (None if (ascii_(t).lower() == ascii_(tf).lower() and (sum(ord(c) > 127 for c in t) < sum(ord(c) > 127 for c in tf) or len(t.split()) >= 2 and all(w[:1].isupper() for w in t.split() if w[:1].isalpha()))) else remplacer('title', t[0].upper() + t[1:]))   # pas de titre « Arrive A L'Heure » (accents perdus, Majuscules Partout)
    ex = dict(b.get('extra') or {}); ex.pop('leslibraires_essai', None)
    if d['rayon']: ex['subgenre'] = d['rayon']
    ex['leslibraires'] = {'url': d['url'], 'date': aujourdhui, 'rayons': d['rayons'], 'via': d['via']}
    maj['extra'] = ex; ecrire(b['id'], maj)
    cut = lambda v: (v[:45] + '…') if isinstance(v, str) and len(v) > 45 else v
    print('  ✓ %-40s (%s) → %s | rayon : %s' % ((b.get('title') or '')[:40], d['via'], {k: '%s ⇒ %s' % (cut(ancien.get(k)), cut(v)) for k, v in maj.items() if k != 'extra'} or 'rien (déjà identique)', d['rayon'] or '-'), flush=True)
print('Bilan : %d complétés, %d introuvables.' % (sur, introuvable), flush=True)
print('ESSAI À BLANC : rien n’a été écrit dans ta base.' if DRY else 'Écrit au fur et à mesure dans ta base.')
