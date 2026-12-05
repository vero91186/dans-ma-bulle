# Diagnostic en lecture seule : comment fonctionne la recherche de BDphile ? Rien n'est écrit dans la base.
import re, html, time, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, type(e).__name__ + ' ' + str(e)[:100]
c, h = get('https://www.bdphile.fr/search/'); print('/search/ HTTP', c, len(h))
for f in re.findall(r'(?is)<form.*?</form>', h)[:4]: print('FORM:', re.sub(r'\s+', ' ', f)[:500])
for i in re.findall(r'(?is)<input[^>]*>', h)[:10]: print('INPUT:', re.sub(r'\s+', ' ', i)[:200])
srcs = re.findall(r'<script[^>]+src="([^"]+)"', h); print('SCRIPTS:', srcs[:10])
for m in dict.fromkeys(re.findall(r'["\'](/[a-zA-Z0-9_/\-\.]*(?:search|suggest|autocomplete|ajax)[a-zA-Z0-9_/\-\.\?=&%]*)["\']', h)): print('CHEMIN:', m)
for s in srcs[:6]:
    u = urllib.parse.urljoin('https://www.bdphile.fr/', s)
    if 'bdphile' not in u: continue
    c2, j = get(u); time.sleep(1)
    for m in dict.fromkeys(re.findall(r'["\'`](/[a-zA-Z0-9_/\-\.]*(?:search|suggest|autocomplete)[a-zA-Z0-9_/\-\.\?=&%\$\{\}]*)["\'`]', j)): print('JS', s[-30:], 'CHEMIN:', m)
print('== essais ==')
for u in ['https://www.bdphile.fr/search/?q=coucher+dehors', 'https://www.bdphile.fr/search/?search=coucher+dehors', 'https://www.bdphile.fr/search/?query=coucher+dehors', 'https://www.bdphile.fr/search/?text=coucher+dehors', 'https://www.bdphile.fr/search/coucher+dehors', 'https://www.bdphile.fr/search/?s=coucher+dehors']:
    c, t = get(u); time.sleep(1.5)
    l = list(dict.fromkeys(re.findall(r'href="(/(?:album|series)/[^"]+)"', t)))[:3]
    print('HTTP', c, u, '|', len(l), 'lien(s)', l, '|', 'erreur' if 'Oups' in t else '')
