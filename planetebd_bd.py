# Compléter les tomes de BD avec Planète BD (titre, auteurs, éditeur, date, ISBN, couverture, résumé). La fiche est retrouvée automatiquement par la recherche du site, d'après le titre de la série.
# Sécurité : on n'écrit QUE si l'auteur de la fiche correspond à celui de Planète BD ; les valeurs de la fiche sont REMPLACÉES (jamais de champ vidé). Essai à blanc par défaut (DRY_RUN=1).
import html, json, os, re, sys, time, unicodedata, urllib.request, urllib.error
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
PSEUDOS = {'zidrou': 'Benoît Drousie', 'herge': 'Georges Remi', 'morris': 'Maurice De Bevere', 'peyo': 'Pierre Culliford', 'greg': 'Michel Regnier', 'achde': 'Hervé Richez', 'jul': 'Julien Berjeaut', 'trondheim': 'Laurent Chabosy', 'hermann': 'Hermann Huppen', 'yslaire': 'Bernard Hislaire', 'cosey': 'Bernard Cosandey', 'derib': 'Claude de Ribaupierre', 'tibet': 'Gilbert Gascard', 'cauvin': 'Raoul Cauvin'}   # pseudonyme → nom civil (même auteur sous deux noms)
def mots(s):
    t = ascii_(s).lower(); ws = set(w for w in re.sub(r'[^a-z ]', ' ', t).split() if len(w) > 1)
    for p, civil in PSEUDOS.items():
        if re.search(r'\b%s\b' % re.escape(p), t): ws |= set(w for w in re.sub(r'[^a-z ]', ' ', ascii_(civil).lower()).split() if len(w) > 1)
    return ws
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, ''
    except Exception: return 0, ''
import urllib.parse
KIND = os.environ.get('KIND', 'bd,comics')   # BD et comics (les mangas relèvent de Manga-News)
def cle(s): return re.sub(r'-(?:et|and)(?=-)', '', re.sub(r'[^a-z0-9]+', '-', ascii_(re.sub(r"['’`´‘]", ' ', s or '')).lower()).strip('-'))   # « Pochi et Kuro » = « Pochi Kuro » (le « et » est retiré des deux côtés)   # l'apostrophe devient un tiret, comme sur Planète BD (l'année → l-annee)
ART = re.compile(r'^(?:le|la|les|l|un|une|the|a|an)-')
def texte(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', h))).strip()
def isbn13(e):
    """Planète BD donne parfois un ISBN de 12 chiffres (dernier chiffre manquant) : on recalcule la clé de contrôle."""
    e = re.sub(r'\D', '', e or '')
    if len(e) == 12: e += str((10 - sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(e)) % 10) % 10)
    return e if len(e) == 13 else ''
