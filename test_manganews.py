# Test en lecture seule : lit une fiche Manga-News depuis GitHub et montre sa structure (rien n'est écrit dans la base).
import re, sys, urllib.request, urllib.error, html
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, repr(e)
def texte(h):
    h = re.sub(r'(?is)<(script|style|noscript).*?</\1>', ' ', h)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', h))).strip()
print('== robots.txt'); c, t = get('https://www.manga-news.com/robots.txt'); print(c); print(t[:600])
for u in ['https://www.manga-news.com/index.php/manga/Angel-voice/vol-1', 'https://www.manga-news.com/index.php/manga/Angel-voice']:
    print('\n== ' + u); c, h = get(u); print('HTTP', c)
    if c != 200: print(h[:300]); continue
    print('title:', re.findall(r'(?is)<title>(.*?)</title>', h)[:1])
    print('isbn:', set(re.findall(r'97[89]\d{10}', h)))
    print('liens recherche:', set(re.findall(r'(?i)(?:href|action)="([^"]*(?:search|recherche|rech)[^"]*)"', h))[:0] if False else list(set(re.findall(r'(?i)(?:href|action)="([^"]*(?:search|recherche)[^"]*)"', h)))[:6])
    T = texte(h); i = T.lower().find('résumé'); print('--- texte (1500 car.) ---'); print(T[:1500]); print('--- autour de « résumé » ---'); print(T[max(0, i - 100):i + 900] if i >= 0 else 'mot « résumé » absent')
