/* ---------- Extras 8 : Découvrir — trouver des livres hors collection d'après des envies (« zombie survie uchronie ») ---------- */
const DEC_GENRES = { '': 'Tous', roman: 'Romans', bd: 'BD', manga: 'Mangas', comics: 'Comics' };
const DEC_MOT_GENRE = { roman: ' roman', bd: ' bande dessinée', manga: ' manga', comics: ' comics' };
let decEtat = { q: '', genre: '', masquerSeries: true, res: null, msg: '' };

function decAchete() {
  const isbns = new Set(), titres = new Set(), series = [];
  state.books.forEach(b => {
    if (b.isbn) isbns.add(String(b.isbn).replace(/[^0-9X]/gi, ''));
    if (b.title) titres.add(norm(b.title));
  });
  state.series.forEach(s => { const n = norm(s.name); if (n.length >= 4) series.push(n); });
  return { isbns, titres, series };
}
function decVolume(i) {
  const v = i.volumeInfo || {}, ids = v.industryIdentifiers || [];
  const isbn = ((ids.find(x => x.type === 'ISBN_13') || ids[0] || {}).identifier || '').replace(/[^0-9X]/gi, '');
  return {
    id: i.id, isbn, title: v.title ? v.title + (v.subtitle ? ' — ' + v.subtitle : '') : '', authors: (v.authors || []).join(', '),
    cover: ((v.imageLinks || {}).thumbnail || '').replace('http://', 'https://'), pubdate: v.publishedDate || '', publisher: v.publisher || '',
    pages: v.pageCount || '', lang: v.language || '', summary: (v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  };
}
/* Open Library : recherche plein texte, livres en français */
async function decOpenLibrary(mots, genre) {
  const q = mots.join(' ') + (DEC_MOT_GENRE[genre] || '');
  const r = await fetch('https://openlibrary.org/search.json?language=fre&limit=30&fields=key,title,author_name,first_publish_year,isbn,cover_i,publisher&q=' + encodeURIComponent(q));
  const j = await r.json();
  return (j.docs || []).filter(d => d.title).map(d => ({
    id: 'ol:' + d.key, isbn: ((d.isbn || []).find(i => /^97[89]\d{10}$/.test(i)) || '').replace(/\D/g, ''), title: d.title, authors: (d.author_name || []).slice(0, 2).join(', '),
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', pubdate: d.first_publish_year ? String(d.first_publish_year) : '', publisher: (d.publisher || [])[0] || '', pages: '', lang: 'fr', summary: '', q: 1
  }));
}
/* BnF : catalogue national (sujets RAMEAU comme « Zombies » ou « Uchronies » compris) */
async function decBnf(mots, genre) {
  const txt = mots.join(' ').replace(/"/g, '');
  const [a, b] = await Promise.all([decBnfRequete(`bib.anywhere all "${txt + (DEC_MOT_GENRE[genre] || '')}" and bib.publicationdate >= "1990"`), decBnfRequete(`bib.subject all "${txt}" and bib.publicationdate >= "1990"`).catch(() => [])]);
  b.forEach(o => { o.q = 2; });   // un livre dont le SUJET correspond aux mots-clés passe devant
  return a.concat(b);
}
async function decBnfRequete(q) {
  const url = `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=30&query=${encodeURIComponent(q)}`;
  const x = new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/xml'), DC = 'http://purl.org/dc/elements/1.1/', out = [];
  for (const rec of x.getElementsByTagNameNS('http://www.loc.gov/zing/srw/', 'recordData')) {
    const g = t => [...rec.getElementsByTagNameNS(DC, t)].map(e => e.textContent.trim());
    const titre = (g('title')[0] || '').replace(/\s*\/.*$/, '').trim(); if (!titre) continue;
    const ids = g('identifier'), isbn = (ids.find(i => /^ISBN/i.test(i)) || '').replace(/\D/g, '');
    out.push({ id: 'bnf:' + (ids.find(i => /^ark:|catalogue\.bnf/i.test(i)) || titre + isbn), isbn, title: titre, authors: (g('creator')[0] || '').replace(/\s*\(.*$/, '').replace(/,\s*/, ' ').trim(),
      cover: isbn.length === 13 ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '', pubdate: (g('date')[0] || '').slice(0, 4), publisher: (g('publisher')[0] || '').replace(/\s*\(.*$/, ''), pages: '', lang: 'fr', summary: (g('description')[0] || ''), q: 1 });
  }
  return out;
}
/* AniList : mangas classés par étiquettes (zombie, survie…) ; les mots-clés français sont traduits en étiquettes */
const DEC_TAGS = { zombie: ['Zombie'], survie: ['Survival'], survivant: ['Survival'], uchronie: ['Alternate Universe'], apocalypse: ['Post-Apocalyptic'], apocalyptique: ['Post-Apocalyptic'], postapocalyptique: ['Post-Apocalyptic'],
  dystopie: ['Dystopian'], dystopique: ['Dystopian'], temps: ['Time Loop', 'Time Manipulation'], vampire: ['Vampire'], cyberpunk: ['Cyberpunk'], steampunk: ['Steampunk'], guerre: ['War'], militaire: ['Military'],
  detective: ['Detective'], enquete: ['Detective'], mythologie: ['Mythology'], magie: ['Magic'], gore: ['Gore'], ninja: ['Ninja'], samourai: ['Samurai'], pirate: ['Pirates'], espace: ['Space'], robot: ['Robots'],
  fantome: ['Ghost'], demon: ['Demons'], dragon: ['Dragons'], politique: ['Politics'], historique: ['Historical'], isekai: ['Isekai'], reincarnation: ['Reincarnation'], vengeance: ['Revenge'], alien: ['Aliens'],
  extraterrestre: ['Aliens'], mafia: ['Mafia'], assassin: ['Assassins'], espionnage: ['Espionage'], conspiration: ['Conspiracy'], catastrophe: ['Natural Disaster'], tragedie: ['Tragedy'] };
function decTagsDe(mot) { const k = norm(mot).replace(/ /g, ''); return DEC_TAGS[k] || DEC_TAGS[k.replace(/s$/, '')] || null; }
async function decAniList(mots, genre) {
  if (genre && genre !== 'manga') return [];
  const par = mots.map(m => ({ m, t: decTagsDe(m) })).filter(x => x.t); if (!par.length) return [];
  const tags = [...new Set(par.flatMap(x => x.t))];
  const requete = 'query($t:[String]){Page(perPage:50){media(type:MANGA,format_not_in:[NOVEL,ONE_SHOT],tag_in:$t,sort:POPULARITY_DESC,isAdult:false){id title{romaji english} synonyms startDate{year} volumes coverImage{large} description(asHtml:false) tags{name rank isMediaSpoiler} staff(perPage:2,sort:RELEVANCE){nodes{name{full}}}}}}';
  const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: requete, variables: { t: tags } }) });
  const j = await r.json(), out = [];
  ((j.data && j.data.Page && j.data.Page.media) || []).forEach(m => {
    const noms = new Set((m.tags || []).filter(t => t.rank >= 50 && !t.isMediaSpoiler).map(t => t.name)), n = par.filter(x => x.t.some(t => noms.has(t))).length;
    if (n < Math.max(1, par.length - 1)) return;   // il faut presque tous les thèmes demandés
    const titre = (m.title.english || m.title.romaji || '').trim(); if (!titre) return;
    out.push({ id: 'al:' + m.id, isbn: '', title: titre, alts: [m.title.romaji, m.title.english, ...(m.synonyms || [])].filter(Boolean), authors: ((m.staff && m.staff.nodes) || []).map(x => x.name.full).join(', '),
      cover: (m.coverImage || {}).large || '', pubdate: (m.startDate || {}).year ? String(m.startDate.year) : '', publisher: '', pages: '', lang: '', kind: 'manga', src: 'AniList', tagN: n,
      summary: '', infos: (m.volumes ? m.volumes + ' tomes · ' : '') + 'résumé en anglais sur AniList', q: 1 + n / 10 });
  });
  return out;
}
async function decChercher(q, genre) {
  const mots = q.trim().split(/[\s,;+]+/).filter(Boolean), base = mots.join(' ') + (DEC_MOT_GENRE[genre] || '');
  /* quatre sources en parallèle ; si l'une est saturée ou en panne, les autres répondent */
  const google = async () => {
    const requetes = [base];
    if (mots.length >= 3) for (let k = 0; k < mots.length; k++) requetes.push(mots.filter((_, j) => j !== k).join(' ') + (DEC_MOT_GENRE[genre] || ''));
    const sortie = []; let limite = false;
    for (const r of requetes) {
      try {
        const j = await gbFetch('https://www.googleapis.com/books/v1/volumes?maxResults=30&printType=books&langRestrict=fr&q=' + encodeURIComponent(r));
        (j.items || []).forEach(i => { const o = decVolume(i); if (o.title) { o.q = r === base ? 2 : 1; sortie.push(o); } });
      } catch (e) { if (String(e.message) === 'limite') limite = true; }
    }
    if (limite && !sortie.length) throw new Error('limite');
    return sortie;
  };
  const rs = await Promise.allSettled([google(), decOpenLibrary(mots, genre), decBnf(mots, genre), decAniList(mots, genre)]);
  const vus = new Map();
  rs.forEach(r => { if (r.status === 'fulfilled') r.value.forEach(o => { if (!vus.has(o.id)) vus.set(o.id, o); else if ((o.q || 0) > (vus.get(o.id).q || 0)) vus.get(o.id).q = o.q; }); });
  const limite = rs[0].status === 'rejected' && String(rs[0].reason && rs[0].reason.message) === 'limite';
  return { liste: [...vus.values()], limite, mots, sources: rs.filter(r => r.status === 'fulfilled').length };
}
function decFiltrer(liste, mots) {
  const a = decAchete(), vus = new Set(), sortie = [];
  liste.forEach(o => {
    const nt = norm(o.title), alts = (o.alts || []).map(norm);
    if (o.lang && o.lang !== 'fr') return;
    if (alts.some(t => a.titres.has(t) || a.series.some(sr => t === sr || t.startsWith(sr + ' ')))) return;
    if (o.isbn && a.isbns.has(o.isbn)) return;
    if (a.titres.has(nt)) return;
    if (decEtat.masquerSeries && a.series.some(s => nt.startsWith(s + ' ') || nt === s)) return;
    const cle = nt + '|' + norm(o.authors); if (vus.has(cle)) return; vus.add(cle);
    const texte = norm(o.title + ' ' + o.summary), n = mots.filter(m => texte.includes(norm(m))).length;
    o.n = Math.max(n, o.tagN || 0); sortie.push(o);
  });
  return sortie.sort((x, y) => (y.n - x.n) || (y.q - x.q) || String(y.pubdate).localeCompare(String(x.pubdate)));
}
function decAjouter(o) {
  const kind = o.kind || decEtat.genre || (/manga/i.test(o.title + o.publisher) ? 'manga' : '');
  if (o.isbn && state.books.some(b => b.isbn && String(b.isbn).replace(/[^0-9X]/gi, '') === o.isbn)) { toast('Déjà dans ta bibliothèque'); return false; }
  undoBegin([]);
  state.books.push({ id: uid(), title: o.title, authors: o.authors, seriesId: null, tome: null, isbn: o.isbn || '', kind, publisher: o.publisher, pubdate: o.pubdate, pages: o.pages || null, cover: o.cover || '', summary: o.summary || '', status: 'wish', addedAt: new Date().toISOString(), extra: { src: { wish: 'Découvrir : ' + decEtat.q } } });
  undoEnd('Ajouté à la wishlist'); save(); toast('Ajouté à ta wishlist ♡'); return true;
}
function decCarte(o, i) {
  const deja = state.books.some(b => b.status === 'wish' && ((o.isbn && String(b.isbn || '').replace(/[^0-9X]/gi, '') === o.isbn) || norm(b.title) === norm(o.title)));
  return `<div class="card" style="display:flex;gap:12px;align-items:flex-start">
    ${o.cover ? `<img src="${esc(o.cover)}" alt="" loading="lazy" style="width:64px;border-radius:6px;flex:none">` : '<div style="width:64px;height:92px;background:var(--bd);border-radius:6px;flex:none"></div>'}
    <div style="flex:1;min-width:0"><b>${esc(o.title)}</b><div class="mut">${esc(o.authors || 'Auteur inconnu')}${o.pubdate ? ' · ' + esc(String(o.pubdate).slice(0, 4)) : ''}${o.publisher ? ' · ' + esc(o.publisher) : ''}</div>
    ${o.summary ? `<div class="mut" style="margin-top:4px;font-size:.85rem">${esc(o.summary.length > 220 ? o.summary.slice(0, 220) + '…' : o.summary)}</div>` : (o.infos ? `<div class="mut" style="margin-top:4px;font-size:.85rem">${esc(o.infos)}</div>` : '')}
    <div style="margin-top:6px">${deja ? '<span class="mut">♡ déjà dans ta wishlist</span>' : `<button class="ghost" data-dec-add="${i}">♡ Ajouter à ma wishlist</button>`}</div></div></div>`;
}
function vDecouvrir() {
  const g = Object.entries(DEC_GENRES).map(([k, l]) => `<button class="${decEtat.genre === k ? 'primary' : 'ghost'}" data-dec-g="${k}" style="padding:6px 12px">${l}</button>`).join(' ');
  const res = decEtat.res;
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">🔎 Découvrir</h2></div>
    <p class="mut">Écris tes envies (mots-clés) : je cherche des livres que tu n'as pas dans ta collection. Ex. : zombie survie uchronie</p>
    <form id="dec-f" class="row" style="gap:8px"><input id="dec-q" type="search" placeholder="zombie survie uchronie…" value="${esc(decEtat.q)}" style="flex:1" autocomplete="off"><button class="primary" type="submit" style="flex:none">Chercher</button></form>
    <div style="margin:8px 0;display:flex;gap:6px;flex-wrap:wrap">${g}</div>
    <label class="mut" style="display:block;margin-bottom:8px"><input type="checkbox" id="dec-ms" ${decEtat.masquerSeries ? 'checked' : ''}> Masquer les séries que je possède déjà</label>
    <div id="dec-res">${decEtat.msg ? `<p class="mut">${esc(decEtat.msg)}</p>` : ''}${res ? (res.length ? `<p class="mut">${res.length} livre(s) hors de ta collection</p>` + res.slice(0, 40).map(decCarte).join('') : '') : ''}</div>`;
  wireBack6();
  const f = document.getElementById('dec-f'), q = document.getElementById('dec-q');
  f.onsubmit = async e => {
    e.preventDefault(); decEtat.q = q.value.trim(); if (!decEtat.q) return;
    decEtat.msg = 'Recherche en cours…'; decEtat.res = null; vDecouvrir();
    try {
      const r = await decChercher(decEtat.q, decEtat.genre);
      decEtat.liste = r.liste; decEtat.mots = r.mots;
      decEtat.res = decFiltrer(r.liste, r.mots);
      decEtat.msg = decEtat.res.length ? '' : (r.limite ? 'Google Books est momentanément saturé et les autres sources n’ont rien trouvé : réessaie dans quelques minutes.' : 'Rien de nouveau pour ces mots-clés : essaie avec moins de mots ou d’autres synonymes.');
    } catch (err) { decEtat.msg = 'Recherche impossible (pas de réseau ?).'; }
    vDecouvrir();
  };
  view.querySelectorAll('[data-dec-g]').forEach(b => b.onclick = () => { decEtat.genre = b.dataset.decG; if (decEtat.q) f.requestSubmit(); else vDecouvrir(); });
  document.getElementById('dec-ms').onchange = e => { decEtat.masquerSeries = e.target.checked; if (decEtat.liste) { decEtat.res = decFiltrer(decEtat.liste, decEtat.mots); decEtat.msg = ''; } vDecouvrir(); };
  view.querySelectorAll('[data-dec-add]').forEach(b => b.onclick = () => { const o = decEtat.res[+b.dataset.decAdd]; if (o && decAjouter(o)) { b.outerHTML = '<span class="mut">♡ ajouté</span>'; } });
}
const _vPlus10 = vPlus;
vPlus = function () {
  _vPlus10();
  view.insertAdjacentHTML('afterbegin', `<div class="card" data-go10="decouvrir" style="cursor:pointer"><b>🔎 Découvrir</b><div class="mut">Trouver des livres hors collection d'après tes envies (zombie, survie, uchronie…)</div></div>`);
  view.querySelectorAll('[data-go10]').forEach(c => c.onclick = () => { tab = 'decouvrir'; render(); });
};

