# Sonde temporaire : pages leslibraires.fr à analyser
import urllib.request, urllib.parse, urllib.error, time, os
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
os.makedirs('pages', exist_ok=True)
def get(u, f):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: h = r.read().decode('utf-8', 'replace'); print(r.status, r.geturl())
    except Exception as e: h = str(e); print('ERR', u, e)
    open('pages/' + f, 'w').write(h); time.sleep(1)
Q = {'silo_isbn': '9782330038403', 'silo': 'Silo Hugh Howey', 'number_isbn': '9782843444210', 'parfum': 'Le parfum du bonheur est plus fort sous la pluie', 'borale': 'Borale', 'intimidation': 'Intimidation Harlan Coben', 'reve_isbn': '9782258015067'}
import re
for k, q in Q.items():
    get('https://www.leslibraires.fr/recherche/?q=' + urllib.parse.quote_plus(q), k + '.html'); time.sleep(2)
    h = open('pages/' + k + '.html').read(); l = re.findall(r'href="(/livre/[^"]+)"', h)
    if l: get('https://www.leslibraires.fr' + l[0], k + '_fiche.html'); time.sleep(2)
get('https://www.leslibraires.fr/robots.txt', 'robots.txt')
for u in ['https://www.babelio.com/', 'https://www.babelio.com/recherche.php?Recherche=Silo']:
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)'}), timeout=30) as r: print('babelio', r.status)
    except Exception as e: print('babelio ERR', repr(e)[:200])
