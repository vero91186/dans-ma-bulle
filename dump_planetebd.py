# Diagnostic en lecture seule : page album / série Planète BD. Rien n'est écrit dans la base.
import re, time, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode('utf-8', 'replace')
    except Exception as e: return 'ERR ' + str(e)[:60]
u = 'https://www.planetebd.com/comics/panini-comics/tour-sombre/la-tour-sombre-t1/20502.html'
x = get(u); time.sleep(1.5)
liens = list(dict.fromkeys(re.findall(r'href="([^"]+)"', x)))
print('RES liens', [a for a in liens if re.search(r'tour-sombre|serie|collection', a)][:40], flush=True)
for a in [a for a in liens if re.search(r'/serie|/series', a)][:2] + ['https://www.planetebd.com/comics/panini-comics/tour-sombre/']:
    y = get(a if a.startswith('http') else 'https://www.planetebd.com' + a); time.sleep(1.5)
    print('RES page', a, len(y), y[:60] if y.startswith('ERR') else '', [z for z in dict.fromkeys(re.findall(r'href="([^"]*tour-sombre[^"]*\.html)"', y))][:30], flush=True)