/* ---------- Décompte « reste à synchroniser » : livres du site dont les infos ne sont pas encore écrites dans Calibre ---------- */
if (typeof homeExtras === 'function') {
  const _hx8 = homeExtras;
  homeExtras = function () {
    _hx8();
    try {
      const home = view.querySelector('.home'); if (!home || typeof window.SYNCRESTE !== 'number') return;
      const n = window.SYNCRESTE;
      const txt = n > 0 ? `📚 <b>${n.toLocaleString('fr-FR')}</b> livre(s) du site restent à synchroniser avec Calibre` : '📚 Site et Calibre sont à jour';
      home.insertAdjacentHTML('afterbegin', `<div class="mut" data-sync8 style="padding:6px 4px;font-size:.85rem;cursor:pointer">${txt}</div>`);
      const d = home.querySelector('[data-sync8]'); if (d) d.onclick = () => { tab = 'library'; Object.keys(flt).forEach(k => { flt[k] = false; }); flt.pend = true; render(); };
    } catch (e) {}
  };
}

/* Filtres Calibre : prévenir quand la synchro n'a pas encore envoyé la liste (ancienne version du script) au lieu d'afficher 0 */
if (typeof vLibrary === 'function') {
  const _vl8 = vLibrary;
  vLibrary = function () {
    _vl8();
    try {
      if ((flt.pend || flt.cal) && typeof window.SYNCRESTE !== 'number')
        view.insertAdjacentHTML('afterbegin', '<div class="card" style="border-left:4px solid #b3261e;font-size:.9rem">⚠ Ce filtre n’est pas fiable pour l’instant : la synchro n’a pas encore envoyé la liste des livres à envoyer à Calibre. Mets à jour <b>sync_calibre.py</b> sur ton PC (dernière version de GitHub), puis relance la synchro.</div>');
    } catch (e) {}
  };
}
