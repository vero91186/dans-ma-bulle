# Compléter les TOMES de mangas avec Manga-News (résumé français, éditeur, date de parution, ISBN) — adresse déduite du titre de la série et du numéro de tome.
# Sécurité : on n'écrit QUE si l'auteur de la fiche correspond à celui de Manga-News, et en REMPLAÇANT les valeurs de la fiche par celles de Manga-News (jamais de champ vidé). Essai à blanc par défaut (DRY_RUN=1).
import html, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request, urllib.error
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']
DRY = os.environ.get('DRY_RUN', '1') != '0'; MAX = int(os.environ.get('MAX_TOMES', '10') or 10)
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def call(method, path, body=None, token=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    req = urllib.request.Request(URL + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r: t = r.read().decode(); return json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        if e.code == 401 and token and not getattr(call, 'relogin', False):   # la session dure ~1 h : un long import doit se reconnecter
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
def mots(s): return set(w for w in re.sub(r'[^a-z ]', ' ', ascii_(s).lower()).split() if len(w) > 1)
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, ''
    except Exception: return 0, ''
PETITS = {'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'but', 'with', 'from', 'by', 'beyond', 'into', 'over', 'under', 'de', 'du', 'des', 'la', 'le', 'les', 'et', 'au', 'aux', 'sur', 'sous', 'dans', 'un', 'une', 'ou', 'no', 'wa', 'ga', 'ni', 'to'}
def slugs(nom):
    out = []
    a = ascii_(nom)
    for texte_ in (re.sub(r"[^A-Za-z0-9 ]+", ' ', a), re.sub(r"[^A-Za-z0-9 ]+", '', re.sub(r"['’]", '', a))):
        base = texte_.split(); j = '-'.join(base)
        out += [j[:1].upper() + j[1:].lower(), j, '-'.join(w.capitalize() for w in base)]
    base = re.sub(r"[^A-Za-z0-9 ]+", ' ', re.sub(r"['’]", '', a)).split()
    cap = '-'.join(w.capitalize() for w in base)
    # Manga-News respecte la casse « titre anglais » : petits mots en minuscules (A-Journey-beyond-Heaven), ou mots de 3 lettres et moins en minuscules
    out.insert(3, '-'.join(w.capitalize() if (k == 0 or w.lower() not in PETITS) else w.lower() for k, w in enumerate(base)))
    out.insert(4, '-'.join(w.capitalize() if (k == 0 or len(w) > 3) else w.lower() for k, w in enumerate(base)))
    # Titre à rallonge « Série - Sous-titre » : Manga-News met une majuscule au 1er mot de chaque partie seulement (2nd-love-Once-upon-a-lie)
    segs = [s for s in re.split(r'\s+[-–—:~]\s+', nom) if s.strip()]
    if len(segs) > 1:
        def _seg(s, bas):
            w = re.sub(r"[^A-Za-z0-9 ]+", ' ', re.sub(r"['’]", '', ascii_(s))).split()
            return [x.lower() if (k or bas) else x for k, x in enumerate(w)] if bas else [x if k == 0 else x.lower() for k, x in enumerate(w)]
        out.insert(0, '-'.join(m for s in segs for m in _seg(s, False)))
        out.insert(1, '-'.join(m for s in segs for m in _seg(s, True)))
    out += [cap + '-' + suf for suf in ('Deluxe', 'Perfect-Edition', 'Edition-Deluxe', 'Ultimate', 'Integrale', '2Ed', '3Ed', '2', 'Nouvelle-Edition')]   # éditions spéciales : Manga-News les nomme à part (ex. Master-Keaton-Deluxe)
    b2 = re.sub(r"[^A-Za-z0-9 ]+", ' ', re.sub(r"(\d)\s*°\s*([A-Za-z])", r'\1\2', re.sub(r"['’]", '', a))).split()
    out.insert(2, '-'.join(w.upper() if (re.search(r'\d', w) or len(w) <= 2) else w.capitalize() for w in b2))   # « 80°c » → 80C (chiffres/sigles en majuscules)
    out.insert(3, '-'.join(w.upper() for w in b2))
    return list(dict.fromkeys(out))
def auteurs_mn(a):
    """« Naoki URASAWA et NAGASAKI Takashi » (nom en majuscules) → « Naoki Urasawa, Takashi Nagasaki » (format Prénom Nom, séparés par des virgules)."""
    out = []
    for seg in re.split(r'\s+et\s+|\s*[,&/;]\s*', a or ''):
        w = seg.split()
        if not w: continue
        nom = [x for x in w if len(re.sub(r"[^A-Za-zÀ-ÿ]", '', x)) > 1 and x == x.upper()]
        pre = [x for x in w if x not in nom]
        cap = lambda x: '-'.join(p[:1].upper() + p[1:].lower() for p in x.split('-'))
        out.append(' '.join(pre + [cap(x) for x in nom]) if nom else seg.strip())
    return ', '.join(dict.fromkeys(out))
MOIS = {'janvier': 1, 'fevrier': 2, 'mars': 3, 'avril': 4, 'mai': 5, 'juin': 6, 'juillet': 7, 'aout': 8, 'septembre': 9, 'octobre': 10, 'novembre': 11, 'decembre': 12}
# Exceptions : série (nom en minuscules, sans accents ni ponctuation) → adresse exacte sur Manga-News (…/manga/<ADRESSE>/vol-N), trouvée à la main.
EXCEPTIONS = {'4life': '4LIFE', 'à tes côtés': 'A-tes-cotes-MMorino', 'A.B.C. contre Poirot': 'Agatha-Christie-ABC-contre-Hercule-Poirot', '4 Pure Loves': 'Pure-Love', '5 Centimetres par seconde': '5cm-per-Second', "Adam - l'Ultime Robot": 'Adam-Lultime-robot', 'ARMS': 'Arms-edition-grand-format-double', 'Bakemonogatari': 'Bakemonogatari', 'Bakuon Rettô': 'Bakuon-Retto', 'BB Hell': 'BBHell', 'Awaken': 'Awaken', "Au fil de l'eau": 'Au-fil-de-leau'}
def _k(x): return re.sub(r'[^a-z0-9]', '', ascii_(x).lower())
try: EXCEPTIONS.update(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'exceptions_manganews.json'), encoding='utf-8')))   # exceptions ajoutées à la main (une par série)
except FileNotFoundError: pass
EXC = {_k(k): v for k, v in EXCEPTIONS.items()}
FORCE_AUTEUR = {'arms', 'bakemonogatari', 'partners20', 'shioriamaseallout'}   # séries dont l'auteur de la fiche est faux (traducteur…) : le contrôle d'auteur est ignoré, l'auteur de Manga-News le remplace
BON_SLUG = {}; MORTES = set()   # mémoire entre les tomes d'une même série : adresse qui a marché / série introuvable (on ne refait pas 40 essais par tome)
def urls_recherche(serie, tome, isbn=None):
    """Recherche Manga-News (au lieu de deviner l'adresse) : par ISBN d'abord, puis par nom. On ne garde que les séries dont l'adresse contient tous les mots du nom."""
    out = []; mots_s = [w for w in re.sub(r'[^a-z0-9 ]', ' ', ascii_(serie).lower()).split() if len(w) > 1 and w not in PETITS]
    termes = ([('isbn', str(isbn))] if isbn else []) + [('nom', serie)]
    for kind, terme in termes:
        for fmt in ('/index.php/recherche/?q=%s',):   # adresse de recherche réelle de Manga-News
            c, h = get('https://www.manga-news.com' + fmt % urllib.parse.quote(terme)); time.sleep(0.8)
            liens = list(dict.fromkeys(re.findall(r'/index\.php/(?:manga|serie)/([^/"?#\s]+)(?:/vol-(\d+))?', h)))
            essais.append('recherche %s « %s » %s→%s (%d lien(s))' % (kind, terme[:30], fmt.split('?')[0], c, len(liens)))
            if c != 200 or not liens: continue
            for sl, v in liens:
                mw = set(re.sub(r'[^a-z0-9 ]', ' ', ascii_(sl).lower().replace('-', ' ')).split())
                if mots_s and ((kind == 'isbn' and any(w in mw for w in mots_s)) or all(w in mw for w in mots_s)):   # la page de résultats contient aussi des liens sans rapport : l'adresse doit ressembler au nom cherché
                    out.append((sl, 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (sl, tome)))
                    if kind == 'isbn': out.append((sl, 'https://www.manga-news.com/index.php/manga/%s' % sl))
            break   # ce format de recherche répond : inutile d'essayer les autres
        if out: break
    return list(dict.fromkeys(out))[:6]