essais = []
def lire_fiche(serie, tome):
    global essais; essais = []
    parts = [p.strip() for p in re.split(r'\s+[-–—:~]\s+', serie) if len(p.strip()) >= 3]
    avant = re.sub(r'\s*\(\d+\)\s*$', '', serie.split(':')[0]).strip()
    def net(x):
        x = re.sub(r'^Zz+', '', x.strip()); x = re.sub(r'\s*§\s*$', '', x)
        m = re.match(r'^(.*?)\s*\((L|La|Le|Les|L\'|Un|Une)\)\s*$', x, re.I)
        if m: x = (m.group(2) + ('' if m.group(2).endswith("'") else ' ') + m.group(1)).strip()
        x = re.sub(r'\s*[-–]?\s*(deluxe|int[ée]grale|collector|nouvelle [ée]dition)\s*$', '', x, flags=re.I)
        x = re.sub(r'\s+saison\s+\d+\s*$', '', x, flags=re.I)
        return re.sub(r'[.]+', ' ', x).strip()
    base = [serie, avant] + parts[:1]
    noms = [n for n in dict.fromkeys(base + [net(b) for b in base]) if n and len(n) >= 3]
    for n in list(noms):   # variantes sans article initial et sans accents (la recherche du site ignore parfois les titres avec article)
        sa = re.sub(r"^(?:(?:le|la|les|un|une|the)\s+|l(?:['’]\s*|\s+))", '', n, flags=re.I).strip()   # « L'adoption » (apostrophe collée) comme « La tour »
        for v in (sa, ascii_(sa).replace('-', ' ')):
            if len(v) >= 3 and v not in noms: noms.append(v)
    for n in list(noms):   # variantes de recherche communes : sans n° de tome collé au nom, sans parenthèses/édition, « & » → « et », sans ponctuation
        v = re.sub(r'\s*[\[(][^\])]*[\])]', '', n); v = re.sub(r'\s+(?:T|Tome|Vol\.?|Volume)\s*\d+\s*$', '', v, flags=re.I)
        v2 = re.sub(r'\s*[-–—:]?\s*(?:edition|édition)\s+\w+\s*$', '', v, flags=re.I)
        for x in (v, v2, v.replace('&', ' et '), v.replace('&', ' '), re.sub(r'\s+(?:et|and)\s+', ' ', v), re.sub(r'[°!?:;,]+', ' ', v), re.sub(r'\s+', ' ', re.sub(r"['’]", ' ', v))):
            x = re.sub(r'\s+', ' ', x).strip()
            if len(x) >= 3 and x not in noms: noms.append(x)
    n0 = noms[0] if noms else ''
    if n0 and not re.match(r"^(?:(?:le|la|les|un|une|the)\s|l(?:['’]|\s))", n0, re.I) and len(n0.split()) <= 3:   # fiche sans article (« tour sombre ») : le site indexe « La tour sombre »
        for art in ('La ', 'Le ', 'Les '):
            if art + n0 not in noms: noms.append(art + n0)
    for nm in noms:
        k = cle(nm); cand = []; liens_tot = []
        for typ in ('', 'mangas', 'comics'):   # la recherche par défaut ne couvre que les BD : on essaie ensuite les rubriques mangas et comics
            c, h = get('https://www.planetebd.com/recherche.html?mot-clef=' + urllib.parse.quote_plus(nm) + ('&type=' + typ if typ else '')); time.sleep(0.8)
            if c != 200: essais.append('recherche « %s » %s→%s' % (nm, typ or 'bd', c)); continue
            liens = list(dict.fromkeys(re.findall(r'href="(/(?:bd|manga|comics)/[^"/]+/([^"/]+)/([^"/]+)/(\d+)\.html)"', h))); liens_tot += liens
            for url, ser, alb, i_ in liens:
                if cle(ser) not in (k, ART.sub('', k)) and ART.sub('', cle(ser)) != ART.sub('', k) and not (len(cle(ser)) >= 10 and k.endswith('-' + cle(ser))) and not (len(k) >= 8 and cle(ser).startswith(k + '-')) and not (len(cle(ser)) >= 8 and k.startswith(cle(ser) + '-')): continue
                m = re.search(r'-t(\d+)$', alb)
                if (m and int(m.group(1)) == tome) or (not m and tome == 1): cand.append(url)
            if cand: break
        if not cand: essais.append('recherche « %s » : %d résultat(s) (bd, mangas, comics), aucun pour la série et le tome %s (%s)' % (nm, len(liens_tot), tome, ', '.join(sorted({l[1] for l in liens_tot}))[:90])); continue
        for url in cand[:2]:
            d = lire_page(url)
            if d: return d
    return None
