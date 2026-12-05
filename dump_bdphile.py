# Diagnostic en lecture seule : structure d'une fiche album Planète BD. Rien n'est écrit dans la base.
import re, html, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
h = urllib.request.urlopen(urllib.request.Request('https://www.planetebd.com/bd/bamboo/a-coucher-dehors/a-coucher-dehors-t1/29217.html', headers=UA), timeout=30).read().decode('utf-8', 'replace')
print('RES meta', re.findall(r'<meta[^>]+(?:og:title|og:image|og:description|name="description")[^>]*>', h)[:4])
b = re.sub(r'(?is)<(script|style|svg|noscript).*?</\1>', '', h)
t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' | ', b)))
t = re.sub(r'(\|\s*)+', '| ', t); i = t.find('A coucher dehors')
print('RES texte', t[i:i + 3500])
print('RES h1', re.findall(r'<h1[^>]*>(.*?)</h1>', b, re.S)[:2])
