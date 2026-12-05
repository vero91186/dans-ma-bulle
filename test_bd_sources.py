# Test en lecture seule : BDphile et Bubble répondent-ils à un robot (GitHub Actions) ? Rien n'est écrit dans la base.
import re, html, time, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:500]
    except Exception as e: return 0, type(e).__name__ + ' ' + str(e)[:100]
def txt(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?is)<(script|style|noscript).*?</\1>|<[^>]+>', ' ', h))).strip()
print('== Fiches connues ==')
for nom, u in [('BDphile', 'https://www.bdphile.fr/album/bd/142168-a-coucher-dehors-1-tome-1'), ('Bubble', 'https://www.bubblebd.com/a-coucher-dehors-tome-1/album/r4uaghZuhA/zlAv5eEqIY')]:
    c, h = get(u); time.sleep(2)
    print('%-8s HTTP %s | ISBN %s | 48 pages : %s | début : %s' % (nom, c, (re.findall(r'97[89][\d\-]{10,14}', h) or ['-'])[0], '48' in txt(h), txt(h)[:80] if c != 200 else ''), flush=True)
print('== Recherches par titre ==')
for t in ['A coucher dehors', 'Blacksad', 'Thorgal']:
    q = urllib.parse.quote_plus(t)
    for nom, u, motif in [('BDphile', 'https://www.bdphile.fr/search/?q=' + q, r'href="(/(?:album|serie)/[^"]+)"'), ('BDphile2', 'https://www.bdphile.fr/search/album/?q=' + q, r'href="(/(?:album|serie)/[^"]+)"'), ('Bubble', 'https://www.bubblebd.com/search?q=' + q, r'href="(/[^"]*/album/[^"]+)"'), ('Bubble2', 'https://www.bubblebd.com/recherche?q=' + q, r'href="(/[^"]*/album/[^"]+)"')]:
        c, h = get(u); time.sleep(2)
        l = list(dict.fromkeys(re.findall(motif, h)))[:3] if c == 200 else []
        print('%-8s %-18s HTTP %s | %d lien(s) %s | %s' % (nom, t, c, len(l), l[:2], txt(h)[:70] if c != 200 or not l else ''), flush=True)