essais = []
def analyser(h, url, sl=''):
    """Lit une page de tome Manga-News (titre, auteur, éditeur, date, résumé, ISBN, couverture). None si la page n'est pas reconnue."""
    d = {'url': url}
    m = re.search(r'<meta name="description" content="(.*?)"\s*/?>', h, re.S)
    meta = html.unescape(m.group(1)) if m else ''
    mm = re.search(r'est une? (?:bd |bande dessinée )?(?:(?:global-manga|manga|webtoon|manhwa|manhua|manfra|comics?)\s*)?(.*?)\s*de\s+(.+?)\s+publi[ée] le(?:\s+(\d{1,2})\s+(\w+)\s+(\d{4}))?(?:\s+par\s+(.+?))?(?:\s+-\s|\s*$)', meta, re.I)   # date et éditeur parfois absents de la page (ex. 4LIFE)
    if not mm: essais.append('%s→page sans description reconnue (« %s »)' % (sl, meta[:90])); return None
    d['genre'], d['auteur'], d['editeur'] = mm.group(1), mm.group(2), (mm.group(6) or '').strip()
    mo = MOIS.get(ascii_(mm.group(4) or '').lower())
    if mo: d['date'] = '%s-%02d-%02d' % (mm.group(5), mo, int(mm.group(3)))
    h1 = re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S)
    d['titre'] = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', h1.group(1)))).strip() if h1 else ''
    oi = re.search(r'<meta property="og:image" content="(.*?)"', h)
    d['cover'] = html.unescape(oi.group(1)) if oi and oi.group(1).startswith('http') else ''
    t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', re.sub(r'(?is)<(script|style|noscript).*?</\1>', ' ', h)))).strip()
    r = re.search(r'Résumé (.+?)(?: Voir plus| Lire la suite| Informations| Fiche technique| Critique| Avis| Dans ma collection| Ajouter|$)', t)
    if r: d['resume'] = r.group(1).strip()[:3000]
    i = re.findall(r'97[89]\d{10}', h); d['isbn'] = i[0] if i else ''
    p = re.search(r'(\d{2,4})\s*pages', t); d['pages'] = int(p.group(1)) if p else None
    return d
