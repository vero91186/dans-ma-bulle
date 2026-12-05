# Diagnostic en lecture seule : recherche AJAX de BDphile. Rien n'est écrit dans la base.
import re, html, time, urllib.request, urllib.error, urllib.parse, http.cookiejar
cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u, extra=None, data=None):
    h = dict(UA); h.update(extra or {})
    try:
        with op.open(urllib.request.Request(u, headers=h, data=data), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, type(e).__name__ + ' ' + str(e)[:100]
get('https://www.bdphile.fr/'); time.sleep(1)
q = urllib.parse.quote_plus('a coucher dehors')
AJ = {'X-Requested-With': 'XMLHttpRequest', 'Referer': 'https://www.bdphile.fr/'}
essais = [('GET page+referer', 'https://www.bdphile.fr/search/?q=' + q, {'Referer': 'https://www.bdphile.fr/'}, None),
          ('GET ajax q', 'https://www.bdphile.fr/search/ajax/?q=' + q, AJ, None),
          ('GET ajax term', 'https://www.bdphile.fr/search/ajax/?term=' + q, AJ, None),
          ('GET ajax query', 'https://www.bdphile.fr/search/ajax/?query=' + q, AJ, None),
          ('POST ajax q', 'https://www.bdphile.fr/search/ajax/', AJ, ('q=' + q).encode())]
for nom, u, ex, d in essais:
    c, t = get(u, ex, d); time.sleep(1.5)
    l = list(dict.fromkeys(re.findall(r'(?:https://www\.bdphile\.fr)?(/(?:album|series)/[a-z]+/[0-9a-z\-]+)', t)))[:4]
    print('RES', nom, 'HTTP', c, '|', len(t), 'octets |', l, '|', re.sub(r'\s+', ' ', t)[:160].replace('\n', ' '), flush=True)
