# Diagnostic en lecture seule : recherche Planète BD (mot-clef) et page série. Rien n'est écrit dans la base.
import re, time, html, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, type(e).__name__
cut = lambda t, n=300: re.sub(r'\s+', ' ', t)[:n]
c, t = get('https://www.planetebd.com/robots.txt'); print('RES robots-regles', [l for l in t.splitlines() if re.match(r'(?i)\s*(user-agent|disallow|allow|crawl-delay|sitemap|content-signal)', l)][:25], flush=True)
for q in ['a coucher dehors', 'Blacksad', 'Les Mémés']:
    c, x = get('https://www.planetebd.com/recherche.html?mot-clef=' + urllib.parse.quote_plus(q)); time.sleep(2)
    l = list(dict.fromkeys(re.findall(r'href="((?:https://www\.planetebd\.com)?/bd/(?:series/)?[^"]+\.html)"', x)))[:8]
    print('RES recherche', q, c, len(x), l, flush=True)
c, s = get('https://www.planetebd.com/bd/series/a-coucher-dehors/11819.html'); time.sleep(2)
print('RES serie', c, '| albums :', list(dict.fromkeys(re.findall(r'href="((?:https://www\.planetebd\.com)?/bd/[^"/]+/a-coucher-dehors/[^"]+\.html)"', s)))[:6], flush=True)
s2 = re.sub(r'(?is)<(script|style|svg|noscript).*?</\1>', '', s); i = s2.find('<h1'); print('RES serie-html', cut(s2[i:i + 1800], 1800), flush=True)
c, a = get('https://www.planetebd.com/bd/bamboo/a-coucher-dehors/a-coucher-dehors-t1/29217.html'); a2 = re.sub(r'(?is)<(script|style|svg|noscript).*?</\1>', '', a)
for k in ['Scénario', 'Dessin', 'Éditeur', 'ISBN', 'Date', 'pages', 'Résumé', 'Genre']:
    j = a2.find(k); print('RES album', k, cut(a2[max(0, j - 60):j + 220], 280) if j >= 0 else 'absent', flush=True)
