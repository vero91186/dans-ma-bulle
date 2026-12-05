# Test en lecture seule : BDfugue et Bedetheque répondent-ils à un robot (GitHub Actions) ? Rien n'est écrit dans la base.
import re, html, time, urllib.request, urllib.error, urllib.parse
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8', 'replace')[:500]
    except Exception as e: return 0, type(e).__name__ + ' ' + str(e)[:100]
def txt(h): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'(?is)<(script|style|noscript).*?</\1>|<[^>]+>', ' ', h))).strip()
TESTS = ['Les Mémés tome 1', 'Antarctica', 'Blacksad tome 1', 'Thorgal tome 1']
for t in TESTS:
    q = urllib.parse.quote_plus(t)
    c, h = get('https://www.bdfugue.com/catalogsearch/result/?q=' + q); time.sleep(2)
    liens = list(dict.fromkeys(re.findall(r'href="(https://www\.bdfugue\.com/[a-z0-9\-]+\.html)"', h)))[:3] if c == 200 else []
    print('BDfugue     %-22s HTTP %s | %d lien(s) produit %s | début : %s' % (t, c, len(liens), liens[:1], txt(h)[:90] if c != 200 or not liens else ''), flush=True)
    if liens:
        c2, h2 = get(liens[0]); time.sleep(2); T = txt(h2)
        print('   fiche %s : %s | ISBN %s | résumé : %s' % (c2, re.search(r'<h1[^>]*>(.*?)</h1>', h2, re.S) and txt(re.search(r'<h1[^>]*>(.*?)</h1>', h2, re.S).group(1))[:60], (re.findall(r'97[89]\d{10}', h2) or ['-'])[0], 'oui' if re.search(r'Résumé|Synopsis|Description', T) else 'non'), flush=True)
    c, h = get('https://www.bedetheque.com/search/tout?RechTexte=' + q); time.sleep(2)
    liens = list(dict.fromkeys(re.findall(r'href="(https://www\.bedetheque\.com/(?:BD|serie)-[^"]+\.html)"', h)))[:3] if c == 200 else []
    print('Bedetheque  %-22s HTTP %s | %d lien(s) %s | début : %s' % (t, c, len(liens), liens[:1], txt(h)[:90] if c != 200 or not liens else ''), flush=True)
    if liens:
        c2, h2 = get(liens[0]); time.sleep(2); T = txt(h2)
        print('   fiche %s : %s | ISBN %s | résumé : %s' % (c2, (re.search(r'<title>(.*?)</title>', h2, re.S) or [0, ''])[1][:60].strip(), (re.findall(r'97[89][\d\-]{10,14}', h2) or ['-'])[0], 'oui' if re.search(r'Résumé', T) else 'non'), flush=True)
