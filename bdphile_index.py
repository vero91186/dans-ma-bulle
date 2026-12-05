# Construit l'index des séries BDphile (identifiant + nom) en parcourant les listes publiques (autorisées par robots.txt), lentement. Rien n'est écrit dans la base Supabase.
import json, os, re, sys, time, urllib.request, urllib.error
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
CAT = os.environ.get('CATEGORIE', 'bd')   # bd ou comics
def get(u):
    for essai in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code in (429, 503): time.sleep(20 * (essai + 1)); continue
            return e.code, ''
        except Exception: time.sleep(5)
    return 0, ''
fich = 'bdphile_index_%s.json' % CAT
idx = json.load(open(fich)) if os.path.exists(fich) else {}
debut = int(os.environ.get('DEBUT', '0') or 0); fin = int(os.environ.get('FIN', '60000') or 60000); start = debut; vides = 0
while start <= fin:
    c, h = get('https://www.bdphile.fr/series/%s/?start=%d' % (CAT, start)); time.sleep(1.5)
    if c != 200: print('HTTP %s à start=%d' % (c, start), flush=True); vides += 1
    else:
        l = re.findall(r'href="(?:https://www\.bdphile\.fr)?/series/%s/(\d+)-([^"/?#]+)"' % CAT, h)
        nouveaux = {i: s for i, s in l if i not in idx}; idx.update(nouveaux); vides = 0 if l else vides + 1
        if start % 1000 == 0: print('start=%d : %d séries dans l\'index' % (start, len(idx)), flush=True)
    if vides >= 3: break
    start += 50
json.dump(idx, open(fich, 'w'), ensure_ascii=False, separators=(',', ':'))
print('Index %s : %d séries (fin à start=%d).' % (CAT, len(idx), start))
