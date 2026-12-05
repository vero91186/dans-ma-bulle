# Diagnostic en lecture seule : auteurs et ISBN d'une fiche Planète BD. Rien n'est écrit dans la base.
import re, html, urllib.request
UA = {'User-Agent': 'Mozilla/5.0 (compatible; DansMaBulle/1.0; usage personnel)', 'Accept-Language': 'fr-FR,fr;q=0.9'}
h = urllib.request.urlopen(urllib.request.Request('https://www.planetebd.com/bd/bamboo/a-coucher-dehors/a-coucher-dehors-t1/29217.html', headers=UA), timeout=30).read().decode('utf-8', 'replace')
print('RES liens-auteurs', [(m[0], re.sub(r'<[^>]+>', '', m[1])[:40]) for m in re.findall(r'<a[^>]+href="([^"]*(?:auteur|artist|personne|author)[^"]*)"[^>]*>(.*?)</a>', h, re.S)][:8])
print('RES autour-auteur', [re.sub(r'\s+', ' ', h[max(0, m.start() - 200):m.start() + 300]) for m in re.finditer(r'Aurélien Ducoudray|Ducoudray', h)][:3])
print('RES json', [re.sub(r'\s+', ' ', x)[:400] for x in re.findall(r'(?is)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', h)][:2])
print('RES isbn', [re.sub(r'\s+', ' ', h[max(0, m.start() - 100):m.start() + 120]) for m in re.finditer(r'ISBN', h)][:2])