def lire_fiche(serie, tome, isbn=None):
    global essais; essais = []
    if _k(serie) in EXC: BON_SLUG[serie] = EXC[_k(serie)]; MORTES.discard(serie)   # adresse donnée à la main
    if serie in MORTES: essais.append('série déjà introuvable à un tome précédent'); return None
    vu200 = False
    parts = [p.strip() for p in re.split(r'\s+[-–—:~]\s+', serie) if len(p.strip()) >= 3]   # « 2nd Love - Once Upon a Lie » : Manga-News n'en garde parfois qu'une partie
    noms = list(dict.fromkeys([serie, re.sub(r'(\d)\s*°\s*([A-Za-z])', r'\1\2', serie)] + parts + [re.sub(r'\s+[-–—:~]\s+', ' ', serie), re.sub(r'\b2nd\b', 'Second', serie, flags=re.I), re.sub(r'\b3rd\b', 'Third', serie, flags=re.I), re.sub(r'\b(\d+)(?:st|nd|rd)\b', r'\1th', serie, flags=re.I), re.sub(r"^(a|an|the|le|la|les|l['’]|un|une)\s+", '', serie, flags=re.I), re.sub(r'\s+of\s+(?!the\b)', ' of the ', serie, count=1, flags=re.I)] + [re.sub(r"^(les|le|la|l['’]|un|une)\s*(.+)$", r'\2 (\1)', n, flags=re.I) for n in (serie, re.sub(r'\s+[-–—:~]\s+.*$', '', serie)) if re.match(r"^(les|le|la|l['’]|un|une)\s*\S", n, re.I)]))   # « Les gouttes de Dieu » → « Gouttes de Dieu (les) » : article rejeté en fin de titre sur Manga-News   # sans article de tête (A Journey… → Journey…)
    noms = [n for n in noms if len(n) >= 3]

    for n in list(noms):   # variantes de recherche communes : sans n° de tome collé au nom, sans parenthèses/édition, « & » → « et », sans ponctuation
        v = re.sub(r'\s*[\[(][^\])]*[\])]', '', n); v = re.sub(r'\s+(?:T|Tome|Vol\.?|Volume)\s*\d+\s*$', '', v, flags=re.I)
        v2 = re.sub(r'\s*[-–—:]?\s*(?:edition|édition)\s+\w+\s*$', '', v, flags=re.I)
        for x in (v, v2, v.replace('&', ' et '), v.replace('&', ' '), re.sub(r'[°!?:;,]+', ' ', v), re.sub(r'\s+', ' ', re.sub(r"['’]", ' ', v))):
            x = re.sub(r'\s+', ' ', x).strip()
            if len(x) >= 3 and x not in noms: noms.append(x)
    cle = lambda x: re.sub(r'[^a-z0-9]', '', ascii_(x).lower()).replace('eme', 'e')
    exc_ = EXC.get(_k(serie))
    ok_serie = lambda slug: any(cle(slug).startswith(cle(n)) for n in noms) or bool(exc_ and cle(slug).startswith(cle(exc_)))
    urls = [(sl, 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (sl, tome)) for sl in slugs(serie)]
    for nm in noms[1:]: urls += [(sl, 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (sl, tome)) for sl in slugs(nm)[:3]]
    if tome == 1: urls += [(sl, 'https://www.manga-news.com/index.php/manga/%s' % sl) for nm in noms for sl in slugs(nm)[:3]]   # one-shot : page sans numéro de volume
    if serie in BON_SLUG: urls.insert(0, (BON_SLUG[serie], 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (BON_SLUG[serie], tome)))
    if serie in BON_SLUG and tome == 1: urls.insert(1, (BON_SLUG[serie], 'https://www.manga-news.com/index.php/manga/%s' % BON_SLUG[serie]))   # one-shot
    from concurrent.futures import ThreadPoolExecutor
    def _un(u):
        r = get(u); time.sleep(0.4); return u, r
    with ThreadPoolExecutor(max_workers=6) as ex_:   # les adresses devinées sont testées 6 à la fois (au lieu d'une par une)
        PRE = dict(ex_.map(_un, [u for _, u in urls]))
    i_u = 0; repli = False; rech = False
    while True:
        if i_u >= len(urls) and not rech: rech = True; urls += urls_recherche(serie, tome, isbn)   # dernier recours avant la page « série » : la recherche de Manga-News
        if i_u >= len(urls):
            if repli: break
            repli = True   # dernier recours : la page « série » de Manga-News donne l'adresse exacte des volumes (ex. 103e → 103eme)
            bases = [re.sub(r'[^a-z0-9]+', '-', ascii_(n).lower()).strip('-') for n in noms]
            for sp in dict.fromkeys(([exc_] if exc_ else []) + [v for base in bases for v in (base, re.sub(r'(?<=\d)e(?=-|$)', 'eme', base), re.sub(r'-(le|la|les|l|the)-', '-', base))]):
                c, h = get('https://www.manga-news.com/index.php/serie/%s' % sp); time.sleep(0.8)
                if c == 200: vu200 = True
                if c != 200: essais.append('serie/%s→%s' % (sp, c)); continue
                liens = re.findall(r'/index\.php/manga/([^/"?#\s]+)/vol-(\d+)', h)
                liens = [l for l in liens if ok_serie(l[0])]   # uniquement les volumes de CETTE série (la page cite aussi d'autres séries)
                if not liens:   # pas de lien /vol-N : on cherche toute adresse /manga/<série> de cette série
                    tous = [x for x in dict.fromkeys(re.findall(r'(?:https?://www\.manga-news\.com)?/index\.php/manga/([^/"?#\s]+)([^"\s<>]*)', h)) if ok_serie(x[0])]
                    essais.append('serie/%s→200 sans volume (liens de la série : %s)' % (sp, ' ; '.join(a + b for a, b in tous[:4]) or 'aucun'))
                    if tous:
                        urls.append((tous[0][0], 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (tous[0][0], tome)))
                        urls.append((tous[0][0], 'https://www.manga-news.com/index.php/manga/%s' % tous[0][0])); break
                    continue
                exact = [l for l in liens if int(l[1]) == tome]; sl_, n_ = (exact or liens)[0]
                urls.append((sl_, 'https://www.manga-news.com/index.php/manga/%s/vol-%s' % (sl_, n_))); break
            if i_u >= len(urls): break
        sl, url = urls[i_u]; i_u += 1
        if url in PRE: c, h = PRE[url]
        else: c, h = get(url); time.sleep(0.8)
        if c == 200: vu200 = True
        if c != 200 or 'Erreur - Manga News' in h[:3000]: essais.append('%s→%s' % (sl, c)); continue
        d = analyser(h, url, sl)
        if not d: continue
        BON_SLUG[serie] = sl; return d
    if not vu200: MORTES.add(serie)   # aucune page n'existe pour cette série : inutile d'insister sur les tomes suivants
    return None
