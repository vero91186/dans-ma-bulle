# Lecture seule : affiche le HTML utile d'une fiche album et d'une page série BDphile (pour écrire l'import). Rien n'est écrit.
import re, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read().decode('utf-8', 'replace')
h = get('https://www.bdphile.fr/album/bd/142168-a-coucher-dehors-1-tome-1')
h = re.sub(r'(?is)<(script|style|noscript|svg).*?</\1>', '', h)
i = h.find('<h1'); print('ALB', re.sub(r'\s+', ' ', h[i:i + 6000]))
print('META', re.findall(r'<meta[^>]+(?:description|og:image|og:title)[^>]*>', h)[:4])
s = re.sub(r'(?is)<(script|style|noscript|svg).*?</\1>', '', get('https://www.bdphile.fr/series/bd/25383-a-coucher-dehors'))
j = s.find('<h1'); print('SER', re.sub(r'\s+', ' ', s[j:j + 3500]))
