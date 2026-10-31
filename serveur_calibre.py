#!/usr/bin/env python3
"""Serveur de fichiers « Dans ma bulle » : sert les livres de ta bibliothèque Calibre (EPUB, CBZ, PDF)
au lecteur du site, sur la tablette. Lecture seule, aucune dépendance (Python 3.8+).

Lancement :  python serveur_calibre.py --biblio Y:\\            (Windows)
             python3 serveur_calibre.py --biblio /volume1/calibre   (NAS)
Au premier lancement, un jeton secret est créé dans serveur_config.json : à coller dans
Réglages > Lecteur du site. Pour y accéder en HTTPS depuis le site : « tailscale serve --bg 8787 »
(voir le README), ou --cert / --key si tu as un certificat.
"""
import argparse, contextlib, hmac, json, mimetypes, os, re, secrets, socket, sqlite3, ssl, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = os.path.join(HERE, 'serveur_config.json')
FORMATS = {'epub': 'application/epub+zip', 'cbz': 'application/vnd.comicbook+zip', 'pdf': 'application/pdf',
           'cbr': 'application/vnd.comicbook-rar'}

# Le serveur peut aussi servir le site lui-même (lecture chez soi, sans https).
# Seuls sont accessibles les fichiers cités dans index.html (scripts, styles, icônes) et ceux de lib/ : rien d'autre du dossier.
_site = {'m': None, 'noms': set()}
SITE_URL = os.environ.get('BULLE_SITE', 'https://dans-ma-bulle-lime.vercel.app').rstrip('/')   # si le dossier du serveur ne contient pas le site, il relaie celui-ci (toujours à jour) ; BULLE_SITE= (vide) pour désactiver
_cache = {}

def _noms(txt):
    refs = re.findall(r'(?:src|href)="([^"#?:]+)"', txt)  # sans http(s): ni ancre
    return {'index.html', 'sw.js'} | {r for r in refs if re.fullmatch(r'[\w./-]+', r) and '..' not in r and not r.startswith('/')}

def site_local():
    return os.path.isfile(os.path.join(HERE, 'index.html'))

def distant(nom):
    """Fichier du site pris sur l'adresse publique, gardé en mémoire (HTML : 1 min, bibliothèques : 1 h). Si le réseau manque, on sert la dernière copie."""
    import time, urllib.request
    ttl = 3600 if nom.startswith('lib/') else 60
    hit = _cache.get(nom)
    if hit and time.time() - hit[0] < ttl: return hit[1], hit[2]
    try:
        req = urllib.request.Request(SITE_URL + '/' + ('' if nom == 'index.html' else nom), headers={'User-Agent': 'DansMaBulle-NAS', 'Cache-Control': 'no-cache'})
        with urllib.request.urlopen(req, timeout=20) as r: data = r.read()
        ctype = TYPES.get(os.path.splitext(nom)[1], 'application/octet-stream')
        _cache[nom] = (time.time(), data, ctype); return data, ctype
    except Exception:
        if hit: return hit[1], hit[2]
        raise

def fichiers_du_site():
    if site_local():
        idx = os.path.join(HERE, 'index.html'); m = os.path.getmtime(idx)
        if _site['m'] != m:
            _site['noms'] = _noms(open(idx, encoding='utf-8', errors='replace').read()); _site['m'] = m
        return _site['noms']
    if SITE_URL:
        try: return _noms(distant('index.html')[0].decode('utf-8', 'replace'))
        except Exception: return set()
    return set()

TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.mjs': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png'}

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('--biblio', help='dossier de la bibliothèque Calibre (celui qui contient metadata.db)')
ap.add_argument('--port', type=int, help='port (8787 par défaut)')
ap.add_argument('--host', default='0.0.0.0', help='adresse d\'écoute (0.0.0.0 par défaut)')
ap.add_argument('--cert'); ap.add_argument('--key')
args = ap.parse_args()

cfg = {}
if os.path.isfile(CFG):
    try: cfg = json.load(open(CFG, encoding='utf-8-sig'))
    except Exception as e: sys.exit('serveur_config.json illisible : %s' % e)
# Priorité : options de la ligne de commande > variables d'environnement (Docker) > serveur_config.json
if args.biblio or os.environ.get('BULLE_BIBLIO'): cfg['biblio'] = args.biblio or os.environ['BULLE_BIBLIO']
if args.port or os.environ.get('BULLE_PORT'): cfg['port'] = args.port or int(os.environ['BULLE_PORT'])
cfg.setdefault('port', 8787)
if os.environ.get('BULLE_TOKEN'): cfg['token'] = os.environ['BULLE_TOKEN']
elif not cfg.get('token'): cfg['token'] = secrets.token_urlsafe(24)
if not cfg.get('biblio'):
    sys.exit('Indique la bibliothèque Calibre : --biblio "Y:\\" (le dossier qui contient metadata.db)')