SOUS = ['Aventure','Fantastique','Fantasy','Historique','Horreur','Humour','Josei','Polar','Romance','Science-Fiction','Seinen','Shojo','Shonen','Slice of life','Sport','Super-héros','Thriller','Western']
def sousgenre(g):
    g = ascii_(g or '').lower()
    for v in SOUS:
        if ascii_(v).lower() in g: return v
    return None
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
TT = re.compile(r'\s*[-–—,:(]?\s*(?:tome|vol\.?|volume|t\.?)\s*\d+.*$', re.I)
COLS_PLEINES = 'id,title,series_id,tome,authors,isbn,summary,publisher,pubdate,pages,cover,extra'
# Économie de données Supabase : on ne lit d'abord que le strict nécessaire (id, titre, série, tome, 2 marques de extra) ; les fiches complètes ne sont lues que pour les tomes réellement traités.
tous = lire('ml_books', 'id,title,series_id,tome,mn:extra->manganews,es:extra->manganews_essai', '&kind=eq.manga')
for _b in tous: _b['extra'] = {k: v for k, v in (('manganews', _b.pop('mn', None)), ('manganews_essai', _b.pop('es', None))) if v}
livres = [b for b in tous if b.get('series_id') in series and b.get('tome')]
sans = []
for b in tous:   # mangas sans série : on cherche avec leur titre (tome 1 si le titre n'en porte pas)
    if b.get('series_id') in series or not (b.get('title') or '').strip(): continue
    t = b['title']; m = re.search(r'(?:tome|vol\.?|volume|t\.?)\s*(\d+)', t, re.I)
    b['_nom'] = TT.sub('', t).strip() or t; b['tome'] = b.get('tome') or (int(m.group(1)) if m else 1)
    if not m and not b.get('tome'):   # « I am a Hero 10 » : numéro en fin de titre, sans mot « tome »
        m2 = re.search(r'^(.*\D)\s+(\d{1,3})\s*$', t)
        if m2 and _k(m2.group(1)) in EXC: b['_nom'] = m2.group(1).strip(); b['tome'] = int(m2.group(2))
    sans.append(b)