def lire_page(url):
    """Lit une fiche album de Planète BD (chemin /bd/… ou adresse complète) ; None si illisible."""
    url = re.sub(r'^https?://(?:www\.)?planetebd\.com', '', url.strip()).split('?')[0].split('#')[0]
    c, h = get('https://www.planetebd.com' + url); time.sleep(0.8)
    if c != 200: essais.append('fiche %s→%s' % (url, c)); return None
    j = None
    for x in re.findall(r'(?is)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', h):
        try:
            o = json.loads(x)
            if isinstance(o, dict) and o.get('@type') == 'Book': j = o; break
        except Exception: pass
    if not j: essais.append('fiche %s sans données' % url); return None
    d = {'url': 'https://www.planetebd.com' + url}
    d['_html'] = h
    d['serie'] = re.sub(r'\s+T\d+$', '', j.get('name') or '').strip()
    d['album'] = d['serie']   # titre de l'album (pour un one-shot, plus fidèle que le nom de série du fil d'Ariane, ex. « A History of Violence »)
    for x in re.findall(r'(?is)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', h):   # le nom de la SÉRIE vient du fil d'Ariane (le titre de l'album peut contenir un sous-titre)
        try:
            o = json.loads(x)
            if isinstance(o, dict) and o.get('@type') == 'BreadcrumbList':
                it = sorted(o.get('itemListElement') or [], key=lambda e: e.get('position', 0))
                if len(it) >= 4 and it[3].get('name'): d['serie'] = it[3]['name'].strip()
                if len(it) >= 4 and it[3].get('item'): d['page_serie'] = it[3]['item'] if isinstance(it[3]['item'], str) else (it[3]['item'].get('@id') or '')
        except Exception: pass
    d['auteurs'] = [a.get('name') for a in (j.get('author') or []) if isinstance(a, dict) and a.get('name')]
    d['auteur'] = ', '.join(d['auteurs']); d['editeur'] = ((j.get('publisher') or {}).get('name') or '').strip()
    d['date'] = (j.get('datePublished') or '')[:10]; d['isbn'] = isbn13(j.get('isbn')); d['cover'] = j.get('image') or ''
    t = texte(re.sub(r'(?is)<(script|style|noscript|svg).*?</\1>', ' ', h))
    r = re.search(r"L'histoire\s*:\s*(.+?)(?:\s*Ce qu'on en pense|\s*Voir la suite|$)", t); d['resume'] = r.group(1).strip()[:3000] if r else ''
    mc = re.search(r'Mots clés\s*(.+?)\s{1}(?:%s)' % re.escape(j.get('name') or '@@'), t); d['genres'] = [x.strip() for x in re.split(r'\s*,\s*', mc.group(1))] if mc else []
    return d
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
TT = re.compile(r'\s*[-–—,:(]?\s*(?:tome|vol\.?|volume|t\.?)\s*\d+.*$', re.I)
COLS_PLEINES = 'id,title,series_id,tome,authors,isbn,summary,publisher,pubdate,pages,cover,extra'
# Économie de données Supabase : lecture allégée (id, titre, série, tome + 3 marques de extra) ; les fiches complètes ne sont lues que pour les tomes réellement traités.
tous = lire('ml_books', 'id,title,series_id,tome,pb:extra->planetebd,pe:extra->planetebd_essai,sg:extra->subgenre', '&kind=in.(%s)' % KIND)
for _b in tous: _b['extra'] = {k: v for k, v in (('planetebd', _b.pop('pb', None)), ('planetebd_essai', _b.pop('pe', None)), ('subgenre', _b.pop('sg', None))) if v}
livres = [b for b in tous if b.get('series_id') in series and b.get('tome')]
sans = []
for b in tous:   # BD sans série : on cherche avec leur titre (tome 1 si le titre n'en porte pas)
    if b.get('series_id') in series or not (b.get('title') or '').strip(): continue
    t = b['title']; m = re.search(r'(?:tome|vol\.?|volume|t\.?)\s*(\d+)', t, re.I)
    b['_nom'] = TT.sub('', t).strip() or t; b['tome'] = b.get('tome') or (int(m.group(1)) if m else 1); sans.append(b)
livres += sans
print('%d livre(s) sans série ajoutés à la recherche.' % len(sans), flush=True)
LIEN = os.environ.get('LIEN', '').strip()
if LIEN and not re.match(r'^https?://(?:www\.)?planetebd\.com/(?:bd|manga|comics)/[^/]+/[^/]+/[^/]+/\d+\.html', LIEN): print('Lien refusé : il faut l\'adresse d\'une fiche album Planète BD (https://www.planetebd.com/bd/…/….html).'); sys.exit(1)
if LIEN and not os.environ.get('LIVRE_ID', '').strip(): print('Un lien collé ne sert que pour un livre précis (livre_id).'); sys.exit(1)
TITRE = os.environ.get('TITRE', '').strip().lower(); LIVRE_ID = os.environ.get('LIVRE_ID', '').strip(); SERIE_ID = os.environ.get('SERIE_ID', '').strip()
if LIVRE_ID: cibles = [b for b in livres if b['id'] == LIVRE_ID]
elif SERIE_ID: cibles = [b for b in livres if str(b.get('series_id')) == SERIE_ID]
elif TITRE: cibles = [b for b in livres if TITRE in ((b.get('title') or '') + ' ' + (b.get('_nom') or series.get(b.get('series_id'), ''))).lower()]
elif os.environ.get('SANS_CONTROLE_AUTEUR') == '2': cibles = [b for b in livres if not (b.get('extra') or {}).get('planetebd') and ((b.get('extra') or {}).get('planetebd_essai') or {}).get('resultat') == 'auteur différent']   # 2 = repasser seulement les tomes « auteur différent », sans contrôle d'auteur
else: cibles = [b for b in livres if not (b.get('extra') or {}).get('planetebd') and not (b.get('extra') or {}).get('planetebd_essai')]
if LIEN and not cibles:   # lien collé pour un tome sans numéro : le numéro vient de l'adresse (…-t03) ou vaut 1
    _m = re.search(r'-t(\d+)/\d+\.html', LIEN); cibles = [dict(b, tome=int(_m.group(1)) if _m else 1) for b in tous if b['id'] == LIVRE_ID]
