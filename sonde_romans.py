# Sonde temporaire : accès sans page de recherche (robots.txt)
import urllib.request, urllib.parse, urllib.error, time, os
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9'}
os.makedirs('pages', exist_ok=True)
def get(u, f=None, ua=UA):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=ua), timeout=25) as r: h = r.read().decode('utf-8', 'replace'); print(r.status, u, '→', r.geturl(), len(h), flush=True)
    except urllib.error.HTTPError as e: h = ''; print(e.code, u, flush=True)
    except Exception as e: h = ''; print('ERR', u, repr(e)[:100], flush=True)
    if f: open('pages/' + f, 'w').write(h)
    time.sleep(3); return h
E = '9782266277075'
for p in ['/livre/%s/', '/livre/%s', '/ean/%s', '/livre/ean/%s/', '/isbn/%s', '/ebook/%s/', '/product/%s/']: get('https://www.leslibraires.fr' + p % E)
get('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=' + urllib.parse.quote('bib.title all "Intimidation" and bib.author all "Coben"') + '&recordSchema=unimarcxchange&maximumRecords=5', 'bnf.xml')
get('https://www.babelio.com/robots.txt', 'babelio_robots.txt')
get('https://www.babelio.com/', None, {'User-Agent': 'DansMaBulle/1.0'})
get('https://www.placedeslibraires.fr/robots.txt', 'pdl_robots.txt')
get('https://www.leslibraires.fr/sitemap.xml.gz')