livres += sans
print('%d manga(s) sans série ajoutés à la recherche.' % len(sans), flush=True)
TITRE = os.environ.get('TITRE', '').strip().lower(); LIVRE_ID = os.environ.get('LIVRE_ID', '').strip(); SERIE_ID = os.environ.get('SERIE_ID', '').strip()
if LIVRE_ID: cibles = [b for b in livres if b['id'] == LIVRE_ID]
elif SERIE_ID: cibles = [b for b in livres if str(b.get('series_id')) == SERIE_ID]
elif TITRE: cibles = [b for b in livres if not (os.environ.get('SANS_TRAITES', '0') == '1' and (b.get('extra') or {}).get('manganews')) and any(t.strip() and t.strip() in ((b.get('title') or '') + ' ' + (b.get('_nom') or series.get(b.get('series_id'), ''))).lower() for t in TITRE.split('|'))]   # plusieurs titres possibles, séparés par |
elif os.environ.get('EXCEPTIONS_SEULES', '0') == '1': cibles = [b for b in livres if not (b.get('extra') or {}).get('manganews') and _k(b.get('_nom') or series.get(b.get('series_id'), '') or b.get('title') or '') in EXC]   # tomes des séries qui ont une exception manuelle
elif os.environ.get('RETENTER', '0') == '1': cibles = [b for b in livres if not (b.get('extra') or {}).get('manganews') and ((b.get('extra') or {}).get('manganews_essai') or {}).get('resultat') == 'introuvable']   # relance des tomes déjà essayés sans résultat
else: cibles = [b for b in livres if not (b.get('extra') or {}).get('manganews') and not (b.get('extra') or {}).get('manganews_essai')]
LIEN = os.environ.get('LIEN', '').strip().split('#')[0].split('?')[0]; LIENS = {}
if LIEN:   # lien d'une fiche Manga-News collé à la main (manga introuvable automatiquement) : lecture directe, sans recherche ni contrôle d'auteur
    _ml = re.match(r'^https?://(?:www\.)?manga-news\.com/(?:index\.php/)?(manga|serie)/([^/?#\s]+)(?:/vol-(\d+))?/?$', LIEN)
    if not _ml: print('Lien refusé : il faut l\'adresse d\'une fiche Manga-News (https://www.manga-news.com/index.php/manga/…/vol-1).'); sys.exit(1)
    if not LIVRE_ID: print('Un lien collé ne sert que pour un livre précis (livre_id).'); sys.exit(1)
    if not cibles: print('Livre %s introuvable parmi les mangas.' % LIVRE_ID); sys.exit(1)
    SLUG = _ml.group(2); b0 = cibles[0]; nom0 = b0.get('_nom') or series[b0['series_id']]
    BON_SLUG[nom0] = SLUG; MORTES.discard(nom0)
    LIENS[LIVRE_ID] = ('https://www.manga-news.com/index.php/manga/%s' % SLUG + ('/vol-%s' % _ml.group(3) if _ml.group(3) else '')) if _ml.group(1) == 'manga' else 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (SLUG, int(b0['tome']))   # adresse remise au format habituel (avec index.php)
    if b0.get('series_id') in series:   # lien du tome 1 (ou d'un autre tome) : les autres tomes de la série suivent la même adresse (…/vol-N)
        cibles += [b for b in livres if b.get('series_id') == b0['series_id'] and b['id'] != LIVRE_ID]
        for b in cibles[1:]: LIENS[b['id']] = 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (SLUG, int(b['tome']))
        print('Lien collé : %d tome(s) de la série dans ta bibliothèque, adresse Manga-News « %s ».' % (len(cibles), SLUG), flush=True)
    MAX = max(MAX, len(cibles))