LIENS = {}
def albums_serie(d0):   # liens des albums de la même série (page de l'album + page de la série) → {tome: adresse}
    m = re.match(r'^https?://(?:www\.)?planetebd\.com(/(?:bd|manga|comics)/[^/]+/[^/]+/)', d0['url'])
    if not m: return {}
    pages = [d0['_html']]; ps = d0.get('page_serie') or ''
    if ps:
        c, h2 = get(ps if ps.startswith('http') else 'https://www.planetebd.com' + ps); time.sleep(0.8)
        if c == 200: pages.append(h2)
    out = {}
    for h_ in pages:
        for u_, alb in re.findall(r'href="(?:https?://(?:www\.)?planetebd\.com)?(%s([^"/]+)/\d+\.html)"' % re.escape(m.group(1)), h_):
            t_ = re.search(r'-t(\d+)$', alb); out.setdefault(int(t_.group(1)) if t_ else 1, 'https://www.planetebd.com' + u_)
    return out
if LIEN and cibles and cibles[0].get('series_id') in series:   # lien du tome 1 (ou d'un autre tome) : on complète aussi les autres tomes de la série
    d0 = lire_page(LIEN)
    if d0:
        trouves = albums_serie(d0); trouves[int(cibles[0]['tome'])] = LIEN
        cibles += [b for b in livres if b.get('series_id') == cibles[0]['series_id'] and b['id'] != LIVRE_ID]
        for b in cibles:
            if int(b.get('tome') or 0) in trouves: LIENS[b['id']] = trouves[int(b['tome'])]
        print('Lien collé : %d tome(s) de la série dans ta bibliothèque, liens d\'album trouvés sur Planète BD : %s.' % (len(cibles), ', '.join('T%s' % k for k in sorted(trouves))), flush=True)
    else: LIENS[LIVRE_ID] = LIEN
elif LIEN: LIENS[LIVRE_ID] = LIEN
if LIEN: MAX = max(MAX, len(cibles))
cibles.sort(key=lambda b: ((b.get('_nom') or series.get(b.get('series_id'), '') or b.get('title') or '').lower(), int(b.get('tome') or 0)))   # ordre : série (A→Z) puis tome 1, 2, 3…
print('%d tome(s) de %s ; %d pas encore passés par Planète BD ; on en traite %d.' % (len(livres), KIND, len(cibles), min(MAX, len(cibles))), flush=True)
_lot = cibles[:MAX]
for _i in range(0, len(_lot), 50):   # fiches complètes des seuls tomes à traiter
    _ids = ','.join('"%s"' % x['id'] for x in _lot[_i:_i + 50])
    _pleins = {r['id']: r for r in call('GET', '/rest/v1/ml_books?select=%s&id=in.(%s)' % (COLS_PLEINES, _ids), token=tok)}
    for x in _lot[_i:_i + 50]:
        if x['id'] in _pleins: _t = x.get('tome'); x.update(_pleins[x['id']]); x['tome'] = x.get('tome') or _t; x['_plein'] = True   # tome déduit du titre pour les BD sans série
