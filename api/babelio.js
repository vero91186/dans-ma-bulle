// Recherche à la demande d'un résumé de roman sur Babelio, pour le bouton ⟳ et la complétion des romans.
// Le navigateur ne peut pas lire Babelio directement (sécurité des navigateurs) : cette petite fonction le fait à sa place.
// Respecte le robots.txt de Babelio : recherche par /recherche.php (autorisée), jamais /resrecherche.php, /isbn ni /aj_ ;
// au plus 3 pages de livre lues par demande, aucune mise en cache côté serveur, aucun contournement.
// Ne renvoie que le résumé de l'éditeur : un simple extrait du texte du livre (guillemets, « .... ») est écarté.
const UA = { 'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)' };

const ENT = { eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', auml: 'ä', icirc: 'î', iuml: 'ï', ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü', ccedil: 'ç', oelig: 'œ', Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Agrave: 'À', Ccedil: 'Ç', Icirc: 'Î', Ocirc: 'Ô', Ucirc: 'Û', laquo: '«', raquo: '»', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const deco = t => String(t).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&([A-Za-z]+);/g, (m, n) => ENT[n] != null ? ENT[n] : m);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const texte = h => deco(String(h).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

async function lire(u, opts) {
  const r = await fetch(u, Object.assign({ headers: UA }, opts));
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return new TextDecoder('windows-1252').decode(await r.arrayBuffer());   // Babelio sert du windows-1252 (apostrophes comprises)
}

// Résumé de l'éditeur seulement : on écarte les extraits du livre (commencent par un guillemet, finissent par « .... »)
function resume(html, a1) {
  const m = html.match(/<div class="hero-summary" id="d_bio">([\s\S]*?)<\/div>/i); if (!m) return '';
  const t = texte(m[1]);
  if (t.length < 120 || /^["«“‘']/.test(t) || /\.{4}$/.test(t) || norm(t).startsWith(a1)) return '';   // extrait, ou en-tête « Auteur Titre "citation" »
  return t.replace(/\s*(Voir plus|Voir moins)\s*$/i, '').trim();
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const titre = String(req.query.titre || '').replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim().slice(0, 200), auteur = String(req.query.auteur || '').slice(0, 200);
  const nt = norm(titre), a1 = norm(auteur.split(/[,&;]/)[0]), nom = a1.split(' ').filter(x => x.length > 2).pop() || a1;
  if (nt.length < 3 || !nom) return res.status(400).json({ ok: false, erreur: 'titre ou auteur manquant' });
  try {
    const rech = await lire('https://www.babelio.com/recherche.php', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded' }, UA), body: new URLSearchParams({ Recherche: titre + ' ' + auteur, item_recherche: 'livres' }).toString() });
    const cands = [], vus = new Set();
    for (const m of rech.matchAll(/<a href="(\/livres\/[^"#]+)">([^<]+)<\/a>/g)) {
      const t = norm(deco(m[2])); if (vus.has(m[1]) || (t !== nt && !t.startsWith(nt + ' '))) continue;   // le titre doit correspondre exactement
      vus.add(m[1]); cands.push({ u: m[1], exact: t === nt });
    }
    cands.sort((x, y) => y.exact - x.exact); cands.splice(3);   // titre exact d'abord (pas les intégrales), 3 pages au plus
    if (!cands.length) return res.json({ ok: false, erreur: 'livre introuvable sur Babelio' });
    for (const { u: c } of cands) {
      const html = await lire('https://www.babelio.com' + c);
      const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i), aut = norm([...html.matchAll(/class="book-author-link"[^>]*>([^<]*)</g)].map(x => deco(x[1])).join(' '));
      if (!h1 || !aut.includes(nom)) continue;   // l'auteur doit correspondre
      const t = norm(texte(h1[1])); if (t !== nt && !t.startsWith(nt + ' ')) continue;
      const s = resume(html, a1);
      if (s) return res.json({ ok: true, summary: s, url: 'https://www.babelio.com' + c });
    }
    return res.json({ ok: false, erreur: 'pas de résumé de l’éditeur sur Babelio pour ce livre' });
  } catch (e) {
    return res.json({ ok: false, erreur: e.status === 429 || e.status === 403 ? 'Babelio refuse temporairement l’accès (HTTP ' + e.status + ')' : String(e.message || e).slice(0, 120) });
  }
};