if not os.environ.get('BULLE_TOKEN'):
    try:
        json.dump(cfg, open(CFG, 'w', encoding='utf-8'), indent=2, ensure_ascii=False); os.chmod(CFG, 0o600)
    except OSError: pass

ROOT = os.path.realpath(cfg['biblio'])
DB = os.path.join(ROOT, 'metadata.db')
if not os.path.isfile(DB):
    sys.exit('metadata.db introuvable dans %s' % ROOT)
TOKEN = cfg['token']


def uri_base():
    """Adresse SQLite en lecture seule, y compris pour un lecteur réseau Windows (\\\\NAS\\partage) ou un disque (Y:)."""
    from urllib.parse import quote
    p = quote(DB.replace('\\', '/'), safe='/:')
    if p.startswith('//'): return 'file:' + '//' + p + '?mode=ro'      # partage réseau : file:////NAS/partage/...
    if re.match(r'^[A-Za-z]:', p): return 'file:///' + p + '?mode=ro'  # disque Windows : file:///C:/...
    return 'file:' + p + '?mode=ro'


def db():
    """Calibre peut écrire pendant qu'on lit : connexion en lecture seule, ouverte à chaque requête."""
    try:
        c = sqlite3.connect(uri_base(), uri=True, timeout=5)
        c.execute('select 1 from sqlite_master limit 1')
        return c
    except sqlite3.Error:  # repli : ouverture simple, mais en interdisant toute écriture
        c = sqlite3.connect(DB, timeout=5); c.execute('PRAGMA query_only = ON'); return c


def fichier(cid, fmt):
    """Chemin réel du fichier d'un livre Calibre pour un format, ou None."""
    with contextlib.closing(db()) as c:
        row = c.execute('select b.path, d.name from books b join data d on d.book = b.id where b.id = ? and upper(d.format) = ?',
                        (cid, fmt.upper())).fetchone()
    if not row: return None
    dossier = os.path.realpath(os.path.join(ROOT, row[0]))
    if os.path.commonpath([ROOT, dossier]) != ROOT: return None  # protège contre un chemin qui sortirait de la bibliothèque
    p = os.path.join(dossier, '%s.%s' % (row[1], fmt.lower()))
    if os.path.isfile(p): return p
    try:  # extension en majuscules sur certains systèmes
        for n in os.listdir(dossier):
            if n.lower() == ('%s.%s' % (row[1], fmt)).lower(): return os.path.join(dossier, n)
    except OSError: pass
    return None


def formats_du_livre(cid):
    with contextlib.closing(db()) as c:
        rows = c.execute('select lower(d.format) from data d where d.book = ?', (cid,)).fetchall()
    out = []
    for (f,) in rows:
        p = fichier(cid, f)
        if p: out.append({'fmt': f, 'taille': os.path.getsize(p)})
    return out