cibles.sort(key=lambda b: ((b.get('_nom') or series.get(b.get('series_id'), '') or b.get('title') or '').lower(), int(b.get('tome') or 0)))   # ordre : série (A→Z) puis tome 1, 2, 3…
print('%d tome(s) de manga ; %d pas encore passés par Manga-News ; on en traite %d.' % (len(livres), len(cibles), min(MAX, len(cibles))), flush=True)
_lot = cibles[:MAX]
for _i in range(0, len(_lot), 50):   # fiches complètes des seuls tomes à traiter
    _ids = ','.join('"%s"' % x['id'] for x in _lot[_i:_i + 50])
    _pleins = {r['id']: r for r in call('GET', '/rest/v1/ml_books?select=%s&id=in.(%s)' % (COLS_PLEINES, _ids), token=tok)}
    for x in _lot[_i:_i + 50]:
        if x['id'] in _pleins: _t = x.get('tome'); x.update(_pleins[x['id']]); x['tome'] = x.get('tome') or _t   # tome déduit du titre pour les mangas sans série
sur = douteux = introuvable = 0; plan = []; renames = {}
ecrits = 0
def ecrire(lot):   # écrit au fur et à mesure (tous les 50 livres) : un arrêt en cours de route ne perd plus tout le travail déjà fait
    global ecrits
    for bid, maj in lot:
        maj.pop('sous-genre', None); maj.pop('série', None)
        call('PATCH', '/rest/v1/ml_books?id=eq.%s' % bid, maj, token=tok, extra={'Prefer': 'return=minimal'}); ecrits += 1
