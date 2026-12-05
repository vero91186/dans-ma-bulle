# Diagnostic en lecture seule : pagination des listes BDphile et accès par ISBN. Rien n'est écrit dans la base.
import re, time, urllib.request, urllib.error
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
class NoRedir(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
def get(u, suivre=True):
    op = urllib.request.build_opener() if suivre else urllib.request.build_opener(NoRedir)
    try:
        with op.open(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.geturl(), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.headers.get('Location', ''), ''
    except Exception as e: return 0, '', type(e).__name__
c, _, h = get('https://www.bdphile.fr/series/bd/A/'); time.sleep(1.5)
print('RES liens de pagination :', [x for x in dict.fromkeys(re.findall(r'href="([^"]*)"', h)) if re.search(r'page|p=|offset|start|/\d+/?$', x) and 'series/bd/' in x][:10], flush=True)
print('RES totaux :', re.findall(r'(\d[\d\s]*)\s*(?:séries|résultats)', h)[:3], flush=True)
tn = lambda u: [re.findall(r'/series/bd/(\d+)-', x) for x in [get(u)[2]]][0][:3]
for suf in ['?page=2', '?p=2', '/2', '?start=52', '?offset=52', '?pg=2']:
    c, u, x = get('https://www.bdphile.fr/series/bd/A/' + suf); time.sleep(1.5)
    ids = re.findall(r'/series/bd/(\d+)-', x); print('RES page', suf, c, '|', len(ids), 'liens | premiers ids', ids[:3], flush=True)
for u in ['https://www.bdphile.fr/album/isbn/9782818940082', 'https://www.bdphile.fr/isbn/9782818940082', 'https://www.bdphile.fr/album/ean/9782818940082', 'https://www.bdphile.fr/album/bd/142168']:
    c, loc, x = get(u, False); time.sleep(1.5); print('RES isbn', u, c, loc[:100], flush=True)
