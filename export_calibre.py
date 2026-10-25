# Export de la bibliothèque Calibre vers un CSV pour « Dans ma bulle ».
# Lit metadata.db directement (sur une COPIE, en lecture seule) : ne dépend pas de l'affichage de Calibre.
# Lancement (Calibre fermé) :
#   "C:\Program Files\Calibre2\calibre-debug.exe" -e export_calibre.py -- "Y:\metadata.db"
import csv, os, shutil, sqlite3, sys, tempfile

src = sys.argv[1] if len(sys.argv) > 1 else r'Y:\metadata.db'
if os.path.isdir(src):
    src = os.path.join(src, 'metadata.db')
if not os.path.isfile(src):
    sys.exit('metadata.db introuvable : ' + src)

# Copie de travail : on ne touche jamais à la base d'origine
tmp = tempfile.mkdtemp(prefix='bulle_')
dst = os.path.join(tmp, 'metadata.db')
shutil.copy2(src, dst)
con = sqlite3.connect('file:' + dst.replace('\\', '/') + '?mode=ro', uri=True)
con.text_factory = lambda b: b.decode('utf-8', 'replace')
q = con.cursor()

def groupe(sql):
    d = {}
    for book, val in q.execute(sql):
        d.setdefault(book, []).append(val)
    return d

auteurs = groupe('select l.book, a.name from books_authors_link l join authors a on a.id = l.author order by l.id')
tags = groupe('select l.book, t.name from books_tags_link l join tags t on t.id = l.tag order by t.name')
series = {b: (n) for b, n in q.execute('select l.book, s.name from books_series_link l join series s on s.id = l.series')}
editeurs = {b: n for b, n in q.execute('select l.book, p.name from books_publishers_link l join publishers p on p.id = l.publisher')}
notes = {b: r for b, r in q.execute('select l.book, r.rating from books_ratings_link l join ratings r on r.id = l.rating')}
idents = groupe("select book, type || ':' || val from identifiers")
formats = groupe('select book, lower(format) from data')

sortie = os.path.join(os.path.expanduser('~'), 'Desktop', 'catalogue_calibre.csv')
if not os.path.isdir(os.path.dirname(sortie)):
    sortie = os.path.join(os.path.expanduser('~'), 'catalogue_calibre.csv')

n = 0
with open(sortie, 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    w.writerow(['id', 'title', 'authors', 'series', 'series_index', 'isbn', 'identifiers', 'rating', 'tags', 'pubdate', 'publisher'])
    for bid, titre, idx, pub in q.execute('select id, title, series_index, pubdate from books order by id').fetchall():
        ids = idents.get(bid, [])
        isbn_id = next((i.split(':', 1)[1] for i in ids if i.lower().startswith('isbn:')), '')
        date = (pub or '')[:10]
        if date.startswith('0101'):  # « pas de date » dans Calibre
            date = ''
        w.writerow([bid, titre, ' & '.join(auteurs.get(bid, [])), series.get(bid, ''), idx if bid in series else '',
                    isbn_id, ','.join(ids), notes.get(bid, ''), ', '.join(tags.get(bid, []) + sorted(set(formats.get(bid, [])))), date, editeurs.get(bid, '')])
        n += 1
con.close()
shutil.rmtree(tmp, ignore_errors=True)
print(n, 'livres exportés vers', sortie)
