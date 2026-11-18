// Recherche à la demande sur Bubble (bubblebd.com) pour le bouton ⟳ des fiches de BD, comics et mangas.
// Le navigateur ne peut pas lire Bubble directement (sécurité des navigateurs) : cette petite fonction le fait à sa place.
// Respecte le robots.txt de Bubble : jamais les pages de recherche ; une page série, puis au plus une page album.
// Ne renvoie que des faits (statut, nombre de tomes, éditeur, date, ISBN, pages), jamais de résumé.
const UA = { 'User-Agent': 'DansMaBulle/1.0 (bibliotheque personnelle)' };
let INDEX = null, INDEX_T = 0;

const deco = t => String(t).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&nbsp;/g, ' ').replace(/&rsquo;|&lsquo;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slug = s => norm(s).replace(/ /g, '-');
const MOIS = { janv: 1, janvier: 1, 'févr': 2, 'fevr': 2, 'février': 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6, juil: 7, juillet: 7, 'août': 8, aout: 8, sept: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, 'déc': 12, dec: 12, 'décembre': 12 };

async function get(u) {
  const r = await fetch(u, { headers: UA });
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return await r.text();
}
async function getIndex() {
  if (INDEX && Date.now() - INDEX_T < 6 * 3600e3) return INDEX;
  const idx = new Map();
  const files = await Promise.all(Array.from({ length: 12 }, (_, k) => get('https://www.bubblebd.com/sitemaps/sitemap-series-' + (k + 1) + '.xml').catch(e => { if (e.status === 404) return ''; throw e; })));
  for (const xml of files) for (const m of xml.matchAll(/<loc>\s*(https:\/\/www\.bubblebd\.com\/([^\/<\s]+)\/serie\/[^<\s]+)\s*<\/loc>/g)) {
    if (!idx.has(m[2])) idx.set(m[2], new Set()); idx.get(m[2]).add(m[1]);
  }
  INDEX = idx; INDEX_T = Date.now(); return idx;
}
const ogImage = html => { const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i); return m ? deco(m[1]) : ''; };
const lignes = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '\n').split('\n').map(deco).map(l => l.trim()).filter(Boolean);
const dateFr = t => { const m = String(t || '').match(/(\d{1,2})\s+([A-Za-zéûôàèç]+)\.?\s+(\d{4})/); if (!m) return ''; const mo = MOIS[m[2].toLowerCase()]; return mo ? `${m[3]}-${String(mo).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}` : ''; };

function lireSerie(html, nom, sl) {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (!h1 || norm(deco(h1[1].replace(/<[^>]+>/g, ' '))) !== norm(nom)) return null;
  const L = lignes(html), st = L.slice(0, 150).find(l => l === 'Terminée' || l === 'En cours');
  if (!st) return null;
  let n = null; for (const l of L.slice(0, 200)) { const m = l.match(/^(\d+) tomes?$/); if (m) { n = +m[1]; break; } }
  const albums = {}; for (const m of html.matchAll(/href="((?:https:\/\/www\.bubblebd\.com)?\/([^"\/\s]+)\/album\/[^"\s]+)"/g)) { const t = m[2].match(/^(.+)-tome-(\d+)(?:-|$)/); if (t && t[1] === sl && !albums[t[2]]) albums[t[2]] = m[1].startsWith('http') ? m[1] : 'https://www.bubblebd.com' + m[1]; }
  return { pub_status: st === 'Terminée' ? 'finished' : 'ongoing', total: st === 'Terminée' ? n : null, albums, cover: ogImage(html) };
}
function lireAlbum(html) {
  const L = lignes(html), val = lab => { for (let i = 0; i < Math.min(L.length, 400); i++) { const l = L[i]; if (l === lab) return L[i + 1] || ''; const m = l.match(new RegExp('^' + lab + '\\s*[·:]\\s*(.+)$')); if (m) return m[1]; } return ''; };
  const isbn = (val('ISBN/EAN').match(/\d{10,13}/) || [''])[0], pages = parseInt(val('Nombre de pages'), 10) || 0;
  return { publisher: val('Editeur').replace(/^\s*[·:]\s*/, ''), pubdate: dateFr(val('Date de parution')), isbn, pages, cover: ogImage(html) };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const serie = String(req.query.serie || '').slice(0, 200), tome = String(req.query.tome || '').replace(/\D/g, '');
  if (serie.length < 2) return res.status(400).json({ ok: false, erreur: 'série manquante' });
  try {
    const idx = await getIndex(), us = idx.get(slug(serie));
    if (!us) return res.json({ ok: false, erreur: 'série introuvable sur Bubble' });
    if (us.size > 1) return res.json({ ok: false, erreur: 'plusieurs séries du même nom sur Bubble : ignorée par prudence' });
    const url = [...us][0], s = lireSerie(await get(url), serie, url.split('/')[3]);
    if (!s) return res.json({ ok: false, erreur: 'page série illisible ou titre différent', url });
    const out = { ok: true, url, pub_status: s.pub_status, total: s.total, cover: s.cover || '', album: null };
    if (tome && s.albums[tome]) { try { out.album = Object.assign({ url: s.albums[tome] }, lireAlbum(await get(s.albums[tome]))); } catch (e) {} }
    return res.json(out);
  } catch (e) {
    return res.json({ ok: false, erreur: e.status === 429 || e.status === 403 ? 'Bubble refuse temporairement l’accès (HTTP ' + e.status + ')' : String(e.message || e).slice(0, 120) });
  }
};