sur = douteux = introuvable = 0; plan = []; renames = {}
for b in cibles[:MAX]:
    nom = b.get('_nom') or series[b['series_id']]
    if b['id'] in LIENS:   # lien Planète BD collé à la main (ou trouvé sur la page de sa série) : lecture directe de la page, sans recherche
        essais = []; d = lire_page(LIENS[b['id']])
        if not d and b['id'] == LIVRE_ID: print('  ? %-32s T%s : le lien collé n\'a pas pu être lu (%s) → rien écrit' % (nom[:32], b['tome'], ' | '.join(essais) or 'page sans données'), flush=True); sys.exit(1)
        if not d: d = lire_fiche(nom, int(b['tome']))
    else: d = lire_fiche(nom, int(b['tome']))
    if not d: introuvable += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, planetebd_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'introuvable'})})); print('  ? %-32s T%s : fiche introuvable sur Planète BD ; essais : %s' % (nom[:32], b['tome'], ' | '.join(essais) or 'aucun'), flush=True); continue
    _isbn_ok = bool(d.get('isbn')) and re.sub(r'\D', '', b.get('isbn') or '') == d['isbn']   # même ISBN = même livre, même si l'auteur est un pseudonyme (Zidrou = Benoît Drousie)
    if b['id'] not in LIENS and (b.get('authors') or '').strip() and not _isbn_ok and not (mots(d['auteur']) & mots(b.get('authors'))) and os.environ.get('SANS_CONTROLE_AUTEUR', '0') not in ('1', '2'):   # option : le contrôle d'auteur peut être levé pour un passage
        douteux += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, planetebd_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'auteur différent'})})); print('  ! %-32s T%s : AUTEUR DIFFÉRENT (Planète BD « %s » ≠ fiche « %s ») → rien écrit' % (nom[:32], b['tome'], d['auteur'], (b.get('authors') or '')[:30]), flush=True); continue
    sur += 1; maj = {}; ancien = {}
    def remplacer(champ, valeur):
        if valeur not in (None, '', 0) and valeur != b.get(champ): ancien[champ] = b.get(champ); maj[champ] = valeur   # Planète BD remplace la valeur de la fiche, mais ne vide jamais un champ
    remplacer('summary', d.get('resume')); remplacer('publisher', d.get('editeur')); remplacer('pubdate', d.get('date')); remplacer('isbn', d.get('isbn'))
    nm = TT.sub('', d.get('serie') or '').strip()
    nm = nm[:1].upper() + nm[1:]   # règle : un nom de série commence toujours par une majuscule
    _sid = b.get('series_id'); _hors = b['id'] in LIENS and _sid in series and not re.search(r'-t\d+/\d+\.html', d['url']) and sum(1 for x in tous if x.get('series_id') == _sid) > 1 or b['id'] in LIENS and _sid not in series and re.search(r'-t\d+/\d+\.html', d['url'])   # (ou BD sans série chez toi alors que l'album est un tome d'une série sur Planète BD : « Les oranges amères » = Intermezzo T2) ; lien collé d'un album « one-shot » sur Planète BD pour un tome d'une série à plusieurs tomes (ex. « A l'origine des contes » T01 = « Blanche-Neige ») : on garde ta série et ton titre
    if nm and len(nm) > 1 and not _hors:
        edition = re.search(r'\b(deluxe|perfect|ultimate|int[eé]grale|[eé]dition|collector|coffret|prestige)\b', nm, re.I); sid = b.get('series_id')
        if sid in series:
            _n = lambda x: re.sub(r'[^a-z0-9]', '', ascii_(x).lower())
            nouveau = b.get('title')
            if _n(nm) == _n(series[sid]) or not edition and not any(k != sid and _n(v) == _n(nm) for k, v in series.items()):   # pas de renommage si une AUTRE série porte déjà ce nom (doublon)
                nouveau = '%s T%s' % (nm, str(b['tome']).zfill(2))
                if not edition and nm != series[sid]: renames[sid] = nm; ancien['série'] = series[sid]; maj['série'] = nm; series[sid] = nm
            elif not edition: print('    (série « %s » NON renommée en « %s » : une autre série porte déjà ce nom)' % (series[sid], nm), flush=True)
        else:
            ot = b.get('title') or ''; mt = TT.search(ot); _a = re.sub(r'\s+', ' ', TT.sub('', d.get('album') or '')).strip() or nm; _ka, _ks = cle(_a), cle(nm); _a = nm if _ks and _ks in _ka and not ART.sub('', _ka).startswith(ART.sub('', _ks)) and not re.fullmatch(r'(?:le|la|les|l|un|une|the|a|an)-' + re.escape(_ks), _ka) else _a;   # « Le fils prodigue Blade : red band » → nom de la série « Blade : red band » nouveau = _a[:1].upper() + _a[1:] + (ot[mt.start():] if mt else '')   # BD sans série : titre de l'album, avec majuscule initiale
        if nouveau != b.get('title'): ancien['title'] = b.get('title'); maj['title'] = nouveau
    if d['auteurs'] and not (mots(b.get('authors')) and any(mots(b.get('authors')) <= mots(x) or mots(x) <= mots(b.get('authors')) for x in d['auteurs'])): remplacer('authors', d['auteurs'][0])   # l'auteur de la fiche est gardé s'il figure déjà parmi les noms de Planète BD (le 1er nom est parfois le dessinateur) ; sinon le 1er nom le remplace
    _ = None   # le 1er nom donné par Planète BD est l'auteur (scénariste) : il remplace toujours l'auteur de la fiche, le dessinateur n'est pas repris
    (None if '/storage/v' in (b.get('cover') or '') else remplacer('cover', d.get('cover')))   # une couverture que tu as toi-même enregistrée est gardée
    ex = dict(b.get('extra') or {}); ex.pop('planetebd_essai', None)
    ex['planetebd'] = dict({'url': d['url'], 'date': time.strftime('%Y-%m-%d'), 'genres': d['genres']}, **({'lien_colle': True} if b['id'] in LIENS else {})); maj['extra'] = ex
    plan.append((b['id'], maj))
    cut = lambda v: (v[:50] + '…') if isinstance(v, str) and len(v) > 50 else v
    print('  ✓ %-32s T%s → remplacerait : %s | genres Planète BD : %s' % (nom[:32], b['tome'], {k: '%s ⇒ %s' % (cut(ancien.get(k)), cut(v)) for k, v in maj.items() if k != 'extra'} or 'rien (déjà identique)', ', '.join(d['genres']) or '-'), flush=True)
