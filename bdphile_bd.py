# Compléter les tomes de BD avec BDphile (titre, scénario/dessin, éditeur, date, ISBN, pages, résumé français). La fiche BDphile est retrouvée automatiquement d'après le titre grâce à l'index bdphile_index_bd.json.
# Sécurité : on n'écrit QUE si l'auteur de la fiche correspond à celui de BDphile ; les valeurs de la fiche sont REMPLACÉES (jamais de champ vidé). Essai à blanc par défaut (DRY_RUN=1).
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
MOIS = {'janvier': 1, 'fevrier': 2, 'mars': 3, 'avril': 4, 'mai': 5, 'juin': 6, 'juillet': 7, 'aout': 8, 'septembre': 9, 'octobre': 10, 'novembre': 11, 'decembre': 12}
KIND = os.environ.get('KIND', 'bd'); CAT = 'comics' if KIND == 'comics' else 'bd'
try: INDEX = json.load(open('bdphile_index_%s.json' % CAT))
except Exception: sys.exit('Index BDphile introuvable : lance d\'abord le workflow « Index des séries BDphile ».')
def cle(s): return re.sub(r'[^a-z0-9]+', '-', ascii_(s).lower()).strip('-')
PAR_CLE = {}
for i_, sl_ in INDEX.items(): PAR_CLE.setdefault(cle(sl_), []).append(i_)
ART = re.compile(r'^(?:le|la|les|l|un|une|the|a|an)-')
def texte(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', h))).strip()
def candidats(nom):
    """Séries BDphile dont le nom (ou le nom sans article) correspond au titre cherché."""
    ks = [cle(nom)]; ks += [ART.sub('', ks[0])]
    parts = [p for p in re.split(r'\s+[-–—:~]\s+', nom) if len(p.strip()) >= 3]
    ks += [cle(p) for p in parts[:1]]
    out = []
    for k in dict.fromkeys(ks):
        for i_ in PAR_CLE.get(k, []): out.append(i_)
        for kk, ids in PAR_CLE.items():   # BDphile écrit parfois « l-… » à la place de l'article (l-anxiete) ou le tome dans le nom
            if kk != k and (ART.sub('', kk) == k or kk == ART.sub('', k)): out += ids
    return list(dict.fromkeys(out))
def lire_fiche(serie, tome):
    global essais; essais = []
    for sid in candidats(serie)[:4]:
        url_s = 'https://www.bdphile.fr/series/%s/%s-%s' % (CAT, sid, INDEX[sid]); c, hs = get(url_s); time.sleep(1.5)
        if c != 200: essais.append('série %s→%s' % (sid, c)); continue
        # lignes du tableau des tomes : numéro de tome → adresse de l'album
        liens = {}
        for tr in re.findall(r'(?is)<tr>(.*?)</tr>', hs):
            n = re.search(r'<td[^>]*>\s*(\d+)\s*</td>', tr); a = re.search(r'href="(https://www\.bdphile\.fr/album/%s/\d+-[^"]+)"' % CAT, tr)
            if n and a: liens.setdefault(int(n.group(1)), a.group(1))
        if not liens:   # one-shot : un seul album lié à la série
            a = re.findall(r'href="(https://www\.bdphile\.fr/album/%s/\d+-[^"]+)"' % CAT, hs)
            if a: liens[1] = a[0]
        if tome not in liens: essais.append('série %s (%s) sans tome %s (tomes connus : %s)' % (sid, INDEX[sid], tome, sorted(liens)[:8])); continue
        c, h = get(liens[tome]); time.sleep(1.5)
        if c != 200: essais.append('album %s→%s' % (liens[tome], c)); continue
        d = {'url': liens[tome], 'serie_url': url_s}
        h1 = re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S); d['serie'] = texte(h1.group(1)).replace(' FR', '').strip() if h1 else ''
        g = re.search(r'BD\s*/\s*(.*?)</div>', hs, re.S) or re.search(r'(?:Comics|Manga)\s*/\s*(.*?)</div>', hs, re.S)
        d['genres'] = [texte(x) for x in re.findall(r'<a[^>]*>(.*?)</a>', g.group(1), re.S)] if g else []
        dl = re.search(r'(?s)<dl>(.*?)</dl>', h); champs = {}
        for dt, dd in re.findall(r'(?s)<dt>(.*?)</dt>\s*<dd>(.*?)</dd>', dl.group(1) if dl else ''): champs.setdefault(texte(dt), []).append(texte(dd))
        nom_ = lambda x: re.sub(r'\s*\(.*?\)\s*', ' ', x).strip()   # « Anlor (Anne-Laure Bizot) » → « Anlor »
        d['scenario'] = [nom_(x) for k in champs for x in champs[k] if re.match(r'(?i)sc[ée]nario|sc[ée]n', k)]
        d['dessin'] = [nom_(x) for k in champs for x in champs[k] if re.match(r'(?i)dessin|couleur|encrage|illustr', k)]
        d['autres'] = [nom_(x) for k in champs for x in champs[k] if re.match(r'(?i)traduct|lettrage|adapt|texte|id[ée]e|auteur', k) and not re.match(r'(?i)traduct|lettrage', k)]
        d['editeur'] = (champs.get('Éditeur') or champs.get('Editeur') or [''])[0]
        dp = (champs.get('Date de publication') or [''])[0]; m = re.match(r'(\d{1,2})\s+(\w+)\s+(\d{4})', dp)
        if m and MOIS.get(ascii_(m.group(2)).lower()): d['date'] = '%s-%02d-%02d' % (m.group(3), MOIS[ascii_(m.group(2)).lower()], int(m.group(1)))
        fm = (champs.get('Format') or [''])[0]; p = re.search(r'(\d{2,4})\s*pages', fm); d['pages'] = int(p.group(1)) if p else None
        e = re.sub(r'\D', '', (champs.get('EAN') or champs.get('ISBN') or [''])[0]); d['isbn'] = e if len(e) == 13 else ''
        sm = re.search(r'(?s)<p class="synopsis[^"]*">(.*?)</p>', h); d['resume'] = texte(sm.group(1))[:3000] if sm else ''
        oi = re.search(r'<meta property="og:image" content="(.*?)"', h); d['cover'] = html.unescape(oi.group(1)) if oi and oi.group(1).startswith('http') else ''
        d['auteur'] = ', '.join(dict.fromkeys(d['scenario'] + d['dessin'] + d['autres']))
        if not d['auteur'] and not d['resume']: essais.append('album %s sans infos reconnues' % liens[tome]); continue
        return d
    return None
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
TT = re.compile(r'\s*[-–—,:(]?\s*(?:tome|vol\.?|volume|t\.?)\s*\d+.*$', re.I)
tous = lire('ml_books', 'id,title,series_id,tome,authors,isbn,summary,publisher,pubdate,pages,cover,extra', '&kind=eq.%s' % KIND)
livres = [b for b in tous if b.get('series_id') in series and b.get('tome')]
sans = []
for b in tous:   # BD sans série : on cherche avec leur titre (tome 1 si le titre n'en porte pas)
    if b.get('series_id') in series or not (b.get('title') or '').strip(): continue
    t = b['title']; m = re.search(r'(?:tome|vol\.?|volume|t\.?)\s*(\d+)', t, re.I)
    b['_nom'] = TT.sub('', t).strip() or t; b['tome'] = b.get('tome') or (int(m.group(1)) if m else 1); sans.append(b)
