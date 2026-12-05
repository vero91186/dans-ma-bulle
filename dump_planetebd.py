# Diagnostic en lecture seule : pages série de Planète BD (La tour sombre). Rien n'est écrit dans la base.
import re, time, urllib.request, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode('utf-8', 'replace')
    except Exception as e: return 'ERR ' + str(e)[:60]
L = r'href="((?:https://www\.planetebd\.com)?/(?:bd|manga|comics)/[^"]+\.html)"'
for typ in ('', 'comics', 'mangas'):
    for q in ('La tour sombre', 'tour sombre', 'Dark Tower'):
        h = get('https://www.planetebd.com/recherche.html?mot-clef=' + urllib.parse.quote_plus(q) + ('&type=' + typ if typ else '')); time.sleep(1.5)
        al = list(dict.fromkeys(re.findall(L, h)))
        print('RES', typ or 'bd', q, len(al), [a for a in al if re.search('tour-sombre|dark-tower', a)][:8], flush=True)
        if typ == '' and q == 'La tour sombre': H = h
al = [a for a in dict.fromkeys(re.findall(L, H)) if re.search('tour-sombre|dark-tower', a)]
if al:
    u = 'https://www.planetebd.com' + al[0] if al[0].startswith('/') else al[0]
    x = get(u); time.sleep(1.5)
    print('RES album', u, flush=True)
    print('RES liens série', [a for a in dict.fromkeys(re.findall(r'href="([^"]+)"', x)) if re.search(r'tour-sombre|serie', a)][:25], flush=True)
