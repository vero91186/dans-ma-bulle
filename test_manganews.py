# Test en lecture seule (2) : structure complète d'une fiche Manga-News + fonctionnement de sa recherche (rien n'est écrit dans la base).
import re, sys, urllib.request, urllib.error, urllib.parse, html
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.geturl(), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, u, e.read().decode('utf-8', 'replace')[:300]
    except Exception as e: return 0, u, repr(e)
def texte(h):
    h = re.sub(r'(?is)<(script|style|noscript).*?</\1>', ' ', h)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?s)<[^>]+>', ' ', h))).strip()
U = 'https://www.manga-news.com/index.php/manga/Angel-voice/vol-1'
c, _, h = get(U); T = texte(h)
print('== FICHE VOL.1 : texte entre le titre et la fin du résumé'); i = T.find('Angel voice', 200); j = T.find('Résumé'); print(T[max(0, j - 1400):j + 1300])
print('\n== liens de la fiche vers la série / autres tomes'); print(sorted(set(re.findall(r'href="(/index\.php/(?:manga|serie|series)/[^"]+)"', h)))[:25])
print('\n== données structurées (JSON-LD / meta)'); print(re.findall(r'(?is)<script[^>]+ld\+json[^>]*>(.*?)</script>', h)[:1]); print(re.findall(r'(?i)<meta[^>]+(?:description|og:title|isbn)[^>]*>', h)[:4])
print('\n== FORMULAIRE DE RECHERCHE'); print(re.findall(r'(?is)<form[^>]*recherche[^>]*>.*?</form>', h)[:1] or re.findall(r'(?is)<form[^>]*>.*?</form>', h)[:2])
for q in ['Angel voice', '9782505007319', 'Master Keaton']:
    for u in ['https://www.manga-news.com/index.php/recherche/?q=' + urllib.parse.quote(q), 'https://www.manga-news.com/index.php/recherche/?search=' + urllib.parse.quote(q)]:
        c, fin, hh = get(u); print('\n== RECHERCHE', u, '->', c, fin)
        if c == 200: print('liens résultats:', sorted(set(re.findall(r'href="(/index\.php/(?:manga|serie|series)/[^"]+)"', hh)))[:10]); print(texte(hh)[600:1200])