for b in cibles[:MAX]:
    if not DRY and len(plan) >= 50: ecrire(plan); plan = []
    nom = b.get('_nom') or series[b['series_id']]; d = None
    if b['id'] in LIENS:   # lien collé (ou adresse déduite pour les autres tomes de la série) : lecture directe de la page
        essais = []
        for _u in dict.fromkeys([LIENS[b['id']]] + (['https://www.manga-news.com/index.php/manga/%s' % SLUG] if int(b['tome']) == 1 and b['id'] != LIVRE_ID else [])):
            c, h = get(_u); time.sleep(0.8)
            if c == 200 and 'Erreur - Manga News' not in h[:3000]: d = analyser(h, _u, SLUG)
            else: essais.append('%s→%s' % (_u, c))
            if d: break
        if not d and b['id'] == LIVRE_ID: print('  ? %-32s T%s : le lien collé n\'a pas pu être lu (%s) → rien écrit' % (nom[:32], b['tome'], ' | '.join(essais) or 'page sans données'), flush=True); sys.exit(1)
        if not d: d = lire_fiche(nom, int(b['tome']), b.get('isbn'))
    else: d = lire_fiche(nom, int(b['tome']), b.get('isbn'))
    if not d: introuvable += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, manganews_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'introuvable'})})); print('  ? %-32s T%s : fiche introuvable sur Manga-News ; essais : %s' % (nom[:32], b['tome'], ' | '.join(essais) or 'aucun'), flush=True); continue
    if b['id'] not in LIENS and (b.get('authors') or '').strip() and not (mots(d['auteur']) & mots(b.get('authors'))) and not (_k(nom) in EXC and not mots(b.get('authors'))) and _k(nom) not in FORCE_AUTEUR and os.environ.get('EXCEPTIONS_SEULES', '0') != '1':   # en mode « exceptions seules », le lien donné à la main vaut validation : pas de contrôle d'auteur   # exception manuelle + fiche sans auteur : on fait confiance à l'adresse donnée
        douteux += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, manganews_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'auteur différent'})})); print('  ! %-32s T%s : AUTEUR DIFFÉRENT (Manga-News « %s » ≠ fiche « %s ») → rien écrit' % (nom[:32], b['tome'], d['auteur'], (b.get('authors') or '')[:30]), flush=True); continue
    sur += 1; maj = {}; ancien = {}
    def remplacer(champ, valeur):
        if valeur not in (None, '', 0) and valeur != b.get(champ): ancien[champ] = b.get(champ); maj[champ] = valeur   # Manga-News remplace la valeur de la fiche, mais ne vide jamais un champ
    if d.get('resume'):
        if d['resume'][:1].islower(): print('    (résumé de %s T%s ignoré : il commence par une minuscule, première lettre probablement manquante)' % (nom[:30], b['tome']), flush=True)
        else: remplacer('summary', d['resume'])
    remplacer('publisher', d.get('editeur')); remplacer('pubdate', d.get('date')); remplacer('isbn', d.get('isbn'))   # les pages ne sont plus reprises : Manga-News affiche souvent 192 par défaut
    # Titre et série : ils prennent le nom de Manga-News. Le suffixe de tome garde le format de la fiche (T01). Le nom de la SÉRIE n'est changé que
    # si Manga-News n'ajoute pas de mention d'édition (Deluxe, Perfect Edition, Intégrale…) : ces éditions ne renomment que le titre du tome.
    nm = TT.sub('', d.get('titre') or '').strip()
    if nm and len(nm) > 1:
        edition = re.search(r'\b(deluxe|perfect|ultimate|int[eé]grale|[eé]dition|collector|coffret|prestige)\b', nm, re.I)
        sid = b.get('series_id')
        if sid in series:   # la série prend le nom de Manga-News (sauf édition spéciale), à moins qu'une AUTRE série porte déjà ce nom (ce qui créerait un doublon)
            _n = lambda x: re.sub(r'[^a-z0-9]', '', ascii_(x).lower())
            nouveau = b.get('title')
            if _n(nm) == _n(series[sid]) or not edition and not any(k != sid and _n(v) == _n(nm) for k, v in series.items()):
                nouveau = '%s T%s' % (nm, str(b['tome']).zfill(2))
                if not edition and nm != series[sid]: renames[sid] = nm; ancien['série'] = series[sid]; maj['série'] = nm; series[sid] = nm
            elif not edition: print('    (série « %s » NON renommée en « %s » : une autre série porte déjà ce nom)' % (series[sid], nm), flush=True)
        else:
            ot = b.get('title') or ''; mt = TT.search(ot); nouveau = nm + (ot[mt.start():] if mt else '')
        if nouveau != b.get('title'): ancien['title'] = b.get('title'); maj['title'] = nouveau
    if d.get('auteur'): remplacer('authors', auteurs_mn(d['auteur']))   # le contrôle d'auteur a déjà eu lieu plus haut
    (None if '/storage/v' in (b.get('cover') or '') else remplacer('cover', d.get('cover')))   # une couverture que tu as toi-même enregistrée est gardée
    ex = dict(b.get('extra') or {}); ex.pop('manganews_essai', None)
    sg = sousgenre(d.get('genre'))
    if sg and sg != ex.get('subgenre'): ancien['sous-genre'] = ex.get('subgenre'); maj['sous-genre'] = sg; ex['subgenre'] = sg
    elif not sg: print('    (genre Manga-News « %s » : pas de sous-genre correspondant, celui de la fiche est gardé)' % d.get('genre'), flush=True)
    ex['manganews'] = dict({'url': d['url'], 'date': time.strftime('%Y-%m-%d')}, **({'lien_colle': True} if b['id'] in LIENS else {})); maj['extra'] = ex
    plan.append((b['id'], maj))
    cut = lambda v: (v[:50] + '…') if isinstance(v, str) and len(v) > 50 else v
    print('  ✓ %-32s T%s → remplacerait : %s' % (nom[:32], b['tome'], {k: '%s ⇒ %s' % (cut(ancien.get(k)), cut(v)) for k, v in maj.items() if k != 'extra'} or 'rien (déjà identique)'), flush=True)
print('Bilan : %d sûrs, %d à vérifier (auteur différent), %d introuvables.' % (sur, douteux, introuvable), flush=True)
if DRY: print('ESSAI À BLANC : rien n’a été écrit dans ta base.'); sys.exit(0)
ecrire(plan)
print('Écrit pour %d tome(s).' % ecrits)
for sid, nm in renames.items(): call('PATCH', '/rest/v1/ml_series?id=eq.%s' % sid, {'name': nm}, token=tok, extra={'Prefer': 'return=minimal'})
if renames: print('Séries renommées d\'après Manga-News : %d.' % len(renames))
