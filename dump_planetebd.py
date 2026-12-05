# Diagnostic en lecture seule : pages série de Planète BD (La tour sombre). Rien n'est écrit dans la base.
import re, time, urllib.request, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode('utf-8', 'replace')
    except Exception as e: return 'ERR ' + str(e)[:60]
L = r'href="((?:https://www\.planetebd\.com)?/(?:bd|manga|comics)/[^"]+\.html)"'
h = get('https://www.planetebd.com/recherche.html?mot-clef=La+tour+sombre&type=comics'); time.sleep(1.5)
al = list(dict.fromkeys(re.findall(L, h)))
print('RES liens recherche', [a for a in al if 'tour-sombre' in a][:12], flush=True)
print('RES tous liens non-album (série ?)', [a for a in re.findall(r'href="([^"]*tour-sombre[^"]*)"', h)][:12], flush=True)
alb = next((a for a in al if 'tour-sombre' in a), None)
if alb:
    u = alb if alb.startswith('http') else 'https://www.planetebd.com' + alb
    x = get(u); time.sleep(1.5)
    print('RES album', u, flush=True)
    print('RES liens série dans l album', [a for a in dict.fromkeys(re.findall(r'href="([^"]+)"', x)) if re.search(r'tour-sombre|serie', a)][:25], flush=True)
    for s in re.findall(r'"@type":\s*"BreadcrumbList".*?\]\s*\}', x, re.S)[:1]: print('RES breadcrumb', re.sub(r'\s+', ' ', s)[:600], flush=True)
