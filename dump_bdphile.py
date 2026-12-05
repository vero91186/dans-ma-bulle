# Diagnostic en lecture seule : Planète BD répond-il à un robot ? comment marche sa recherche ? Rien n'est écrit dans la base.
import re, time, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, type(e).__name__
cut = lambda t, n=300: re.sub(r'\s+', ' ', t)[:n]
c, t = get('https://www.planetebd.com/robots.txt'); print('RES robots', c, cut(t, 500), flush=True)
c, t = get('https://www.planetebd.com/bd/bamboo/a-coucher-dehors/a-coucher-dehors-t1/29217.html'); time.sleep(1.5)
print('RES fiche', c, len(t), '| ISBN', re.findall(r'97[89][\d\-]{10,14}', t)[:2], flush=True)
print('RES forms', [cut(f, 300) for f in re.findall(r'(?is)<form.*?</form>', t)[:3]], flush=True)
print('RES serie', list(dict.fromkeys(re.findall(r'href="((?:https://www\.planetebd\.com)?/bd/[^"]*a-coucher-dehors[^"]*)"', t)))[:8], flush=True)
q = urllib.parse.quote_plus('a coucher dehors')
for u in ['https://www.planetebd.com/search?q=' + q, 'https://www.planetebd.com/recherche?q=' + q, 'https://www.planetebd.com/search.php?q=' + q, 'https://www.planetebd.com/rechercher?q=' + q, 'https://www.planetebd.com/?s=' + q]:
    c, x = get(u); time.sleep(1.5)
    print('RES essai', c, u, '|', list(dict.fromkeys(re.findall(r'href="((?:https://www\.planetebd\.com)?/bd/[^"]+\.html)"', x)))[:3], '|', cut(x, 80) if c != 200 else '', flush=True)
