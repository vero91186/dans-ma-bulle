# Cherche l'ISBN des livres Calibre qui n'en ont pas, à partir du titre, du tome et de l'auteur (catalogue de la BnF).
# 1) Sans option : écrit isbn_trouves.csv (à relire, rien n'est modifié dans Calibre).
# 2) Avec --appliquer : écrit dans Calibre les ISBN « sûrs » (Calibre doit être FERMÉ). Les autres restent dans le CSV.
# Usage :  python isbn_calibre.py [--bibliotheque "Y:\Calibre"] [--limite 50] [--serie "Naruto"] [--appliquer]
# Rien d'autre que la bibliothèque standard de Python n'est nécessaire.
import argparse, csv, json, os, re, shutil, sqlite3, subprocess, sys, tempfile, time, unicodedata
import urllib.parse, urllib.request
import xml.etree.ElementTree as ET

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

def isbn_ok(x):
    x = re.sub(r'[^0-9Xx]', '', x or '').upper()
    if len(x) == 13 and x.isdigit():
        return x if sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(x)) % 10 == 0 else ''
    if len(x) == 10 and x[:9].isdigit():
        return x if sum((10 - i) * (10 if c == 'X' else int(c)) for i, c in enumerate(x)) % 11 == 0 else ''
    return ''

ap = argparse.ArgumentParser()
ap.add_argument('--bibliotheque', help='dossier Calibre (ou chemin de metadata.db)')
ap.add_argument('--limite', type=int, default=0, help='ne traiter que N livres (pour tester)')
ap.add_argument('--serie', default='', help='ne traiter que les livres dont la série ou le titre contient ce texte')
ap.add_argument('--appliquer', action='store_true', help='écrire les ISBN sûrs dans Calibre (Calibre fermé)')
ap.add_argument('--sortie', default='isbn_trouves.csv')
a = ap.parse_args()

here = os.path.dirname(os.path.abspath(__file__))
src = a.bibliotheque
if not src:
    try: src = json.load(open(os.path.join(here, 'sync_config.json'), encoding='utf-8')).get('calibre_metadata')
    except Exception: src = None
if not src: sys.exit('Indique la bibliothèque : --bibliotheque "Y:\\Calibre" (ou renseigne calibre_metadata dans sync_config.json).')
if os.path.isdir(src): src = os.path.join(src, 'metadata.db')
if not os.path.isfile(src): sys.exit('metadata.db introuvable : ' + src)
biblio = os.path.dirname(src)

tmp = tempfile.mkdtemp(); cp = os.path.join(tmp, 'm.db'); shutil.copyfile(src, cp)
con = sqlite3.connect(cp); q = con.cursor()
auteurs = {}
for b, n in q.execute('select l.book, a.name from books_authors_link l join authors a on a.id = l.author order by l.id'): auteurs.setdefault(b, []).append(n)
series = dict(q.execute('select l.book, s.name from books_series_link l join series s on s.id = l.series'))
ident = {}
for b, t, v in q.execute('select book, type, val from identifiers'): ident.setdefault(b, {})[t] = v
livres = []
for bid, titre, idx in q.execute('select id, title, series_index from books order by id'):
    if isbn_ok(ident.get(bid, {}).get('isbn')): continue
    s = series.get(bid)
    tome = int(idx) if s and idx and float(idx) == int(idx) and idx > 0 else None
    livres.append({'id': bid, 'title': titre, 'serie': s, 'tome': tome, 'auteur': (auteurs.get(bid) or [''])[0], 'ids': ident.get(bid, {})})
con.close(); shutil.rmtree(tmp, ignore_errors=True)
if a.serie: livres = [l for l in livres if norm(a.serie) in norm((l['serie'] or '') + ' ' + l['title'])]
if a.limite: livres = livres[:a.limite]
print(len(livres), 'livre(s) sans ISBN à traiter.')

def web(url):
    for essai in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)'})
            with urllib.request.urlopen(req, timeout=30) as r: return r.read()
        except Exception: time.sleep(2 * (essai + 1))
    return None