livres += sans
print('%d livre(s) sans série ajoutés à la recherche.' % len(sans), flush=True)
TITRE = os.environ.get('TITRE', '').strip().lower(); LIVRE_ID = os.environ.get('LIVRE_ID', '').strip(); SERIE_ID = os.environ.get('SERIE_ID', '').strip()
if LIVRE_ID: cibles = [b for b in livres if b['id'] == LIVRE_ID]
elif SERIE_ID: cibles = [b for b in livres if str(b.get('series_id')) == SERIE_ID]
elif TITRE: cibles = [b for b in livres if TITRE in ((b.get('title') or '') + ' ' + (b.get('_nom') or series.get(b.get('series_id'), ''))).lower()]
else: cibles = [b for b in livres if not (b.get('extra') or {}).get('bdphile') and not (b.get('extra') or {}).get('bdphile_essai')]
print('%d tome(s) de %s ; %d pas encore passés par BDphile ; on en traite %d.' % (len(livres), KIND, len(cibles), min(MAX, len(cibles))), flush=True)
sur = douteux = introuvable = 0; plan = []; renames = {}
for b in cibles[:MAX]:
    nom = b.get('_nom') or series[b['series_id']]; d = lire_fiche(nom, int(b['tome']))
    if not d: introuvable += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, bdphile_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'introuvable'})})); print('  ? %-32s T%s : fiche introuvable sur BDphile ; essais : %s' % (nom[:32], b['tome'], ' | '.join(essais) or 'aucun'), flush=True); continue
    if (b.get('authors') or '').strip() and not (mots(d['auteur']) & mots(b.get('authors'))):
        douteux += 1; plan.append((b['id'], {'extra': dict(b.get('extra') or {}, bdphile_essai={'date': time.strftime('%Y-%m-%d'), 'resultat': 'auteur différent'})})); print('  ! %-32s T%s : AUTEUR DIFFÉRENT (BDphile « %s » ≠ fiche « %s ») → rien écrit' % (nom[:32], b['tome'], d['auteur'], (b.get('authors') or '')[:30]), flush=True); continue
    sur += 1; maj = {}; ancien = {}
    def remplacer(champ, valeur):
        if valeur not in (None, '', 0) and valeur != b.get(champ): ancien[champ] = b.get(champ); maj[champ] = valeur   # BDphile remplace la valeur de la fiche, mais ne vide jamais un champ
    remplacer('summary', d.get('resume')); remplacer('publisher', d.get('editeur')); remplacer('pubdate', d.get('date')); remplacer('isbn', d.get('isbn')); remplacer('pages', d.get('pages'))
    nm = TT.sub('', d.get('serie') or '').strip()
    if nm and len(nm) > 1:
        edition = re.search(r'\b(deluxe|perfect|ultimate|int[eé]grale|[eé]dition|collector|coffret|prestige)\b', nm, re.I); sid = b.get('series_id')
        if sid in series:
            nouveau = '%s T%s' % (nm, str(b['tome']).zfill(2))
            if not edition and nm != series[sid]: renames[sid] = nm; ancien['série'] = series[sid]; maj['série'] = nm; series[sid] = nm
        else:
            ot = b.get('title') or ''; mt = TT.search(ot); nouveau = nm + (ot[mt.start():] if mt else '')
        if nouveau != b.get('title'): ancien['title'] = b.get('title'); maj['title'] = nouveau
    remplacer('authors', ', '.join(dict.fromkeys(d['scenario'] + d['autres'])) or d['auteur'])   # scénario (+ autres) ; le dessin va dans « illustrateur »
    (None if '/storage/v' in (b.get('cover') or '') else remplacer('cover', d.get('cover')))   # une couverture que tu as toi-même enregistrée est gardée
    ex = dict(b.get('extra') or {}); ex.pop('bdphile_essai', None)
    if d['dessin'] and ', '.join(d['dessin']) != ex.get('illus'): ancien['illustrateur'] = ex.get('illus'); maj['illustrateur'] = ', '.join(d['dessin']); ex['illus'] = ', '.join(d['dessin'])
    ex['bdphile'] = {'url': d['url'], 'date': time.strftime('%Y-%m-%d'), 'genres': d['genres']}; maj['extra'] = ex
    plan.append((b['id'], maj))
    cut = lambda v: (v[:50] + '…') if isinstance(v, str) and len(v) > 50 else v
    print('  ✓ %-32s T%s → remplacerait : %s | genres BDphile : %s' % (nom[:32], b['tome'], {k: '%s ⇒ %s' % (cut(ancien.get(k)), cut(v)) for k, v in maj.items() if k != 'extra'} or 'rien (déjà identique)', ', '.join(d['genres']) or '-'), flush=True)
print('Bilan : %d sûrs, %d à vérifier (auteur différent), %d introuvables.' % (sur, douteux, introuvable), flush=True)
if DRY: print('ESSAI À BLANC : rien n’a été écrit dans ta base.'); sys.exit(0)
for bid, maj in plan:
    maj.pop('série', None); maj.pop('illustrateur', None)
    call('PATCH', '/rest/v1/ml_books?id=eq.%s' % bid, maj, token=tok, extra={'Prefer': 'return=minimal'})
print('Écrit pour %d tome(s).' % len(plan))
for sid, nm in renames.items(): call('PATCH', '/rest/v1/ml_series?id=eq.%s' % sid, {'name': nm}, token=tok, extra={'Prefer': 'return=minimal'})
if renames: print('Séries renommées d\'après BDphile : %d.' % len(renames))
