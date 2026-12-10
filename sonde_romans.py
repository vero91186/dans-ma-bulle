# Sonde temporaire : quels sites de librairie répondent depuis GitHub pour les romans ?
import re, urllib.request, urllib.parse, urllib.error, time, json
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'fr-FR,fr;q=0.9', 'Accept': 'text/html,application/xhtml+xml'}
def get(u):
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30) as r: return r.status, r.geturl(), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, u, ''
    except Exception as e: return 0, u, str(e)[:80]
LIVRES = [('Silo', '9782330038403'), ('Number Nine', '9782843444210'), ('Le parfum du bonheur est plus fort sous la pluie', ''), ('Rêve de fer', '9782258015067')]
SITES = {
 'babelio': 'https://www.babelio.com/recherche.php?Recherche={q}',
 'leslibraires': 'https://www.leslibraires.fr/recherche/?q={q}',
 'placedeslibraires': 'https://www.placedeslibraires.fr/listeliv.php?base=allbooks&mots_recherche={q}',
 'lalibrairie': 'https://www.lalibrairie.com/livres/recherche.html?rapid-search={q}',
 'gibert': 'https://www.gibert.com/catalogsearch/result/?q={q}',
 'cultura': 'https://www.cultura.com/search/results?search_query={q}',
 'fnac': 'https://www.fnac.com/SearchResult/ResultList.aspx?Search={q}',
 'decitre': 'https://www.decitre.fr/rechercher/result?q={q}',
 'furet': 'https://www.furet.com/rechercher/result?q={q}',
 'mollat': 'https://www.mollat.com/Recherche?query={q}',
 'librairiesindependantes': 'https://www.librairiesindependantes.com/search/?q={q}',
 'chasse-aux-livres': 'https://www.chasse-aux-livres.fr/search?query={q}',
 'gbooks': 'https://www.googleapis.com/books/v1/volumes?q={q}&langRestrict=fr',
 'openlibrary': 'https://openlibrary.org/search.json?q={q}',
}
for nom, modele in SITES.items():
    for titre, isbn in LIVRES[:3]:
        for q in ([isbn] if isbn else []) + [titre]:
            c, fin, h = get(modele.format(q=urllib.parse.quote_plus(q))); time.sleep(1)
            ld = re.findall(r'"@type"\s*:\s*"(\w+)"', h)
            print('%-22s %-48s %s %6d o  ld=%s  fin=%s  titre_trouve=%s' % (nom, q[:48], c, len(h), sorted(set(ld))[:6], fin[:90], titre.lower()[:12] in h.lower()), flush=True)
