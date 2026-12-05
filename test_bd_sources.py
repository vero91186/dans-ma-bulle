# Diagnostic en lecture seule : retrouver une série BDphile à partir de son titre (sitemap, listes, moteurs). Rien n'est écrit dans la base.
import re, html, time, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, type(e).__name__ + ' ' + str(e)[:100]
def cut(t, n=200): return re.sub(r'\s+', ' ', t)[:n]
c, t = get('https://www.bdphile.fr/robots.txt'); print('RES robots', c, cut(t, 400), flush=True)
sm = re.findall(r'(?i)sitemap:\s*(\S+)', t) if c == 200 else []
for u in sm[:3] + ['https://www.bdphile.fr/sitemap.xml']:
    c, x = get(u); time.sleep(1)
    locs = re.findall(r'<loc>([^<]+)</loc>', x)
    print('RES sitemap', u, c, len(locs), 'url(s)', locs[:4], flush=True)
    for l in [l for l in locs if 'xml' in l][:3]:
        c2, y = get(l); time.sleep(1); ls = re.findall(r'<loc>([^<]+)</loc>', y)
        print('RES  sous-plan', l, c2, len(ls), ls[:3], [s for s in ls if 'coucher-dehors' in s][:3], flush=True)
    if sm and u in sm: break
for u in ['https://www.bdphile.fr/series/bd/', 'https://www.bdphile.fr/series/bd/A/', 'https://www.bdphile.fr/series/', 'https://www.bdphile.fr/series/bd/25383-a-coucher-dehors']:
    c, x = get(u); time.sleep(1.5)
    l = re.findall(r'href="(?:https://www\.bdphile\.fr)?(/series/bd/\d+-[^"]+)"', x)
    print('RES liste', u, c, len(l), 'serie(s)', l[:3], '| pagination :', re.findall(r'href="([^"]*(?:page|letter|lettre|/[A-Z0-9]/)[^"]*)"', x)[:4], flush=True)
for nom, u in [('DuckDuckGo', 'https://html.duckduckgo.com/html/?q=' + urllib.parse.quote_plus('site:bdphile.fr a coucher dehors tome 1')), ('Bing', 'https://www.bing.com/search?q=' + urllib.parse.quote_plus('site:bdphile.fr a coucher dehors tome 1'))]:
    c, x = get(u); time.sleep(2)
    print('RES moteur', nom, c, re.findall(r'bdphile\.fr(?:%2F|/)(?:album|series)(?:%2F|/)[a-z]+(?:%2F|/)\d+-[a-z0-9\-]+', x)[:3], cut(x, 80) if c != 200 else '', flush=True)