def bnf(base, auteur, tome=None):
    cql = 'bib.title all "%s"' % (base.replace('"', ' ') + (' %d' % tome if tome else ''))
    if auteur: cql += ' and bib.author all "%s"' % re.sub(r'[",]', ' ', auteur.split(',')[0]).strip().split(' ')[-1]
    x = web('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=30&query=' + urllib.parse.quote(cql))
    out = []
    if not x: return None
    try: root = ET.fromstring(x)
    except ET.ParseError: return None
    for rec in root.iter():
        if rec.tag.split('}')[-1] != 'dc' and not rec.tag.endswith('}dc'): continue
        d = {}
        for e in rec:
            d.setdefault(e.tag.split('}')[-1], []).append((e.text or '').strip())
        isbns = [isbn_ok(re.sub(r'(?i)^isbn\s*', '', t)) for t in d.get('identifier', []) if re.search(r'(?i)isbn|^97[89]', t)]
        isbns = [i for i in isbns if i]
        if not isbns: continue
        out.append({'titre': ' / '.join(d.get('title', [])[:1]), 'isbn': isbns[0], 'editeur': (d.get('publisher') or [''])[0], 'date': (d.get('date') or [''])[0],
                    'lang': ' '.join(d.get('language', [])), 'auteur': ' '.join(d.get('creator', []))})
    return out

def numeros(t):
    t = norm(t)
    return {int(n) for n in re.findall(r'(?<![0-9])0*([0-9]{1,3})(?![0-9])', t)}

def chercher(l):
    base = l['serie'] or re.sub(r'(?i)[\s,:\-–]*(t|tome|vol\.?|volume|n°|#)?\s*0*\d+\s*$', '', l['title']).strip() or l['title']
    base = re.sub(r'\s*\(.*?\)\s*', ' ', base).strip()
    cands = bnf(base, l['auteur'], l['tome'])
    if cands is None: return 'erreur', []
    nb, bons = norm(base), []
    for c in cands:
        t = norm(c['titre'])
        if nb not in t: continue
        if 'fre' not in c['lang'] and c['lang']: continue
        if l['tome']:
            if l['tome'] not in numeros(c['titre'].replace(base, ' ')): continue
        elif norm(re.split(r' [/(:] ?|\. ', c['titre'])[0]) != norm(l['title']): continue
        bons.append(c)
    uniq = {}
    for c in bons: uniq.setdefault(c['isbn'], c)
    bons = list(uniq.values())
    if len(bons) == 1: return 'sûr', bons
    if bons: return 'à vérifier', bons
    return 'introuvable', []

lignes, surs = [], []
for i, l in enumerate(livres, 1):
    conf, bons = chercher(l)
    for c in (bons[:3] or [{}]):
        lignes.append([l['id'], l['title'], l['serie'] or '', l['tome'] or '', l['auteur'], conf, c.get('isbn', ''), c.get('titre', ''), c.get('editeur', ''), c.get('date', '')])
    if conf == 'sûr': surs.append((l, bons[0]['isbn']))
    if i % 20 == 0 or i == len(livres): print('  %d / %d  (sûrs : %d)' % (i, len(livres), len(surs)), flush=True)
    time.sleep(0.4)
with open(a.sortie, 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f, delimiter=';'); w.writerow(['calibre_id', 'titre', 'serie', 'tome', 'auteur', 'confiance', 'isbn', 'titre_bnf', 'editeur', 'date']); w.writerows(lignes)
print('Fichier écrit :', os.path.abspath(a.sortie), '·', len(surs), 'ISBN sûr(s) sur', len(livres))

if a.appliquer and surs:
    exe = shutil.which('calibredb') or next((p for p in (r'C:\Program Files\Calibre2\calibredb.exe', r'C:\Program Files (x86)\Calibre2\calibredb.exe') if os.path.exists(p)), None)
    if not exe: sys.exit('calibredb introuvable : le CSV est prêt, mais rien n\'a été écrit dans Calibre.')
    ok = 0
    for l, isbn in surs:
        ids = dict(l['ids']); ids['isbn'] = isbn
        r = subprocess.run([exe, 'set_metadata', str(l['id']), '--field', 'identifiers:' + ','.join('%s:%s' % kv for kv in ids.items()), '--with-library', biblio], capture_output=True, text=True)
        if r.returncode: print('Échec pour', l['title'], ':', (r.stderr or r.stdout).strip()[:200]);
        else: ok += 1
    print(ok, 'ISBN écrit(s) dans Calibre.')
elif a.appliquer: print('Rien de sûr à écrire.')