# Règle permanente : le sous-genre du tome 1 (à défaut, du plus petit tome qui en a un) s'applique à tous les tomes de la série
par_id = {bid: maj for bid, maj in plan}; nb_sg = 0
for sid in {b_.get('series_id') for b_ in cibles[:MAX] if b_.get('series_id') in series}:
    tomes = sorted([x for x in tous if x.get('series_id') == sid and x.get('tome')], key=lambda x: x['tome'])
    exi = lambda x: (par_id.get(x['id'], {}).get('extra') or x.get('extra') or {})
    sg = next((str(exi(x).get('subgenre') or '').strip() for x in tomes if str(exi(x).get('subgenre') or '').strip()), '')
    if not sg: continue
    for x in tomes:
        if str(exi(x).get('subgenre') or '').strip() != sg:
            if x['id'] not in par_id and not x.get('_plein'):   # extra complet de ce tome (sinon on écraserait ses autres données)
                _r = call('GET', '/rest/v1/ml_books?select=extra&id=eq.%s' % x['id'], token=tok); x['extra'] = (_r[0].get('extra') if _r else None) or {}; x['_plein'] = True
            ex2 = dict(exi(x)); ex2['subgenre'] = sg; par_id.setdefault(x['id'], {})['extra'] = ex2; nb_sg += 1
plan = list(par_id.items())
if nb_sg: print('Sous-genre du tome 1 appliqué à %d autre(s) tome(s) de la série.' % nb_sg, flush=True)
print('Bilan : %d sûrs, %d à vérifier (auteur différent), %d introuvables.' % (sur, douteux, introuvable), flush=True)
if DRY: print('ESSAI À BLANC : rien n’a été écrit dans ta base.'); sys.exit(0)
for bid, maj in plan:
    maj.pop('série', None)
    call('PATCH', '/rest/v1/ml_books?id=eq.%s' % bid, maj, token=tok, extra={'Prefer': 'return=minimal'})
print('Écrit pour %d tome(s).' % len(plan))
for sid, nm in renames.items(): call('PATCH', '/rest/v1/ml_series?id=eq.%s' % sid, {'name': nm}, token=tok, extra={'Prefer': 'return=minimal'})
if renames: print('Séries renommées d\'après Planète BD : %d.' % len(renames))
