# Compléter les MANGAS avec AniList à partir du titre français de la série.
# Sécurité : on n'écrit QUE si l'auteur de la fiche correspond à un auteur AniList ; sinon la série est listée « à vérifier » et n'est pas touchée.
# Essai à blanc par défaut (DRY_RUN=1) : montre ce qui serait écrit, sans rien modifier.
# Champs repris : nombre de tomes de la série, statut de la série, couverture de la série (si vide), résumé (anglais, mis de côté pour traduction en français).
import json, os, re, sys, time, unicodedata, urllib.request, urllib.error
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']
DRY = os.environ.get('DRY_RUN', '1') != '0'; MAX = int(os.environ.get('MAX_SERIES', '10') or 10)
def call(method, path, body=None, token=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    req = urllib.request.Request(URL + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            t = r.read().decode(); return json.loads(t) if t else None
    except urllib.error.HTTPError as e: sys.exit('Erreur Supabase %s %s : %s' % (e.code, path, e.read().decode('utf-8', 'replace')[:300]))
tok = call('POST', '/auth/v1/token?grant_type=password', {'email': os.environ['BULLE_EMAIL'], 'password': os.environ['BULLE_PASSWORD']})['access_token']
def lire(table, cols, filtre=''):
    out, start = [], 0
    while True:
        r = call('GET', '/rest/v1/%s?select=%s%s&order=id&offset=%d&limit=1000' % (table, cols, filtre, start), token=tok); out += r
        if len(r) < 1000: return out
        start += 1000
def nom(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFD', str(s or '').lower()).encode('ascii', 'ignore').decode())
def mots(s): return set(w for w in re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFD', str(s or '').lower()).encode('ascii', 'ignore').decode()).split() if len(w) > 1)
Q = 'query($s:String){Media(search:$s,type:MANGA){id title{romaji english} volumes chapters status coverImage{large} description(asHtml:false) staff(perPage:6){edges{node{name{full}}}}}}'
def anilist(titre):
    for essai in range(3):
        try:
            req = urllib.request.Request('https://graphql.anilist.co', data=json.dumps({'query': Q, 'variables': {'s': titre}}).encode(),
                                         headers={'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'DansMaBulle/1.0'})
            return json.load(urllib.request.urlopen(req, timeout=30))['data']['Media']
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code == 429: time.sleep(30); continue
            return None
        except Exception: time.sleep(3)
    return None
STATUT = {'FINISHED': 'finished', 'CANCELLED': 'dropped', 'RELEASING': '', 'HIATUS': '', 'NOT_YET_RELEASED': ''}
series = {s['id']: s for s in lire('ml_series', 'id,name,total,cover,pub_status,summary,found')}
mangas = [b for b in lire('ml_books', 'id,series_id,authors,kind,extra', '&kind=eq.manga') if b.get('series_id') in series]
par_serie = {}
for b in mangas: par_serie.setdefault(b['series_id'], []).append(b)
# séries pas encore passées par AniList
cibles = [sid for sid in par_serie if not ((series[sid].get('found') or {}) if isinstance(series[sid].get('found'), dict) else {}).get('anilist')]
print('%d série(s) de mangas ; %d pas encore cherchée(s) sur AniList ; on en traite %d.' % (len(par_serie), len(cibles), min(MAX, len(cibles))), flush=True)
ok = verifier = aucun = 0; lignes = []
for sid in cibles[:MAX]:
    s = series[sid]; auteurs = ', '.join(b.get('authors') or '' for b in par_serie[sid])
    m = anilist(s['name']); time.sleep(1.2)
    if not m: aucun += 1; print('  ? %-34s AUCUN RÉSULTAT sur AniList' % s['name'][:34], flush=True); continue
    staff = [e['node']['name']['full'] for e in m['staff']['edges']]
    aut_ok = any(len(mots(a) & mots(auteurs)) >= 1 or nom(a) in nom(auteurs) for a in staff if mots(a))
    if not aut_ok:
        verifier += 1; print('  ! %-34s À VÉRIFIER : AniList = « %s » (auteurs %s) ≠ fiche (%s) → rien écrit' % (s['name'][:34], m['title']['romaji'], ', '.join(staff[:2]), auteurs[:40]), flush=True); continue
    ok += 1
    maj = {}
    if m.get('volumes') and not s.get('total'): maj['total'] = m['volumes']
    if STATUT.get(m['status']) and not s.get('pub_status'): maj['pub_status'] = STATUT[m['status']]
    if m.get('coverImage', {}).get('large') and not s.get('cover'): maj['cover'] = m['coverImage']['large']
    found = s.get('found') if isinstance(s.get('found'), dict) else {}
    found = dict(found, anilist={'id': m['id'], 'titre': m['title']['romaji'], 'resume_en': (m.get('description') or '')[:4000], 'a_traduire': bool(m.get('description')) and not s.get('summary')})
    maj['found'] = found
    lignes.append((sid, maj))
    print('  ✓ %-34s → %s | écrirait : %s | résumé EN %s' % (s['name'][:34], m['title']['romaji'], {k: v for k, v in maj.items() if k != 'found'}, 'à traduire' if found['anilist']['a_traduire'] else 'déjà un résumé'), flush=True)
print('Bilan : %d sûres, %d à vérifier, %d sans résultat.' % (ok, verifier, aucun), flush=True)
if DRY: print('ESSAI À BLANC : rien n’a été écrit dans ta base.'); sys.exit(0)
for sid, maj in lignes:
    call('PATCH', '/rest/v1/ml_series?id=eq.%s' % sid, maj, token=tok, extra={'Prefer': 'return=minimal'})
print('Écrit pour %d série(s).' % len(lignes))
