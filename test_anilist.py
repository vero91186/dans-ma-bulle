# Test en lecture seule : cherche sur AniList des mangas à partir de leur TITRE FRANÇAIS (rien n'est écrit dans la base).
import json, re, time, urllib.request, urllib.error
Q = 'query($s:String){Media(search:$s,type:MANGA){id title{romaji english native} synonyms genres volumes status staff(perPage:3){edges{role node{name{full}}}} description(asHtml:false)}}'
# (titre français de la fiche, auteur de la fiche)
TESTS = [("Angel Voice", "Takao Koyano"), ("Master Keaton", "Naoki Urasawa"), ("Orange", "Ichigo Takano"),
         ("Sakamoto Days", "Yuto Suzuki"), ("Liar Game", "Shinobu Kaitani"), ("No Guns Life", "Tasuku Karasuma"),
         ("Blue Giant Explorer", "Shinichi Ishizuka"), ("Honey Lemon Soda", "Mayu Murata"), ("Vassalord", "Nanae Kurono"),
         ("Tokyo Babylon", "Clamp"), ("Chi - Une vie de chat", "Konami Kanata"), ("Promise Cinderella", "Oreco Tachibana"),
         ("Libraire jusqu'à l'os", "Honda"), ("Library Wars - Love & War", "Kiiro Yumi"), ("Emanon", "Kenji Tsuruta")]
def nom(s): return re.sub(r'[^a-z]', '', (s or '').lower())
for titre, auteur in TESTS:
    try:
        req = urllib.request.Request('https://graphql.anilist.co', data=json.dumps({'query': Q, 'variables': {'s': titre}}).encode(),
                                     headers={'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'DansMaBulle-test/1.0'})
        m = json.load(urllib.request.urlopen(req, timeout=30))['data']['Media']
        staff = [e['node']['name']['full'] for e in m['staff']['edges']]
        ok_auteur = any(nom(auteur) and (nom(auteur) in nom(s) or nom(s) in nom(auteur) or set(auteur.lower().split()) & set(s.lower().split())) for s in staff)
        print('%-28s -> %s / %s | auteur fiche « %s » %s (AniList: %s) | genres %s | %s tomes, %s | %s' % (
            titre, m['title']['romaji'], m['title']['english'], auteur, 'OK' if ok_auteur else 'DIFFÉRENT', ', '.join(staff),
            ','.join(m['genres'][:4]), m['volumes'], m['status'], 'résumé EN' if m['description'] else 'sans résumé'), flush=True)
    except urllib.error.HTTPError as e:
        print('%-28s -> %s' % (titre, 'AUCUN RÉSULTAT' if e.code == 404 else 'HTTP %s' % e.code), flush=True)
    except Exception as e:
        print('%-28s -> ERREUR %s' % (titre, type(e).__name__), flush=True)
    time.sleep(1.2)
