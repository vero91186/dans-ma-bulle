# Diagnostic en lecture seule : rubriques de la recherche Planète BD (bd / mangas / comics). Rien n'est écrit dans la base.
import re, time, urllib.request, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode('utf-8', 'replace')
    except Exception as e: return 'ERR ' + str(e)[:60]
cut = lambda t, n=300: re.sub(r'\s+', ' ', t)[:n]
h = get('https://www.planetebd.com/recherche.html?mot-clef=Stillwater'); time.sleep(1.5)
print('RES liens-recherche', [x for x in dict.fromkeys(re.findall(r'href="([^"]*recherche[^"]*)"', h))][:15], flush=True)
print('RES onglets', [(a, re.sub(r'<[^>]+>', '', b)[:30]) for a, b in re.findall(r'<a[^>]+href="([^"]*)"[^>]*>(.*?)</a>', h, re.S) if re.search(r'(?i)manga|comics|tous types|bandes dessin', re.sub(r'<[^>]+>', '', b)) and len(b) < 200][:12], flush=True)
print('RES selects', [cut(x, 250) for x in re.findall(r'(?is)<(?:select|input)[^>]*(?:name|id)="[^"]*(?:type|categ|rubrique|section)[^"]*"[^>]*>', h)][:6], flush=True)
for u in ['https://www.planetebd.com/recherche.html?mot-clef=Stillwater&type=comics', 'https://www.planetebd.com/comics/recherche.html?mot-clef=Stillwater', 'https://www.planetebd.com/recherche.html?mot-clef=Tokyo+ghoul&type=mangas', 'https://www.planetebd.com/manga/recherche.html?mot-clef=Tokyo+ghoul', 'https://www.planetebd.com/recherche.html?mot-clef=Tokyo+ghoul&univers=manga']:
    x = get(u); time.sleep(1.5)
    print('RES essai', u, '|', list(dict.fromkeys(re.findall(r'href="((?:https://www\.planetebd\.com)?/(?:bd|manga|mangas|comics)/[^"]+\.html)"', x)))[:4], '|', cut(x, 60) if x.startswith('ERR') else '', flush=True)
