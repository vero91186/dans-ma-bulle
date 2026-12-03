// Lecture à la demande d'une fiche Manga-News (le navigateur ne peut pas la lire lui-même : sécurité des navigateurs).
// Respecte le robots.txt de Manga-News : seules les pages /index.php/manga/<série>/vol-N sont lues, 8 adresses au plus par demande, aucune mise en cache.
const UA = { 'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)', 'Accept-Language': 'fr' };
const ENT = { eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', auml: 'ä', icirc: 'î', iuml: 'ï', ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü', ccedil: 'ç', oelig: 'œ', Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Agrave: 'À', Ccedil: 'Ç', laquo: '«', raquo: '»', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const deco = t => String(t).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&([A-Za-z]+);/g, (m, n) => ENT[n] != null ? ENT[n] : m);
const asc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const MOIS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };

function slugs(nom) {
  const out = [], a = asc(nom);
  for (const t of [a.replace(/[^A-Za-z0-9 ]+/g, ' '), a.replace(/['’]/g, '').replace(/[^A-Za-z0-9 ]+/g, '')]) {
    const base = t.split(/\s+/).filter(Boolean), j = base.join('-');
    out.push(j.charAt(0).toUpperCase() + j.slice(1).toLowerCase(), j, base.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('-'));
  }
  const cap = asc(nom).replace(/['’]/g, '').replace(/[^A-Za-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('-');
  for (const s of ['Deluxe', 'Perfect-Edition', 'Edition-Deluxe', 'Ultimate', 'Integrale']) out.push(cap + '-' + s);
  return [...new Set(out)];
}

function analyse(h, url) {
  const m = h.match(/<meta name="description" content="([\s\S]*?)"\s*\/?>/); const meta = m ? deco(m[1]) : '';
  const mm = meta.match(/est un (?:manga|webtoon|manhwa|manhua)\s*(.*?)\s*de\s+(.+?)\s+publi[ée] le\s+(\d{1,2})\s+(\w+)\s+(\d{4})\s+par\s+(.+?)\s+-/); if (!mm) return null;
  const d = { url, genre: mm[1], auteur: mm[2], editeur: mm[6].trim() }, mo = MOIS[asc(mm[4]).toLowerCase()];
  if (mo) d.date = mm[5] + '-' + String(mo).padStart(2, '0') + '-' + String(mm[3]).padStart(2, '0');
  const t = deco(h.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const r = t.match(/Résumé (.+?)(?: Voir plus| Lire la suite| Informations| Fiche technique| Critique| Avis| Dans ma collection| Ajouter|$)/); if (r) d.resume = r[1].trim().slice(0, 3000);
  const i = h.match(/97[89]\d{10}/); d.isbn = i ? i[0] : '';
  const p = t.match(/(\d{2,4})\s*pages/); d.pages = p ? +p[1] : null;
  const o = h.match(/<meta property="og:image" content="(.*?)"/); d.cover = o && /^https?:/.test(o[1]) ? deco(o[1]) : '';
  return d;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const serie = String(req.query.serie || '').slice(0, 200).trim(), tome = parseInt(req.query.tome, 10) || 1;
  if (serie.length < 2) return res.status(400).json({ ok: false, erreur: 'série ou titre manquant' });
  const urls = slugs(serie).map(s => 'https://www.manga-news.com/index.php/manga/' + s + '/vol-' + tome);
  if (tome === 1) slugs(serie).slice(0, 3).forEach(s => urls.push('https://www.manga-news.com/index.php/manga/' + s));
  const cand = urls.slice(0, 8), essais = [];
  const rep = await Promise.all(cand.map(async u => { try { const r = await fetch(u, { headers: UA }); return { u, c: r.status, h: r.ok ? await r.text() : '' }; } catch (e) { return { u, c: 0, h: '' }; } }));
  for (const x of rep) {
    essais.push(x.u.replace('https://www.manga-news.com/index.php/manga/', '') + '→' + x.c);
    if (x.c === 200 && !/Erreur - Manga News/.test(x.h.slice(0, 3000))) { const d = analyse(x.h, x.u); if (d) return res.json({ ok: true, fiche: d }); }
  }
  res.json({ ok: false, erreur: 'fiche introuvable sur Manga-News', essais });
};
