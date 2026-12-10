# Détecter, parmi les BD et comics, les séries que Manga-News connaît (mangas rangés par erreur). LECTURE SEULE : rien n est écrit, la liste est affichée dans le journal.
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
    except urllib.error.HTTPError as e: sys.exit('Erreur Supabase %s %s : %s' % (e.code, path, e.read().decode('utf-8', 'replace')[:300]))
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
    _sans = re.sub(r'\s+(?:et|&|and)\s+', ' ', nom)
    if _sans != nom: out += slugs(_sans)   # variante sans « et » / « & » (Pochi et Kuro → Pochi-Kuro)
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
    out += [cap + '-' + suf for suf in ('Deluxe', 'Perfect-Edition', 'Edition-Deluxe', 'Ultimate', 'Integrale')]   # éditions spéciales : Manga-News les nomme à part (ex. Master-Keaton-Deluxe)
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
def lire_fiche(serie, tome):
    global essais; essais = []
    parts = [p.strip() for p in re.split(r'\s+[-–—:~]\s+', serie) if len(p.strip()) >= 3]   # « 2nd Love - Once Upon a Lie » : Manga-News n'en garde parfois qu'une partie
    noms = list(dict.fromkeys([serie] + parts + [re.sub(r'\s+[-–—:~]\s+', ' ', serie), re.sub(r'\b2nd\b', 'Second', serie, flags=re.I), re.sub(r'\b3rd\b', 'Third', serie, flags=re.I), re.sub(r"^(a|an|the|le|la|les|l['’]|un|une)\s+", '', serie, flags=re.I), re.sub(r'\s+of\s+(?!the\b)', ' of the ', serie, count=1, flags=re.I)]))   # sans article de tête (A Journey… → Journey…)
    noms = [n for n in noms if len(n) >= 3]
    cle = lambda x: re.sub(r'[^a-z0-9]', '', ascii_(x).lower()).replace('eme', 'e')
    ok_serie = lambda slug: any(cle(slug).startswith(cle(n)) for n in noms)
    urls = [(sl, 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (sl, tome)) for sl in slugs(serie)]
    for nm in noms[1:]: urls += [(sl, 'https://www.manga-news.com/index.php/manga/%s/vol-%d' % (sl, tome)) for sl in slugs(nm)[:3]]
    if tome == 1: urls += [(sl, 'https://www.manga-news.com/index.php/manga/%s' % sl) for nm in noms for sl in slugs(nm)[:3]]   # one-shot : page sans numéro de volume
    i_u = 0; repli = False
    while True:
        if i_u >= len(urls):
            if repli: break
            repli = True   # dernier recours : la page « série » de Manga-News donne l'adresse exacte des volumes (ex. 103e → 103eme)
            bases = [re.sub(r'[^a-z0-9]+', '-', ascii_(n).lower()).strip('-') for n in noms]
            for sp in dict.fromkeys([v for base in bases for v in (base, re.sub(r'(?<=\d)e(?=-|$)', 'eme', base), re.sub(r'-(le|la|les|l|the)-', '-', base))]):
                c, h = get('https://www.manga-news.com/index.php/serie/%s' % sp); time.sleep(1.5)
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
        c, h = get(url); time.sleep(1.5)
        if c != 200 or 'Erreur - Manga News' in h[:3000]: essais.append('%s→%s' % (sl, c)); continue
        d = {'url': url}
        m = re.search(r'<meta name="description" content="(.*?)"\s*/?>', h, re.S)
        meta = html.unescape(m.group(1)) if m else ''
        mm = re.search(r'est un (?:manga|webtoon|manhwa|manhua)\s*(.*?)\s*de\s+(.+?)\s+publi[ée] le\s+(\d{1,2})\s+(\w+)\s+(\d{4})\s+par\s+(.+?)\s+-', meta)
        if not mm: essais.append('%s→page sans description reconnue (« %s »)' % (sl, meta[:90])); continue
        d['genre'], d['auteur'], d['editeur'] = mm.group(1), mm.group(2), mm.group(6).strip()
        mo = MOIS.get(ascii_(mm.group(4)).lower())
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
    return None
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
tous = lire('ml_books', 'id,title,series_id,tome,authors,publisher,pe:extra->planetebd_essai,pb:extra->planetebd', '&kind=in.(bd,comics)')
SEUL_INTROUVABLES = os.environ.get('SEULEMENT_INTROUVABLES', '0') == '1'   # 1 = ne contrôler que les séries dont un tome est « introuvable » sur Planète BD
par = {}
for b in tous:
    sid = b.get('series_id')
    if sid in series and b.get('tome'): par.setdefault(sid, []).append(b)
if SEUL_INTROUVABLES: par = {k: v for k, v in par.items() if any(((x.get('pe') or {}).get('resultat') == 'introuvable') and not x.get('pb') for x in v)}
cibles = sorted(par.items(), key=lambda kv: series[kv[0]].lower())
DEB = int(os.environ.get('DEBUT', '0') or 0)
print('%d série(s) BD/comics à contrôler ; on commence au rang %d, jusqu à %d séries.' % (len(cibles), DEB, MAX), flush=True)
trouves = 0; vus = 0
for sid, bs in cibles[DEB:DEB + MAX]:
    vus += 1
    b = min(bs, key=lambda x: x['tome'])
    try: d = lire_fiche(series[sid], b['tome'])
    except Exception as e: d = None
    if not d: continue
    ok = bool(mots(b.get('authors')) and mots(d.get('auteur')) and (mots(b.get('authors')) & mots(d.get('auteur'))))
    trouves += 1
    print('MANGA? %s | %s | %d tome(s) | éditeur fiche : %s | Manga-News : %s, %s, %s | auteur %s | %s' % ('SÛR' if ok else 'A VÉRIFIER', series[sid], len(bs), b.get('publisher'), d.get('genre'), d.get('auteur'), d.get('editeur'), 'identique' if ok else 'différent (fiche : %s)' % b.get('authors'), d['url']), flush=True)
print('Bilan : %d série(s) contrôlée(s), %d reconnue(s) par Manga-News.' % (vus, trouves), flush=True)