class H(BaseHTTPRequestHandler):
    server_version = 'DansMaBulle'
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *a):
        sys.stderr.write('%s %s\n' % (self.address_string(), fmt % a))

    def cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Range, Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        self.send_header('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Max-Age', '86400')

    def json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code); self.cors()
        self.send_header('Content-Type', 'application/json; charset=utf-8'); self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store'); self.end_headers()
        if self.command != 'HEAD': self.wfile.write(b)

    def autorise(self, q):
        t = q.get('t', [''])[0]
        a = self.headers.get('Authorization', '')
        if a.lower().startswith('bearer '): t = a[7:].strip()
        return bool(t) and hmac.compare_digest(t.encode(), TOKEN.encode())

    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.send_header('Content-Length', '0'); self.end_headers()

    def do_HEAD(self): self.do_GET()

    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query); p = unquote(u.path)
        try:
            if p == '/ping' or (p == '/' and not site_local() and not SITE_URL):  # test de connexion, jeton vérifié pour dire au site si tout est bon
                return self.json(200, {'ok': True, 'jeton_valide': self.autorise(q), 'nom': 'Dans ma bulle'})
            nom = 'index.html' if p == '/' else p.lstrip('/')
            if (nom in fichiers_du_site() or re.fullmatch(r'lib/[\w.-]+(/[\w.-]+)*', nom)) and '..' not in nom and (os.path.isfile(os.path.join(HERE, nom)) or (SITE_URL and not site_local())): return self.site(nom)
            if not self.autorise(q): return self.json(401, {'erreur': 'jeton invalide'})
            m = re.fullmatch(r'/livre/(\d+)', p)
            if m: return self.json(200, {'formats': formats_du_livre(int(m.group(1)))})
            m = re.fullmatch(r'/fichier/(\d+)/([A-Za-z0-9]{2,5})', p)
            if m: return self.envoyer(int(m.group(1)), m.group(2).lower())
            return self.json(404, {'erreur': 'introuvable'})
        except (BrokenPipeError, ConnectionResetError): pass
        except sqlite3.Error as e: self.json(503, {'erreur': 'bibliothèque Calibre indisponible : %s' % e})
        except Exception as e: self.json(500, {'erreur': str(e)})

    def site(self, nom):
        if site_local() and os.path.isfile(os.path.join(HERE, nom)):
            with open(os.path.join(HERE, nom), 'rb') as fh: b = fh.read()
            ctype = TYPES.get(os.path.splitext(nom)[1], 'application/octet-stream')
        else:
            try: b, ctype = distant(nom)
            except Exception as e: return self.json(502, {'erreur': 'site indisponible : %s' % e})
        self.send_response(200); self.cors()
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(b))); self.send_header('Cache-Control', 'no-cache'); self.end_headers()
        if self.command != 'HEAD': self.wfile.write(b)

    def envoyer(self, cid, fmt):
        if fmt not in FORMATS: return self.json(400, {'erreur': 'format non pris en charge'})
        f = fichier(cid, fmt)
        if not f: return self.json(404, {'erreur': 'fichier introuvable'})
        taille = os.path.getsize(f); debut, fin, code = 0, taille - 1, 200
        r = self.headers.get('Range')
        if r:
            m = re.fullmatch(r'bytes=(\d*)-(\d*)', r.strip())
            if m and (m.group(1) or m.group(2)):
                if m.group(1): debut = int(m.group(1)); fin = int(m.group(2)) if m.group(2) else taille - 1
                else: debut = max(0, taille - int(m.group(2)))
                fin = min(fin, taille - 1)
                if debut > fin:
                    self.send_response(416); self.cors(); self.send_header('Content-Range', 'bytes */%d' % taille)
                    self.send_header('Content-Length', '0'); self.end_headers(); return
                code = 206
        self.send_response(code); self.cors()
        self.send_header('Content-Type', FORMATS[fmt]); self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(fin - debut + 1))
        if code == 206: self.send_header('Content-Range', 'bytes %d-%d/%d' % (debut, fin, taille))
        self.send_header('Cache-Control', 'private, max-age=3600'); self.end_headers()
        if self.command == 'HEAD': return
        with open(f, 'rb') as fh:
            fh.seek(debut); reste = fin - debut + 1
            while reste > 0:
                b = fh.read(min(1 << 20, reste))
                if not b: break
                self.wfile.write(b); reste -= len(b)


if __name__ == '__main__':
    srv = ThreadingHTTPServer((args.host, cfg['port']), H)
    proto = 'http'
    if args.cert and args.key:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(args.cert, args.key)
        srv.socket = ctx.wrap_socket(srv.socket, server_side=True); proto = 'https'
    with contextlib.closing(db()) as c: n = c.execute('select count(*) from books').fetchone()[0]
    print('Dans ma bulle - serveur de fichiers : %d livres dans %s' % (n, ROOT))
    print('Écoute sur %s://%s:%d' % (proto, args.host, cfg['port']))
    print('Jeton (à coller dans Réglages > Lecteur) : %s' % TOKEN)
    if SITE_URL: print('Le site est relayé depuis %s (toujours à jour).' % SITE_URL)
    if site_local():
        ips = set()
        try: ips |= {x[4][0] for x in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}
        except OSError: pass
        try:
            so = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); so.connect(('10.255.255.255', 1)); ips.add(so.getsockname()[0]); so.close()
        except OSError: pass
        ips = sorted((i for i in ips if not i.startswith(('127.', '169.254.'))), key=lambda i: (not i.startswith('192.168.'), i))
        print('\n>>> Sur la tablette ou le téléphone (même Wi-Fi), ouvre l\'adresse qui commence par 192.168 :')
        for i in ips: print('\n    %s://%s:%d/#t=%s' % (proto, i, cfg['port'], TOKEN))
        print('\n(Les autres adresses, par exemple en 10.x, viennent d\'un VPN et ne marcheront pas depuis le Wi-Fi.)\n')
    try: srv.serve_forever()
    except KeyboardInterrupt: print('\nArrêt.')
