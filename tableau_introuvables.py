# Tableau des séries de mangas pas encore traitées par Manga-News : une ligne par série, avec un lien de recherche Manga-News prêt à ouvrir.
# Lecture seule (rien n'est écrit dans la base). Sortie : introuvables_manganews.csv (séparateur « ; », UTF-8 avec BOM pour Excel).
import csv, json, os, sys, urllib.parse, urllib.request, urllib.error
URL = os.environ['SUPABASE_URL'].rstrip('/'); KEY = os.environ['SUPABASE_ANON_KEY']
def call(method, path, body=None, token=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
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
series = {s['id']: s['name'] for s in lire('ml_series', 'id,name')}
livres = lire('ml_books', 'id,title,series_id,tome,authors,isbn,mn:extra->manganews,es:extra->manganews_essai', '&kind=eq.manga')
groupes = {}
for b in livres:
    if b.get('mn'): continue
    cle = b.get('series_id') or b['id']
    nom = series.get(b.get('series_id')) or b.get('title') or ''
    g = groupes.setdefault(cle, {'nom': nom, 'tomes': [], 'auteur': '', 'statut': set(), 'isbn': ''})
    if b.get('tome'): g['tomes'].append(int(b['tome']))
    if not g['auteur'] and (b.get('authors') or '').strip(): g['auteur'] = b['authors'].strip()
    if not g['isbn'] and b.get('isbn'): g['isbn'] = b['isbn']
    g['statut'].add(((b.get('es') or {}).get('resultat')) or 'jamais essayé')
lignes = []
for g in groupes.values():
    t = sorted(g['tomes']); nb = len([1 for _ in g['tomes']]) or 1
    q = urllib.parse.quote(g['nom'])
    lignes.append([g['nom'], nb, (str(t[0]) + '-' + str(t[-1])) if t else '', g['auteur'], ' / '.join(sorted(g['statut'])), g['isbn'],
                   'https://www.manga-news.com/index.php/recherche/?q=' + q, ''])
lignes.sort(key=lambda r: r[0].lower())
with open('introuvables_manganews.csv', 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f, delimiter=';'); w.writerow(['serie', 'nb_tomes', 'tomes', 'auteur_fiche', 'statut', 'isbn', 'lien_recherche_manganews', 'LIEN_A_COLLER (page tome 1)']); w.writerows(lignes)
print('%d série(s), %d tome(s) non traités. Fichier : introuvables_manganews.csv' % (len(lignes), sum(r[1] for r in lignes)))
