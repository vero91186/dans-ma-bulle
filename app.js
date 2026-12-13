/* Dans ma bulle — PWA bibliothèque, suivi de lecture, tomes manquants et sorties */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view'), dlg = $('#dlg');
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const STATUS = { toread: 'À lire', reading: 'En cours', read: 'Lu', wish: 'Souhaité' };

/* ---------- Stockage (IndexedDB, un seul document) ---------- */
let state = { books: [], series: [], sessions: [], goal: { year: new Date().getFullYear(), target: 20 } };
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open('meslivres', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function load() {
  try {
    const db = await idb();
    const v = await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
    if (v) state = Object.assign(state, v);
  } catch (e) { const v = localStorage.getItem('meslivres'); if (v) state = JSON.parse(v); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
async function snapshots() {
  try { const db = await idb(); return await Promise.all([0, 1, 2, 3, 4, 5, 6].map(i => new Promise(res => { const q = db.transaction('kv').objectStore('kv').get('snap-' + i); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }))); }
  catch (e) { return []; }
}
let saveT, saveVer = 0;
async function writeCache() {
  try {
    const db = await idb(), st = db.transaction('kv', 'readwrite').objectStore('kv'), snap = JSON.parse(JSON.stringify(state));
    st.put(snap, 'state');
    const day = new Date().toISOString().slice(0, 10);
    if (snap.books.length && localStorage.getItem('ml_snapday') !== day) { st.put(snap, 'snap-' + (new Date().getDate() % 7)); localStorage.setItem('ml_snapday', day); }
  }
  catch (e) { try { localStorage.setItem('meslivres', JSON.stringify(state)); } catch (_) {} }
}
/* Tomes d'une même série, même si la série existe en plusieurs fiches (« Harmony » / « <harmony/> », « Les mémés » / « #Les mémés »…) : comparaison sur le nom sans accents ni signes */
const serieKey = b => { const sr = b.seriesId ? (state.series.find(x => x.id === b.seriesId) || null) : null; return sr ? String(sr.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '') : ''; };
window.sameSerie = b => { if (!b.seriesId) return []; const k = serieKey(b); return state.books.filter(x => x !== b && x.seriesId && (x.seriesId === b.seriesId || (k && serieKey(x) === k))); };
/* Règle permanente : le titre d'un livre et le nom d'une série commencent toujours par une majuscule */
const MAJ1 = t => (typeof t === 'string' && /^[a-zà-ÿ]/.test(t)) ? t[0].toUpperCase() + t.slice(1) : t;
function majusculesTitres() {
  for (const b of state.books) if (b.title && MAJ1(b.title) !== b.title) b.title = MAJ1(b.title);
  for (const x of state.series) if (x.name && MAJ1(x.name) !== x.name) x.name = MAJ1(x.name);
}
/* Règle permanente : le genre et le sous-genre d'une série valent pour tous ses tomes (même si la série existe en plusieurs fiches).
   Ici : un tome sans genre / sans sous-genre prend celui de sa série quand tous les autres tomes sont d'accord. Les séries aux genres mélangés ne sont pas touchées (c'est toi qui tranches, en modifiant un tome). */
function propagerSerie() {
  const cle = new Map(state.series.map(s => [s.id, String(s.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '') || s.id])), g = new Map();
  for (const b of state.books) if (b.seriesId && !(b.extra && b.extra.hidden)) { const k = cle.get(b.seriesId) || b.seriesId; (g.get(k) || g.set(k, []).get(k)).push(b); }
  const sg = b => String((b.extra && b.extra.subgenre) || '').trim();
  let n = 0;
  for (const l of g.values()) {
    if (l.length < 2) continue;
    const ks = new Set(l.map(b => b.kind).filter(Boolean));
    if (ks.size === 1) { const v = [...ks][0]; for (const b of l) if (!b.kind) { b.kind = v; n++; } }
    const ss = new Set(l.map(sg).filter(Boolean));
    if (ss.size === 1) { const v = [...ss][0]; for (const b of l) if (!sg(b)) { b.extra = Object.assign({}, b.extra, { subgenre: v }); n++; } }
  }
  return n;
}
function save() {
  majusculesTitres(); propagerSerie();
  saveVer++; if (typeof cloudOn !== 'undefined' && cloudOn) state.dirty = true;
  clearTimeout(saveT);
  saveT = setTimeout(() => { writeCache(); if (window.cloudPush) window.cloudPush(); }, 150);
}
/* Barre de lecture sous la couverture : avancement enregistré par le lecteur (extra.rd.p) */
function barreLue(b) {
  const p = b && b.extra && b.extra.rd && +b.extra.rd.p;
  if (!(p > 0.01) || b.status === 'read') return '';
  return `<div class="rdp" title="Lu à ${Math.round(p * 100)} %"><i style="width:${Math.min(100, Math.round(p * 100))}%"></i></div>`;
}
function toast(m, ms = 4000) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }

/* ---------- Séries, tomes manquants, doublons ---------- */
let _sm = null;
const seriesById = id => { if (!_sm || _sm.arr !== state.series || _sm.n !== state.series.length) _sm = { arr: state.series, n: state.series.length, m: new Map(state.series.map(s => [s.id, s])) }; return _sm.m.get(id); };
let _oc = { ver: -1, n: -1, arr: null, tomes: new Map(), has: new Set() };
function ocBuild() {
  if (_oc.ver === saveVer && _oc.n === state.books.length && _oc.arr === state.books) return;
  const t = new Map(), h = new Set();
  for (const b of state.books) { if (!b.seriesId) continue; h.add(b.seriesId); if (b.tome && b.status !== 'wish') { if (!t.has(b.seriesId)) t.set(b.seriesId, new Set()); t.get(b.seriesId).add(+b.tome); } }
  _oc = { ver: saveVer, n: state.books.length, arr: state.books, tomes: t, has: h };
}
function ownedTomes(sid) { ocBuild(); return [...(_oc.tomes.get(sid) || [])].sort((a, b) => a - b); }
function hasBooks(sid) { ocBuild(); return _oc.has.has(sid); }
/* Statut de parution d'une série : en cours (sorties suivies), terminée (plus de sorties à venir), abandonnée (ignorée) */
/* Type d'une série : le genre le plus fréquent parmi ses livres (manga, BD, comics, roman, autre) */
const totalOk = (s, v) => v && v >= 2 && v >= Math.max(0, ...ownedTomes(s.id));
function serieType(s) {
  const c = {}; for (const b of (seriesBooks().get(s.id) || [])) if (b.kind) c[b.kind] = (c[b.kind] || 0) + 1;
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
const PUB = { ongoing: 'En cours', finished: 'Terminée', dropped: 'Abandonnée' };
const suivie = s => s.pubStatus !== 'finished' && s.pubStatus !== 'dropped';
/* Tomes parus (en France) et à paraître d'une série, d'après ce qui est possédé et les sorties détectées */
function statsSerie(s) {
  const now = new Date().toISOString().slice(0, 10), found = s.found || [];
  const parus = Math.max(0, ...ownedTomes(s.id), ...found.filter(f => !(f.date && f.date > now)).map(f => f.tome));
  const futurs = found.filter(f => f.date && f.date > now).sort((a, b) => a.date.localeCompare(b.date));
  return { parus, futurs };
}
const dateAff = f => f.src === 'bnf' && /-12-31$/.test(f.date || '') ? f.date.slice(0, 4) + ' (année seule)' : f.date;
function missingTomes(s) {
  if (s.pubStatus === 'dropped') return [];
  const own = ownedTomes(s.id); if (!own.length && !s.total) return [];
  const max = Math.max(s.total || 0, ...own, 0);
  const set = new Set(own); const out = [];
  for (let i = 1; i <= max; i++) if (!set.has(i)) out.push(i);
  return out;
}
/* Sorties (parues non possédées ou à paraître) qui ne sont pas déjà dans les tomes manquants : elles s'ajoutent au « manquant » */
function sortiesAjoutees(s) { const m = new Set(missingTomes(s)); return upcoming(s).filter(f => !m.has(f.tome)); }
function tomesAAcheter(s) { return [...new Set([...missingTomes(s), ...sortiesAjoutees(s).map(f => f.tome)])].sort((a, b) => a - b); }
function upcoming(s) {
  const own = new Set(ownedTomes(s.id)); const now = new Date().toISOString().slice(0, 10);
  if (s.pubStatus === 'dropped') return [];
  return (s.found || []).filter(f => !own.has(f.tome)).map(f => ({ ...f, future: f.date && f.date > now })).filter(f => !(s.pubStatus === 'finished' && f.future)).sort((a, b) => a.tome - b.tome);
}
/* Auteurs en « NOM Prénom » (d'après le tri Calibre si connu, sinon déduit du nom) */
const PART = /^(de|du|des|d'|la|le|les|van|von|der|den|di|da|del|dos|al|el|ben|bin|ter|ten)$/i;
const sansAccent = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[œŒ]/g, m => m === 'œ' ? 'oe' : 'OE').replace(/[æÆ]/g, m => m === 'æ' ? 'ae' : 'AE').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/Ø/g, 'O').replace(/ł/g, 'l').replace(/Ł/g, 'L');
const nomPrenom = n => sansAccent(nomPrenom0(n));
function nomPrenom0(n) {
  n = (n || '').trim(); if (!n) return '';
  if (n.includes(',')) { const i = n.indexOf(','); return (n.slice(0, i).trim().toUpperCase() + ' ' + n.slice(i + 1).trim()).trim(); }
  const w = n.split(/\s+/); if (w.length === 1) return n.toUpperCase();
  if (w[0].length > 1 && w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase()) return n;   // déjà « NOM Prénom »
  let i = w.length - 1; while (i > 1 && PART.test(w[i - 1])) i--;
  return (w.slice(i).join(' ').toUpperCase() + ' ' + w.slice(0, i).join(' ')).trim();
}
const _AD = new WeakMap();
function authorsDisp(b) {
  let r = _AD.get(b); const src = (b.extra && b.extra.asort) || b.authors || ''; if (r && r.s === src) return r.v;
  const v = (b.extra && b.extra.asort ? src.split(/\s*&\s*/) : src.split(/\s*[,&]\s*/)).map(nomPrenom).filter(Boolean);
  _AD.set(b, { s: src, v }); return v;
}
const authorsText = b => authorsDisp(b).join(', ');
const isOne = b => { const o = b.extra && b.extra.oneshot; return o === false ? false : !!o || (!b.seriesId && !b.tome); }; // sans série ni tome = one-shot par défaut ; décoché à la main = jamais one-shot
const isHidden = b => !!(b.extra && b.extra.hidden);
const _dk = new WeakMap();
const _autPh = /^\s*(inconnu|inconnue|unknown|anonyme|auteur inconnu|unknown author|n\/?a|-)\s*$/i;
const autInc = a => { if (!a) return true; const p = String(a).split(/\s*[,;&]\s*/).filter(Boolean); return !p.length || p.some(x => _autPh.test(x)); };
const dupBase = b => { const c = _dk.get(b); if (c && c.t === b.title && c.a === b.authors) return c.k; const k = norm(b.title) + '|' + norm(b.authors); _dk.set(b, { t: b.title, a: b.authors, k }); return k; };
function dupKeys() {
  const m = {}; state.books.forEach(b => { if (isHidden(b) || (b.extra && b.extra.nodup)) return; const k = b.isbn || dupBase(b); (m[k] = m[k] || []).push(b.id); if (b.seriesId && b.tome) (m['s:' + b.seriesId + ':' + b.tome] = m['s:' + b.seriesId + ':' + b.tome] || []).push(b.id); });
  const d = new Set(); Object.values(m).forEach(a => a.length > 1 && a.forEach(i => d.add(i))); return d;
}
const bookScore = b => (b.status !== 'toread' ? 4 : 0) + (b.rating ? 2 : 0) + (b.fav ? 2 : 0) + (b.review ? 2 : 0) + (b.cover ? 1 : 0) + (b.summary ? 1 : 0) + (b.startDate || b.endDate ? 2 : 0) + (b.isbn ? 1 : 0);
function tomeDupGroups() {
  const m = {};
  for (const b of state.books) if (!isHidden(b) && b.seriesId && b.tome) (m[b.seriesId + ':' + b.tome] = m[b.seriesId + ':' + b.tome] || []).push(b);
  return Object.values(m).filter(a => a.length > 1).map(a => a.sort((x, y) => bookScore(y) - bookScore(x)));
}
function vDupTomes() {
  const groups = tomeDupGroups();
  if (!groups.length) return toast('Aucun doublon de tome trouvé');
  const shown = groups.slice(0, 40);
  open(`<h2 style="margin-top:0">Doublons de tomes (${groups.length})</h2>
  <p class="mut">Plusieurs fiches pour un même tome d’une série. Choisis celle à garder : les autres sont <b>masquées</b> (pas supprimées) et réapparaissent avec le filtre « Masqués ». Calibre n’est pas touché, et la synchronisation ne les recrée pas.</p>
  <div style="max-height:50vh;overflow:auto">${shown.map((g, i) => `<div class="card"><b>${esc(seriesById(g[0].seriesId)?.name || '')} · T${g[0].tome}</b>${g.map((b, j) => `<label style="display:flex;gap:8px;align-items:center;margin:4px 0;color:var(--ink);font-size:.88rem"><input type="radio" name="g${i}" value="${b.id}" ${j === 0 ? 'checked' : ''} style="width:auto">${esc(b.title)} <span class="mut">${[b.isbn, b.tags, b.cover ? 'couverture' : ''].filter(Boolean).join(' · ')}</span></label>`).join('')}</div>`).join('')}
  ${groups.length > shown.length ? `<p class="mut">+ ${groups.length - shown.length} autres groupes : la meilleure fiche (la plus renseignée) sera gardée.</p>` : ''}</div>
  <div class="row" style="margin-top:12px"><button class="primary" id="dt-ok">Masquer les doublons</button><button class="ghost" id="dt-ko">Annuler</button></div>`);
  $('#dt-ko').onclick = close;
  $('#dt-ok').onclick = () => {
    let n = 0; undoBegin(groups.flat());
    groups.forEach((g, i) => { const radio = document.querySelector(`input[name="g${i}"]:checked`), keep = radio ? radio.value : g[0].id; for (const b of g) if (b.id !== keep) { b.extra = Object.assign({}, b.extra, { hidden: true }); n++; } });
    undoEnd(`${n} doublon(s) masqué(s)`); save(); close(); render(); toast(`${n} doublon(s) masqué(s)`);
  };
}
function findDuplicate(b) {
  return state.books.find(x => x.id !== b.id && ((b.isbn && x.isbn === b.isbn) || (norm(x.title) === norm(b.title) && norm(x.authors) === norm(b.authors) && (x.tome || '') == (b.tome || ''))));
}
function guessTome(title) {
  const m = /(?:tome|t\.?|vol(?:ume)?\.?|n[°o]|#)\s*(\d{1,3})\b/i.exec(title) || /\b(\d{1,3})\s*$/.exec(title.trim());
  return m ? +m[1] : null;
}
const sKey = n => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); // garde la ponctuation : « Harmony » ≠ « <harmony/> »
function getOrCreateSeries(name) {
  if (!name) return null; const n = sKey(name);
  let s = state.series.find(x => sKey(x.name) === n);
  if (!s) { s = { id: uid(), name: name.trim(), total: null, found: [], checkedAt: null }; state.series.push(s); }
  return s;
}

/* ---------- Recherche en ligne (BnF, Google Books, Open Library, AniList) ---------- */
const imgOk = u => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth > 1); i.onerror = () => res(false); i.src = u; });
/* Google Books : quota gratuit partagé, souvent épuisé. Clé personnelle facultative (config.js : GOOGLE_BOOKS_KEY). */
let gbDownUntil = 0;
function gbKey() { let k = ''; try { k = localStorage.getItem('ml_gbkey') || ''; } catch (e) {} return (k || (typeof state !== 'undefined' && state.goal && state.goal.gbkey) || (window.MESLIVRES_CONFIG || {}).GOOGLE_BOOKS_KEY || '').trim(); }
async function gbFetch(url) {
  if (Date.now() < gbDownUntil) throw new Error('limite');
  const k = gbKey();
  const r = await fetch(url + (k ? '&key=' + encodeURIComponent(k) : ''));
  if (r.status === 429 || r.status === 403) { gbDownUntil = Date.now() + 10 * 60 * 1000; throw new Error('limite'); }
  const j = await r.json();
  if (j.error) { if (j.error.code === 429 || /quota/i.test(j.error.message || '')) { gbDownUntil = Date.now() + 10 * 60 * 1000; throw new Error('limite'); } return { items: [] }; }
  return j;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function bnfName(c) {
  c = c.replace(/\s*\([^)]*\)/g, '').replace(/\.\s+[A-ZÉ][^.]*$/, '').trim();
  const m = c.match(/^([^,]+),\s*(.+)$/); return m ? (m[2] + ' ' + m[1]).trim() : c;
}
async function bnfLookup(isbn) {
  try {
    const q = encodeURIComponent(`bib.isbn any "${isbn}"`);
    const r = await fetch(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=1&query=${q}`);
    const x = new DOMParser().parseFromString(await r.text(), 'text/xml'), DC = 'http://purl.org/dc/elements/1.1/';
    const g = t => [...x.getElementsByTagNameNS(DC, t)].map(e => e.textContent.trim()).filter(Boolean);
    const title = g('title')[0]; if (!title) return null;
    const authors = [...new Set(g('creator').map(bnfName))].slice(0, 3).join(', ');
    const pub = (g('publisher')[0] || '').replace(/\s*\([^)]*\)\s*$/, '');
    const pages = (g('format')[0] || '').match(/(\d+)\s*p\./);
    return { title: title.replace(/\s*\/.*$/, ''), authors, publisher: pub, date: g('date')[0] || '', pages: pages ? +pages[1] : '', categories: [...g('subject'), ...g('type')].join(' / ') };
  } catch (e) { return null; }
}
/* Couverture par ISBN, sans quota : Amazon (ISBN-10), Google (image directe, 128x170 = « pas de couverture »), Open Library */
const imgSize = u => new Promise(res => { const i = new Image(), t = setTimeout(() => res(null), 8000); i.onload = () => { clearTimeout(t); res([i.naturalWidth, i.naturalHeight]); }; i.onerror = () => { clearTimeout(t); res(null); }; i.src = u; });
function isbn10of(i13) { i13 = String(i13 || '').replace(/[^0-9]/g, ''); if (!/^978\d{10}$/.test(i13)) return ''; const d = i13.slice(3, 12); let s = 0; for (let k = 0; k < 9; k++) s += (10 - k) * +d[k]; const c = (11 - s % 11) % 11; return d + (c === 10 ? 'X' : c); }
async function coverByISBN(isbn) {
  isbn = String(isbn || '').replace(/[^0-9Xx]/g, ''); if (!isbn) return '';
  const a = isbn10of(isbn);
  if (a) { const u = `https://m.media-amazon.com/images/P/${a}.01.LZZZZZZZ.jpg`, z = await imgSize(u); if (z && z[0] > 50) return u; }
  { const u = `https://books.google.com/books/content?vid=ISBN:${isbn}&printsec=frontcover&img=1&zoom=1`, z = await imgSize(u); if (z && z[0] > 1 && !(z[0] === 128 && z[1] === 170)) return u; }
  { const u = `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`; if (await imgOk(u)) return u; }
  return '';
}
/* Résumé par ISBN (Open Library : édition puis œuvre), sans quota */
async function summaryByISBN(isbn) {
  isbn = String(isbn || '').replace(/[^0-9Xx]/g, ''); if (!isbn) return '';
  const txt = d => (typeof d === 'string' ? d : d && d.value) || '';
  try {
    const e = await (await fetch(`https://openlibrary.org/isbn/${isbn}.json`)).json();
    let t = txt(e.description); if (!t && e.works && e.works[0]) { const w = await (await fetch(`https://openlibrary.org${e.works[0].key}.json`)).json(); t = txt(w.description); }
    return t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  } catch (x) { return ''; }
}
async function lookupISBN(isbn) {
  isbn = isbn.replace(/[^0-9Xx]/g, '');
  let r = null;
  try {
    const j = await gbFetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn); const v = j.items?.[0]?.volumeInfo;
    if (v) r = gbToBook(v, isbn);
  } catch (e) {}
  if (!r) try {
    const j = await (await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`)).json(); const v = j['ISBN:' + isbn];
    if (v) r = { isbn, title: v.title, authors: (v.authors || []).map(a => a.name).join(', '), cover: v.cover?.medium || '', pages: v.number_of_pages || '' };
  } catch (e) {}
  if (/^(978|979)?2/.test(isbn) || !r) {
    const b = await bnfLookup(isbn);
    if (b) r = Object.assign({ isbn, cover: '' }, r || {}, { title: b.title || r?.title, authors: (autInc(b.authors) ? '' : b.authors) || r?.authors, publisher: b.publisher || r?.publisher, date: b.date || r?.date, pages: b.pages || r?.pages, categories: [r?.categories, b.categories].filter(Boolean).join(' / ') });
  }
  if (r && !r.cover) { const u = await coverByISBN(isbn); if (u) r.cover = u; }
  if (r && !r.summary) { const t = await summaryByISBN(isbn); if (t) r.summary = t; }
  return r;
}
function gbToBook(v, isbn) {
  const ids = v.industryIdentifiers || [];
  return {
    isbn: isbn || (ids.find(i => i.type === 'ISBN_13') || ids[0])?.identifier || '',
    title: v.title + (v.subtitle ? ' — ' + v.subtitle : ''), authors: (v.authors || []).join(', '),
    categories: (v.categories || []).join(' / '), cover: (v.imageLinks?.thumbnail || '').replace('http://', 'https://'), pages: v.pageCount || '', date: v.publishedDate || '', publisher: v.publisher || '', summary: (v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  };
}
async function searchBooks(q) {
  const r = await fetch('https://www.googleapis.com/books/v1/volumes?maxResults=12&q=' + encodeURIComponent(q) + (gbKey() ? '&key=' + encodeURIComponent(gbKey()) : ''));
  const j = await r.json(); return (j.items || []).map(i => gbToBook(i.volumeInfo));
}
const NOT_VOL = /magazine|card|coffret|artbook|art book|guide|databook|data book|fanbook|fan book|roman|novel|anime comics|calendrier|agenda|cahier|poster|jeu |puzzle|encyclop/i;
function bnfTome(title, name) {
  const t = title.replace(/\s*\/.*$/, ''), nt = norm(t), nn = norm(name);
  if (!nt.startsWith(nn) || NOT_VOL.test(t)) return null;
  const rest = t.slice(name.length > t.length ? 0 : (t.toLowerCase().indexOf(name.toLowerCase()) + name.length)).replace(/[(\[].*?[)\]]/g, ' ').replace(/[-–:.]\s*(é|e)dition[^-–:.0-9]*/ig, ' ');
  const m = rest.match(/^[\s.:,\-–]*(?:tome|vol(?:ume)?\.?|t\.?|n°|#)?\s*(\d{1,3})(?!\d)/i);
  return m ? +m[1] : null;
}
/* BnF : le dépôt légal référence les nouveautés françaises (souvent avant ou dès la parution) */
async function bnfReleases(s, found) {
  try {
    const yr = new Date().getFullYear(), q = `bib.title all "${s.name.replace(/"/g, '')}" and bib.publicationdate >= "${yr - 1}"`;
    const url = `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=40&query=${encodeURIComponent(q)}`;
    const x = new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/xml'), DC = 'http://purl.org/dc/elements/1.1/';
    for (const rec of x.getElementsByTagNameNS('http://www.loc.gov/zing/srw/', 'recordData')) {
      const g = t => [...rec.getElementsByTagNameNS(DC, t)].map(e => e.textContent.trim());
      const title = g('title')[0] || '', n = bnfTome(title, s.name);
      if (!n || n > 400 || found[n]) continue;
      const year = +(g('date')[0] || '').slice(0, 4), isbn = (g('identifier').find(i => /^ISBN/.test(i)) || '').replace(/\D/g, '');
      found[n] = { tome: n, title: title.replace(/\s*\/.*$/, ''), date: year > yr ? year + '-12-31' : '', isbn, src: 'bnf' };
    }
    return true;
  } catch (e) { return false; }
}
/* Détection des sorties : interroge Google Books sur le nom de la série et déduit les numéros de tomes */
async function checkReleases(s) {
  const key = norm(s.name); const found = {}; let gbFail = false;
  for (const q of [`intitle:"${s.name}"`, `${s.name} tome`]) {
    for (const start of [0, 40]) {
      try {
        const r = await fetch(`https://www.googleapis.com/books/v1/volumes?maxResults=40&startIndex=${start}&orderBy=newest&q=${encodeURIComponent(q)}${gbKey() ? '&key=' + encodeURIComponent(gbKey()) : ''}`);
        const j = await r.json();
        for (const it of j.items || []) {
          const v = it.volumeInfo; const t = v.title || '';
          if (!norm(t).includes(key)) continue;
          const n = guessTome(t.replace(new RegExp(s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')) ?? guessTome(t);
          if (!n || n > 400) continue;
          const isbn = (v.industryIdentifiers || []).find(i => i.type === 'ISBN_13')?.identifier || '';
          const date = (v.publishedDate || '').length === 4 ? v.publishedDate + '-12-31' : (v.publishedDate || '');
          if (!found[n] || (date && date < found[n].date)) found[n] = { tome: n, title: t, date: date.slice(0, 10), isbn };
        }
      } catch (e) { gbFail = true; break; }
    }
    if (gbFail) break;
  }
  const bnfOk = await bnfReleases(s, found);
  if (gbFail && !bnfOk) return false;
  (s.found || []).filter(f => f.manual).forEach(f => { found[f.tome] = f; });
  s.found = Object.values(found); s.checkedAt = new Date().toISOString(); save(); return true;
}

/* ---------- Type de livre : manga, BD, comics, roman ---------- */
/* ---------- Dates : affichées en jour/mois/année (la base garde AAAA-MM-JJ) ---------- */
const frDate = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); if (m) return m[3] + '/' + m[2] + '/' + m[1]; const n = /^(\d{4})-(\d{2})$/.exec(String(d || '')); return n ? n[2] + '/' + n[1] : (d || ''); };
const isoDate = d => { d = String(d || '').trim(); let m = /^(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})$/.exec(d); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); m = /^(\d{1,2})[\/.\- ](\d{4})$/.exec(d); return m ? m[2] + '-' + m[1].padStart(2, '0') : d; };
(() => {
  const RX = /(?<![\d-])(\d{4})-(\d{2})-(\d{2})(?![\d-])/g, SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);
  const fix = root => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; const l = []; while ((n = w.nextNode())) l.push(n);
    for (const t of l) { const p = t.parentNode; if (!p || SKIP.has(p.nodeName) || !/\d{4}-\d{2}-\d{2}/.test(t.nodeValue)) continue; const v = t.nodeValue.replace(RX, '$3/$2/$1'); if (v !== t.nodeValue) t.nodeValue = v; } };
  let pend = false; const q = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; fix(document.body); }); };
  const go = () => { fix(document.body); new MutationObserver(q).observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
const KINDS = { manga: 'Manga', bd: 'BD', comics: 'Comics', rg: 'Roman graphique', roman: 'Roman', autre: 'Autre' };
const PUB_MANGA = /\b(kana|ki oon|pika|kurokawa|kaze|ototo|doki doki|tonkam|akata|meian|mangetsu|nobi nobi|vega|taifu|crunchyroll|noeve|isan|glenat manga|soleil manga|panini manga|delcourt tonkam|shonen|shojo|seinen)\b/;
const PUB_BD = /\b(dargaud|dupuis|lombard|casterman|delcourt|soleil|bamboo|vents d ouest|fluide glacial|futuropolis|dupuis|drakoo|rue de sevres|sarbacane)\b/;
const PUB_COMICS = /\b(urban comics|panini comics|marvel|dc comics|image comics|dark horse|delcourt comics|hi comics|vestron)\b/;
function guessKind(b, fallback) {
  const t = ' ' + norm((b.tags || '') + ' ' + ((b.extra || {}).fmt || '')) + ' ', p = norm(b.publisher), sr = seriesById(b.seriesId);
  if (/ (manga|mangas|shonen|shojo|seinen|josei|webtoon|manhwa|manhua|light novel) /.test(t)) return /light novel/.test(t) ? 'roman' : 'manga';
  if (/ (comics|comic|marvel|dc comics|superheros?) /.test(t)) return 'comics';
  if (/ (bd|bande dessinee|bandes dessinees|franco belge|album|humour bd|graphic novel) /.test(t)) return 'bd';
  if (/ (roman|romans|novel|fiction|polar|thriller|fantasy|science fiction|policier|litterature|nouvelles?|essai|biographie|historique) /.test(t)) return 'roman';
  if (sr?.aniStatus) return 'manga';
  if (PUB_MANGA.test(p)) return 'manga';
  if (PUB_COMICS.test(p)) return 'comics';
  if (PUB_BD.test(p)) return 'bd';
  const cb = / (cbz|cbr|cb7) /.test(t);
  if (/ (epub|mobi|azw3?|pdf|txt|docx?|fb2|lit) /.test(t) && !cb) return 'roman';
  if (cb && fallback) return 'bd'; // cbz/cbr sans signe de manga ni éditeur connu : BD par défaut (modifiable)
  return '';
}
function detectKinds() {
  let n = 0, n2 = 0;
  const fb = state.series.every(x => x.aniAt2 || !hasBooks(x.id));
  for (const b of state.books) if (!b.kind && !b.calibreId) { const k = guessKind(b, fb); if (k) { b.kind = k; n++; } }
  const bySeries = {};
  for (const b of state.books) if (b.seriesId && b.kind) { const o = bySeries[b.seriesId] ||= {}; o[b.kind] = (o[b.kind] || 0) + 1; }
  for (const b of state.books) if (!b.kind && !b.calibreId && b.seriesId && bySeries[b.seriesId]) { b.kind = Object.entries(bySeries[b.seriesId]).sort((a, c) => c[1] - a[1])[0][0]; n2++; }
  save(); return [n, n2, fb];
}

/* ---------- Vues ---------- */
/* Résumés : toujours en français. Texte non français → traduit (MyMemory, par morceaux) ; si la traduction échoue, le résumé n'est pas enregistré. */
const _MF = new Set('le la les des une un est dans qui que sur pour avec par au aux du en et ne pas ce se sa son ses leur elle il ils sont mais ou où plus cette ces été être a à d l'.split(' '));
const _ME = new Set('the and of to in is was with his her their who from that this they for as on by an are be at it its he she but not which has have had into he'.split(' '));
function estFrancais(t) { const w = String(t).toLowerCase().match(/[a-zà-ÿ']+/g) || []; let f = 0, e = 0; for (const x of w) { const y = x.replace(/^[ld]'/, ''); if (_MF.has(x) || _MF.has(y)) f++; if (_ME.has(x)) e++; } return e <= f || w.length < 6; }
async function enFrancais(t) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t || estFrancais(t)) return t;
  const morceaux = t.match(/[^.!?]+[.!?]*\s*/g) || [t], out = []; let cur = '';
  for (const p of morceaux) { if ((cur + p).length > 450 && cur) { out.push(cur); cur = p; } else cur += p; }
  if (cur) out.push(cur);
  const tr = [];
  for (const c of out) {
    try {
      const j = await fetch('https://api.mymemory.translated.net/get?langpair=en|fr&q=' + encodeURIComponent(c.slice(0, 480))).then(r => r.json());
      const v = j && j.responseData && j.responseData.translatedText; if (!v || /MYMEMORY WARNING|QUERY LENGTH/i.test(v)) return '';
      tr.push(v);
    } catch (e) { return ''; }
  }
  const res = tr.join(' ').replace(/\s+/g, ' ').trim(); return estFrancais(res) ? res : '';
}
let tab = 'home', filter = 'all', query = '', limit = 120, statYear = new Date().getFullYear();
/* Fiche complète : couverture, auteur, pages, résumé, date de parution et genre renseignés (l'ISBN ne compte pas) */
/* Manga / BD / comics d'une série : le résumé est celui de la SÉRIE (ml_series.summary), les tomes n'en ont pas */
const serieBook = b => !!(b.seriesId && b.kind !== 'roman' && seriesById(b.seriesId));
const resumeOf = b => (b.summary || '').trim();   /* chaque tome a son propre résumé */
function fichManque(b) {
  const m = []; if (!(b.cover || '').trim() || (b.extra && b.extra.coverKo === b.cover)) m.push('couverture'); if (autInc(b.authors)) m.push('auteur'); if (!b.pages) m.push('nombre de pages'); if (!resumeOf(b)) m.push('résumé'); if (!b.pubdate) m.push('date de parution'); if (!b.kind) m.push('genre');
  if (b.status !== 'wish' && !(b.extra && b.extra.fnac)) m.push(b.extra && b.extra.file_biscotte_echec ? 'cherché, pas trouvé à la Fnac' : 'recherche Fnac');   /* une fiche n'est complète qu'une fois complétée par Biscotte avec la Fnac ; si Biscotte a déjà cherché sans trouver, le manque le dit */
  return m;
}
/* Boutons « Bedetheque » et « BDfugue » sous le résumé des fiches BD / manga / comics : ouvrent la recherche du livre dans un nouvel onglet (ces sites bloquent la lecture automatique) */
const liensRecherche = () => '';   /* la recherche part d'Amazon (bouton en haut de la fiche) */
const completeMark = b => fichManque(b).length ? '' : '<span class="sm ok" title="Fiche complète" aria-label="Fiche complète">✓</span>';
/* Pastille ✦ : une recherche automatique (Claude) a déjà examiné la fiche, même si rien n'a été ajouté */
const rechercheDate = b => { const e = b.extra || {}; return ['cman', 'cbd', 'crom', 'cgen'].map(k => e[k]).filter(Boolean).sort().pop() || ''; };
const claudeMark = () => '';
const MISS = [['couverture', 'couverture'], ['auteur', 'auteur'], ['pages', 'nombre de pages'], ['resume', 'résumé'], ['date', 'date de parution'], ['genre', 'genre']];
function completeLegend(list) {
  const n = list.filter(b => !fichManque(b).length).length;
  const inc = list.length - n;
  const nt = state.books.filter(b => b.seriesId && b.tome && mangaTitle(b) !== (b.title || '')).length;
  const allB = state.books.filter(b => b.status !== 'wish');
  const nFnac = allB.filter(b => b.extra && b.extra.fnac).length;
  const nEchec = allB.filter(b => b.extra && b.extra.file_biscotte_echec).length;
  const nReste = allB.length - nFnac - nEchec;
  return `<div class="synleg"><span class="sm ok">✓</span> Fiche complète <b>${n}</b> sur ${list.length} <button class="ghost ${flt.incomplete ? 'on' : ''}" data-x="incomplete" style="margin-left:8px;padding:2px 10px">${flt.incomplete ? '⚠ Incomplètes seulement · tout afficher' : `⚠ Voir les ${inc} incomplète${inc > 1 ? 's' : ''}`}</button>
    <div style="margin-top:6px">🍪 <b>${nFnac}</b> complétées par Biscotte (Fnac) · 🔍 <b>${nEchec}</b> cherchées, pas trouvées · ⏳ <b>${nReste}</b> fiche${nReste > 1 ? 's' : ''} restante${nReste > 1 ? 's' : ''} à chercher</div>
    ${nt ? `<div style="margin-top:6px"><button class="primary" id="ren-titres" style="padding:4px 12px">✎ ${nt} titre${nt > 1 ? 's' : ''} à renommer en « Série T01 » · voir et corriger</button></div>` : ''}
    ${inc ? `<div class="filters" style="margin-top:6px"><span class="mut">Il manque :</span> ${MISS.map(([k, l]) => { const c = list.filter(b => fichManque(b).includes(l)).length; return c ? `<button class="ghost ${flt['m_' + k] ? 'on' : ''}" data-x="m_${k}" style="padding:2px 10px">${l} · ${c}</button>` : ''; }).join('')}</div>` : ''}</div>`;
}

/* Rattrapage : une lecture faite dans le lecteur avant que le nombre de pages soit connu n'avait pas mis à jour « page » ni les séances.
   On déduit la page depuis la position enregistrée (extra.rd.p) et on crée la séance manquante. Idempotent. */
function rattraperPages() {
  let ch = false; const avec = new Set((state.sessions || []).map(x => x.bookId));
  for (const b of state.books) {
    const p = b.extra && b.extra.rd && b.extra.rd.p;
    if (!(p > 0) || !(b.pages > 0)) continue;
    const pg = Math.min(b.pages, Math.round(p * b.pages));
    if (pg > (b.page || 0)) {
      if (!avec.has(b.id)) { state.sessions.push({ id: uid(), bookId: b.id, date: b.extra.rd.d || new Date().toISOString().slice(0, 10), pages: pg - (b.page || 0) }); avec.add(b.id); }
      b.page = pg; ch = true;
    }
  }
  if (ch) save();
}

function render() {
  if (tab !== 'library') recent100 = false;
  try { rattraperPages(); } catch (e) {}
  try { if (propagerSerie()) save(); } catch (e) {}
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  ({ classify: vClassify, home: vHome, library: vLibrary, tracking: vTracking, series: vSeries, releases: vReleases, settings: vSettings, stats: vStats, check: vCheck, biblio: vBiblio, dups: vDups, shop: vShop, almost: vAlmost, pick: vPick, wrap: vWrap, health: vHealth, plus: vPlus, wall: vWall, pile: vPile, stale: vStale, fiches: vFiches, prix: vPrix, have: vHave, reco: vReco, export: vExport, affiche: vAffiche, auteurs: vAuteurs, isbn: vIsbn, compare: vCompare, sauv: vSauv, homecfg: vHomeCfg, badges: vBadges, ambiance: vAmbiance, hasard: vHasard, etiq: vEtiq, types: vTypes, achats: vAchats, suite: vSuite, editions: vEditions, histo: vHistorique, semaine: vSemaine, auto: vAuto, controle: vControle, decouvrir: vDecouvrir, manquants: vManquants })[tab]();
  if (tab === 'home' && typeof homeExtras === 'function') homeExtras();
  if (tab === 'settings' && typeof settingsExtras === 'function') settingsExtras();
  if (typeof selBar === 'function') selBar();
}
const coverOf = b => b.cover || seriesById(b.seriesId)?.cover || '';
/* Couverture d'une série : celle du premier tome possédé (sinon la couverture de la série) */
function serieCover(s) {
  const bs = (seriesBooks().get(s.id) || []).filter(b => b.cover).sort((x, y) => (x.tome || 9999) - (y.tome || 9999));
  return bs[0]?.cover || s.cover || '';
}
function cover(b) { const c = coverOf(b); return `<div class="cv" style="${c ? `background-image:url('${esc(c)}')` : ''}">${c ? '' : esc(b.title)}</div>`; }

let sortBy = 'serie', kindF = 'all';
let layout = 'series'; try { layout = localStorage.getItem('ml_layout') || 'series'; } catch (e) {}
const GROUPS = { serie: 'Série', auteur: 'Auteur', editeur: 'Éditeur', type: 'Type', annee: 'Année de parution', statut: 'Statut' };
let groupBy = 'serie'; try { groupBy = localStorage.getItem('ml_group') || 'serie'; } catch (e) {}
let flt = { nofr: false, m_couverture: false, m_auteur: false, m_pages: false, m_resume: false, m_date: false, m_genre: false, incomplete: false, removed: false, hidden: false, fav: false, nocover: false, nosummary: false, noseries: false, dup: false, oneshot: false, ia: false, nia: false }, filterOpen = false;
let authorF = '', pubF = '', tagF = '', NAVLIST = [], recent100 = false;
const topValues = (get, n) => { const c = new Map(); for (const b of state.books) for (const v of get(b)) if (v) c.set(v, (c.get(v) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]).sort((a, b) => a.localeCompare(b, 'fr')); };
const SOUSGENRES = ['Aventure', 'Aventure jeunesse', 'Biographie', 'Fantastique', 'Fantastique jeunesse', 'Fantasy', 'Historique', 'Horreur', 'Humour', 'Indépendante', 'Josei', 'Polar', 'Romance', 'Science-Fiction', 'Seinen', 'Shojo', 'Shonen', 'Slice of life', 'Sport', 'Super-héros', 'Thriller', 'Western'];
const FLT = { incomplete: '⚠ Fiches incomplètes', removed: 'Retirés de Calibre', hidden: 'Masqués',  fav: '♥ Favoris', oneshot: '📕 One-shots', nocover: 'Sans couverture', nosummary: 'Sans résumé', nofr: 'Résumé pas en français', noseries: 'Sans série', dup: 'Doublons', ia: '✦ Déjà recherchés', nia: 'Jamais recherchés', cal: '📚 Synchronisés avec Calibre', pend: '⏳ À envoyer à Calibre', nocal: '✎ Pas dans Calibre', fnok: '🍪 Fiches complétées par Biscotte (Fnac)', fnko: '⏳ Fiches à compléter (Fnac)', file: '🔍 En file pour Biscotte', fnechec: '🔍 Cherchées, pas trouvées (Fnac)' };
const setLayout = l => { layout = l; try { localStorage.setItem('ml_layout', l); } catch (e) {} };
try { const th = localStorage.getItem('ml_theme') || 'dark'; if (th !== 'auto') document.documentElement.dataset.theme = th; } catch (e) { document.documentElement.dataset.theme = 'dark'; }
const SORTS = { serie: 'Série / tome', titre: 'Titre', auteur: 'Auteur', ajout: 'Ajout récent', lecture: 'Lu récemment' };
const SK = new WeakMap();
/* ISBN : retrouvé avec ou sans tirets/espaces, en ISBN-13 comme en ISBN-10, en entier ou par ses derniers chiffres */
const isbnKeys = v => { const r = String(v || '').replace(/[^0-9Xx]/g, ''); if (!r) return ''; let i13 = r.length === 10 ? isbn10to13(r) : r; const i10 = /^978\d{10}$/.test(i13) ? isbn10of(i13) : (r.length === 10 ? r : ''); return [r, i13, i10].filter(Boolean).map(x => x.toLowerCase()).filter((x, i, a) => a.indexOf(x) === i).join(' '); };
const skey = b => { let s = SK.get(b); if (s === undefined) { s = norm(b.title + ' ' + b.authors + ' ' + (b.tags || '') + ' ' + isbnKeys(b.isbn) + ' ' + (b.publisher || '') + ' ' + resumeOf(b) + ' ' + (KINDS[b.kind] || '') + ' ' + ((b.extra && b.extra.subgenre) || '') + ' ' + (seriesById(b.seriesId)?.name || '')); SK.set(b, s); } return s; };
/* Mots-clés : chaque mot doit se retrouver (titre, résumé, étiquettes, série…), avec des mots voisins (zombie → mort-vivant, infecté…) */
const SYN_GROUPS = [['zombie', 'zombi', 'mort vivant', 'morts vivants', 'mort-vivant', 'morts-vivants', 'infecte', 'undead', 'walking dead'], ['vampire', 'dracula', 'nosferatu', 'suceur de sang'], ['fantome', 'spectre', 'revenant', 'hante', 'ghost'], ['sorcier', 'sorciere', 'magicien', 'magie', 'witch'], ['demon', 'diable', 'infernal'], ['monstre', 'creature', 'kaiju', 'bete'], ['robot', 'cyborg', 'android', 'androide', 'mecha'], ['detective', 'enquete', 'polar', 'meurtre', 'crime', 'thriller', 'tueur'], ['espace', 'spatial', 'galaxie', 'astronaute', 'planete', 'science-fiction', 'science fiction'], ['guerre', 'bataille', 'soldat', 'militaire', 'armee'], ['ecole', 'lycee', 'college', 'etudiant'], ['cuisine', 'cuisinier', 'gastronomie', 'restaurant'], ['apocalypse', 'post-apocalyptique', 'survivant', 'fin du monde', 'catastrophe'], ['loup-garou', 'loup garou', 'lycanthrope', 'werewolf'], ['pirate', 'corsaire', 'flibustier'], ['samourai', 'ninja', 'sabre', 'shogun'], ['amour', 'romance', 'romantique', 'sentimental'], ['horreur', 'epouvante', 'terreur', 'gore'], ['dragon', 'wyvern'], ['western', 'cow-boy', 'cowboy', 'far west'], ['super-heros', 'super heros', 'superheros', 'superhero', 'justicier'], ['sport', 'football', 'basket', 'tennis', 'boxe', 'volley']];
const SYN = new Map(); SYN_GROUPS.forEach(g => g.forEach(w => { const n = norm(w); SYN.set(n, [...new Set(g.map(norm))]); }));
const stemW = w => w.length > 4 ? w.replace(/(s|x)$/, '') : w;
/* Recherche par numéro Calibre : « 1234 », « cal 1234 », « calibre 1234 », « n° 1234 » ou « #1234 » */
const calMatch = (b, q) => { const m = b.calibreId && q && /^(?:calibre|cal|numero|num|no|n|#)?[\s°]*#?(\d{1,7})$/.test(q) && q.match(/(\d{1,7})$/)[1]; return !!m && String(b.calibreId) === m; };
const kwMatch = (k, q) => { if (!q) return true; if (/^[0-9x ]+$/.test(q) && q.replace(/\s/g, '').length >= 6 && /\d{6}/.test(q.replace(/\s/g, ''))) { const d = q.replace(/\s/g, ''); return k.split(' ').some(t => t.includes(d)); } if (k.includes(q)) return true; return q.split(' ').filter(Boolean).every(w => { const s = stemW(w); return k.includes(w) || k.includes(s) || (SYN.get(w) || SYN.get(s) || []).some(x => k.includes(x)); }); };

/* ---------- Surlignage des mots cherchés (titre, série, résumé) ---------- */
const _nch = c => c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function hlTerms() {
  const out = new Set();
  for (const w of norm(query).split(' ').filter(x => x.length >= 2)) { out.add(w); const st = stemW(w); if (st !== w && st.length >= 2) out.add(st); for (const x of (SYN.get(w) || SYN.get(st) || [])) if (x.length >= 3) out.add(x); }
  return [...out].sort((a, b) => b.length - a.length);
}
/* Plages [début, fin[ du texte original qui correspondent aux mots cherchés (sans tenir compte des accents ni des majuscules) */
function hlRanges(text, terms) {
  let ns = '', map = [];
  for (let i = 0; i < text.length; i++) { const n = _nch(text[i]); for (let k = 0; k < n.length; k++) { ns += n[k]; map.push(i); } }
  const r = [];
  for (const t of terms) { const tn = t.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); if (!tn) continue; let p = 0; while ((p = ns.indexOf(tn, p)) >= 0) { r.push([map[p], map[p + tn.length - 1] + 1]); p += tn.length; } }
  r.sort((a, b) => a[0] - b[0]);
  const m = []; for (const x of r) { if (m.length && x[0] <= m[m.length - 1][1]) m[m.length - 1][1] = Math.max(m[m.length - 1][1], x[1]); else m.push([x[0], x[1]]); }
  return m;
}
function hlHtml(text, ranges, from = 0, to = text.length) {
  let out = '', pos = from;
  for (const [a, b] of ranges) { if (b <= from || a >= to) continue; const x = Math.max(a, from), y = Math.min(b, to); out += esc(text.slice(pos, x)) + '<mark>' + esc(text.slice(x, y)) + '</mark>'; pos = y; }
  return out + esc(text.slice(pos, to));
}
let _hlT = null, _hlQ = null;
const hlGet = () => { if (_hlQ !== query) { _hlQ = query; _hlT = norm(query).length >= 2 ? hlTerms() : []; } return _hlT; };
/* texte avec les mots cherchés surlignés (identique à esc() quand il n'y a pas de recherche) */
const hl = text => { text = String(text || ''); const t = hlGet(); return t.length ? hlHtml(text, hlRanges(text, t)) : esc(text); };
/* extrait du résumé autour du premier mot trouvé, seulement si le titre ne contient pas déjà le mot */
function hlSnip(b) {
  const t = hlGet(); if (!t.length) return '';
  const sr = seriesById(b.seriesId), head = (b.title || '') + ' ' + (sr ? sr.name : '');
  if (hlRanges(head, t).length) return '';
  const sum = resumeOf(b); if (!sum) return '';
  const r = hlRanges(sum, t); if (!r.length) return '';
  const a = Math.max(0, r[0][0] - 60), z = Math.min(sum.length, r[0][0] + 110);
  return `<div class="snip">${a > 0 ? '… ' : ''}${hlHtml(sum, r, a, z)}${z < sum.length ? ' …' : ''}</div>`;
}
const nActive = () => (filter !== 'all') + (kindF !== 'all') + Object.values(flt).filter(Boolean).length + !!authorF + !!pubF + !!tagF;
function vLibrary() {
  const dups = dupKeys(), yr = state.goal.year, q = norm(query);
  const sm = new Map(state.series.map(s => [s.id, s.name])), nsm = new Map();
  const sname = id => sm.get(id) || '';
  const nsn = id => { if (!id) return ''; let v = nsm.get(id); if (v === undefined) { v = norm(sname(id)); nsm.set(id, v); } return v; };
  const readY = state.books.filter(b => b.status === 'read' && (b.endDate || '').startsWith(String(yr))).length;
  const cmp = {
    serie: (a, b) => (sname(a.seriesId) || a.title).localeCompare(sname(b.seriesId) || b.title, 'fr') || (a.tome || 0) - (b.tome || 0),
    titre: (a, b) => a.title.localeCompare(b.title, 'fr'),
    auteur: (a, b) => authorsText(a).localeCompare(authorsText(b), 'fr') || a.title.localeCompare(b.title, 'fr'),
    ajout: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''),
    lecture: (a, b) => (b.endDate || '').localeCompare(a.endDate || ''),
    note: (a, b) => (b.rating || 0) - (a.rating || 0)
  }[layout === 'series' ? 'serie' : sortBy];
  let list = state.books.filter(b => (filter === 'all' || b.status === filter) && (kindF === 'all' || (kindF === 'none' ? !b.kind : b.kind === kindF)) && (!authorF || norm(b.authors).includes(norm(authorF)) || norm(authorsText(b)).includes(norm(authorF))) && (!pubF || norm(b.publisher).includes(norm(pubF))) && (!tagF || norm(b.tags).includes(norm(tagF))) && (flt.hidden ? isHidden(b) : !isHidden(b)) && (!flt.oneshot || isOne(b)) && (!flt.ia || claudeMark(b).includes('class="sm ia"')) && (!flt.nia || !claudeMark(b)) && (!flt.cal || (b.calibreId && !(window.SYNCPEND && window.SYNCPEND.has(b.id)))) && (!flt.pend || (window.SYNCPEND && window.SYNCPEND.has(b.id))) && (!flt.nocal || !b.calibreId) && (!flt.fnok || (b.extra && b.extra.fnac)) && (!flt.fnko || !(b.extra && b.extra.fnac)) && (!flt.file || (b.extra && b.extra.file_biscotte)) && (!flt.fnechec || (b.extra && b.extra.file_biscotte_echec)) && (!flt.removed || (b.extra && b.extra.removed)) && (!flt.incomplete || fichManque(b).length) && (!flt.nofr || (b.summary && !estFrancais(b.summary))) && MISS.every(([k, l]) => !flt['m_' + k] || fichManque(b).includes(l)) && (!flt.fav || b.fav) && (!flt.nocover || !coverOf(b)) && (!flt.nosummary || !b.summary) && (!flt.noseries || !b.seriesId) && (!flt.dup || dups.has(b.id)) && (!q || kwMatch(skey(b) + ' ' + nsn(b.seriesId), q) || calMatch(b, q))).sort(cmp);
  if (recent100) list = list.filter(b => b.status !== 'wish').sort((x, y) => (y.addedAt || '').localeCompare(x.addedAt || '')).slice(0, 100);
  NAVLIST = list.map(x => x.id);   // ordre de la liste affichée, pour passer de fiche en fiche avec les flèches
  const pct = Math.min(100, Math.round(readY / (state.goal.target || 1) * 100));
  const shown = list.slice(0, limit);
  const groups = [], gidx = new Map();
  if (layout === 'series') for (const b of list) {
    let key, name;
    if (groupBy === 'auteur') name = authorsDisp(b)[0] || 'Sans auteur';
    else if (groupBy === 'editeur') name = b.publisher || 'Sans éditeur';
    else if (groupBy === 'type') name = KINDS[b.kind] || 'Sans type';
    else if (groupBy === 'annee') name = (b.pubdate || '').slice(0, 4) || 'Sans date';
    else if (groupBy === 'statut') name = STATUS[b.status] || 'Autre';
    else name = sname(b.seriesId) || b.title;
    key = groupBy === 'serie' ? (b.seriesId || 'b' + b.id) : name; let g = gidx.get(key);
    if (!g) { const c = norm(name).charAt(0).toUpperCase(); g = { name, letter: /[A-Z]/.test(c) ? c : '#', books: [] }; gidx.set(key, g); groups.push(g); }
    g.books.push(b);
  }
  if (groupBy !== 'serie') groups.sort((a, b) => (/^Sans /.test(a.name) - /^Sans /.test(b.name)) || (groupBy === 'annee' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name, 'fr')));
  let shownGroups = [], cnt = 0;
  for (const g of groups) { if (cnt >= limit) break; shownGroups.push(g); cnt += g.books.length; }
  const tile = b => `<div class="t2" data-id="${b.id}"><div class="cv2" data-open style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}">${coverOf(b) ? '' : esc(b.title)}</div>${b.tome ? `<span class="tn">T${b.tome}</span>` : isOne(b) ? '<span class="tn os">One-shot</span>' : ''}${dups.has(b.id) ? '<span class="tn dp">doublon</span>' : ''}<button class="stb ${b.status}" data-act="read" title="Marquer lu / non lu">${b.status === 'read' ? 'Lu' : '−'}</button><div class="tr"><button class="fv ${b.fav ? 'on' : ''}" data-act="fav" title="Favori">♥</button></div></div>`;
  const seriesBody = `<div id="sb">${shownGroups.map(g => `<section class="grp" data-grp="${g.letter}"><h3>${hl(g.name)}</h3>${groupBy === 'serie' ? hlSnip(g.books[0]) : ''}<div class="gb">${g.books.map(tile).join('')}</div></section>`).join('')}</div>
    <div id="az">${[...new Set(groups.map(g => g.letter))].map(l => `<a href="#" data-az="${l}">${l}</a>`).join('')}</div>`;
  const shownCount = layout === 'series' ? cnt : limit;
  const body = layout === 'series' ? seriesBody : layout === 'table'
    ? `<table class="tbl"><thead><tr><th></th><th>Titre</th><th>Auteur</th><th>Série</th><th>T.</th><th>Statut</th></tr></thead><tbody>${shown.map(b => `<tr data-id="${b.id}"><td>${coverOf(b) ? `<img class="mini" src="${esc(coverOf(b))}" alt="" loading="lazy">` : ''}</td><td>${hl(b.title)}${hlSnip(b)}${b.pubdate ? ` <span class="mut">(${esc(b.pubdate.slice(0, 4))})</span>` : ''}${b.kind ? ` <span class="chip">${KINDS[b.kind] || ''}</span>` : ''}${dups.has(b.id) ? ' <span class="chip miss">doublon</span>' : ''}</td><td>${esc(authorsText(b))}</td><td>${hl(sname(b.seriesId))}</td><td>${b.tome || ''}</td><td>${STATUS[b.status] || ''}</td></tr>`).join('')}</tbody></table>`
    : `<div class="grid">${shown.map(b => `<div class="book" data-id="${b.id}">${b.tome ? `<span class="badge ${b.status === 'read' ? 'read' : ''}">T${b.tome}</span>` : ''}${dups.has(b.id) ? '<span class="badge dup">doublon</span>' : ''}${b.extra && b.extra.fnac ? '<span class="badge bdf mn" title="Complétée par Biscotte avec la Fnac">🍪 Fnac</span>' : b.extra && b.extra.file_biscotte ? '<span class="badge bdf" title="En file pour Biscotte">🔍 en file</span>' : b.extra && b.extra.file_biscotte_echec ? '<span class="badge bdf" title="Cherché par Biscotte, pas trouvé à la Fnac">🔍 pas trouvé</span>' : b.extra && (b.extra.manganews || b.extra.manganews_essai || b.extra.planetebd || b.extra.planetebd_essai || b.extra.leslibraires || b.extra.leslibraires_essai || b.extra.amazon || b.extra.bdfugue) ? '<span class="badge bdf mnx" title="Fiche à compléter avec la Fnac">à compléter</span>' : ''}${cover(b)}${barreLue(b)}<div class="t">${hl(b.title)}${b.seriesId ? `<div class="mut">${hl(sname(b.seriesId))}</div>` : ''}${hlSnip(b)}</div></div>`).join('')}</div>`;
  view.innerHTML = `
    ${recent100 ? '<div class="alert">🕘 Les 100 derniers ajouts · <a href="#" id="rc-off"><b>Tout afficher →</b></a></div>' : ''}
    <div class="card"><b>Objectif ${yr}</b> : ${readY} / ${state.goal.target} livres lus<div class="bar"><i style="width:${pct}%"></i></div></div>
    ${(typeof calibreDupGroups === 'function' && calibreDupGroups().length) ? `<div class="alert">⚠ ${calibreDupGroups().length} doublon(s) probable(s) dans Calibre. <a href="#" id="gotodup"><b>Voir lesquels supprimer dans Calibre →</b></a></div>` : ''}
    <div class="row"><button class="ghost ${filterOpen ? 'on' : ''}" id="fbtn" style="flex:0;white-space:nowrap">⚲ Filtrer${nActive() ? ' (' + nActive() + ')' : ''}</button>
      <span style="position:relative;flex:3;display:flex;min-width:0"><input id="q" placeholder="Rechercher une série, un titre, un auteur…" value="${esc(query)}" style="flex:1;width:100%;padding-right:40px">${query ? '<button type="button" id="qx" title="Effacer la recherche" aria-label="Effacer la recherche" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);width:30px;height:30px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--mut,#94a3b8);font-size:18px;cursor:pointer">✕</button>' : ''}</span>
      ${layout === 'series' ? `<select id="gb" style="flex:1" title="Regrouper par">${Object.entries(GROUPS).map(([k, l]) => `<option value="${k}" ${groupBy === k ? 'selected' : ''}>Par ${l.toLowerCase()}</option>`).join('')}</select>` : `<select id="so" style="flex:1">${Object.entries(SORTS).map(([k, l]) => `<option value="${k}" ${sortBy === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
      <button class="ghost ${selMode ? 'on' : ''}" id="selb" style="flex:0" title="Sélection multiple">☑</button><button class="ghost ${layout === 'series' ? 'on' : ''}" data-l="series" style="flex:0" title="Par groupes">▤</button><button class="ghost ${layout === 'grid' ? 'on' : ''}" data-l="grid" style="flex:0" title="Grille">▦</button><button class="ghost ${layout === 'table' ? 'on' : ''}" data-l="table" style="flex:0" title="Tableau">☰</button></div>
    ${filterOpen ? `<div class="card" id="fp"><div class="mut">Statut</div><div class="filters">${[['all', 'Tous'], ['toread', 'À lire'], ['reading', 'En cours'], ['read', 'Lus'], ['wish', 'Souhaits']].map(([k, l]) => `<button class="ghost ${filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <div class="mut">Type</div><div class="filters">${[['all', 'Tous types'], ...Object.entries(KINDS), ['none', 'Sans type']].map(([k, l]) => `<button class="ghost ${kindF === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="row"><div><label>Auteur</label><input id="f-au" list="dl-au" value="${esc(authorF)}" placeholder="Nom de l’auteur"><datalist id="dl-au">${topValues(b => authorsDisp(b), 2500).map(v => `<option value="${esc(v)}">`).join('')}</datalist></div>
        <div><label>Éditeur</label><input id="f-pu" list="dl-pu" value="${esc(pubF)}" placeholder="Nom de l’éditeur"><datalist id="dl-pu">${topValues(b => [b.publisher], 800).map(v => `<option value="${esc(v)}">`).join('')}</datalist></div></div>
      <div class="row"><div><label>Mot-clé</label><input id="f-tg" list="dl-tg" value="${esc(tagF)}" placeholder="Un mot-clé (étiquette)"><datalist id="dl-tg">${topValues(b => String(b.tags || '').split(/[,;]/).map(x => x.trim()), 1500).map(v => `<option value="${esc(v)}">`).join('')}</datalist></div></div>
      <div class="mut" style="margin-top:8px">Autres</div><div class="filters">${Object.entries(FLT).map(([k, l]) => `<button class="ghost ${flt[k] ? 'on' : ''}" data-x="${k}">${l}</button>`).join('')}</div>
      <button class="ghost" id="lotfile" title="Met les 20 prochaines fiches à compléter en file pour Biscotte">🔍 Lot de 20 pour Biscotte</button> <button class="ghost" id="fclr">Tout réinitialiser</button></div>` : ''}
    ${completeLegend(list)}
    <div class="cnt"><b>${list.length}</b> livre${list.length > 1 ? 's' : ''}${authorF ? ` · <a href="#" id="fbib">📚 Bibliographie de ${esc(authorF)}</a>` : ''}</div><div id="fenp" class="mut" style="text-align:center"></div>
    ${list.length ? body : '<p class="mut">Aucun livre. Appuie sur « Ajouter » ou importe un fichier dans Réglages.</p>'}
    ${list.length > shownCount ? `<button class="ghost" id="more" style="margin:12px 0;width:100%">Afficher plus (${list.length - shownCount})</button>` : ''}`;
  selList = list; $('#selb').onclick = () => { selMode = !selMode; if (!selMode) sel.clear(); vLibrary(); selBar(); };
  if ($('#gotodup')) $('#gotodup').onclick = e => { e.preventDefault(); tab = 'dups'; render(); };
  if ($('#fbib')) $('#fbib').onclick = e => { e.preventDefault(); openBiblio(authorF); };
  const mo = $('#more'); if (mo) mo.onclick = () => { const y = window.scrollY; limit += 120; vLibrary(); window.scrollTo(0, y); };
  const qx = $('#qx'); if (qx) qx.onclick = () => { query = ''; limit = 120; vLibrary(); $('#q').focus(); };   /* ✕ : efface la recherche */
  let qT; $('#q').oninput = e => { const v = e.target.value, p = e.target.selectionStart; clearTimeout(qT); qT = setTimeout(() => { query = v; limit = 120; vLibrary(); const i = $('#q'); i.focus(); i.setSelectionRange(p, p); }, 200); };
  if ($('#fenr')) $('#fenr').onclick = async e => { e.preventDefault(); if (list.length > 150 && !confirm(`Compléter ${list.length} livres peut prendre longtemps. Continuer ?`)) return; await enrichBooks(list, $('#fenp')); };
  $('#fbtn').onclick = () => { filterOpen = !filterOpen; vLibrary(); };
  if ($('#lotfile')) $('#lotfile').onclick = () => { const lot = state.books.filter(b => b.status !== 'wish' && !(b.extra && (b.extra.fnac || b.extra.file_biscotte))).slice(0, 20); lot.forEach(b => { b.extra = Object.assign({}, b.extra, { file_biscotte: { le: new Date().toISOString().slice(0, 10) } }); }); save(); toast(lot.length + ' fiche(s) en file pour Biscotte : dis-lui « traite la file »'); vLibrary(); };
  if ($('#gb')) $('#gb').onchange = e => { groupBy = e.target.value; try { localStorage.setItem('ml_group', groupBy); } catch (_) {} limit = 120; vLibrary(); };
  if ($('#ren-titres')) $('#ren-titres').onclick = () => { tab = 'controle'; render(); window.scrollTo(0, 0); };
  view.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { flt[b.dataset.x] = !flt[b.dataset.x]; limit = 120; vLibrary(); });
  const af = $('#f-au'), pf = $('#f-pu'), tf = $('#f-tg');
  if (tf) { tf.oninput = () => { tagF = tf.value; limit = 120; clearTimeout(tf.t); tf.t = setTimeout(() => { vLibrary(); const n = $('#f-tg'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 350); }; }
  if (af) { af.oninput = () => { authorF = af.value; limit = 120; clearTimeout(af.t); af.t = setTimeout(() => { vLibrary(); const n = $('#f-au'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 350); }; }
  if (pf) { pf.oninput = () => { pubF = pf.value; limit = 120; clearTimeout(pf.t); pf.t = setTimeout(() => { vLibrary(); const n = $('#f-pu'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 350); }; }
  if ($('#fclr')) $('#fclr').onclick = () => { authorF = ''; pubF = ''; tagF = ''; filter = 'all'; kindF = 'all'; Object.keys(flt).forEach(k => flt[k] = false); limit = 120; vLibrary(); };
  if ($('#rc-off')) $('#rc-off').onclick = e => { e.preventDefault(); recent100 = false; limit = 120; vLibrary(); };
  if ($('#so')) $('#so').onchange = e => { sortBy = e.target.value; vLibrary(); };
  view.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { setLayout(b.dataset.l); limit = 120; vLibrary(); });
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; limit = 120; vLibrary(); });
  view.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kindF = b.dataset.k; limit = 120; vLibrary(); });
  if (layout === 'series') {
    const sb = $('#sb');
    if (sb) sb.onclick = e => {
      const t = e.target, tl = t.closest('.t2'); if (!tl) return;
      const b = state.books.find(x => x.id === tl.dataset.id); if (!b) return;
      if (selMode) return toggleSel(b);
      const star = t.closest('[data-star]'), act = t.closest('[data-act]');
      if (star) {
        const n = +star.dataset.star; b.rating = (b.rating === n) ? null : n; save();
        tl.querySelectorAll('[data-star]').forEach(i => i.classList.toggle('f', (b.rating || 0) >= +i.dataset.star));
      } else if (act && act.dataset.act === 'fav') {
        b.fav = b.fav ? 0 : 1; save(); act.classList.toggle('on', !!b.fav);
      } else if (act && act.dataset.act === 'read') {
        if (b.status === 'read') b.status = 'toread'; else { b.status = 'read'; if (!b.endDate) b.endDate = new Date().toISOString().slice(0, 10); }
        save(); act.className = 'stb ' + b.status; act.textContent = b.status === 'read' ? 'Lu' : '−';
      } else editBook(b);
    };
    document.querySelectorAll('#az [data-az]').forEach(a => a.onclick = e => {
      e.preventDefault(); const L = a.dataset.az; let c = 0, need = 0;
      for (const g of groups) { c += g.books.length; if (g.letter === L) { need = c; break; } }
      if (need > limit) { limit = need; vLibrary(); }
      const el = document.querySelector(`.grp[data-grp="${L}"]`); if (el) el.scrollIntoView({ block: 'start' });
    });
  } else view.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { const bk = state.books.find(x => x.id === b.dataset.id); selMode ? toggleSel(bk) : editBook(bk); });
  if (selMode && layout === 'series') view.querySelectorAll('.grp h3').forEach((h, i) => { h.style.cursor = 'pointer'; h.title = 'Sélectionner / désélectionner tout le groupe'; h.innerHTML = '☑ ' + h.innerHTML; h.onclick = () => { const bs = shownGroups[i].books, all = bs.every(b => sel.has(b.id)); bs.forEach(b => all ? sel.delete(b.id) : sel.add(b.id)); paintSel(); selBar(); }; });
  paintSel();
}

function provenance(b) {
  const s = Object.assign({}, (b.extra && b.extra.src) || {});
  if (b.cover && !s.cover) s.cover = /\/storage\/v1\/object\/public\/couvertures\//.test(b.cover) ? 'Calibre' : /openlibrary/.test(b.cover) ? 'Open Library' : /google|gstatic/.test(b.cover) ? 'Google Books' : '';
  const L = { cover: 'Couverture', summary: 'Résumé', pages: 'Pages', publisher: 'Éditeur', pubdate: 'Année' };
  const t = Object.keys(L).filter(k => b[k] && s[k]).map(k => `${L[k]} : <b>${esc(s[k])}</b>`);
  return t.length ? `<div class="mut" style="font-size:12px;padding:6px 0">Provenance — ${t.join(' · ')}</div>` : '';
}
function addedPerDay() {
  const m = {};
  for (const b of state.books) { const d = ((b.extra && b.extra.added) || (b.addedAt || '')).slice(0, 10); if (d.length === 10) m[d] = (m[d] || 0) + 1; }
  const days = Object.keys(m).sort().reverse().slice(0, 14); if (!days.length) return '<p class="mut">Aucune date d’ajout pour l’instant (lance la synchro Calibre).</p>';
  const mx = Math.max(...days.map(d => m[d])), fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  return days.map(d => `<div class="card" style="display:flex;align-items:center;gap:10px"><span style="width:92px">${fr(d)}</span><div style="flex:1;background:var(--line,#2a3350);border-radius:6px;height:10px"><div style="width:${Math.max(3, m[d] / mx * 100)}%;height:10px;border-radius:6px;background:var(--accent,#e85d9a)"></div></div><b>${m[d]}</b></div>`).join('') + `<p class="mut">${days.reduce((n, d) => n + m[d], 0)} livre(s) sur ces ${days.length} jour(s) · ${state.books.length} au total</p>`;
}
function vHome() {
  const yr = state.goal.year, owned = state.books.filter(b => b.status !== 'wish');
  const readY = owned.filter(b => b.status === 'read' && (b.endDate || '').startsWith(String(yr))).length;
  const cur = state.books.filter(b => b.status === 'reading').slice(0, 3);
  const rows = state.series.filter(s => hasBooks(s.id) || s.total).map(s => ({ s, up: upcoming(s), miss: missingTomes(s) }));
  const totalMiss = rows.reduce((a, r) => a + r.miss.length, 0);
  const soonAll = rows.flatMap(r => r.up.filter(f => f.future).map(f => ({ ...f, name: r.s.name, sid: r.s.id }))).sort((a, b) => a.date.localeCompare(b.date));
  const soon = soonAll.slice(0, 5);
  const released = rows.reduce((a, r) => a + r.up.filter(f => !f.future).length, 0);
  const worst = rows.filter(r => r.miss.length).sort((a, b) => b.miss.length - a.miss.length).slice(0, 6);
  const last = state.books.filter(b => b.status !== 'wish').slice().sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || '')).slice(0, 14);
  const nClass = needClassify().length;
  const oldBk = state.books.length && (!state.lastBackup || Date.now() - state.lastBackup > 7 * 864e5);
  const pct = b => b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0;
  const objectif = Math.min(100, Math.round(readY / (state.goal.target || 1) * 100));
  const MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const jourMois = f => f.date.length === 10 ? `<b>${+f.date.slice(8, 10)}</b><span>${MC[+f.date.slice(5, 7) - 1]}</span>` : f.date.length === 7 ? `<b>${MC[+f.date.slice(5, 7) - 1]}</b><span>${f.date.slice(0, 4)}</span>` : `<b>${f.date.slice(0, 4)}</b><span>&nbsp;</span>`;
  const syncAgo = (() => { if (!window.SYNCAT) return ''; const m = (Date.now() - new Date(window.SYNCAT).getTime()) / 60000; if (!isFinite(m)) return ''; const t = m < 2 ? 'à l’instant' : m < 90 ? `il y a ${Math.round(m)} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} jours`; return `<a class="hnote" data-go="check">🔄 Calibre synchronisé ${t} · ${new Date(window.SYNCAT).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</a>`; })();
  const mnRappel = (() => { if (!window.SYNCAT && !window.MNAT) return ''; const j = window.MNAT ? Math.floor((Date.now() - new Date(window.MNAT).getTime()) / 86400000) : 999; if (j < 8) return ''; return `<span class="hnote">📅 Planning Manga-News à relever${window.MNAT ? ` · dernier relevé il y a ${j} jours` : ' · jamais relevé'}</span>`; })();
  const notices = [syncAgo, mnRappel, oldBk ? `<a class="hnote" data-go="settings">💾 ${state.lastBackup ? 'Sauvegarde de plus de 7 jours' : 'Aucune sauvegarde'} · Exporter</a>` : '', nClass ? `<a class="hnote" data-go="classify">📚 ${nClass} livre(s) à classer</a>` : ''].filter(Boolean).join('');
  view.innerHTML = `<div class="home">
    ${notices ? `<div class="hnotes">${notices}</div>` : ''}
    <section class="hhero">${cur.length ? cur.map(b => `<div class="hread" data-id="${b.id}">${cover(b)}<div class="hinfo"><span class="hlab">En cours de lecture</span><div class="htitle">${esc(b.title)}</div><div class="mut">${esc(authorsText(b) || '')}</div><div class="bar"><i style="width:${pct(b)}%"></i></div><div class="mut">${b.pages ? (b.page || 0) + ' / ' + b.pages + ' p. · ' + pct(b) + ' %' : (b.page || 0) + ' p.'}</div></div></div>`).join('') : `<div class="hread empty" data-go="library"><div class="hinfo"><span class="hlab">En cours de lecture</span><div class="htitle">Rien en ce moment</div><div class="mut">Choisis ton prochain livre dans la bibliothèque.</div></div></div>`}</section>
    <section class="hstats">
      <div data-go="library"><b>${owned.length.toLocaleString('fr-FR')}</b><span>livres</span></div>
      <div data-go="tracking"><b>${readY}<small>/${state.goal.target}</small></b><span>lus en ${yr}</span><i style="width:${objectif}%"></i></div>
      <div data-go="series"><b>${totalMiss.toLocaleString('fr-FR')}</b><span>manquants</span></div>
      <div data-go="releases"><b>${soonAll.length}</b><span>à paraître${released ? ' · ' + released + ' à acheter' : ''}</span></div>
    </section>
    <section><div class="hhead"><h2>Derniers ajouts</h2><a data-go="library" data-recent="1">Tout voir ›</a></div><div class="hscroll">${last.map(b => `<div class="book" data-id="${b.id}">${cover(b)}<div class="t">${esc(b.title)}</div></div>`).join('') || '<p class="mut">Rien pour l’instant.</p>'}</div></section>
    <section><div class="hhead"><h2>Prochaines sorties</h2><a data-go="releases">Calendrier ›</a></div>${soon.map(f => `<div class="hsortie" data-go="releases"><div class="hdate">${jourMois(f)}</div><div class="hs-t"><b>${esc(f.name)}</b><span class="mut">Tome ${f.tome}</span></div></div>`).join('') || '<p class="mut">Aucune sortie datée pour le moment : elles arrivent avec la recherche hebdomadaire ou « Vérifier » dans Sorties.</p>'}</section>
    <details class="hmore"><summary>Séries à compléter <span class="mut">${worst.length ? '· ' + totalMiss + ' tomes manquants' : ''}</span></summary>${worst.map(r => `<div class="hser" data-go="series"><b>${esc(r.s.name)}</b> <span class="mut">${r.miss.length} manquant(s)</span><div class="chips">${r.miss.slice(0, 14).map(n => `<span class="chip miss">T${n}</span>`).join('')}${r.miss.length > 14 ? '<span class="chip">…</span>' : ''}</div></div>`).join('') || '<p class="mut">Aucun tome manquant 🎉</p>'}</details>
    <details class="hmore"><summary>Ajouts par jour</summary>${addedPerDay()}</details>
  </div>`;
  view.querySelectorAll('[data-go]').forEach(e => e.onclick = ev => { ev.stopPropagation(); tab = e.dataset.go; if (e.dataset.recent) { recent100 = true; setLayout('grid'); sortBy = 'ajout'; filter = 'all'; kindF = 'all'; query = ''; authorF = ''; pubF = ''; tagF = ''; Object.keys(flt).forEach(k => flt[k] = false); limit = 120; } render(); window.scrollTo(0, 0); });
  bindNews(vHome);
  view.querySelectorAll('[data-id]').forEach(e => e.onclick = () => editBook(state.books.find(x => x.id === e.dataset.id)));
}


let serF = 'all', serT = 'all';
function vSeries() {
  const all = state.series.filter(s => hasBooks(s.id) || s.total).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const nbSt = k => all.filter(s => (s.pubStatus || '') === k).length;
  const nbT = k => all.filter(s => (serieType(s) || 'none') === k).length;
  const rows = all.filter(s => (serF === 'all' || (s.pubStatus || '') === (serF === 'none' ? '' : serF)) && (serT === 'all' || (serieType(s) || 'none') === serT));
  const badTot = all.filter(x => x.total && x.total < Math.max(0, ...ownedTomes(x.id)));
  view.innerHTML = `${badTot.length ? `<div class="alert" id="badtot" style="cursor:pointer">⚠ ${badTot.length} série(s) ont un total de tomes inférieur à ce que tu possèdes (ex. ${esc(badTot[0].name)} : ${badTot[0].total}) → <b>Effacer ces totaux</b></div>` : ''}<div class="filters">${[['all', 'Tous types', all.length], ...Object.entries(KINDS).map(([k, l]) => [k, l, nbT(k)]), ['none', 'Sans type', nbT('none')]].filter(([k, , n]) => k === 'all' || n || serT === k).map(([k, l, n]) => `<button class="ghost ${serT === k ? 'on' : ''}" data-st="${k}">${l} (${n})</button>`).join('')}</div><div class="filters">${[['all', 'Toutes', all.length], ['ongoing', 'En cours', nbSt('ongoing')], ['finished', 'Terminées', nbSt('finished')], ['dropped', 'Abandonnées', nbSt('dropped')], ['none', 'Sans statut', nbSt('')]].map(([k, l, n]) => `<button class="ghost ${serF === k ? 'on' : ''}" data-sf="${k}">${l} (${n})</button>`).join('')}<button class="ghost" id="sfill" title="Statut, tomes parus et à paraître, pour toutes les séries suivies">⟳ Compléter les séries automatiquement</button><button class="ghost" id="sana" title="Analyse uniquement les séries sans statut et propose : en cours, terminée ou abandonnée">🔍 Analyser les séries sans statut (${all.filter(s => hasBooks(s.id) && !s.pubStatus).length})</button></div><div class="mut" id="sprog" style="margin:6px 0"></div><div class="row"><h2 style="flex:3">Séries (${rows.length})</h2><button class="ghost" id="shp" style="flex:0;white-space:nowrap">🛒 Courses</button><button class="ghost" id="cls" style="flex:0;white-space:nowrap">À classer</button></div>` + (rows.map(s => {
    const own = ownedTomes(s.id), miss = missingTomes(s), max = Math.max(s.total || 0, ...own, ...upcoming(s).map(f => f.tome), 0);
    const sc = serieCover(s);
    return `<div class="card" data-s="${s.id}" style="display:flex;gap:12px;align-items:flex-start">${sc ? `<img src="${esc(sc)}" alt="" loading="lazy" style="width:56px;height:80px;object-fit:cover;border-radius:6px;flex:0 0 auto;background:var(--bd)">` : ''}<div style="flex:1;min-width:0"><b>${esc(s.name)}</b> ${serieType(s) ? `<span class="chip">${KINDS[serieType(s)] || ''}</span> ` : ''}${s.pubStatus ? `<span class="chip ${s.pubStatus === 'ongoing' ? 'soon' : ''}">${PUB[s.pubStatus]}</span> ` : ''}<span class="mut">${own.length}${max ? ' / ' + max : ''} tomes${s.total ? '' : ' (total inconnu)'}</span>${progressLine(s)}${s.summary ? `<div class="mut" style="margin:4px 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(s.summary)}</div>` : ''}${suivie(s) ? (({ parus, futurs }) => parus || futurs.length ? `<div class="mut">${parus ? 'Parus : ' + parus : ''}${futurs.length ? ' · À paraître : ' + futurs.slice(0, 3).map(f => 'T' + f.tome + ' (' + dateAff(f) + ')').join(', ') + (futurs.length > 3 ? '…' : '') : ''}</div>` : '')(statsSerie(s)) : ''}
      <div class="bar"><i style="width:${max ? own.length / max * 100 : 0}%"></i></div>
      ${(miss.length || sortiesAjoutees(s).length) ? `<div class="chips">${miss.map(n => `<span class="chip miss">T${n}</span>`).join('')}${sortiesAjoutees(s).map(f => `<span class="chip ${f.future ? 'soon' : 'miss'}" title="${esc(f.title || '')}">T${f.tome} · ${f.date ? (f.future ? 'sort le ' : 'paru ') + dateAff(f) : 'date ?'}</span>`).join('')}</div><button class="ghost" data-wish="${s.id}" style="margin-top:6px">♡ Tout en wishlist (${tomesAAcheter(s).length})</button>` : s.pubStatus === 'dropped' ? '<div class="mut">Série abandonnée : ignorée dans les manquants et les sorties</div>' : '<div class="mut">Série complète ✔</div>'}</div></div>`;
  }).join('') || '<p class="mut">Les séries apparaissent quand tu renseignes une série sur un livre.</p>');
  if ($('#badtot')) $('#badtot').onclick = () => { if (!confirm(`Effacer le total de ${badTot.length} série(s) (il sera remis à « inconnu ») ?`)) return; badTot.forEach(x => x.total = null); save(); toast(badTot.length + ' total(aux) effacé(s)'); vSeries(); };
  view.querySelectorAll('[data-sf]').forEach(b => b.onclick = () => { serF = b.dataset.sf; vSeries(); });
  view.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { serT = b.dataset.st; vSeries(); });
  $('#sfill').onclick = async () => {
    const list = rows.filter(s => hasBooks(s.id) && suivie(s)), el = $('#sprog');
    if (!list.length) { el.textContent = 'Aucune série à compléter.'; return; }
    enrichStop = false; el.innerHTML = '<button class="ghost" id="sstop">Arrêter</button> <span id="sp"></span>';
    $('#sstop').onclick = () => { enrichStop = true; };
    let i = 0;
    for (; i < list.length && !enrichStop; i++) {
      const p = $('#sp'); if (p) p.textContent = ` ${i + 1}/${list.length} : ${list[i].name}`;
      await autoCompleteSeries(list[i]);
      if (i % 10 === 9) save();
      await sleep(2300);
    }
    save(); toast(`${i} série(s) complétée(s)${enrichStop ? ' (interrompu)' : ''}`); vSeries();
  };
  $('#sana').onclick = () => analyseSeries(all, $('#sprog'));
  view.querySelectorAll('[data-s]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s)));
  $('#cls').onclick = () => { tab = 'classify'; render(); };
  $('#shp').onclick = () => { tab = 'shop'; render(); };
  view.querySelectorAll('[data-wish]').forEach(b => b.onclick = ev => { ev.stopPropagation(); wishMissing(seriesById(b.dataset.wish)); });
}

/* ---------- Analyse série : propose « en cours / terminée / abandonnée » d'après AniList et les parutions connues ---------- */
function verdictSerie(s, m) {
  const now = new Date().toISOString().slice(0, 10), { parus, futurs } = statsSerie(s), tot = s.total || (m && m.status === 'FINISHED' ? m.volumes : 0) || 0;
  const dates = (s.found || []).filter(f => f.date && f.date <= now && !/-12-31$/.test(f.date)).map(f => f.date).sort(), last = dates[dates.length - 1] || '';
  const mois = last ? Math.floor((Date.parse(now) - Date.parse(last)) / 2629800000) : null;
  if (futurs.length) return ['ongoing', `prochain tome le ${futurs[0].date}`];
  if (m && m.status === 'CANCELLED') return ['dropped', 'série annulée (AniList)'];
  if (tot && parus >= tot && (!m || m.status === 'FINISHED' || !['RELEASING', 'NOT_YET_RELEASED'].includes(m.status))) return ['finished', `${parus}/${tot} tomes parus`];
  if (m && ['RELEASING', 'NOT_YET_RELEASED'].includes(m.status)) return ['ongoing', 'toujours publiée (AniList)'];
  if (m && m.status === 'HIATUS') return ['ongoing', 'en pause (AniList)'];
  if (m && m.status === 'FINISHED') return ['ongoing', tot ? `finie au Japon, ${parus}/${tot} tomes parus en France` : 'finie au Japon, suite à paraître en France'];
  if (mois !== null && mois >= 24) return ['dropped', `aucun tome depuis ${mois} mois (dernier : ${last})`];
  if (mois !== null) return ['ongoing', `dernier tome il y a ${mois} mois (${last})`];
  return ['', 'pas assez d’informations'];
}
async function analyseSeries(rows, el) {
  const list = rows.filter(s => hasBooks(s.id) && !s.pubStatus);   // seulement les séries sans statut
  if (!list.length) { el.textContent = 'Toutes les séries ont déjà un statut.'; return; }
  enrichStop = false; el.innerHTML = '<button class="ghost" id="astop">Arrêter</button> <span id="ap"></span>';
  $('#astop').onclick = () => { enrichStop = true; };
  const res = []; let i = 0;
  for (; i < list.length && !enrichStop; i++) {
    const s = list[i], p = $('#ap'); if (p) p.textContent = ` ${i + 1}/${list.length} : ${s.name}`;
    const type = serieType(s); let m = null, net = false;
    if (!type || type === 'manga') { try { m = await anilistSeries(s.name); net = true; } catch (e) { if (e.message === 'limite') await sleep(30000); } }
    if (!s.checkedAt || Date.now() - Date.parse(s.checkedAt) > 30 * 864e5) { try { await checkReleases(s); net = true; } catch (e) {} }
    const [st, why] = verdictSerie(s, m); res.push({ s, st, why });
    if (net) await sleep(2300);
  }
  save();
  const diff = res.filter(r => r.st && r.st !== (r.s.pubStatus || ''));
  el.innerHTML = `<div class="card"><b>Analyse terminée : ${res.length} série(s)${enrichStop ? ' (interrompue)' : ''}</b>
    <div class="mut">${['ongoing', 'finished', 'dropped'].map(k => `${PUB[k]} : ${res.filter(r => r.st === k).length}`).join(' · ')} · Indéterminées : ${res.filter(r => !r.st).length}</div>
    ${diff.length ? `<p class="mut">Changements proposés (décoche ceux que tu refuses) :</p>` + diff.map((r, n) => `<label style="display:block;margin:4px 0"><input type="checkbox" data-ar="${n}" checked> <b>${esc(r.s.name)}</b> : ${r.s.pubStatus ? PUB[r.s.pubStatus] : 'sans statut'} → <b>${PUB[r.st]}</b> <span class="mut">(${esc(r.why)})</span></label>`).join('') + '<button class="primary" id="aok" style="margin-top:8px">Appliquer la sélection</button>' : '<p class="mut">Aucun changement à proposer.</p>'}</div>`;
  if ($('#aok')) $('#aok').onclick = () => {
    let n = 0; el.querySelectorAll('[data-ar]').forEach(c => { if (c.checked) { diff[+c.dataset.ar].s.pubStatus = diff[+c.dataset.ar].st; n++; } });
    save(); toast(`${n} statut(s) appliqué(s)`); vSeries();
  };
}

/* ---------- Calendrier des sorties ---------- */
let calMois = new Date().toISOString().slice(0, 7), releasesMode = 'cal';
function sortiesPlanning() { // toutes les sorties datées des séries suivies (tomes déjà possédés exclus)
  const out = [];
  for (const s of state.series) {
    if (s.pubStatus === 'dropped') continue;
    for (const f of upcoming(s)) if (f.date) out.push({ ...f, serie: s.name, sid: s.id });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.serie.localeCompare(b.serie, 'fr'));
}
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/* ---------- Nouveautés du jour (toutes les sorties du marché, cherchées chaque jour) ---------- */
let newsJour = '';
const KN = { manga: 'Mangas', bd: 'BD', comics: 'Comics', roman: 'Romans', autre: 'Autres' };
function newsDays() { return Object.keys(window.NEWS || {}).sort(); }
function newsBook(n) { // livre déjà dans la bibliothèque / wishlist pour cette nouveauté (ISBN, sinon série + tome)
  const sr = n.s ? state.series.find(x => norm(x.name) === norm(n.s)) : null;
  return state.books.find(b => !isHidden(b) && ((n.i && b.isbn && b.isbn.replace(/\D/g, '') === n.i) || (sr && n.t && b.seriesId === sr.id && b.tome === n.t) || (!n.s && !n.t && norm(b.title) === norm(n.n)))) || null;
}
function newsWish(n) { // ♡ ajoute à la wishlist, ♥ la retire (seulement un souhait)
  const ex = newsBook(n);
  if (ex) {
    if (ex.status !== 'wish') return toast('Déjà dans ta bibliothèque ✔');
    state.books = state.books.filter(b => b.id !== ex.id); save(); return toast('Retiré de ta wishlist');
  }
  undoBegin([]);
  const sr = n.s ? getOrCreateSeries(n.s) : null, own = sr ? (seriesBooks().get(sr.id) || []).filter(b => b.status !== 'wish') : [];
  const top = f => { const c = new Map(); own.forEach(b => b[f] && c.set(b[f], (c.get(b[f]) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
  state.books.push({ id: uid(), title: n.s && n.t ? `${n.s} T${n.t}` : n.n, authors: top('authors'), seriesId: sr ? sr.id : null, tome: n.t || null, isbn: n.i || '', kind: KINDS[n.k] ? n.k : (top('kind') || ''), publisher: n.e || top('publisher'), pubdate: n.d || '', status: 'wish', addedAt: new Date().toISOString(), extra: { src: { wish: 'nouveautés du jour' } } });
  undoEnd('Ajouté à la wishlist'); save(); toast('Ajouté à ta wishlist ♡');
}
function newsDuJour(jour) { // éléments du jour, ceux de tes séries en premier
  const mine = new Set(state.series.map(x => norm(x.name)));
  return ((window.NEWS || {})[jour] || []).map((n, ix) => ({ ...n, d: jour, id: jour + '|' + ix, mine: !!n.s && mine.has(norm(n.s)) })).sort((a, b) => b.mine - a.mine || (a.s || a.n).localeCompare(b.s || b.n, 'fr'));
}
const nwBtn = n => { const b = newsBook(n); return `<button type="button" class="nw ${b ? (b.status === 'wish' ? 'on' : 'own') : ''}" data-nw="${esc(n.id)}" title="${b ? (b.status === 'wish' ? 'Dans ta wishlist : retirer' : 'Déjà dans ta bibliothèque') : 'Ajouter à ma wishlist'}">${b ? (b.status === 'wish' ? '♥' : '✔') : '♡'}</button>`; };
function newsHTML() {
  const days = newsDays(), auj = new Date().toISOString().slice(0, 10);
  if (!newsJour) newsJour = days.includes(auj) ? auj : (days[days.length - 1] || auj);
  const i = days.indexOf(newsJour), items = newsDuJour(newsJour), nMine = items.filter(n => n.mine).length;
  const jolie = d => { const t = new Date(d + 'T12:00:00Z'); return ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][t.getUTCDay()] + ' ' + +d.slice(8, 10) + ' ' + MOIS_FR[+d.slice(5, 7) - 1]; };
  const par = {}; items.forEach(n => (par[n.k] ||= []).push(n));
  return `<h3 style="margin-bottom:4px">Nouveautés du jour</h3>
    <div class="row calnav"><button class="ghost" data-nd="-1" style="flex:0" ${i <= 0 ? 'disabled' : ''}>‹</button><b style="flex:1;text-align:center">${jolie(newsJour)}${newsJour === auj ? ' · aujourd’hui' : ''}</b><button class="ghost" data-nd="1" style="flex:0" ${i < 0 || i >= days.length - 1 ? 'disabled' : ''}>›</button></div>
    ${!days.length ? '<p class="mut">Pas encore de nouveautés : la recherche quotidienne les ajoute chaque matin (PC allumé).</p>' : !items.length ? '<p class="mut">Aucune nouveauté enregistrée ce jour-là.</p>' : `<p class="mut">${items.length} sortie(s)${nMine ? ' · <b style="color:var(--pri)">★ ' + nMine + ' de tes séries</b>' : ''}</p>` +
      Object.keys(KN).filter(k => par[k]).map(k => `<details class="hmore" ${k === 'manga' || par[k].some(n => n.mine) ? 'open' : ''}><summary>${KN[k]} <span class="mut">(${par[k].length})</span></summary>${par[k].map(n => `<div class="nrow ${n.mine ? 'mine' : ''}">${nwBtn(n)}${n.mine ? '★ ' : ''}<b>${esc(n.s ? n.s + (n.t ? ' T' + n.t : '') : n.n)}</b>${n.s && n.n && norm(n.n).replace(norm(n.s), '').replace(/\b(t|tome|vol|volume|n)? ?\d+\b/g, '').trim() ? ` <span class="mut">· ${esc(n.n)}</span>` : ''}${n.e ? ` <span class="mut">· ${esc(n.e)}</span>` : ''}</div>`).join('')}</details>`).join('')}`;
}
function bindNews(rerender) {
  view.querySelectorAll('[data-nw]').forEach(b => b.onclick = ev => { ev.stopPropagation(); const [jour, ix] = b.dataset.nw.split('|'), n = newsDuJour(jour).find(x => x.id === b.dataset.nw); if (n) { newsWish(n); rerender(); } });
  view.querySelectorAll('[data-nd]').forEach(b => b.onclick = () => { const d = newsDays(), i = d.indexOf(newsJour) + +b.dataset.nd; if (d[i]) { newsJour = d[i]; rerender(); } });
}
function vCalendrier() {
  const plan = sortiesPlanning(), auj = new Date().toISOString().slice(0, 10);
  const [an, mo] = calMois.split('-').map(Number), debut = new Date(Date.UTC(an, mo - 1, 1)), nbJ = new Date(Date.UTC(an, mo, 0)).getUTCDate();
  const decal = (debut.getUTCDay() + 6) % 7; // lundi en premier
  const duMois = plan.filter(f => f.date.startsWith(calMois));
  const precis = duMois.filter(f => f.date.length === 10), approx = duMois.filter(f => f.date.length < 10);
  const parJour = {}; precis.forEach(f => (parJour[+f.date.slice(8, 10)] ||= []).push(f));
  const chip = f => `<div class="calev ${f.date < auj ? 'past' : ''}" data-sid="${f.sid}" title="${esc(f.serie + ' T' + f.tome + (f.title ? ' · ' + f.title : ''))}">${esc(f.serie)} <b>T${f.tome}</b></div>`;
  let cells = ''; for (let i = 0; i < decal; i++) cells += '<div class="calday off"></div>';
  for (let j = 1; j <= nbJ; j++) { const d = `${calMois}-${String(j).padStart(2, '0')}`; cells += `<div class="calday ${d === auj ? 'today' : ''}"><span class="caln">${j}</span>${(parJour[j] || []).map(chip).join('')}</div>`; }
  const prochains = plan.filter(f => f.date >= auj.slice(0, f.date.length === 4 ? 4 : f.date.length === 7 ? 7 : 10)).filter(f => f.date.length === 10 ? f.date >= auj : true).slice(0, 12);
  view.innerHTML = `<div class="row"><h2 style="flex:3">Calendrier des sorties</h2><button class="ghost" id="rl" style="flex:0;white-space:nowrap">☰ Liste par série</button><button class="ghost" id="ras" style="flex:0;white-space:nowrap">＋ Annoncer</button></div>
    <div class="row calnav"><button class="ghost" id="cp" style="flex:0">‹</button><b style="flex:1;text-align:center;text-transform:capitalize">${MOIS_FR[mo - 1]} ${an}</b><button class="ghost" id="cn" style="flex:0">›</button><button class="ghost" id="ct" style="flex:0;white-space:nowrap">Aujourd’hui</button></div>
    <div class="calgrid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<div class="calh">${x}</div>`).join('')}${cells}</div>
    ${approx.length ? `<h3>Ce mois-ci, date non précisée</h3><div class="chips">${approx.map(f => `<span class="chip soon" data-sid="${f.sid}" style="cursor:pointer">${esc(f.serie)} T${f.tome}</span>`).join('')}</div>` : ''}
    ${!duMois.length ? '<p class="mut">Aucune sortie connue ce mois-ci.</p>' : ''}
    ${newsHTML()}
    <h3>Prochaines sorties</h3>${prochains.map(f => `<div class="card" data-sid="${f.sid}" style="cursor:pointer"><b>${esc(f.serie)}</b> · T${f.tome} <span class="chip soon">${esc(dateAff(f))}</span></div>`).join('') || '<p class="mut">Aucune sortie datée pour le moment. La recherche hebdomadaire et « Vérifier » en ajoutent au fil des semaines.</p>'}
    <p class="mut">${plan.length} sortie(s) datée(s) au total. Les dates viennent des éditeurs et libraires et peuvent bouger.</p>`;
  const go = d => { const [y, m] = calMois.split('-').map(Number); const n = new Date(Date.UTC(y, m - 1 + d, 1)); calMois = n.toISOString().slice(0, 7); vCalendrier(); };
  $('#cp').onclick = () => go(-1); $('#cn').onclick = () => go(1);
  $('#ct').onclick = () => { calMois = new Date().toISOString().slice(0, 7); vCalendrier(); };
  $('#rl').onclick = () => { releasesMode = 'list'; vReleases(); };
  $('#ras').onclick = annoncerSortie;
  bindNews(vCalendrier);
  view.querySelectorAll('[data-sid]').forEach(e => e.onclick = () => { const sr = seriesById(e.dataset.sid); if (sr) editSeries(sr); });
}
function annoncerSortie() {
  open(`<h3>Annoncer une sortie</h3><datalist id="as-l">${state.series.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
    <label>Série</label><input id="as-s" list="as-l" autocomplete="off"><div class="row"><div><label>Tome</label><input id="as-t" type="number" min="1"></div><div><label>Date (AAAA-MM-JJ)</label><input id="as-d" type="date"></div></div>
    <label>Titre (facultatif)</label><input id="as-ti"><label>ISBN (facultatif)</label><input id="as-i">
    <div class="row" style="margin-top:12px"><button class="ghost" id="as-x">Annuler</button><button class="primary" id="as-ok">Enregistrer</button></div>`);
  $('#as-x').onclick = close;
  $('#as-ok').onclick = () => {
    const name = $('#as-s').value.trim(), t = +$('#as-t').value; if (!name || !t) return toast('Indique la série et le numéro du tome');
    const s = getOrCreateSeries(name); s.found = (s.found || []).filter(f => f.tome !== t);
    s.found.push({ tome: t, title: $('#as-ti').value.trim() || `${s.name} T${t}`, date: $('#as-d').value, isbn: $('#as-i').value.trim(), manual: true });
    save(); close(); render(); toast(`${s.name} T${t} annoncé`);
  };
}
function vReleases() {
  if (releasesMode === 'cal') return vCalendrier();
  const rows = state.series.map(s => ({ s, up: upcoming(s), miss: missingTomes(s) })).filter(r => r.up.length || r.miss.length);
  const now = new Date().toISOString().slice(0, 10);
  view.innerHTML = `<div class="row"><h2 style="flex:3">Sorties & tomes à acheter</h2><button class="ghost" id="rc" style="flex:0;white-space:nowrap">📅 Calendrier</button><button class="ghost" id="ras" style="flex:0;white-space:nowrap">＋ Annoncer</button><button class="primary" id="chk">Vérifier</button></div>
    <p class="mut">« Vérifier » interroge Google Books pour chaque série (connexion requise). Les dates viennent des éditeurs et peuvent être approximatives.</p><div id="prog"></div>` +
    (rows.map(({ s, up, miss }) => `<div class="card"><b>${esc(s.name)}</b> <span class="mut">${s.checkedAt ? 'vérifié le ' + s.checkedAt.slice(0, 10) : 'jamais vérifié'}</span>
      ${up.length ? `<div class="chips">${up.map(f => `<span class="chip ${f.future ? 'soon' : 'miss'}" title="${esc(f.title)}">T${f.tome} · ${f.date ? (f.future ? 'sort le ' : 'paru ') + dateAff(f) : 'date ?'}</span>`).join('')}</div>` : ''}
      ${miss.length && !up.length ? `<div class="chips">${miss.map(n => `<span class="chip miss">T${n}</span>`).join('')}</div>` : ''}</div>`).join('') || '<p class="mut">Rien à signaler pour l’instant.</p>');
  $('#rc').onclick = () => { releasesMode = 'cal'; vReleases(); };
  $('#ras').onclick = annoncerSortie;
  $('#chk').onclick = async () => {
    const list = state.series.filter(s => hasBooks(s.id) && suivie(s)); let ok = 0;
    for (let i = 0; i < list.length; i++) { $('#prog').textContent = `Série ${i + 1}/${list.length} : ${list[i].name}…`; if (await checkReleases(list[i])) ok++; await new Promise(r => setTimeout(r, 300)); }
    toast(ok ? 'Sorties mises à jour' : 'Hors ligne ou service indisponible'); vReleases();
  };
}

function vSettings() {
  view.innerHTML = `<h2>Objectif de lecture</h2><div class="row"><div><label>Année</label><input id="gy" type="number" value="${state.goal.year}"></div><div><label>Livres à lire</label><input id="gt" type="number" value="${state.goal.target}"></div></div>
  <h2>Apparence</h2><select id="theme"><option value="dark">Sombre (bleu nuit)</option><option value="light">Clair</option><option value="auto">Automatique (selon l’appareil)</option></select>
  <h2>Importer des fiches</h2><p class="mut">CSV, TSV, JSON ou liste d’ISBN (.txt) : export Calibre, Goodreads, tableur… Les colonnes (titre, auteur, série, tome, ISBN, statut, note, dates…) sont reconnues automatiquement. Les livres déjà présents sont ignorés.</p>
  <button class="primary" id="imp">Choisir un fichier</button><input type="file" id="fimp" accept=".csv,.tsv,.txt,.json" hidden><div id="impres" class="mut" style="margin-top:8px"></div>
  <button class="ghost" id="enr" style="margin-top:8px">Compléter couvertures et infos via ISBN</button><button class="ghost" id="enrs" style="margin-top:8px">Compléter séries : nombre de tomes et couverture (AniList)</button> <button class="ghost" id="dupt" style="margin-top:8px">Nettoyer les doublons de tomes</button> <button class="ghost" id="kinds" style="margin-top:8px">Détecter le type de chaque livre (manga, BD, comics, roman)</button><button class="ghost" id="enrt" style="margin-top:8px">Chercher les couvertures manquantes par titre</button><div id="enrp" class="mut" style="margin-top:6px"></div>
  <p class="mut">Les infos viennent de la BnF (livres français), Google Books et Open Library. Les séries de mangas terminées sont complétées via AniList (≈ 2 s par série, laisse la page ouverte).</p>
  <h2>Clé Google Books</h2><p class="mut">Colle ici ta clé API : elle sert à toutes les recherches du site (ISBN, couverture, résumé, nouveautés). Elle reste sur cet appareil.</p>
  <div class="row"><input id="gbk" placeholder="AIza…" autocomplete="off"><button class="ghost" id="gbk-t">Tester</button></div><div id="gbk-r" class="mut" style="margin-top:6px"></div>
  ${accountHTML()}
  <h2>Appareil de référence</h2><p class="mut">Seul l’appareil de référence (ton PC) modifie la base. Coche « lecture seule » sur le téléphone et la tablette : ils affichent tes livres mais ne peuvent plus rien écraser.</p>
  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ro" style="width:auto;flex:0"> Cet appareil est en lecture seule</label>
  <h2>Données</h2><p class="mut">${cloudOn && cloudUser ? 'Synchronisées avec ton compte. L’export JSON reste utile comme sauvegarde.' : 'Tout est stocké sur cet appareil. Exporte régulièrement une sauvegarde.'}</p>
  <div class="row"><button class="ghost" id="ex">Exporter (JSON)</button><button class="ghost" id="im">Importer</button></div>
  <div class="row"><button class="ghost" id="snap">Restaurer une copie automatique</button></div><p class="mut">Une copie interne est gardée chaque jour (7 derniers jours). Elle protège d’une fausse manip, mais pas d’un effacement des données du navigateur : fais aussi un export JSON de temps en temps.</p>
  <input type="file" id="fi" accept="application/json" hidden>
  <h2>Livres sans série</h2><button class="ghost" id="auto">Détecter les séries depuis les titres</button>
  <p class="mut">${state.books.length} livres · ${state.series.length} séries</p>`;
  $('#gy').onchange = e => { state.goal.year = +e.target.value; save(); };
  $('#gt').onchange = e => { state.goal.target = +e.target.value; save(); };
  bindAccount();
  try { $('#gbk').value = localStorage.getItem('ml_gbkey') || (state.goal && state.goal.gbkey) || ''; } catch (e) {}
  $('#gbk').onchange = e => { try { localStorage.setItem('ml_gbkey', e.target.value.trim()); } catch (_) {} state.goal = Object.assign({}, state.goal, { gbkey: e.target.value.trim() }); save(); gbDownUntil = 0; toast(e.target.value.trim() ? 'Clé enregistrée' : 'Clé retirée'); };
  { const ro = $('#ro'); if (ro) { ro.checked = !!(window.lectureSeule && window.lectureSeule()); ro.onchange = () => { try { localStorage.setItem('ml_readonly', ro.checked ? '1' : '0'); } catch (e) {} toast(ro.checked ? 'Cet appareil est maintenant en lecture seule' : 'Cet appareil peut de nouveau modifier la base'); if (!ro.checked) save(); }; } }
  $('#gbk-t').onclick = async () => {
    const out = $('#gbk-r'), k = $('#gbk').value.trim(); if (!k) { out.textContent = 'Colle d’abord ta clé.'; return; }
    try { localStorage.setItem('ml_gbkey', k); } catch (_) {} state.goal = Object.assign({}, state.goal, { gbkey: k }); save(); gbDownUntil = 0; out.textContent = 'Test…';
    try {
      const r = await fetch('https://www.googleapis.com/books/v1/volumes?maxResults=1&q=isbn:9782205074345&key=' + encodeURIComponent(k)), j = await r.json().catch(() => ({}));
      out.textContent = r.ok && !j.error ? '✔ Clé acceptée par Google : elle est utilisée.' : '✖ Refusée (HTTP ' + r.status + ') : ' + ((j.error && j.error.message) || 'vérifie la clé et ses restrictions (référents web : dans-ma-bulle-lime.vercel.app).');
    } catch (e) { out.textContent = 'Réseau indisponible, réessaie.'; }
  };
  $('#imp').onclick = () => $('#fimp').click();
  $('#fimp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { await importFile(f, $('#impres')); } catch (err) { $('#impres').textContent = 'Fichier illisible : ' + err.message; }
    e.target.value = '';
  };
  $('#enr').onclick = () => enrichAll($('#enrp'));
  try { $('#theme').value = localStorage.getItem('ml_theme') || 'dark'; } catch (e) {}
  $('#theme').onchange = e => { const v = e.target.value; try { localStorage.setItem('ml_theme', v); } catch (_) {} if (v !== 'auto') document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; };
  $('#dupt').onclick = vDupTomes;
  $('#kinds').onclick = () => { const [a, b, fb] = detectKinds(); const left = state.books.filter(x => !x.kind).length; $('#enrp').textContent = `${a} livre(s) typé(s) (format, éditeur, AniList), ${b} de plus d’après leur série. ${left} sans type.` + (fb ? ' Le reste se règle dans la fiche ou via le filtre « Sans type ».' : ' Les CBZ/CBR restent à trancher : lance d’abord « Compléter séries (AniList) » pour repérer les mangas, puis relance cette détection.'); };
  $('#enrt').onclick = () => coversByTitleAll($('#enrp'));
  $('#enrs').onclick = () => enrichSeries($('#enrp'));
  $('#snap').onclick = async () => {
    const all = await snapshots(); const ok = all.filter(Boolean);
    if (!ok.length) return toast('Aucune copie automatique pour le moment');
    ok.sort((a, b) => 0);
    const list = ok.map((x, i) => `${i + 1}. ${x.books.length} livres, ${x.series.length} séries`).join('\n');
    const n = parseInt(prompt('Copies disponibles :\n' + list + '\n\nNuméro à restaurer ?'), 10);
    if (!ok[n - 1] || !confirm('Remplacer les données actuelles par cette copie ?')) return;
    state = Object.assign(state, ok[n - 1]); save(); render(); toast('Copie restaurée');
  };
  $('#ex').onclick = () => { state.lastBackup = Date.now(); save(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })); a.download = `dans-ma-bulle-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  $('#im').onclick = () => $('#fi').click();
  $('#fi').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (!d.books) throw 0; if (!confirm('Remplacer toutes les données actuelles ?')) return; state = Object.assign(state, d); save(); toast('Import réussi'); render(); } catch (_) { toast('Fichier invalide'); } };
  $('#auto').onclick = () => {
    let n = 0;
    state.books.filter(b => !b.seriesId).forEach(b => { const m = /^(.*?)[\s,:–-]+(?:tome|t\.?|vol\.?|#)?\s*(\d{1,2})$/i.exec(b.title.trim()); if (m && m[1].length > 2) { const s = getOrCreateSeries(m[1]); b.seriesId = s.id; b.tome = +m[2]; n++; } });
    save(); toast(n + ' livre(s) rattaché(s) à une série');
  };
}

/* ---------- Import de fiches ---------- */
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [';', '\t', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
const COLS = {
  title: ['title', 'titre', 'nom', 'name'],
  authors: ['authors', 'author', 'auteur', 'auteurs', 'author l f'],
  series: ['series', 'serie', 'saga', 'collection'],
  tome: ['series index', 'series_index', 'tome', 'volume', 'numero', 'no', 'number'],
  isbn: ['isbn13', 'isbn 13', 'isbn', 'isbn10', 'isbn 10', 'ean'],
  cover: ['cover', 'couverture', 'image', 'cover url'],
  status: ['exclusive shelf', 'status', 'statut', 'etat', 'shelf'],
  rating: ['my rating', 'rating', 'note'],
  pages: ['pages', 'number of pages', 'nombre de pages', 'nb pages'],
  endDate: ['date read', 'date lecture', 'date de fin', 'fin', 'read date'],
  startDate: ['date started', 'debut', 'date de debut', 'started'],
  publisher: ['publisher', 'editeur'],
  pubdate: ['pubdate', 'date de publication', 'date publication', 'year published', 'original publication year', 'published'],
  tags: ['tags', 'etiquettes', 'genre', 'genres', 'categories'],
  review: ['my review', 'comments', 'avis', 'commentaire', 'review', 'resume'],
  identifiers: ['identifiers']
};
const NCOLS = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [k, v.map(norm)]));
function toDate(s) {
  s = String(s || '').trim(); let m;
  if ((m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
function toStatus(s) {
  const n = norm(s); if (!n) return null;
  if (/(currently|en cours|reading|lecture en)/.test(n)) return 'reading';
  if (/(wish|souhait|envie)/.test(n)) return 'wish';
  if (/(to read|a lire|pal)/.test(n)) return 'toread';
  if (/^(read|lu|lus|termine|fini)/.test(n)) return 'read';
  return null;
}
const bookKey = b => b.isbn || (norm(b.title) + '|' + norm(b.authors) + '|' + (b.tome || ''));
// Clé souple : « Antartica T01 », « Antartica - Tome 1 » et « Antartica » (tome 1) désignent le même livre → pas de doublon à l'import
function softKey(b) {
  let t = String(b.title || '').trim(), n = b.tome || null;
  const m = /(?:[\s,:\-–(]+(?:t(?:ome)?|vol(?:ume)?|n[°o]?|#)\.?\s*0*(\d{1,3})\)?\s*$)|(?:[\s\-–]+0*(\d{1,3})\s*$)/i.exec(t);
  if (m && norm(t.slice(0, m.index))) { n = parseInt(m[1] || m[2], 10); t = t.slice(0, m.index); }
  return norm(t) + '|' + (n || '');
}
/* Nettoyage des titres à l'import (règle permanente) : entités HTML, noms « scène », [étiquettes], tome en « T01 », points/underscores, MAJUSCULES, majuscule initiale */
const NT_PETITS = new Set(['le','la','les','l','de','du','des','d','un','une','et','en','au','aux','à','a','sur','dans','the','of','and','to','in','an','or']);
const NT_ACC = {"cle": "clé", "cles": "clés", "pere": "père", "mere": "mère", "frere": "frère", "foret": "forêt", "ete": "été", "etre": "être", "tete": "tête", "fete": "fête", "ile": "île", "iles": "îles", "reve": "rêve", "reves": "rêves", "derniere": "dernière", "dernieres": "dernières", "premiere": "première", "premieres": "premières", "lumiere": "lumière", "riviere": "rivière", "ecole": "école", "eleve": "élève", "eleves": "élèves", "etoile": "étoile", "etoiles": "étoiles", "etrange": "étrange", "etranger": "étranger", "epee": "épée", "ame": "âme", "ames": "âmes", "mystere": "mystère", "meme": "même", "apres": "après", "deja": "déjà", "voila": "voilà", "tres": "très", "zero": "zéro", "heros": "héros", "heroine": "héroïne", "legende": "légende", "legendes": "légendes", "creature": "créature", "creatures": "créatures", "epoque": "époque", "eternel": "éternel", "eternite": "éternité", "enigme": "énigme", "enquete": "enquête", "equipe": "équipe", "espece": "espèce", "evasion": "évasion", "evenement": "événement", "fantome": "fantôme", "fantomes": "fantômes", "gout": "goût", "hopital": "hôpital", "hotel": "hôtel", "interieur": "intérieur", "memoire": "mémoire", "memoires": "mémoires", "metier": "métier", "noel": "noël", "opera": "opéra", "paques": "pâques", "pecheur": "pêcheur", "peche": "péché", "republique": "république", "siecle": "siècle", "siecles": "siècles", "tempete": "tempête", "theatre": "théâtre", "tresor": "trésor", "tresors": "trésors", "verite": "vérité", "mysteres": "mystères", "genie": "génie", "deesse": "déesse", "demon": "démon", "demons": "démons", "desir": "désir", "desert": "désert", "detective": "détective", "echo": "écho", "eclipse": "éclipse", "ecrivain": "écrivain", "elu": "élu", "epoux": "époux", "etat": "état", "etudiant": "étudiant", "evangile": "évangile", "fievre": "fièvre", "fleche": "flèche", "frontiere": "frontière", "guerriere": "guerrière", "idee": "idée", "ideal": "idéal", "lecon": "leçon", "lecons": "leçons", "liberte": "liberté", "mediterranee": "méditerranée", "ocean": "océan", "pensee": "pensée", "pensees": "pensées", "piece": "pièce", "poeme": "poème", "poesie": "poésie", "proces": "procès", "quete": "quête", "reponse": "réponse", "resistance": "résistance", "reveil": "réveil", "revolution": "révolution", "sauvee": "sauvée", "sauve": "sauvé", "tenebres": "ténèbres", "traitre": "traître"};
const NT_SCENE = /(?<![A-Za-zÀ-ÿ])((?:19|20)\d{2}|FRENCH|TRUEFRENCH|VF|FR|HYBRID|COMIC|CBZ|CBR|EPUB|PDF|EBOOK|SCAN|DIGITAL|MANGA|INTERNAL)(?![A-Za-zÀ-ÿ])/gi;
function nettoyerTitre(t) {
  const ta = document.createElement('textarea'); ta.innerHTML = String(t || ''); t = ta.value.trim();
  if (!t) return t;
  t = t.replace(/^(?:Zz|ZZz|ZZ(?=[A-ZÀ-Ý][a-zà-ÿœ]))(?=[#A-ZÀ-Ý])/, '').replace(/^#/, '').trim();   // « Zz » : marqueur de tri
  if (!/ /.test(t) && /^[A-Za-zÀ-ÿ0-9'’-]+\.+$/.test(t)) t = t.replace(/\.+$/, '');   // « Abymes. »
  t = t.replace(/[\s_-]*(?:v\d+[-_]?)?\d{0,3}[a-z]?\.(?:jpe?g|png|webp|gif)$/i, '');   // nom de fichier image
  t = t.replace(/\.(cbz|cbr|epub|pdf|mobi|azw3?)$/i, '');
  t = t.replace(/\[T0*(\d{1,3})\]/g, (m, n) => / /.test(t) ? ' T' + n + ' ' : '.T' + n + '.');
  t = t.replace(/^manga\.fr\.-\./i, '');
  t = t.replace(/\s*\[\s*(?=T\d+$)/, ' ');
  const scan = /\s\[[^\]]*\]/.test(t) || /\.\[[^\]]*\]/.test(t);
  if (scan) { t = t.replace(/[\s.]*\[[^\]]*\]/g, ''); t = t.replace(/\s*\([^)]*\)/g, ''); }
  t = t.replace(/\s*\((?:VF|FR|French)\)/gi, '');
  if (!/ /.test(t) && /[A-Za-zÀ-ÿ0-9]\.[A-Za-zÀ-ÿ0-9]/.test(t)) {
    const mk = /\.(?:FRENCH|TRUEFRENCH|FR|HYBRID|COMIC|CBZ|CBR|PDF|EPUB|EBOOK|INTERNAL)\b/i.exec(t);
    if (mk) t = t.slice(0, mk.index).replace(/\.(?:19|20)\d{2}$/, '');
    t = t.replace(/\./g, ' ').replace(NT_SCENE, ' ');
  }
  t = t.replace(/_/g, ' ');
  t = t.replace(/(?<=[A-Za-zÀ-ÿ]{2})\.(?=[A-Za-zÀ-ÿ]{2})/g, ' ');
  t = t.replace(/([A-Za-zÀ-ÿ]{3,})\.(?=\s*T\d+$)/, (m, w) => ['ltd','inc','vs','jr','sr','mme','mlle','bros','cie','co'].includes(w.toLowerCase()) ? m : w);
  t = t.replace(/\s+/g, ' ').trim().replace(/\s\.(?=\s)/g, '');
  t = t.replace(/^(.*?)\s*\((Le|La|Les|Un|Une|L'|L)\)(\s+T\d+)?$/, (m, a, art, tt) => { const A = art === 'L' ? "L'" : art; return (A + (A.endsWith("'") ? '' : ' ') + a + (tt || '')).trim(); });
  t = t.replace(/(?:\s*[-–])+$/, '').trim();
  const p2 = n => String(parseInt(n, 10)).padStart(2, '0');
  if (/\S\s*[-–]?\s*\b(?:tome|volume|vol)\.?\s*\d/i.test(t)) t = t.replace(/\s*[-–]?\s*\b(?:tome|volume|vol)\.?\s*0*(\d{1,3})\b/i, (m, n) => ' T' + p2(n));
  t = t.replace(/(?<=\S)\s+-\s+0*(\d{1,3})$/, (m, n) => ' T' + p2(n));   // « Great Pacific - 01 »
  if (scan) { t = t.replace(/\s*-\s*0*(\d{1,3})\s*-?\s*$/, (m, n) => ' T' + p2(n)); t = t.replace(/(?<=\S)\s+0*(\d{1,3})$/, (m, n) => ' T' + p2(n)); }
  t = t.replace(/\bT0*(\d{1,3})\b/gi, (m, n) => 'T' + p2(n));
  t = t.replace(/\s*[-–]\s*$/, '').trim();
  const base = t.replace(/\s*T\d+$/, ''), lettres = base.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const sigle = !/ /.test(base) && (lettres.length <= 4 || !/[AEIOUYÀ-ÿaeiouy]/.test(lettres));   // GTO, BUG, RIP, PPPPPP : on ne touche pas
  if (lettres.length >= 4 && lettres === lettres.toUpperCase() && !sigle) {
    const cap = x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
    t = t.split(' ').map((m, i) => {
      if (/\d/.test(m)) return m;
      const k = m.search(/['’]/);
      if (NT_ACC[m.toLowerCase()]) m = NT_ACC[m.toLowerCase()];
      if (k > 0) { const a = m.slice(0, k), b = m.slice(k + 1); return (i ? a.toLowerCase() : cap(a)) + m[k] + (NT_PETITS.has(b.toLowerCase()) ? b.toLowerCase() : cap(b)); }
      return i && NT_PETITS.has(m.toLowerCase()) ? m.toLowerCase() : cap(m);
    }).join(' ');
    t = t.replace(/^A (?=(?:la|le|les|l'|au|aux)\b)/, 'À ').replace(/ a (?=(?:la|le|les|l'|au|aux)\b)/g, ' à ');
  }
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}
function rowToBook(h, r, maxRating) {
  const g = k => { for (const a of NCOLS[k]) { const i = h.indexOf(a); if (i >= 0 && r[i] != null && String(r[i]).trim() !== '') return String(r[i]).trim(); } return ''; };
  let title = g('title'), series = g('series'), tome = parseFloat(g('tome').replace(',', '.'));
  const m = /^(.*\S)\s*\((.+?),?\s*#(\d+(?:\.\d+)?)\)\s*$/.exec(title); // Goodreads : « Titre (Série, #3) »
  if (m) { title = m[1]; if (!series) series = m[2]; if (!tome) tome = parseFloat(m[3]); }
  title = nettoyerTitre(title); if (series) series = nettoyerTitre(series);
  let isbn = g('isbn').replace(/[^0-9Xx]/g, '');
  if (!isbn) { const mi = /isbn:([0-9Xx-]+)/i.exec(g('identifiers')); if (mi) isbn = mi[1].replace(/-/g, ''); }
  if (isbn.length !== 10 && isbn.length !== 13) isbn = '';
  let rt = parseFloat(g('rating').replace(',', '.')) || 0; if (maxRating > 5) rt /= 2;
  const endDate = toDate(g('endDate')), cover = g('cover');
  return {
    title, authors: g('authors').replace(/\s+&\s+/g, ', '), seriesName: series,
    tome: Number.isInteger(tome) && tome > 0 ? tome : null, isbn, cover: /^https?:/.test(cover) ? cover : '',
    status: toStatus(g('status')) || (endDate ? 'read' : 'toread'), rating: rt > 0 ? rt : null,
    pages: parseInt(g('pages')) || null, startDate: toDate(g('startDate')), endDate,
    publisher: g('publisher'), pubdate: g('pubdate').slice(0, 10), tags: g('tags'),
    review: g('review').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2000)
  };
}
async function importFile(file, out) {
  out.textContent = 'Lecture…';
  const text = await file.text(); let list = [], isbnOnly = false;
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (/\.json$/i.test(file.name)) {
    const d = JSON.parse(text);
    if (d && Array.isArray(d.books) && Array.isArray(d.series)) { // sauvegarde MesLivres
      list = d.books.map(b => ({ ...b, seriesName: d.series.find(s => s.id === b.seriesId)?.name || '' }));
      d.series.forEach(s => { const x = getOrCreateSeries(s.name); if (x && s.total && !x.total) x.total = s.total; });
    } else {
      const arr = Array.isArray(d) ? d : (d.books || d.items || []);
      const h = [...new Set(arr.flatMap(o => Object.keys(o)))].map(norm);
      const keys = [...new Set(arr.flatMap(o => Object.keys(o)))];
      const rows = arr.map(o => keys.map(k => Array.isArray(o[k]) ? o[k].join(', ') : o[k]));
      const mr = Math.max(0, ...rows.map(r => parseFloat(r[h.indexOf('rating')]) || 0));
      list = rows.map(r => rowToBook(h, r, mr));
    }
  } else if (lines.length && lines.every(l => /^[0-9Xx-]{10,17}$/.test(l))) {
    isbnOnly = true; list = lines.map(l => ({ isbn: l.replace(/-/g, ''), title: '', status: 'toread' }));
  } else {
    const rows = parseCSV(text); if (rows.length < 2) throw new Error('aucune ligne exploitable');
    const h = rows[0].map(norm), ri = NCOLS.rating.map(a => h.indexOf(a)).find(i => i >= 0);
    const mr = ri >= 0 ? Math.max(0, ...rows.slice(1).map(r => parseFloat(String(r[ri]).replace(',', '.')) || 0)) : 0;
    list = rows.slice(1).map(r => rowToBook(h, r, mr));
  }
  const keys = new Set(state.books.map(bookKey)), soft = new Set(state.books.map(softKey)); let added = 0, skipped = 0, noIsbn = 0; const sBefore = state.series.length;
  for (const nb of list) {
    if (!nb.title && !nb.isbn) continue;
    const k = bookKey(nb), sk = nb.title ? softKey(nb) : null; if (keys.has(k) || (sk && soft.has(sk))) { skipped++; continue; } keys.add(k); if (sk) soft.add(sk);
    const { seriesName, seriesId, id, ...rest } = nb; const s = seriesName ? getOrCreateSeries(seriesName) : null;
    state.books.push({ ...rest, id: uid(), addedAt: new Date().toISOString(), title: rest.title || 'ISBN ' + rest.isbn, seriesId: s?.id || null }); added++;
    if (!rest.isbn) noIsbn++;
  }
  save();
  out.innerHTML = `✔ ${added} fiche(s) importée(s), ${skipped} déjà présente(s) ignorée(s), ${state.series.length - sBefore} nouvelle(s) série(s).${noIsbn ? ` ${noIsbn} sans ISBN.` : ''}`;
  if (isbnOnly && added) enrichAll($('#enrp'));
}
let enrichStop = false;
async function enrichAll(el) {
  const todo = state.books.filter(b => b.isbn && !b.enrichedAt && (!b.cover || autInc(b.authors) || /^ISBN /.test(b.title) || !b.pages || !resumeOf(b) || !b.pubdate));
  if (!todo.length) { el.textContent = 'Toutes les fiches avec ISBN sont déjà complètes.'; return; }
  enrichStop = false; let n = 0;
  el.innerHTML = '<button class="ghost" id="stop">Arrêter</button> <span id="enp"></span>';
  $('#stop').onclick = () => { enrichStop = true; };
  for (let i = 0; i < todo.length && !enrichStop; i++) {
    const b = todo[i], p = $('#enp'); if (p) p.textContent = ` ${i + 1}/${todo.length}`;
    const r = await lookupISBN(b.isbn);
    if (r) {
      if (r.categories) cats += ' ' + r.categories;
      if (!b.cover && r.cover) b.cover = r.cover; if (r.authors && !autInc(r.authors)) b.authors = r.authors;
      if (!b.pages && r.pages) b.pages = +r.pages; if (!b.publisher && r.publisher) b.publisher = r.publisher; if (!b.pubdate && r.date) b.pubdate = r.date; if (r.summary) { const fr = await enFrancais(r.summary); if (fr) b.summary = fr; }
      if (r.title && (/^ISBN /.test(b.title) || b.kind === 'roman')) b.title = r.title; n++;
    }
    b.enrichedAt = Date.now();
    if (i % 20 === 19) save();
    await new Promise(res => setTimeout(res, 250));
  }
  save(); el.textContent = `${n} fiche(s) complétée(s)${enrichStop ? ' (interrompu)' : ''}.`;
}

/* ---------- Séries de mangas : nombre de tomes via AniList ---------- */
async function anilistSeries(name) {
  const q = 'query($s:String){Page(perPage:6){media(search:$s,type:MANGA){title{romaji english native} synonyms volumes status coverImage{large}}}}';
  const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, variables: { s: name } }) });
  if (r.status === 429) throw new Error('limite');
  const j = await r.json(), n = norm(name);
  return (j.data?.Page?.media || []).find(m => [m.title.romaji, m.title.english, m.title.native, ...(m.synonyms || [])].some(t => t && norm(t) === n)) || null;
}
async function enrichSeries(el) {
  const todo = state.series.filter(s => !s.aniAt2);
  if (!todo.length) { el.textContent = 'Toutes les séries ont déjà été vérifiées.'; return; }
  enrichStop = false; let n = 0;
  el.innerHTML = '<button class="ghost" id="stop">Arrêter</button> <span id="enp"></span>';
  $('#stop').onclick = () => { enrichStop = true; };
  for (let i = 0; i < todo.length && !enrichStop; i++) {
    const s = todo[i], p = $('#enp'); if (p) p.textContent = ` ${i + 1}/${todo.length}`;
    try {
      const m = await anilistSeries(s.name);
      s.aniAt2 = Date.now();
      if (m) { s.aniStatus = m.status; if (!s.cover && m.coverImage?.large) { s.cover = m.coverImage.large; n++; } if (!s.total && m.status === 'FINISHED' && totalOk(s, m.volumes)) s.total = m.volumes; }
    } catch (e) { await sleep(30000); i--; continue; }
    if (i % 20 === 19) save();
    await sleep(2300);
  }
  save(); el.textContent = `${n} série(s) complétée(s) (tomes ou couverture)${enrichStop ? ' (interrompu)' : ''}.`;
}

/* ---------- Couverture par titre (livres sans ISBN) ---------- */
let lastLimited = false;
/* Secours sans quota : recherche Open Library par titre/auteur */
async function olCoverByTitle(b, base) {
  try {
    const u = 'https://openlibrary.org/search.json?limit=10&fields=title,cover_i,author_name&title=' + encodeURIComponent(base + (b.tome ? ' ' + b.tome : '')) + (b.authors ? '&author=' + encodeURIComponent(b.authors.split(/[,&]/)[0].trim()) : '');
    const j = await (await fetch(u)).json(), nb = norm(base);
    for (const d of j.docs || []) {
      if (!d.cover_i || !norm(d.title || '').includes(nb)) continue;
      if (b.tome && !new RegExp('(^| )(t|tome|vol|volume|no|n)?0*' + b.tome + '( |$)').test(norm(d.title))) continue;
      return `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`;
    }
  } catch (e) {}
  return null;
}
async function coverByTitle(b) {
  const sr = seriesById(b.seriesId), base = sr ? sr.name : b.title.replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim();
  const q = `intitle:"${base}"` + (b.tome ? ` ${b.tome}` : '') + (b.authors ? ` inauthor:"${b.authors.split(/[,&]/)[0].trim()}"` : '');
  const nb = norm(base); let j;
  try { j = await gbFetch('https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&langRestrict=fr&q=' + encodeURIComponent(q)); }
  catch (e) { if (e.message === 'limite') { lastLimited = true; return await olCoverByTitle(b, base); } throw e; }
  for (const it of j.items || []) {
    const v = it.volumeInfo, t = norm(v.title + ' ' + (v.subtitle || ''));
    if (!v.imageLinks?.thumbnail || !t.includes(nb)) continue;
    if (b.tome && !new RegExp('(^| )(t|tome|vol|volume|no|n)?0*' + b.tome + '( |$)').test(t)) continue;
    return v.imageLinks.thumbnail.replace('http://', 'https://');
  }
  return null;
}
async function coversByTitleAll(el) {
  const todo = state.books.filter(b => !b.cover && !b.covTried && b.title);
  if (!todo.length) { el.textContent = 'Aucune couverture à chercher.'; return; }
  enrichStop = false; let n = 0, lim = 0;
  el.innerHTML = '<button class="ghost" id="stop">Arrêter</button> <span id="enp"></span>';
  $('#stop').onclick = () => { enrichStop = true; };
  for (let i = 0; i < todo.length && !enrichStop; i++) {
    const b = todo[i], p = $('#enp'); if (p) p.textContent = ` ${i + 1}/${todo.length}`;
    try { const c = await coverByTitle(b); b.covTried = Date.now(); if (c) { b.cover = c; n++; } }
    catch (e) { if (++lim > 5) { el.textContent = `Limite Google atteinte (quota du jour). ${n} couverture(s) trouvée(s) ; réessaie plus tard.`; save(); return; } await sleep(20000); i--; continue; }
    lim = 0;
    if (i % 20 === 19) save();
    await sleep(400);
  }
  save(); el.textContent = `${n} couverture(s) trouvée(s)${enrichStop ? ' (interrompu)' : ''}.`;
}

/* BnF (catalogue de la Bibliothèque nationale) : ISBN, éditeur, date, pages d'un tome par son titre ; sans quota, marche bien pour les mangas */
async function bnfByTitle(b, base) {
  const nb = norm(base), tomeRe = b.tome ? new RegExp('(^| )(t|tome|vol|volume|no|n)?0*' + b.tome + '( |$)') : null, special = /coffret|int[ée]grale|collector|artbook|light novel|hors s[ée]rie/;
  const a1 = b.authors ? b.authors.split(/[,&]/)[0].trim().split(/\s+/).pop() : '';
  const essais = [a1 ? { aut: a1 } : null, {}].filter(Boolean);
  for (const e of essais) {
    try {
      const q = `bib.title all "${(base + (b.tome ? ' ' + b.tome : '')).replace(/"/g, '')}"` + (e.aut ? ` and bib.author all "${e.aut.replace(/"/g, '')}"` : '');
      const x = new DOMParser().parseFromString(await (await fetch(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=20&query=${encodeURIComponent(q)}`)).text(), 'text/xml'), DC = 'http://purl.org/dc/elements/1.1/';
      for (const rec of x.getElementsByTagNameNS('http://www.loc.gov/zing/srw/', 'recordData')) {
        const g = n => [...rec.getElementsByTagNameNS(DC, n)].map(e2 => e2.textContent.trim()), titre = (g('title')[0] || '').replace(/\s*\/.*$/, ''), t = norm(titre);
        if (!t.includes(nb) || (tomeRe && !tomeRe.test(t)) || (special.test(t) && !special.test(nb))) continue;
        const isbn = g('identifier').map(i => isbnNorm(i.replace(/^ISBN\s*/i, ''))).find(i => isbn13ok(i) && /^(9782|97910)/.test(i)) || '';
        const pg = (g('format')[0] || '').match(/(\d+)\]?\s*p\./);
        if (!isbn) continue;
        return { isbn, categories: [...g('subject'), ...g('type')].join(' / '), publisher: (g('publisher')[0] || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*[,;].*$/, ''), date: (g('date')[0] || '').slice(0, 4), pages: pg ? +pg[1] : 0 };
      }
    } catch (ex) {}
  }
  return null;
}
/* Infos d'un livre trouvées par son titre (série + tome + auteur), quand l'ISBN manque ou ne donne rien */
async function infosByTitle(b) {
  const sr = seriesById(b.seriesId), base = sr ? sr.name : b.title.replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim();
  if (!base) return null;
  const nb = norm(base), tomeRe = b.tome ? new RegExp('(^| )(t|tome|vol|volume|no|n)?0*' + b.tome + '( |$)') : null;
  const q = `intitle:"${base}"` + (b.tome ? ` ${b.tome}` : '') + (b.authors ? ` inauthor:"${b.authors.split(/[,&]/)[0].trim()}"` : '');
  let j; try { j = await gbFetch('https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&langRestrict=fr&q=' + encodeURIComponent(q)); }
  catch (e) { if (e.message === 'limite') { lastLimited = true; return await bnfByTitle(b, base); } throw e; }
  const special = /coffret|int[ée]grale|collector|artbook|light novel|hors s[ée]rie/;
  for (const it of j.items || []) {
    const v = it.volumeInfo || {}, t = norm((v.title || '') + ' ' + (v.subtitle || ''));
    if (!t.includes(nb) || (tomeRe && !tomeRe.test(t)) || (special.test(t) && !special.test(nb))) continue;
    const ids = (v.industryIdentifiers || []).filter(i => /ISBN/.test(i.type)).map(i => isbnNorm(i.identifier)).filter(isbn13ok);
    return { title: v.title || '', categories: (v.categories || []).join(' / '), isbn: ids.find(x => /^(9782|97910)/.test(x)) || '', cover: (v.imageLinks?.thumbnail || '').replace('http://', 'https://').replace('&edge=curl', ''),
      summary: (v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), pages: v.pageCount || 0, publisher: v.publisher || '', date: (v.publishedDate || '').slice(0, 10), authors: (v.authors || []).join(', ') };
  }
  return await bnfByTitle(b, base);   // Google n'a rien de fiable pour ce tome (fréquent pour les mangas) : on interroge la BnF
}
/* Résumé d'une série par Wikipédia en français (synopsis) : Google n'a presque rien pour les mangas français */
const wikiCache = new Map(), wikiKind = new Map();
const kindFromDesc = d => { d = String(d || '').toLowerCase(); return /manga|manhwa|manhua|webtoon|light novel/.test(d) ? 'manga' : /comics/.test(d) ? 'comics' : /bande dessin/.test(d) ? 'bd' : /roman/.test(d) ? 'roman' : ''; };
async function wikiSummary(nom) {
  const nn = norm(nom); if (nn.length < 3) return null;
  if (wikiCache.has(nn)) return wikiCache.get(nn);
  const api = p => fetch('https://fr.wikipedia.org/w/api.php?format=json&origin=*&' + new URLSearchParams(p)).then(r => r.json());
  const OK = /manga|bande dessin|comics|manhwa|manhua|webtoon|light novel|roman graphique|album|roman/i;
  let res = null;
  for (const suf of [' manga', ' bande dessinée']) {
    let o; try { o = await api({ action: 'query', generator: 'search', gsrsearch: nom + suf, gsrlimit: 4, prop: 'description', gsrnamespace: 0 }); } catch (e) { continue; }
    const pages = Object.values(o.query?.pages || {}).sort((a, c) => (a.index || 99) - (c.index || 99));
    for (const p of pages) {
      const titre = norm((p.title || '').replace(/\s*\([^)]*\)\s*$/, ''));
      if (titre !== nn && !titre.startsWith(nn + ' ')) continue;
      if (!OK.test((p.description || '') + ' ' + (p.title || ''))) continue;
      { const kd = kindFromDesc((p.description || '') + ' ' + (p.title || '')); if (kd) wikiKind.set(nn, kd); }
      let x; try { x = await api({ action: 'query', prop: 'extracts', explaintext: 1, exsectionformat: 'wiki', pageids: p.pageid }); } catch (e) { continue; }
      const txt = x.query?.pages?.[p.pageid]?.extract || '';
      const m = txt.match(/==\s*(Synopsis|Résumé|Histoire|Intrigue|Trame|Présentation)[^=\n]*==\s*([\s\S]*?)(?=\n==[^=])/i);
      const cut = (t, max) => { t = t.replace(/=+[^=\n]{1,80}=+/g, ' ').replace(/^[\s=]+/, '').replace(/\[\d+\]/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length <= max) return t; const c = t.slice(0, max), k = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.lastIndexOf('? ')); return k > 300 ? c.slice(0, k + 1) : c.replace(/\s+\S*$/, '') + '…'; };
      if (m && m[2].trim().length > 120) { res = cut(m[2], 900); break; }
      const intro = txt.split('\n==')[0].trim(); if (intro.length > 150) { res = cut(intro, 600); break; }
    }
    if (res) break;
  }
  wikiCache.set(nn, res); return res;
}
/* Résumé d'un roman par Wikipédia en français (section Résumé / Intrigue / Argument) : titre ET auteur doivent correspondre */
const wikiRomanCache = new Map();
async function wikiRoman(titre, auteur) {
  titre = String(titre || '').replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim();
  const nn = norm(titre), a1 = norm(String(auteur || '').split(/[,&;]/)[0]); if (nn.length < 3 || !a1) return null;
  const key = nn + '|' + a1; if (wikiRomanCache.has(key)) return wikiRomanCache.get(key);
  const api = p => fetch('https://fr.wikipedia.org/w/api.php?format=json&origin=*&' + new URLSearchParams(p)).then(r => r.json());
  const nomAut = a1.split(' ').filter(x => x.length > 2).pop() || a1;   // nom de famille (dernier mot) : « Victor Hugo » ou « Hugo, Victor » s'écrivent dans les deux sens
  let res = null;
  try {
    const o = await api({ action: 'query', generator: 'search', gsrsearch: titre + ' roman ' + auteur, gsrlimit: 5, prop: 'description', gsrnamespace: 0 });
    const pages = Object.values(o.query?.pages || {}).sort((a, c) => (a.index || 99) - (c.index || 99));
    for (const p of pages) {
      const pt = norm((p.title || '').replace(/\s*\([^)]*\)\s*$/, ''));
      if (pt !== nn && !pt.startsWith(nn + ' ')) continue;
      if (!/roman|nouvelle|conte|récit|recit|polar|thriller|saga|fantasy|science-fiction/i.test((p.description || '') + ' ' + (p.title || ''))) continue;
      const x = await api({ action: 'query', prop: 'extracts', explaintext: 1, exsectionformat: 'wiki', pageids: p.pageid });
      const txt = x.query?.pages?.[p.pageid]?.extract || '';
      if (!norm(txt.slice(0, 1500) + ' ' + (p.description || '')).includes(nomAut)) continue;   // l'auteur doit apparaître dans l'introduction
      const cut = (t, max) => { t = t.replace(/=+[^=\n]{1,80}=+/g, ' ').replace(/^[\s=]+/, '').replace(/\[\d+\]/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim(); if (t.length <= max) return t; const c = t.slice(0, max), k = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.lastIndexOf('? ')); return k > 300 ? c.slice(0, k + 1) : c.replace(/\s+\S*$/, '') + '…'; };
      const m = txt.match(/==\s*(Résumé|Synopsis|Intrigue|Argument|Histoire|Trame|Présentation de l'œuvre|Résumé de l'œuvre)[^=\n]*==\s*([\s\S]*?)(?=\n==[^=])/i);
      if (m && m[2].trim().length > 120) { res = cut(m[2], 900); break; }
      const intro = txt.split('\n==')[0].trim(); if (intro.length > 150) { res = cut(intro, 600); break; }
    }
  } catch (e) {}
  wikiRomanCache.set(key, res); return res;
}
/* Tout livre d'une série : le titre est toujours « Nom de la série T01 » (tome sur 2 chiffres au moins) */
function mangaTitle(b) {
  if (!b.seriesId || !b.tome) return b.title;
  const sr = seriesById(b.seriesId); if (!sr || !sr.name) return b.title;
  const nom = sr.name.replace(/(\S)\.+(?=\S)/g, '$1 ').replace(/\.+\s*$/, '').replace(/\s+/g, ' ').trim();   // « SOS.Love. » → « SOS Love » (points entre les mots retirés)
  return nom + ' T' + String(b.tome).padStart(2, '0');
}
/* ---------- Compléter à la carte : un livre, une série, une sélection ---------- */
/* Fiche complétée avec BDfugue : BDfugue fait foi, la recherche ⟳ ne remplace plus l'auteur, le titre, le genre, l'éditeur ni la date */
async function fillBook(b, opts) {
  const prot = b.extra && (b.extra.bdfugue || b.extra.amazon) ? { authors: b.authors, title: b.title, kind: b.kind, publisher: b.publisher, pubdate: b.pubdate } : null;
  const r = await fillBook0(b, opts);
  if (prot) Object.keys(prot).forEach(k => { if (prot[k]) b[k] = prot[k]; });
  return r;
}
async function fillBook0(b, opts) {
  if (/anilist\.co/.test(b.cover || '')) b.cover = '';   // image de série (souvent le tome 1) : on cherche la vraie couverture de ce tome
  const snap = () => JSON.stringify([b.cover, b.authors, b.pages, b.publisher, b.pubdate, b.summary, b.kind, b.title, b.seriesId, b.tome]), before = snap(); let cats = '';
  if (b.seriesId && autInc(b.authors)) { const t1 = state.books.find(x => x.seriesId === b.seriesId && x.tome === 1 && x.id !== b.id && !autInc(x.authors)); if (t1) b.authors = t1.authors; }   // série : même auteur que le tome 1 quand il est renseigné
  /* Manga / BD / comics d'une série : le résumé est celui de la SÉRIE (champ de la série, Wikipédia si vide), jamais celui de chaque tome */
  let serieRes = null;
  if (b.seriesId && b.kind !== 'roman') {
    try { const sr0 = seriesById(b.seriesId); if (sr0 && sr0.name) { serieRes = (sr0.summary || '').trim() || await wikiSummary(sr0.name); if (serieRes && !(sr0.summary || '').trim()) sr0.summary = serieRes; } } catch (e) {}
    serieRes = '';   /* chaque tome garde son propre résumé (le résumé de la série ne remplace plus celui du tome) */
  }
  if (b.isbn) {
    const r = await lookupISBN(b.isbn);
    if (r) {
      if (!b.cover && r.cover) b.cover = r.cover; if (r.authors && !autInc(r.authors)) b.authors = r.authors; if (!b.pages && r.pages) b.pages = +r.pages;
      if (!b.publisher && r.publisher) b.publisher = r.publisher; if (!b.pubdate && r.date) b.pubdate = r.date; if (r.summary && !serieRes) { const fr = await enFrancais(r.summary); if (fr) b.summary = fr; }
      if (r.title && (/^ISBN /.test(b.title) || b.kind === 'roman')) b.title = r.title;
    }
  }
  lastLimited = false;
  if (b.title) {   // complète aussi par le titre (sans ISBN, ou ISBN qui n'a pas tout donné)
    try {
      const r = await infosByTitle(b);
      if (r) {
        if (r.categories) cats += ' ' + r.categories;
        if (!b.cover && r.cover) b.cover = r.cover; if (r.summary && !serieRes) { const fr = await enFrancais(r.summary); if (fr) b.summary = fr; } if (!b.pages && r.pages) b.pages = +r.pages;
        if (!b.publisher && r.publisher) b.publisher = r.publisher; if (!b.pubdate && r.date) b.pubdate = r.date; if (r.authors && !autInc(r.authors)) b.authors = r.authors;
        if (!b.isbn && r.isbn && !state.books.some(x => x.id !== b.id && isbnNorm(x.isbn) === r.isbn)) b.isbn = r.isbn;
      }
    } catch (e) { if (e.message !== 'limite') throw e; lastLimited = true; }
  }
  if (opts && opts.bubble && ['bd', 'comics', 'manga', 'rg'].includes(b.kind)) {   // Bubble (bubblebd.com) via la fonction /api/bubble : statut et nombre de tomes de la série, éditeur / date / pages de l'album
    try {
      const sr = seriesById(b.seriesId);
      if (sr && sr.name) {
        const j = await fetch('/api/bubble?serie=' + encodeURIComponent(sr.name) + (b.tome ? '&tome=' + encodeURIComponent(b.tome) : '')).then(r => r.json());
        if (j && j.ok) {
          let chg = false;
          if (!sr.pubStatus && j.pub_status) { sr.pubStatus = j.pub_status; chg = true; }
          if (!sr.total && j.total) { sr.total = j.total; chg = true; }
          const a = j.album;
          if (a && (!b.isbn || !a.isbn || isbnNorm(a.isbn) === isbnNorm(b.isbn))) {
            if (!b.publisher && a.publisher) b.publisher = a.publisher;
            if (b.isbn && a.isbn) { if (!b.pubdate && a.pubdate) b.pubdate = a.pubdate; if (!b.pages && a.pages) b.pages = a.pages; }
          }
          if (chg) save();
        }
      }
    } catch (e) {}
  }
  if (b.isbn && !b.cover) { try { const u = await coverByISBN(b.isbn); if (u) b.cover = u; } catch (e) {} }
  if (b.isbn && !b.summary && !serieRes) { try { const t = await enFrancais(await summaryByISBN(b.isbn)); if (t) b.summary = t; } catch (e) {} }
  if (!b.cover) { try { const c = await coverByTitle(b); if (c) b.cover = c; } catch (e) { if (e.message !== 'limite') throw e; lastLimited = true; } }
  if (!b.summary && !serieRes && (b.kind === 'roman' || !b.kind) && !b.seriesId && b.title && b.authors && !autInc(b.authors)) { try { const j = await fetch('/api/babelio?titre=' + encodeURIComponent(b.title) + '&auteur=' + encodeURIComponent(b.authors)).then(r => r.json()); if (j && j.ok && j.summary) b.summary = j.summary; } catch (e) {} }   // roman : Babelio (résumé de l'éditeur) via /api/babelio
  if (!b.summary && !serieRes && (b.kind === 'roman' || !b.kind) && !b.seriesId && b.title && b.authors && !autInc(b.authors)) { try { const w = await wikiRoman(b.title, b.authors); if (w) b.summary = w; } catch (e) {} }   // roman : Wikipédia (titre + auteur)
  if (!b.summary && !serieRes) { try { const sr = seriesById(b.seriesId), base = sr ? sr.name : b.title.replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim(); const w = base ? await wikiSummary(base) : null; if (w) b.summary = w; } catch (e) {} }
  if (!b.kind && /^(pika|ki-?oon|crunchyroll|akata|kana|mangetsu|kurokawa|kaz[ée]|meian|doki-?doki|tonkam|taifu|nobi ?nobi|noeve|omak[ée]|isan)/i.test(b.publisher || '')) b.kind = 'manga';
  if (!b.kind) {   // genre : étiquettes, catégories Google/BnF, éditeur, puis type de page Wikipédia
    let k = guessKind(Object.assign({}, b, { tags: (b.tags || '') + ' ' + cats }), false);
    if (!k && b.isbn && !cats.trim()) { try { const bn = await bnfLookup(b.isbn); if (bn && bn.categories) { cats += ' ' + bn.categories; k = guessKind(Object.assign({}, b, { tags: (b.tags || '') + ' ' + cats }), false); } } catch (e) {} }
    if (!k) { try { const sr = seriesById(b.seriesId), base = sr ? sr.name : b.title.replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim(); if (base) { await wikiSummary(base); k = wikiKind.get(norm(base)) || ''; } } catch (e) {} }
    if (!k) k = guessKind(b, true);   // dernier recours : cbz/cbr = BD par défaut, modifiable
    if (k) b.kind = k;
  }
  b.title = mangaTitle(b);
  b.enrichedAt = Date.now(); b.covTried = Date.now();
  if (!b.seriesId && ['bd', 'comics', 'manga', 'rg'].includes(b.kind)) {   // un tome trouvé sans série : la série est créée (ou retrouvée) d'après le titre « Nom - Tome 3 », « Nom T03 »…
    const m = String(b.title || '').match(/^(.{2,}?)\s*[-–:,#]?\s*(?:t(?:ome)?|vol(?:ume)?\.?|#)\s*0*(\d{1,3})\b/i);
    if (m && m[1].trim().length >= 2 && !/^(le|la|les|un|une|l')$/i.test(m[1].trim())) { const sr2 = getOrCreateSeries(m[1].trim().replace(/[\s\-–:,]+$/, '')); if (sr2) { b.seriesId = sr2.id; if (!b.tome) b.tome = +m[2]; } }
  }
  if (b.seriesId && b.kind) state.books.forEach(x => { if (x.id !== b.id && x.seriesId === b.seriesId && !x.kind) x.kind = b.kind; });   // genre d'une série = genre de tous ses tomes
  return snap() !== before;
}
async function enrichBooks(list, el) {
  if (!list.length) { el.textContent = 'Aucun livre à compléter.'; return 0; }
  enrichStop = false; let n = 0, lim = 0;
  el.innerHTML = '<button class="ghost" id="stop">Arrêter</button> <span id="enp"></span>';
  $('#stop').onclick = () => { enrichStop = true; };
  for (let i = 0; i < list.length && !enrichStop; i++) {
    const p = $('#enp'); if (p) p.textContent = ` ${i + 1}/${list.length}`;
    try { if (await fillBook(list[i])) n++; lim = 0; }
    catch (e) { if (++lim > 4) { el.textContent = `Limite Google atteinte (quota du jour). ${n} fiche(s) complétée(s) ; réessaie plus tard.`; save(); return n; } await sleep(15000); i--; continue; }
    if (i % 20 === 19) save();
    await sleep(300);
  }
  save(); el.textContent = `${n} fiche(s) complétée(s) sur ${list.length}${enrichStop ? ' (interrompu)' : ''}.`; return n;
}
/* Complète une série seule : AniList (statut, total) puis sorties en France (tomes parus et à paraître), puis statut de parution */
async function autoCompleteSeries(s) {
  const type = serieType(s); let m = null;
  if (!type || type === 'manga') { try { m = await anilistSeries(s.name); } catch (e) { if (e.message === 'limite') await sleep(30000); } }
  s.aniAt2 = Date.now();
  if (m) {
    s.aniStatus = m.status;
    if (!s.cover && m.coverImage?.large) s.cover = m.coverImage.large;
    if (m.status === 'FINISHED' && !s.total && totalOk(s, m.volumes)) s.total = m.volumes;
  }
  if (s.pubStatus !== 'dropped' && s.pubStatus !== 'finished') await checkReleases(s);
  if (!s.pubStatus && !m && type && type !== 'manga') { // BD, comics, romans : pas de base de statut gratuite, on se fie aux parutions détectées
    const { parus, futurs } = statsSerie(s), poss = Math.max(0, ...ownedTomes(s.id));
    if (futurs.length || parus > poss) s.pubStatus = 'ongoing';
    else if (s.total && poss >= s.total) s.pubStatus = 'finished';
  }
  if (!s.pubStatus && m) { // la série peut être finie au Japon et encore en cours en France
    const { parus } = statsSerie(s);
    if (m.status === 'FINISHED' && s.total && parus >= s.total) s.pubStatus = 'finished';
    else if (['RELEASING', 'NOT_YET_RELEASED', 'FINISHED'].includes(m.status)) s.pubStatus = 'ongoing';
  }
}
async function enrichSeriesFull(s, el) {
  el.textContent = 'Recherche AniList…';
  try {
    const m = await anilistSeries(s.name); s.aniAt2 = Date.now();
    if (m) { s.aniStatus = m.status; if (!s.cover && m.coverImage?.large) s.cover = m.coverImage.large; if (!s.total && m.status === 'FINISHED' && totalOk(s, m.volumes)) s.total = m.volumes; }
  } catch (e) {}
  el.textContent = 'Recherche des sorties…'; await checkReleases(s);
  const list = state.books.filter(b => b.seriesId === s.id);
  const n = await enrichBooks(list, el);
  for (const b of list) if (!b.kind && !b.calibreId) { const k = guessKind(b, true); if (k) b.kind = k; }
  save(); return n;
}

/* Pages réellement lues : séances enregistrées (lecteur, « Mettre à jour », boutons +10 p.) + pages des livres terminés sans aucune séance (anciens livres) */
function pagesLues(dateOk, readBooks) {
  const sess = state.sessions || [], avec = new Set(sess.map(x => x.bookId));
  return sess.reduce((a, x) => a + (dateOk(x.date || '') ? (+x.pages || 0) : 0), 0) + (readBooks || []).reduce((a, b) => a + (avec.has(b.id) ? 0 : (b.pages || 0)), 0);
}

/* ---------- Suivi de lecture ---------- */
function vTracking() {
  const today = new Date().toISOString().slice(0, 10), Y = String(statYear);
  const cur = state.books.filter(b => b.status === 'reading');
  const readY = state.books.filter(b => b.status === 'read' && (b.endDate || '').startsWith(Y));
  const pagesY = pagesLues(d => d.startsWith(Y), readY);
  const secY = state.books.reduce((a, b) => a + Object.entries((b.extra && b.extra.rtd) || {}).reduce((t, [d, v]) => t + (d.startsWith(String(Y)) ? v : 0), 0), 0); // secondes lues dans le lecteur sur l'année
  const rated = readY.filter(b => b.rating), avg = rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1) : '–';
  const months = Array(12).fill(0); readY.forEach(b => months[+b.endDate.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...months), MN = 'JFMAMJJASOND'.split('');
  const au = {}; readY.forEach(b => { if (b.authors) au[b.authors] = (au[b.authors] || 0) + 1; });
  const top = Object.entries(au).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const sess = state.sessions.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const cnt = k => state.books.filter(b => b.status === k).length;
  view.innerHTML = `<h2>En cours (${cur.length})</h2>` + (cur.map(b => {
    const p = b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0;
    return `<div class="card"><b data-edit="${b.id}" style="cursor:pointer">${esc(b.title)}</b> <span class="mut">${esc(b.authors || '')}</span>
      <div class="bar"><i style="width:${p}%"></i></div><div class="mut">${b.page || 0}${b.pages ? ' / ' + b.pages + ' p. (' + p + ' %)' : ' p.'}</div>
      <div class="row" style="margin-top:8px"><input id="pg-${b.id}" type="number" min="0" placeholder="Page actuelle" value="${b.page || ''}"><button class="primary" data-upd="${b.id}" style="flex:0;white-space:nowrap">Mettre à jour</button><button class="ghost" data-done="${b.id}" style="flex:0">Terminé</button></div></div>`;
  }).join('') || '<p class="mut">Aucune lecture en cours. Passe un livre en « En cours » depuis sa fiche.</p>') + `
    <div class="row" style="margin-top:18px"><button class="ghost" id="yp" style="flex:0">◀</button><h2 style="text-align:center;margin:0">Bilan ${Y}</h2><button class="ghost" id="yn" style="flex:0">▶</button></div>
    <div class="tiles"><div class="tile"><b>${readY.length}</b><span>livres lus</span></div><div class="tile"><b>${pagesY}</b><span>pages</span></div>
      ${secY >= 60 ? `<div class="tile"><b>${window.fmtDureeLecture ? fmtDureeLecture(secY) : Math.round(secY / 60) + ' min'}</b><span>temps de lecture</span></div>` : ''}<div class="tile"><b>${state.books.filter(b => b.fav).length}</b><span>favoris</span></div><div class="tile"><b>${cnt('toread')} / ${cnt('wish')}</b><span>à lire / souhaités</span></div></div>
    <div class="months">${months.map(n => `<div style="height:${n / mx * 100}%" title="${n}"></div>`).join('')}</div><div class="monthl">${MN.map(m => `<span>${m}</span>`).join('')}</div>
    ${top.length ? `<h2>Auteurs les plus lus</h2>${top.map(([a, n]) => `<div class="mut">${esc(a)} · ${n}</div>`).join('')}` : ''}
    <h2>Dernières séances</h2>${sess.map(s => `<div class="mut">${s.date} · ${s.pages} p. · ${esc(state.books.find(b => b.id === s.bookId)?.title || '')}</div>`).join('') || '<p class="mut">Pas encore de séance enregistrée.</p>'}`;
  view.querySelectorAll('[data-edit]').forEach(e => e.onclick = () => editBook(state.books.find(x => x.id === e.dataset.edit)));
  view.querySelectorAll('[data-upd]').forEach(e => e.onclick = () => {
    const b = state.books.find(x => x.id === e.dataset.upd), v = +$('#pg-' + b.id).value;
    if (!(v >= 0)) return; const d = v - (b.page || 0);
    if (d > 0) state.sessions.push({ id: uid(), bookId: b.id, date: today, pages: d });
    b.page = v;
    if (b.pages && v >= b.pages) { b.status = 'read'; b.endDate = b.endDate || today; toast('Livre terminé 🎉'); } else toast('Progression enregistrée');
    save(); vTracking();
  });
  view.querySelectorAll('[data-done]').forEach(e => e.onclick = () => {
    const b = state.books.find(x => x.id === e.dataset.done), d = (b.pages || 0) - (b.page || 0);
    if (d > 0) state.sessions.push({ id: uid(), bookId: b.id, date: today, pages: d });
    b.status = 'read'; b.endDate = b.endDate || today; if (b.pages) b.page = b.pages;
    save(); toast('Livre terminé 🎉'); vTracking();
  });
  $('#yp').onclick = () => { statYear--; vTracking(); }; $('#yn').onclick = () => { statYear++; vTracking(); };
}

/* ---------- À classer : séries et tomes proposés à partir des titres ---------- */
function proposeFromTitle(title) {
  const t = String(title || '').replace(/\s+/g, ' ').trim(); let m;
  const clean = s => s.replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim();
  // 1) mot-clé explicite : « Titre T01 », « Titre, Tome 3 », « Titre vol. 12 », « Titre #4 », « Titre n°7 »
  if ((m = /^(.*?)[\s,;:–—-]+(?:tome|vol(?:ume)?|t|n°|#)\s*\.?\s*0*(\d{1,3})(?!\d)(?:\s.*|[-–—:(].*)?$/i.exec(t))) {
    const s = clean(m[1]); if (s.length >= 2 && +m[2] > 0) return { series: s, tome: +m[2], conf: 'high' };
  }
  // 2) « Série - 12 » ou « Série – 12 – Sous-titre »
  if ((m = /^(.*?)\s+[-–—]\s*0*(\d{1,3})(?!\d)(?:\s*[-–—:].*)?$/.exec(t))) {
    const s = clean(m[1]); if (s.length >= 2 && +m[2] > 0) return { series: s, tome: +m[2], conf: 'medium' };
  }
  // 3) numéro final « Série 12 » (les nombres à 3-4 chiffres, comme 451 ou 1984, sont exclus)
  if ((m = /^(.*[^\d\s])\s+0*(\d{1,2})$/.exec(t))) {
    const s = clean(m[1]); if (s.length >= 3 && +m[2] > 0) return { series: s, tome: +m[2], conf: 'medium' };
  }
  return null;
}
function buildClassify() {
  const sn = new Map(state.series.map(s => [norm(s.name), s]));
  const groups = new Map(), noTome = [], unk = [];
  for (const b of state.books) {
    if (b.status === 'wish') continue;
    if (!b.seriesId) {
      const p = proposeFromTitle(b.title);
      if (!p) { unk.push(b); continue; }
      const k = norm(p.series); if (!k) { unk.push(b); continue; }
      if (!groups.has(k)) groups.set(k, { key: k, name: p.series, items: [], existing: sn.get(k) || null });
      groups.get(k).items.push({ b, tome: p.tome, conf: p.conf });
    } else if (!b.tome) noTome.push({ b, tome: proposeFromTitle(b.title)?.tome || null });
  }
  const list = [...groups.values()].map(g => {
    const own = g.existing ? new Set(ownedTomes(g.existing.id)) : new Set(), seen = new Set(); let clash = 0;
    for (const it of g.items) { if (own.has(it.tome) || seen.has(it.tome)) clash++; seen.add(it.tome); }
    g.clash = clash; return g;
  }).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, 'fr'));
  return { groups: list, noTome, unk };
}
function needClassify() { const c = buildClassify(); return c.groups.flatMap(g => g.items).concat(c.noTome); }
function applyItems(name, items) {
  const s = getOrCreateSeries(name); let n = 0;
  for (const { b, t } of items) { if (!(t > 0)) continue; b.seriesId = s.id; b.tome = Math.round(t); n++; }
  if (n) save(); return n;
}
let clsLimit = 25, clsUnk = 40, clsQ = '';
function vClassify() {
  const { groups, noTome, unk: unk0 } = buildClassify(), unk = unk0.filter(b => !isOne(b));
  const nProp = groups.reduce((a, g) => a + g.items.length, 0), q = norm(clsQ);
  const unkList = unk.filter(b => !q || norm(b.title).includes(q)).sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  view.innerHTML = `<div class="row"><button class="ghost" id="back" style="flex:0">←</button><h2 style="flex:4;margin:0">Livres à classer</h2></div>
    <datalist id="sl">${state.series.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
    <p class="mut">${nProp} livre(s) avec série et tome proposés dans ${groups.length} groupe(s) · ${noTome.length} en série sans numéro de tome · ${unk.length} sans proposition (one-shots, romans…). Rien n'est modifié tant que tu ne valides pas.</p>
    ${groups.some(g => g.items.some(i => i.conf === 'high')) ? '<button class="primary" id="allok" style="width:100%;margin-bottom:10px">Tout valider (propositions fiables : « Tome », « T01 », « Vol. », « # »)</button>' : ''}
    ${groups.length ? '<div class="row"><button class="ghost" id="cks-all">☑ Tout cocher (tous les groupes)</button><button class="ghost" id="cks-none">Tout décocher</button></div>' : ''}
    ${groups.slice(0, clsLimit).map(g => `<div class="card" data-g="${esc(g.key)}">
      <div class="row"><input class="g-name" list="sl" value="${esc(g.name)}"><button class="primary" data-ok style="flex:0;white-space:nowrap">Valider (${g.items.length})</button></div>
      <div class="mut">${g.existing ? 'Série déjà dans ta bibliothèque' : 'Nouvelle série'}${g.clash ? ` · <b style="color:var(--acc)">⚠ ${g.clash} numéro(s) en double</b>` : ''}${g.items.some(i => i.conf !== 'high') ? ' · cases décochées = proposition moins sûre' : ''} · <a href="#" class="ckl" data-ck="1">☑ Tout cocher cette série</a> <a href="#" class="ckl" data-ck="0">Décocher</a></div>
      ${g.items.sort((a, b) => a.tome - b.tome).map(it => `<label class="cls"><input type="checkbox" data-b="${it.b.id}" ${it.conf === 'high' ? 'checked' : ''}><span>${esc(it.b.title)}</span><input type="number" min="1" class="tm" data-t="${it.b.id}" value="${it.tome}"></label>`).join('')}</div>`).join('') || '<p class="mut">Aucune proposition automatique.</p>'}
    ${groups.length > clsLimit ? `<button class="ghost" id="moreg" style="width:100%;margin:8px 0">Afficher plus de groupes (${groups.length - clsLimit})</button>` : ''}
    ${noTome.length ? `<h2>En série, sans numéro de tome (${noTome.length})</h2><div class="card" id="nt">${noTome.slice(0, 60).map(({ b, tome }) => `<label class="cls"><input type="checkbox" data-b="${b.id}" ${tome ? 'checked' : ''}><span>${esc(b.title)}<span class="mut"> · ${esc(seriesById(b.seriesId)?.name || '')}</span></span><input type="number" min="1" class="tm" data-t="${b.id}" value="${tome || ''}"></label>`).join('')}
      <button class="primary" id="ntok" style="margin-top:8px">Valider les numéros cochés</button>${noTome.length > 60 ? `<p class="mut">${noTome.length - 60} autres après validation.</p>` : ''}</div>` : ''}
    <h2>Sans proposition (${unk.length})</h2><p class="mut">One-shots, romans, livres isolés… Coche ceux qui sont des volumes uniques : ils sortent de cette liste et restent visibles dans la bibliothèque (filtre « 📕 One-shots »).</p>
    <input id="uq" placeholder="Filtrer par titre…" value="${esc(clsQ)}">
    <div class="row" style="margin:8px 0"><button class="ghost" id="uck-all">☑ Tout cocher (affichés)</button><button class="ghost" id="uck-none">Décocher</button><button class="primary" id="u-one">📕 Marquer les cochés comme one-shots</button></div>
    ${unkList.slice(0, clsUnk).map(b => `<div class="cls" data-u="${b.id}"><input type="checkbox" data-uc="${b.id}"><span class="ucv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}"></span><span style="flex:1;min-width:0">${esc(b.title)}<span class="mut" style="display:block;font-size:.78rem">${esc(authorsText(b))}</span></span><input class="u-s" list="sl" placeholder="Série" style="width:38%"><input class="tm u-t" type="number" min="1" placeholder="T"><button class="ghost" data-uok style="flex:none">OK</button><button class="ghost" data-one="${b.id}" style="flex:none" title="Volume unique">📕</button></div>`).join('')}
    ${unkList.length > clsUnk ? `<button class="ghost" id="moreu" style="width:100%;margin:8px 0">Afficher plus (${unkList.length - clsUnk})</button>` : ''}`;
  const byId = new Map(state.books.map(b => [b.id, b]));
  const setChecks = (root, on) => root.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = on; });
  if ($('#cks-all')) { $('#cks-all').onclick = () => { setChecks(view, true); toast('Tout est coché : vérifie puis valide groupe par groupe'); }; $('#cks-none').onclick = () => setChecks(view, false); }
  view.querySelectorAll('[data-ck]').forEach(l => l.onclick = e => { e.preventDefault(); setChecks(l.closest('[data-g]'), l.dataset.ck === '1'); });
  $('#back').onclick = () => { tab = 'series'; render(); };
  const al = $('#allok'); if (al) al.onclick = () => {
    let books = 0, grp = 0, skipped = 0;
    const todo = groups.map(g => ({ g, hi: g.items.filter(i => i.conf === 'high') })).filter(x => x.hi.length);
    for (const { g, hi } of todo) { if (new Set(hi.map(i => i.tome)).size !== hi.length || g.clash) { skipped++; continue; } books += hi.length; grp++; }
    if (!books || !confirm(`Classer ${books} livre(s) dans ${grp} série(s) ?${skipped ? `\n${skipped} groupe(s) avec numéros en double sont laissés pour validation manuelle.` : ''}`)) return;
    for (const { g, hi } of todo) { if (new Set(hi.map(i => i.tome)).size !== hi.length || g.clash) continue; applyItems(g.name, hi.map(i => ({ b: i.b, t: i.tome }))); }
    toast(`${books} livre(s) classé(s)`); vClassify();
  };
  view.querySelectorAll('[data-ok]').forEach(btn => btn.onclick = () => {
    const card = btn.closest('[data-g]'), name = card.querySelector('.g-name').value.trim();
    if (!name) return toast('Donne un nom de série');
    const picks = [...card.querySelectorAll('input[type=checkbox]:checked')].map(c => ({ b: byId.get(c.dataset.b), t: +card.querySelector(`[data-t="${c.dataset.b}"]`).value }));
    if (!picks.length) return toast('Aucun livre coché');
    if (new Set(picks.map(p => p.t)).size !== picks.length && !confirm('Deux livres ont le même numéro de tome. Valider quand même ?')) return;
    const n = applyItems(name, picks); toast(`${n} livre(s) classé(s) dans « ${name} »`); vClassify();
  });
  const nt = $('#ntok'); if (nt) nt.onclick = () => {
    const picks = [...view.querySelectorAll('#nt input[type=checkbox]:checked')].map(c => ({ b: byId.get(c.dataset.b), t: +view.querySelector(`#nt [data-t="${c.dataset.b}"]`).value })).filter(p => p.t > 0);
    picks.forEach(p => { p.b.tome = Math.round(p.t); }); if (picks.length) save(); toast(`${picks.length} numéro(s) enregistré(s)`); vClassify();
  };
  view.querySelectorAll('[data-uok]').forEach(btn => btn.onclick = () => {
    const row = btn.closest('[data-u]'), b = byId.get(row.dataset.u), s = row.querySelector('.u-s').value.trim(), t = +row.querySelector('.u-t').value;
    if (!s) return toast('Indique une série'); applyItems(s, [{ b, t: t > 0 ? t : 0 }]);
    if (!(t > 0)) { const sr = getOrCreateSeries(s); b.seriesId = sr.id; save(); }
    row.remove(); toast('Classé');
  });
  const ucs = () => [...view.querySelectorAll('[data-uc]')];
  $('#uck-all').onclick = () => ucs().forEach(c => c.checked = true); $('#uck-none').onclick = () => ucs().forEach(c => c.checked = false);
  const flagOne = bs => { undoBegin(bs); bs.forEach(b => { b.extra = Object.assign({}, b.extra || {}, { oneshot: true }); }); undoEnd(`${bs.length} one-shot(s) marqué(s)`); save(); };
  $('#u-one').onclick = () => { const bs = ucs().filter(c => c.checked).map(c => byId.get(c.dataset.uc)); if (!bs.length) return toast('Coche d’abord des livres'); flagOne(bs); toast(`${bs.length} one-shot(s) marqué(s) 📕`); vClassify(); };
  view.querySelectorAll('[data-one]').forEach(btn => btn.onclick = () => { flagOne([byId.get(btn.dataset.one)]); btn.closest('[data-u]').remove(); toast('Marqué one-shot 📕'); });
  const mg = $('#moreg'); if (mg) mg.onclick = () => { clsLimit += 25; vClassify(); };
  const mu = $('#moreu'); if (mu) mu.onclick = () => { clsUnk += 40; vClassify(); };
  $('#uq').oninput = e => { clsQ = e.target.value; clsUnk = 40; const p = e.target.selectionStart; vClassify(); const i = $('#uq'); i.focus(); i.setSelectionRange(p, p); };
}

/* ---------- Dialogues ---------- */
function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
function close() { stopScan(); dlg.close(); }
dlg.addEventListener('close', stopScan);

$('#btn-add').onclick = () => open(`<h2 style="margin-top:0">Ajouter un livre</h2>
  <div class="row"><button class="primary" id="scan">📷 Scanner l’ISBN</button><button class="ghost" id="manual">Saisie manuelle</button></div>
  <label>ISBN</label><div class="row"><input id="isbn" inputmode="numeric" placeholder="978…"><button class="ghost" id="go" style="flex:0">OK</button></div>
  <label>Ou recherche par titre / auteur</label><div class="row"><input id="st" placeholder="One Piece 100"><button class="ghost" id="gs" style="flex:0">Chercher</button></div>
  <div id="res"></div><div id="cam"></div><button class="ghost" id="cl" style="margin-top:10px">Fermer</button>`);
document.addEventListener('click', e => {
  const t = e.target; if (!dlg.open) return;
  if (t.id === 'cl') close();
  if (t.id === 'manual') editBook({ id: null, title: '', authors: '', status: 'toread' });
  if (t.id === 'go') byISBN($('#isbn').value);
  if (t.id === 'gs') byQuery($('#st').value);
  if (t.id === 'scan') startScan();
});
async function byISBN(v) {
  if (!v.trim()) return; $('#res').innerHTML = '<p class="mut">Recherche…</p>';
  const b = await lookupISBN(v);
  if (!b) { $('#res').innerHTML = '<p class="mut">Introuvable (ou hors ligne). Tu peux saisir à la main.</p>'; return; }
  editBook({ ...b, id: null, status: 'toread' });
}
async function byQuery(q) {
  if (!q.trim()) return; $('#res').innerHTML = '<p class="mut">Recherche…</p>';
  try {
    const r = await searchBooks(q); window._r = r;
    $('#res').innerHTML = r.map((b, i) => `<div class="card" data-i="${i}" style="display:flex;gap:10px;cursor:pointer">${b.cover ? `<img src="${esc(b.cover)}" width="40" alt="">` : ''}<div><b>${esc(b.title)}</b><div class="mut">${esc(b.authors)} ${esc(b.date || '')}</div></div></div>`).join('') || '<p class="mut">Aucun résultat.</p>';
    $('#res').querySelectorAll('[data-i]').forEach(c => c.onclick = () => editBook({ ...window._r[c.dataset.i], id: null, status: 'toread' }));
  } catch (e) { $('#res').innerHTML = '<p class="mut">Hors ligne.</p>'; }
}
let stream, scanning;
async function startScan() {
  if (!('BarcodeDetector' in window)) { toast('Scan non supporté ici : saisis l’ISBN'); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = document.createElement('video'); v.srcObject = stream; v.setAttribute('playsinline', ''); await v.play();
    $('#cam').innerHTML = ''; $('#cam').appendChild(v); scanning = true;
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8'] });
    const tick = async () => { if (!scanning) return; try { const c = await det.detect(v); if (c[0]) { const code = c[0].rawValue; stopScan(); $('#isbn').value = code; byISBN(code); return; } } catch (_) {} requestAnimationFrame(tick); };
    tick();
  } catch (e) { toast('Caméra inaccessible'); }
}
function stopScan() { scanning = false; stream?.getTracks().forEach(t => t.stop()); stream = null; }

function editBook(b) { if (b && b.id) openFiche(b.id); else editBookDialog(b); }

/* ---------- Fiche détaillée (page complète) ---------- */
const FORMATS = ['Broché', 'Poche', 'Relié', 'Ebook', 'CBZ / CBR', 'PDF', 'Audio'];
const NEXT_STATUS = { toread: 'reading', reading: 'read', read: 'wish', wish: 'toread' };
if (!window._ficheKeys) { window._ficheKeys = true; document.addEventListener('keydown', e => {
  if (!document.getElementById('fiche') || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const bt = e.key === 'ArrowLeft' ? $('#f-prev') : e.key === 'ArrowRight' ? $('#f-next') : null; if (bt && !bt.disabled) { e.preventDefault(); bt.click(); } }); }
function openFiche(id) {
  const b = state.books.find(x => x.id === id); if (!b) return;
  stopScan(); b.extra = b.extra && typeof b.extra === 'object' ? b.extra : {};
  let el = document.getElementById('fiche');
  if (!el) { el = document.createElement('div'); el.id = 'fiche'; document.body.appendChild(el); document.body.classList.add('fiche-on'); }
  const x = b.extra, sr = seriesById(b.seriesId), sw = { toread: 'Non lu', reading: 'En cours', read: 'Lu', wish: 'Souhaité' };
  if (sr && autInc(b.authors)) {   // tome sans auteur : on reprend celui de la série s'il est unique
    const ca = new Set(state.books.filter(o => o.id !== b.id && o.seriesId === b.seriesId && !autInc(o.authors)).map(o => o.authors));
    if (ca.size === 1) { b.authors = [...ca][0]; save(); }
  }
  const row = (label, inner) => `<div class="fr"><span class="fl">${label}</span>${inner}</div>`;
  const inp = (k, v, ph, extra = '') => `<input data-f="${k}" value="${esc(v ?? '')}" placeholder="${esc(ph || '')}" ${extra}>`;
  const ex = (k, ph, lst) => inp('x.' + k, x[k], ph, lst ? `list="dl-${k}"` : '') + (lst ? `<datalist id="dl-${k}">${lst.map(v => `<option value="${esc(v)}">`).join('')}</datalist>` : '');
  const au = (b.authors || '').split(/\s*[,;&]\s*/).filter(Boolean);
  el.innerHTML = `
  <div class="fh"><button class="ghost" id="f-back" title="Retour">←</button><b class="ft">${esc(b.title)}</b>
    <button class="ghost" id="f-prev" title="Fiche précédente (touche ←)">‹</button><button class="ghost" id="f-next" title="Fiche suivante (touche →)">›</button>
    <button class="ghost" id="f-hide" title="${isHidden(b) ? 'Réafficher' : 'Masquer (doublon)'}">${isHidden(b) ? '👁 Réafficher' : '🙈 Masquer'}</button><button class="ghost danger" id="f-del" title="Supprimer">🗑</button><button class="primary" id="f-ok" title="Terminer">✓</button></div>
  <div class="fbody">
        <div style="text-align:center;margin:0 0 8px"><a class="ghost" target="_blank" rel="noopener" title="Chercher cette fiche sur la Fnac" href="https://www.fnac.com/SearchResult/ResultList.aspx?Search=${encodeURIComponent(b.isbn || ((b.title || '') + ' ' + (b.authors || '')).trim())}" style="display:inline-block;padding:6px 12px;border:1px solid var(--line, #3a4a63);border-radius:10px;color:inherit;text-decoration:none">🔎 Chercher sur la Fnac</a> <button type="button" class="ghost" id="f-file" style="display:inline-block;padding:6px 12px;border:1px solid var(--line, #3a4a63);border-radius:10px">${b.extra && b.extra.file_biscotte ? '🔍 En file pour Biscotte ✓' : '🔍 Mettre en file pour Biscotte'}</button> <button type="button" class="ghost" id="f-fnac-imp" style="display:inline-block;padding:6px 12px;border:1px solid var(--line, #3a4a63);border-radius:10px">📥 Importer la fiche Fnac</button></div>
   ${x.removed ? '<div class="alert">⚠ Ce livre n’existe plus dans Calibre (supprimé ou renuméroté). Tu peux le masquer ou le supprimer ; ta fiche (notes, lecture) est conservée.</div>' : ''}
   ${fichManque(b).length ? `<div class="alert" style="margin-bottom:8px">⚠ <b>Fiche incomplète</b> : manque ${fichManque(b).join(', ')}</div>` : '<div style="margin-bottom:8px;padding:8px 12px;border-radius:10px;background:rgba(46,160,67,.15);border:1px solid rgba(46,160,67,.5)">✓ <b>Fiche complète</b></div>'}
   <div class="ftop">
     <button class="fstat ${b.status}" id="f-st">${b.status === 'read' ? '✓' : b.status === 'reading' ? '▶' : '−'} ${sw[b.status] || 'Non lu'}</button>
     <div class="fbox"><b>Lectures</b><div class="mut">${b.endDate ? 'Lu le ' + esc(b.endDate) : b.startDate ? 'Commencé le ' + esc(b.startDate) : 'Aucune lecture'}</div>
       <div class="row"><input type="date" data-f="startDate" value="${esc(b.startDate || '')}" title="Début"><input type="date" data-f="endDate" value="${esc(b.endDate || '')}" title="Fin"></div></div>
   </div>
   <div class="fcols">
    <div class="fleft">
      <div class="fcover" id="f-cv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}">${coverOf(b) ? '' : esc(b.title)}</div>
      <div class="tr"><button class="fv ${b.fav ? 'on' : ''}" id="f-fav">♥</button></div>
      <label>Couverture (adresse de l’image)</label>${inp('cover', b.cover, 'https://…')}
      <button type="button" class="ghost" id="f-cv-find" style="margin-top:6px">🔍 Chercher une couverture</button><button type="button" class="ghost" id="f-cv-paste" style="margin:6px 0 0 6px" title="Coller une image copiée (ou Ctrl+V)">📋 Coller</button>${b.cover ? '<button type="button" class="ghost danger" id="f-cv-del" style="margin:6px 0 0 6px" title="Supprimer la couverture de cette fiche">🗑 Supprimer</button>' : ''}<div id="cv-res"></div>
      <div class="fcard"><div class="fch">✎ MÉMO</div><textarea data-f="review" rows="8" placeholder="Impression générale, ressenti…">${esc(b.review || '')}</textarea></div>
      <label>Page actuelle</label>${inp('page', b.page, '', 'type="number" min="0"')}
    </div>
    <div class="fright">
      <div class="fcard" id="f-sumcard"><div class="fch">📖 RÉSUMÉ</div>
        ${false ? `<div id="f-sumbox"><div class="mut" style="margin-bottom:4px">Résumé de la série « ${esc(sr.name)} » (le même pour tous les tomes)</div><div style="white-space:pre-wrap">${esc(sr.summary || '') || '<span class="mut">Aucun résumé de série pour l’instant.</span>'}</div><button type="button" class="ghost" id="f-sum-serie" style="margin:6px 0">✎ ${sr.summary ? 'Modifier' : 'Ajouter'} le résumé de la série</button>${liensRecherche(b, sr)}</div></div>` : `<div id="f-sumbox"><textarea data-f="summary" rows="8" style="width:100%;min-height:9em" placeholder="Aucun résumé pour l’instant : mets la fiche en file pour Biscotte ou écris-le ici.">${esc(b.summary || '')}</textarea>${liensRecherche(b, sr)}<div id="sum-res"></div></div></div>`}
      <div class="fcard"><div class="fch">ⓘ INFORMATIONS <span class="fa"><button class="ghost" id="f-sync" title="Compléter via l’ISBN ou le titre">⟳</button><button class="ghost" id="f-sum">Résumé ›</button></span></div>
        ${provenance(b)}
        <label class="valrow"><input type="checkbox" id="f-one" ${isOne(b) ? 'checked' : ''}> <b>📕 One-shot</b> <span class="mut">Volume unique : pas de série ni de tome à classer.</span></label>
        ${row('Titre', inp('title', b.title))}
        ${row('Genre', `<select data-f="kind"><option value="">—</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${b.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
        ${b.extra && b.extra.fnac ? `<div class="mut" style="margin:4px 2px 10px">🍪 Complétée par Biscotte avec la Fnac le ${esc(frDate(b.extra.fnac.le))}</div>` : b.extra && b.extra.file_biscotte_echec ? `<div class="mut" style="margin:4px 2px 10px">🔍 Cherché par Biscotte le ${esc(frDate(b.extra.file_biscotte_echec.le))} — pas trouvé à la Fnac${b.extra.file_biscotte_echec.raison ? ` (${esc(b.extra.file_biscotte_echec.raison)})` : ''}</div>` : '<div class="mut" style="margin:4px 2px 10px">⏳ Fiche à compléter avec la Fnac</div>'}
        ${row('Format', inp('x.format', x.format || '', 'Broché, poche, ebook…', 'list="dl-format"') + `<datalist id="dl-format">${FORMATS.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`)}
        ${row('Publication', inp('pubdate', frDate(b.pubdate), 'JJ/MM/AAAA'))}
        ${row('Éditeur', inp('publisher', b.publisher))}
        ${row('Pages', inp('pages', b.pages, '', 'type="number" min="0"'))}
        ${row('ISBN', inp('isbn', b.isbn) + '<button type="button" class="ghost" id="f-isbn-find" title="Chercher l’ISBN">🔍</button>')}
        <div id="isbn-res"></div>
        <div class="mut" style="text-align:center;font-size:.75rem;margin-top:6px">${fichManque(b).length ? `<b>Fiche incomplète</b> : manque ${fichManque(b).join(', ')}` : '<span class="sm ok">✓</span> <b>Fiche complète</b>'}<br>Sources : BnF, Google Books, Open Library, Wikipédia${b.calibreId ? ` · Numéro Calibre : ${b.calibreId}` : ''}</div>
      </div>
      <div class="fcard"><div class="fch">👤 AUTEUR <span class="fa"><button class="ghost" id="f-bib" title="Tout ce qu'il a écrit : cocher ce que tu as, wishlist pour le reste">📚 Bibliographie</button><button class="ghost" id="f-books">Voir ses livres ›</button></span></div>
        ${row('Auteur(s)', inp('authors', b.authors))}
        ${row('Illustrateur', ex('illus', 'Illustrateur(s)'))}
        ${row('Traducteur', ex('trad', 'Traducteur(s)'))}
        ${au.map(a => `<div class="fbio" style="padding:6px"><div style="display:flex;gap:6px;align-items:center;margin-bottom:4px"><b style="flex:1">📝 Biographie : ${esc(a)}</b><button type="button" class="ghost f-bio-find" data-a="${esc(a)}" title="Chercher sur Wikipédia">🔍 Wikipédia</button></div><textarea class="f-bio" data-a="${esc(a)}" rows="4" style="width:100%" placeholder="Biographie de ${esc(a)}">${esc((x.bios || {})[a] || '')}</textarea></div>`).join('')}
      </div>
      <div class="fcard"><div class="fch">▭ SÉRIE <span class="fa"><button class="ghost" id="f-serfull">⟳ Compléter la série</button><button class="ghost" id="f-tomes">Voir les tomes ›</button></span></div>${sr ? `<div style="padding:0 6px">${progressLine(sr)}</div>` : ''}<div class="mut" id="f-serp" style="padding:0 6px 6px"></div>
        ${row('Série', `<input data-f="series" list="dl-ser" value="${esc(sr?.name || '')}"><datalist id="dl-ser">${state.series.slice(0, 3000).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>`)}
        ${row('Tome', inp('tome', b.tome ? String(b.tome).padStart(2, '0') : '', '', 'type="text" inputmode="numeric" pattern="[0-9]*"'))}
      </div>
    </div>
   </div>
  </div>`;
  { const ids = NAVLIST.includes(b.id) ? NAVLIST : state.books.filter(z => !isHidden(z)).map(z => z.id), k = ids.indexOf(b.id);
    const go = d => { const n = ids[k + d]; if (n === undefined) return; openFiche(n); const f = document.getElementById('fiche'); if (f) f.scrollTop = 0; };
    const pv = $('#f-prev'), nx = $('#f-next');
    if (pv) { pv.disabled = k <= 0; pv.onclick = () => go(-1); }
    if (nx) { nx.disabled = k < 0 || k >= ids.length - 1; nx.onclick = () => go(1); } }
  const close2 = () => { el.remove(); document.body.classList.remove('fiche-on'); render(); };
  /* Couverture enregistrée mais image introuvable / illisible : la fiche n'est plus « complète » et repart en recherche de couverture */
  if (b.cover && !/^data:/.test(b.cover)) { const u = b.cover, t = new Image();
    t.onload = () => { if (b.extra.coverKo === u) { delete b.extra.coverKo; save(); } };
    t.onerror = () => { if (b.extra.coverKo !== u && document.getElementById('fiche') === el) { b.extra.coverKo = u; save(); toast('Couverture introuvable : fiche marquée incomplète'); const sc = el.scrollTop; openFiche(b.id); el.scrollTop = sc; } };
    t.src = u; }
  const ratingDOM = () => el.querySelectorAll('[data-star]').forEach(i => i.classList.toggle('f', (b.rating || 0) >= +i.dataset.star));
  el.querySelectorAll('[data-f]').forEach(inpEl => inpEl.onchange = () => {
    const k = inpEl.dataset.f, v = inpEl.value.trim();
    if (k.startsWith('x.')) { if (v) b.extra[k.slice(2)] = v; else delete b.extra[k.slice(2)]; }
    else if (k === 'series') { const sr2 = v ? getOrCreateSeries(v) : null; b.seriesId = sr2?.id || null; }
    else if (k === 'tome' || k === 'pages' || k === 'page') b[k] = +v || null;
    else if (k === 'pubdate') b[k] = isoDate(v);
    else b[k] = v;
    if (k === 'kind' && v && b.seriesId) {   // le genre d'une série s'applique à tous ses tomes
      const autres = window.sameSerie(b).filter(x => x.kind !== v);   // y compris quand la série existe en plusieurs fiches
      if (autres.length) { autres.forEach(x => { x.kind = v; }); toast(`Genre « ${KINDS[v] || v} » appliqué aux ${autres.length} autre(s) tome(s) de la série`); }
    }
    if (k === 'x.subgenre' && b.seriesId) {   // le sous-genre s'applique à toute la série
      const autres = window.sameSerie(b).filter(x => (x.extra && x.extra.subgenre || '') !== v);
      if (autres.length) { autres.forEach(x => { x.extra = Object.assign({}, x.extra); if (v) x.extra.subgenre = v; else delete x.extra.subgenre; }); toast(`Sous-genre appliqué aux ${autres.length} autre(s) tome(s) de la série`); }
    }
    if (k === 'authors' && v && b.seriesId && !autInc(v)) {   // l'auteur d'une série s'applique aux tomes sans auteur
      const autres = state.books.filter(x => x.id !== b.id && x.seriesId === b.seriesId && autInc(x.authors));
      if (autres.length) { autres.forEach(x => { x.authors = v; }); toast(`Auteur « ${v} » appliqué aux ${autres.length} autre(s) tome(s) de la série`); }
    }
    save();
    if (['title', 'loan', 'x.borrowedFrom', 'startDate', 'endDate', 'cover', 'series'].includes(k)) { const sc = el.scrollTop; openFiche(b.id); el.scrollTop = sc; }
  });
  el.querySelectorAll('.f-bio').forEach(t => t.onchange = () => { b.extra.bios = Object.assign({}, b.extra.bios || {}); const v = t.value.trim(); if (v) b.extra.bios[t.dataset.a] = v; else delete b.extra.bios[t.dataset.a]; if (!Object.keys(b.extra.bios).length) delete b.extra.bios; save(); });
  el.querySelectorAll('.f-bio-find').forEach(bt => bt.onclick = async () => {
    const nom = bt.dataset.a, ta = [...el.querySelectorAll('.f-bio')].find(t => t.dataset.a === nom); bt.disabled = true; bt.textContent = '…';
    try {
      const o = await fetch('https://fr.wikipedia.org/w/api.php?format=json&origin=*&' + new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: nom, gsrlimit: 5, gsrnamespace: 0, prop: 'extracts', exintro: 1, explaintext: 1, exchars: 1200 })).then(r => r.json());
      const n1 = norm(nom).split(' ').sort().join(' ');
      const pg = Object.values(o.query?.pages || {}).sort((a, c) => (a.index || 99) - (c.index || 99)).find(p => norm((p.title || '').replace(/\s*\([^)]*\)\s*$/, '')).split(' ').sort().join(' ') === n1 && (p.extract || '').length > 40);
      if (!pg) toast('Pas de biographie trouvée sur Wikipédia pour ' + nom);
      else { ta.value = pg.extract.trim(); ta.dispatchEvent(new Event('change')); toast('Biographie de ' + nom + ' ajoutée'); }
    } catch (e) { toast('Recherche impossible pour le moment'); }
    bt.disabled = false; bt.textContent = '🔍 Wikipédia';
  });
  el.querySelectorAll('[data-star]').forEach(i => i.onclick = () => { const n = +i.dataset.star; b.rating = b.rating === n ? null : n; save(); ratingDOM(); });
  $('#f-fav').onclick = e => { b.fav = b.fav ? 0 : 1; save(); e.currentTarget.classList.toggle('on', !!b.fav); };
  $('#f-st').onclick = () => { b.status = NEXT_STATUS[b.status] || 'toread'; const t = new Date().toISOString().slice(0, 10); if (b.status === 'reading' && !b.startDate) b.startDate = t; if (b.status === 'read' && !b.endDate) b.endDate = t; save(); const sc = el.scrollTop; openFiche(b.id); el.scrollTop = sc; };
  $('#f-sum').onclick = () => { const c = $('#f-sumcard'); c.scrollIntoView({ block: 'center' }); const t = c.querySelector('textarea'); if (t) t.focus(); };
  $('#f-one').onchange = e => { b.extra = Object.assign({}, b.extra || {}, { oneshot: e.target.checked }); save(); toast(e.target.checked ? 'Marqué one-shot 📕' : 'One-shot retiré'); };
  $('#f-sync').onclick = async () => {
    const bt = $('#f-sync'); bt.disabled = true; bt.classList.add('busy'); bt.innerHTML = '<span class="spin">⟳</span> Recherche en cours…';
    toast('⟳ Recherche en cours (Google, Open Library, BnF)…', 60000);
    let ok = false, err = false; try { ok = await fillBook(b, { bubble: true }); } catch (e) { err = true; }
    const lim = lastLimited; save(); openFiche(b.id);
    toast(ok ? 'Fiche complétée' + (lim ? ' (Google limité, partiel)' : '') : err ? 'Erreur réseau, réessaie' : lim ? 'Google est limité pour le moment, réessaie plus tard' : 'Rien de nouveau trouvé');
  };
  let fnd = null, fndKey = '';
  const runFind2 = async (resEl, draw) => {
    const t = ficheTerms(); if (!t.base && !t.isbn) { toast('Renseigne un titre ou un ISBN'); return; }
    resEl.innerHTML = '<span class="mut" id="fs-st">Recherche…</span>';
    const key = JSON.stringify(t);
    if (!fnd || fndKey !== key) { fnd = await ficheCandidates(t, m => { const e = $('#fs-st'); if (e) e.textContent = m; }); fndKey = key; }
    draw(fnd);
  };
  const reopen = () => { const sc = el.scrollTop; openFiche(b.id); el.scrollTop = sc; };
  $('#f-isbn-find').onclick = async () => {
    const t = ficheTerms(), res = $('#isbn-res'); if (!t.base) { toast('Renseigne un titre ou une série'); return; }
    res.innerHTML = '<span class="mut" id="is-st">Recherche…</span>';
    const r = await ficheIsbnCandidates(t, m => { const e = $('#is-st'); if (e) e.textContent = m; });
    const used = new Map(state.books.filter(x => x.isbn && x.id !== b.id).map(x => [isbnNorm(x.isbn), x]));
    res.innerHTML = r.list.length ? r.list.map((c, i) => { const d = used.get(c.isbn); return `<div class="card isbnpick"><div><b>${esc(c.isbn)}</b> <span class="mut">· ${esc(c.src)}</span>${c.tome ? '' : ' <span class="chip miss">autre tome ?</span>'}${d ? ` <span class="chip miss">déjà sur « ${esc(d.title)} »</span>` : ''}</div><div class="mut">${esc(c.label)}${c.publisher ? ' · ' + esc(c.publisher) : ''}${c.year ? ' · ' + esc(c.year) : ''}${c.pages ? ' · ' + c.pages + ' p.' : ''}</div><button type="button" class="ghost" data-i="${i}">Utiliser cet ISBN</button></div>`; }).join('') : `<span class="mut">Aucun ISBN trouvé${r.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}. Vérifie le titre, la série et le tome.</span>`;
    res.querySelectorAll('button[data-i]').forEach(bt => bt.onclick = () => {
      const c = r.list[+bt.dataset.i]; b.isbn = c.isbn;
      if (!b.publisher && c.publisher) b.publisher = c.publisher; if (!b.pubdate && c.year) b.pubdate = c.year; if (!b.pages && c.pages) b.pages = +c.pages;
      save(); reopen(); toast('ISBN enregistré');
    });
  };
  if ($('#f-cv-del')) $('#f-cv-del').onclick = () => { if (!confirm('Supprimer la couverture de cette fiche ?')) return; b.cover = ''; save(); reopen(); toast(coverOf(b) ? 'Couverture supprimée : celle de la série s’affiche à la place' : 'Couverture supprimée'); };
  $('#f-cv-find').onclick = () => runFind2($('#cv-res'), f => {
    const e2 = $('#cv-res'), list = f.out.filter(c => c.cover);
    e2.innerHTML = list.length ? list.map((c, i) => `<button type="button" class="covpick" data-i="${i}" title="${esc(c.label + ' · ' + c.src)}"><img src="${esc(c.cover)}" alt=""><span>${esc(c.src)}</span></button>`).join('') : `<span class="mut">Aucune couverture trouvée${f.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}.</span>`;
    e2.querySelectorAll('.covpick img').forEach(im => im.onerror = () => im.closest('button').remove());
    e2.querySelectorAll('.covpick').forEach(bt => bt.onclick = () => { b.cover = list[+bt.dataset.i].cover; save(); reopen(); toast('Couverture enregistrée'); });
  });
  if ($('#f-sum-serie')) $('#f-sum-serie').onclick = () => editSeries(sr);
  if ($('#f-fnac-imp')) $('#f-fnac-imp').onclick = () => {
    const parseFnac = (txt) => {
      const T = (txt || '').replace(/\r/g, '');
      const out = { isbns: [] };
      out.isbns = [...new Set([...T.matchAll(/(?:ISBN|EAN)\s*:?\s*([0-9][0-9\- ]{9,20}[0-9Xx])/gi)].map(m => m[1].replace(/[^0-9Xx]/g, '').toUpperCase()).filter(s => s.length >= 10))];
      let m = T.match(/Nombre de pages\s*:?\s*(\d{1,5})/i) || T.match(/Pagination\s*:?\s*(\d{1,5})/i);
      if (m) out.pages = +m[1];
      m = T.match(/(?:Date de parution|Parution|Date de sortie)\s*:?\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
      if (m) out.pubdate = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      m = T.match(/(?:Editeur|Éditeur)\s*:?\s*\n?\s*([^\n:]{2,60})/);
      if (m) out.publisher = m[1].trim().replace(/\s+/g, ' ');
      const stops = ['Caractéristiques', 'Fiche détaillée', 'Avis clients', "L'auteur", 'Biographie', 'Détails du produit', 'Présentation produit'];
      for (const h of ['Résumé', "Présentation de l'éditeur", 'Le mot de l’éditeur', 'Description', 'Présentation']) {
        const i = T.indexOf(h); if (i < 0) continue;
        let s = T.slice(i + h.length); let end = s.length;
        for (const st of stops) { const j = s.indexOf(st); if (j > 30 && j < end) end = j; }
        s = s.slice(0, end).replace(/^[\s:–-]+/, '').replace(/\s+/g, ' ').trim();
        if (s.length >= 40) { out.summary = s.slice(0, 4000); break; }
      }
      return out;
    };
    const parseFnacHtml = (html) => {
      const out = { isbns: [] };
      const dec = s => { const t = document.createElement('textarea'); t.innerHTML = String(s || ''); return t.value; };
      const lds = [];
      for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) { try { const j = JSON.parse(m[1]); (Array.isArray(j) ? j : [j]).forEach(x => lds.push(x)); if (j['@graph']) lds.push(...j['@graph']); } catch (e) {} }
      const prod = lds.find(x => x && (x['@type'] === 'Product' || x['@type'] === 'Book')) || {};
      if (prod.isbn) out.isbns.push(String(prod.isbn).replace(/[^0-9Xx]/g, '').toUpperCase());
      if (prod.numberOfPages) out.pages = +prod.numberOfPages;
      if (prod.datePublished) { const d = String(prod.datePublished).slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) out.pubdate = d; }
      const pub = (prod.publisher && (prod.publisher.name || prod.publisher)) || (prod.brand && (prod.brand.name || prod.brand)) || '';
      if (pub) out.publisher = String(pub).trim();
      if (prod.description && String(prod.description).trim().length >= 40) out.summary = dec(prod.description).replace(/\s+/g, ' ').trim().slice(0, 4000);
      if (!out.summary) { const og = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i) || html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:description"/i); if (og && dec(og[1]).trim().length >= 40) out.summary = dec(og[1]).replace(/\s+/g, ' ').trim().slice(0, 4000); }
      const text = dec(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '\n'));
      const r = parseFnac(text);
      out.isbns = [...new Set([...out.isbns, ...r.isbns])];
      if (!out.pages && r.pages) out.pages = r.pages;
      if (!out.pubdate && r.pubdate) out.pubdate = r.pubdate;
      if (!out.publisher && r.publisher) out.publisher = r.publisher;
      if (!out.summary && r.summary) out.summary = r.summary;
      return out;
    };
    const fetchFnac = async (url) => {
      const proxies = [
        u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
        u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
        u => 'https://corsproxy.io/?url=' + encodeURIComponent(u)
      ];
      for (const p of proxies) {
        try {
          const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
          const r = await fetch(p(url), { signal: ctl.signal }); clearTimeout(to);
          if (!r.ok) continue;
          const h = await r.text();
          if (h && h.length > 3000 && /fnac/i.test(h)) return h;
        } catch (e) {}
      }
      return '';
    };
    open(`<h3>📥 Importer la fiche Fnac</h3>
      <p class="mut">Colle ici <b>l'adresse de la page Fnac</b> du livre (https://www.fnac.com/a…) : le site va la lire tout seul.<br>Si ça ne marche pas, ouvre la page Fnac, fais <b>Ctrl+A</b> puis <b>Ctrl+C</b> et colle ici tout le contenu de la page.</p>
      <textarea id="fi-txt" rows="7" style="width:100%" placeholder="Colle ici l'adresse Fnac (https://…) ou le contenu de la page…"></textarea>
      <div id="fi-prev" style="margin-top:8px"></div>
      <div class="row" style="margin-top:10px"><button type="button" class="ghost" id="fi-an">Analyser</button><button type="button" class="primary" id="fi-go" disabled>Importer dans la fiche</button><button type="button" class="ghost" id="fi-close">Fermer</button></div>`);
    let found = null;
    $('#fi-close').onclick = () => dlg.close();
    $('#fi-an').onclick = async () => {
      const pv = $('#fi-prev');
      const raw = $('#fi-txt').value || '';
      const um = raw.match(/https?:\/\/(?:www\.)?fnac\.(?:com|be|ch)\/[^\s"']+/i);
      let r;
      if (um && raw.replace(um[0], '').trim().length < 40) {
        $('#fi-an').disabled = true; $('#fi-go').disabled = true; found = null;
        pv.innerHTML = '<div class="mut">⏳ Lecture de la page Fnac en cours… (ça peut prendre quelques secondes)</div>';
        const html = await fetchFnac(um[0]);
        $('#fi-an').disabled = false;
        if (!html) { pv.innerHTML = '<div class="alert">Je n’ai pas pu lire cette page Fnac automatiquement (la Fnac bloque souvent les lectures externes). Autre méthode : ouvre la page Fnac, fais <b>Ctrl+A</b> puis <b>Ctrl+C</b>, et colle ici tout le contenu de la page.</div>'; return; }
        r = parseFnacHtml(html);
      } else r = parseFnac(raw);
      const isbnOk = !b.isbn || !r.isbns.length || r.isbns.some(x => x.replace(/[^0-9]/g, '') === String(b.isbn).replace(/[^0-9]/g, ''));
      const parts = [];
      if (r.summary) parts.push(`<div>📖 <b>Résumé</b> : ${esc(r.summary.slice(0, 160))}…</div>`);
      if (r.publisher) parts.push(`<div>🏢 <b>Éditeur</b> : ${esc(r.publisher)}</div>`);
      if (r.pubdate) parts.push(`<div>📅 <b>Date</b> : ${esc(r.pubdate)}</div>`);
      if (r.pages) parts.push(`<div>📄 <b>Pages</b> : ${r.pages}</div>`);
      if (r.isbns.length) parts.push(`<div>🔢 <b>ISBN vu sur la page</b> : ${esc(r.isbns.join(', '))}</div>`);
      if (!parts.length) { pv.innerHTML = '<div class="alert">Je n’ai rien reconnu dans ce texte. Vérifie que tu as bien copié la page produit Fnac entière.</div>'; $('#fi-go').disabled = true; found = null; return; }
      if (!isbnOk) { pv.innerHTML = `<div class="alert">⚠ L’ISBN de la page Fnac (${esc(r.isbns.join(', '))}) ne correspond pas à celui de cette fiche (${esc(b.isbn)}) : c’est probablement une autre édition. Tu peux quand même importer si tu sais que c’est le bon livre.</div>` + parts.join(''); found = r; $('#fi-go').disabled = false; return; }
      pv.innerHTML = (r.summary ? '' : '<div class="alert">⚠ Pas de résumé reconnu : sans résumé Fnac, les autres champs seront importés mais la fiche ne sera pas badgée 🍪.</div>') + parts.join('');
      found = r; $('#fi-go').disabled = false;
    };
    $('#fi-go').onclick = () => {
      if (!found) return;
      if (found.summary) b.summary = found.summary;
      if (found.publisher) b.publisher = found.publisher;
      if (found.pubdate) b.pubdate = found.pubdate;
      if (found.pages) b.pages = found.pages;
      b.extra = Object.assign({}, b.extra);
      if (found.summary) { b.extra.fnac = { par: 'Véronique', le: new Date().toISOString().slice(0, 10) }; delete b.extra.file_biscotte_echec; delete b.extra.file_biscotte; }
      save(); dlg.close(); reopen(); toast(found.summary ? 'Fiche importée depuis la Fnac 🍪' : 'Champs importés depuis la Fnac (sans résumé : pas de badge 🍪)');
    };
  };
  if ($('#f-file')) $('#f-file').onclick = () => { b.extra = Object.assign({}, b.extra); if (b.extra.file_biscotte) { delete b.extra.file_biscotte; toast('Fiche retirée de la file pour Biscotte'); } else { b.extra.file_biscotte = { le: new Date().toISOString().slice(0, 10) }; toast('Fiche en file pour Biscotte : dis-lui « traite la file »'); } save(); reopen(); };
  if ($('#f-sum-find')) $('#f-sum-find').onclick = () => runFind2($('#sum-res'), f => {
    const e2 = $('#sum-res'), list = f.out.filter(c => c.summary);
    e2.innerHTML = list.length ? list.map((c, i) => `<div class="card sumpick"><div class="mut">${esc(c.src)} · ${esc(c.label)}</div><div>${esc(c.summary.slice(0, 280))}${c.summary.length > 280 ? '…' : ''}</div><button type="button" class="ghost" data-i="${i}">Utiliser ce résumé</button>${estFrancais(c.summary) ? '' : '<span class="mut"> · sera traduit en français</span>'}</div>`).join('') : `<span class="mut">Aucun résumé trouvé${f.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}.</span>`;
    e2.querySelectorAll('button[data-i]').forEach(bt => bt.onclick = async () => { bt.disabled = true; bt.textContent = 'Traduction…'; const fr = await enFrancais(list[+bt.dataset.i].summary); if (!fr) { bt.disabled = false; bt.textContent = 'Utiliser ce résumé'; return toast('Traduction impossible pour le moment : résumé non enregistré'); } b.summary = fr.slice(0, 4000); save(); reopen(); toast('Résumé enregistré (en français)'); });
  });
  el.querySelectorAll('#f-xs [data-xs]').forEach(bt => bt.onclick = () => {   // recherche externe : livre / série / auteur
    bt.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt));
    el.querySelectorAll('a.xs-l').forEach(a => { const q = JSON.parse(a.dataset.q)[bt.dataset.xs] || ''; a.href = a.dataset.u + encodeURIComponent(q); });
  });
  $('#f-bib').onclick = () => { if (!au[0]) return toast('Pas d’auteur sur cette fiche'); openBiblio(au[0]); };
  $('#f-books').onclick = () => { authorF = au[0] || ''; pubF = ''; tagF = ''; query = ''; filter = 'all'; kindF = 'all'; Object.keys(flt).forEach(k => flt[k] = false); el.remove(); document.body.classList.remove('fiche-on'); tab = 'library'; render(); };
  $('#f-serfull').onclick = async () => { if (!sr) return toast('Ce livre n’a pas de série'); await enrichSeriesFull(sr, $('#f-serp')); const sc = el.scrollTop; openFiche(b.id); el.scrollTop = sc; };
  $('#f-tomes').onclick = () => { if (!sr) return toast('Ce livre n’a pas de série'); query = sr.name; authorF = ''; pubF = ''; tagF = ''; filter = 'all'; kindF = 'all'; Object.keys(flt).forEach(k => flt[k] = false); el.remove(); document.body.classList.remove('fiche-on'); tab = 'library'; render(); };
  $('#f-hide').onclick = () => { b.extra = Object.assign({}, b.extra, { hidden: !isHidden(b) }); if (!b.extra.hidden) delete b.extra.hidden; save(); close2(); toast(isHidden(b) ? 'Livre masqué' : 'Livre réaffiché'); };
  $('#f-back').onclick = close2; $('#f-ok').onclick = () => { close2(); toast('Enregistré'); };
  $('#f-del').onclick = () => { if (confirm('Supprimer ce livre ?')) { state.books = state.books.filter(z => z.id !== b.id); state.sessions = state.sessions.filter(z => z.bookId !== b.id); save(); close2(); } };
}

/* ---------- Coller une couverture : Ctrl+V sur une fiche ouverte, ou bouton « Coller » ---------- */
/* L'image est réduite (520 px de haut max) et enregistrée dans la fiche en JPEG : pas d'hébergement ni de clé nécessaires. */
function imgToCover(blob) {
  return new Promise((ok, ko) => {
    const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 520 / im.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('image illisible')); };
    im.src = u;
  });
}
async function poserCouverture(blob) {
  const cv = document.querySelector('#fiche [data-f="cover"]') || (document.getElementById('f-cv')?.tagName === 'INPUT' ? document.getElementById('f-cv') : null);
  if (!cv) return false;
  try { cv.value = await imgToCover(blob); } catch (e) { toast('Image illisible'); return true; }
  cv.dispatchEvent(new Event('change')); toast('Couverture collée'); return true;
}
if (!window._pasteCover) {
  window._pasteCover = true;
  document.addEventListener('paste', e => {
    const it = [...(e.clipboardData?.items || [])].find(i => i.kind === 'file' && /^image\//.test(i.type)); if (!it) return;
    if (!document.querySelector('#fiche [data-f="cover"]') && document.getElementById('f-cv')?.tagName !== 'INPUT') return;
    e.preventDefault(); poserCouverture(it.getAsFile());
  });
  document.addEventListener('click', async e => {
    if (!e.target.closest || !e.target.closest('#f-cv-paste')) return;
    try {
      for (const item of await navigator.clipboard.read()) { const t = item.types.find(x => /^image\//.test(x)); if (t) { await poserCouverture(await item.getType(t)); return; } }
      toast('Aucune image dans le presse-papiers : copie d’abord une image');
    } catch (err) { toast('Colle avec Ctrl+V (le bouton n’est pas autorisé ici)'); }
  });
}

/* ---------- Chercher une couverture / un résumé depuis la fiche ---------- */
function ficheTerms() { // ce qui est saisi dans la fiche en ce moment
  const g = (id, f) => ($('#' + id) || document.querySelector('[data-f="' + f + '"]') || {}).value || '';
  const title = g('f-title', 'title').trim(), ser = g('f-ser', 'series').trim(), tome = +g('f-tome', 'tome') || 0, auth = g('f-auth', 'authors').trim(), isbn = g('f-isbn', 'isbn').replace(/[^0-9Xx]/g, '');
  const base = ser || title.replace(/\s*[-–]?\s*(t(ome)?|vol(ume)?\.?)\s*\d+.*$/i, '').trim();
  return { title, base, tome, auth, isbn };
}
async function ficheCandidates(t, st) {
  const out = [], seen = new Set(); let limite = false;
  const add = c => { const k = (c.cover || '') + '|' + (c.summary || '').slice(0, 50); if (k === '|' || seen.has(k)) return; seen.add(k); out.push(c); };
  const fromGB = (it, src) => { const v = it.volumeInfo || {}; add({ src, label: (v.title || '') + (v.subtitle ? ' — ' + v.subtitle : ''), cover: (v.imageLinks?.thumbnail || '').replace('http://', 'https://').replace('&edge=curl', ''), summary: (v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }); };
  const nb = norm(t.base), a1 = t.auth ? t.auth.split(/[,&]/)[0].trim() : '';
  st('Google Books…');
  try {
    if (t.isbn) { const j = await gbFetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + t.isbn); (j.items || []).slice(0, 2).forEach(it => fromGB(it, 'Google Books (ISBN)')); }
    const q = `intitle:"${t.base}"` + (t.tome ? ` ${t.tome}` : '') + (a1 ? ` inauthor:"${a1}"` : '');
    const j = await gbFetch('https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&langRestrict=fr&q=' + encodeURIComponent(q));
    (j.items || []).filter(it => { const v = it.volumeInfo || {}; return norm((v.title || '') + ' ' + (v.subtitle || '')).includes(nb); }).forEach(it => fromGB(it, 'Google Books'));
  } catch (ex) { if (ex.message === 'limite') limite = true; }
  st('Open Library…');
  try {
    if (t.isbn) {
      const u = `https://covers.openlibrary.org/b/isbn/${t.isbn}-L.jpg?default=false`;
      if (await imgOk(u)) add({ src: 'Open Library (ISBN)', label: t.title, cover: u, summary: '' });
      try {
        const ed = await (await fetch(`https://openlibrary.org/isbn/${t.isbn}.json`)).json();
        const w = ed.works?.[0]?.key ? await (await fetch(`https://openlibrary.org${ed.works[0].key}.json`)).json() : null;
        let d = (w || ed).description; d = d?.value || d;
        if (typeof d === 'string' && d.length > 30) add({ src: 'Open Library', label: t.title, cover: '', summary: d.trim() });
      } catch (ex) {}
    }
    const u = 'https://openlibrary.org/search.json?limit=10&fields=title,cover_i,author_name&title=' + encodeURIComponent((t.base + (t.tome ? ' ' + t.tome : '')).trim()) + (a1 ? '&author=' + encodeURIComponent(a1) : '');
    const j = await (await fetch(u)).json();
    (j.docs || []).filter(d => d.cover_i && norm(d.title || '').includes(nb)).slice(0, 6).forEach(d => add({ src: 'Open Library', label: d.title, cover: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`, summary: '' }));
  } catch (ex) {}
  st('Wikipédia…');
  try { const w = await wikiSummary(t.base); if (w) add({ src: 'Wikipédia (série)', label: t.base, cover: '', summary: w }); } catch (ex) {}
  st('Babelio…');
  try { if (a1) { const j = await fetch('/api/babelio?titre=' + encodeURIComponent(t.base) + '&auteur=' + encodeURIComponent(t.auth)).then(r => r.json()); if (j && j.ok && j.summary) add({ src: 'Babelio', label: t.base, cover: '', summary: j.summary }); } } catch (ex) {}
  try { if (a1) { const w = await wikiRoman(t.base, t.auth); if (w) add({ src: 'Wikipédia (roman)', label: t.base, cover: '', summary: w }); } } catch (ex) {}
  st('Amazon…');
  try { const a10 = isbn10of(t.isbn); if (a10) { const u = `https://m.media-amazon.com/images/P/${a10}.01.LZZZZZZZ.jpg`, z = await imgSize(u); if (z && z[0] > 50) add({ src: 'Amazon (ISBN)', label: t.title, cover: u, summary: '' }); } } catch (ex) {}
  st('Google Books (image)…');
  try { if (t.isbn) { const u = `https://books.google.com/books/content?vid=ISBN:${t.isbn}&printsec=frontcover&img=1&zoom=1`, z = await imgSize(u); if (z && z[0] > 1 && !(z[0] === 128 && z[1] === 170)) add({ src: 'Google Books (image ISBN)', label: t.title, cover: u, summary: '' }); } } catch (ex) {}
  st('Bubble…');
  try {
    if (t.base) {
      const j = await fetch('/api/bubble?serie=' + encodeURIComponent(t.base) + (t.tome ? '&tome=' + t.tome : '')).then(r => r.json());
      if (j && j.ok) { if (j.album && j.album.cover) add({ src: 'Bubble (album)', label: t.title, cover: j.album.cover, summary: '' }); if (j.cover) add({ src: 'Bubble (série)', label: t.base, cover: j.cover, summary: '' }); }
    }
  } catch (ex) {}
  st('AniList…');
  try {
    const q = 'query($s:String){Page(perPage:4){media(search:$s,type:MANGA){title{romaji} coverImage{large}}}}';
    const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, variables: { s: t.base } }) });
    const j = await r.json(); (j.data?.Page?.media || []).forEach(m => add({ src: 'AniList (série)', label: m.title.romaji, cover: m.coverImage?.large || '', summary: '' }));
  } catch (ex) {}
  return { out, limite };
}
/* ---------- Chercher l'ISBN d'un livre depuis sa fiche ---------- */
const isbn13ok = v => /^97[89]\d{10}$/.test(v) && (10 - [...v.slice(0, 12)].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10) % 10 === +v[12];
const isbn10to13 = v => { if (!/^\d{9}[\dXx]$/.test(v)) return ''; const b = '978' + v.slice(0, 9); return b + (10 - [...b].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10) % 10; };
const isbnNorm = v => { v = String(v || '').replace(/[^0-9Xx]/g, ''); return v.length === 10 ? isbn10to13(v) : v; };
async function ficheIsbnCandidates(t, st) {
  const out = new Map(); let limite = false;
  const nb = norm(t.base), a1 = t.auth ? t.auth.split(/[,&]/)[0].trim() : '';
  const tomeOk = ti => { if (!t.tome) return true; const x = norm(ti); return new RegExp('(^| )(t|tome|vol|volume|no|n)?0*' + t.tome + '( |$)').test(x); };
  const add = (isbn, label, src, publisher, year, pages) => {
    isbn = isbnNorm(isbn); if (!isbn13ok(isbn) || out.has(isbn)) return;
    out.set(isbn, { isbn, label, src, publisher: publisher || '', year: year || '', pages: pages || '', fr: /^(9782|97910)/.test(isbn), tome: tomeOk(label) });
  };
  st('Google Books…');
  try {
    const q = `intitle:"${t.base}"` + (t.tome ? ` ${t.tome}` : '') + (a1 ? ` inauthor:"${a1}"` : '');
    const j = await gbFetch('https://www.googleapis.com/books/v1/volumes?maxResults=15&printType=books&langRestrict=fr&q=' + encodeURIComponent(q));
    for (const it of j.items || []) {
      const v = it.volumeInfo || {}, lab = (v.title || '') + (v.subtitle ? ' — ' + v.subtitle : ''); if (!norm(lab).includes(nb)) continue;
      for (const id of v.industryIdentifiers || []) if (/ISBN/.test(id.type)) add(id.identifier, lab, 'Google Books', v.publisher, (v.publishedDate || '').slice(0, 4), v.pageCount);
    }
  } catch (e) { if (e.message === 'limite') limite = true; }
  st('BnF…');
  try {
    const q = `bib.title all "${(t.base + (t.tome ? ' ' + t.tome : '')).replace(/"/g, '')}"` + (a1 ? ` and bib.author all "${a1.replace(/"/g, '')}"` : '');
    const x = new DOMParser().parseFromString(await (await fetch(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=20&query=${encodeURIComponent(q)}`)).text(), 'text/xml'), DC = 'http://purl.org/dc/elements/1.1/';
    for (const rec of x.getElementsByTagNameNS('http://www.loc.gov/zing/srw/', 'recordData')) {
      const g = n => [...rec.getElementsByTagNameNS(DC, n)].map(e => e.textContent.trim()), title = (g('title')[0] || '').replace(/\s*\/.*$/, '');
      if (!norm(title).includes(nb)) continue;
      const pages = (g('format')[0] || '').match(/(\d+)\s*p\./);
      for (const id of g('identifier')) if (/^ISBN/i.test(id)) add(id, title, 'BnF', (g('publisher')[0] || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*[,;].*$/, ''), (g('date')[0] || '').slice(0, 4), pages ? +pages[1] : '');
    }
  } catch (e) {}
  st('Open Library…');
  try {
    const u = 'https://openlibrary.org/search.json?limit=10&fields=title,isbn,publisher,first_publish_year&title=' + encodeURIComponent((t.base + (t.tome ? ' ' + t.tome : '')).trim()) + (a1 ? '&author=' + encodeURIComponent(a1) : '');
    const j = await (await fetch(u)).json();
    for (const d of j.docs || []) { if (!norm(d.title || '').includes(nb)) continue; for (const i of (d.isbn || []).filter(v => /^(9782|97910|2)/.test(v)).slice(0, 6)) add(i, d.title, 'Open Library', (d.publisher || [])[0], d.first_publish_year); }
  } catch (e) {}
  const list = [...out.values()].sort((a, b) => b.tome - a.tome || b.fr - a.fr || (b.year || 0) - (a.year || 0)).slice(0, 12);
  return { list, limite };
}
function editBookDialog(b) {
  stopScan(); const isNew = !b.id; const s = seriesById(b.seriesId);
  const dup = isNew && b.isbn ? findDuplicate(b) : null;
  open(`<h2 style="margin-top:0">${isNew ? 'Nouveau livre' : 'Modifier'}</h2>
  ${dup ? `<div class="alert">⚠ Déjà dans ta bibliothèque : « ${esc(dup.title)} ».</div>` : ''}
  <label>Titre</label><input id="f-title" value="${esc(b.title)}">
  <label>Type</label><select id="f-kind"><option value="">—</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${b.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <label>Auteur(s)</label><input id="f-auth" value="${esc(b.authors)}">
  <div class="row"><div><label>Série</label><input id="f-ser" list="sl" value="${esc(s?.name || '')}"><datalist id="sl">${state.series.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist></div><div style="flex:.5"><label>Tome n°</label><input id="f-tome" type="text" inputmode="numeric" pattern="[0-9]*" value="${b.tome ? String(b.tome).padStart(2, '0') : ''}"></div></div>
  <div class="row"><div><label>Statut</label><select id="f-st">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><input id="f-rt" type="hidden" value="${b.rating || ''}"></div>
  <div class="row"><div><label>Début</label><input id="f-sd" type="date" value="${b.startDate || ''}"></div><div><label>Fin</label><input id="f-ed" type="date" value="${b.endDate || ''}"></div></div>
  <div class="row"><div><label>ISBN</label><input id="f-isbn" value="${esc(b.isbn || '')}"></div><div><label>Pages</label><input id="f-pg" type="number" value="${b.pages || ''}"></div></div>
  <button type="button" class="ghost" id="f-isbn-find" style="margin-top:6px">🔍 Chercher l’ISBN</button><div id="isbn-res"></div>
  <div class="row"><div><label>Date de parution</label><input id="f-pd" value="${esc(frDate(b.pubdate))}" placeholder="2012 ou 05/10/2012"></div><div><label>Éditeur</label><input id="f-pub" value="${esc(b.publisher || '')}"></div></div>
  <label>Résumé</label><textarea id="f-sum" rows="5">${esc(b.summary || '')}</textarea>
  ${liensRecherche(b, seriesById(b.seriesId))}<div id="sum-res"></div>
  <label>Couverture (URL)</label><input id="f-cv" value="${esc(b.cover || '')}">
  <button type="button" class="ghost" id="f-cv-find" style="margin-top:6px">🔍 Chercher une couverture</button><button type="button" class="ghost" id="f-cv-paste" style="margin:6px 0 0 6px" title="Coller une image copiée (ou Ctrl+V)">📋 Coller</button><div id="cv-res"></div>
  <div class="row"><div><label>Page actuelle</label><input id="f-page" type="number" min="0" value="${b.page || ''}"></div><input id="f-loan" type="hidden" value="${esc(b.loan || '')}"></div>
  <label>Étiquettes</label><input id="f-tags" value="${esc(b.tags || '')}">
  <label>Avis / notes de lecture</label><textarea id="f-rv" rows="4">${esc(b.review || '')}</textarea>
  <div class="row" style="margin-top:14px"><button class="primary" id="ok">Enregistrer</button><button class="ghost" id="ko">Annuler</button>${isNew ? '' : '<button class="ghost danger" id="del">Supprimer</button>'}</div>`);
  const tt = $('#f-title'), tm = $('#f-tome');
  if (isNew && !b.tome) { const g = guessTome(b.title); if (g) { tm.value = String(g).padStart(2, '0'); } }
  $('#f-st').onchange = e => { const t = new Date().toISOString().slice(0, 10); if (e.target.value === 'reading' && !$('#f-sd').value) $('#f-sd').value = t; if (e.target.value === 'read') { if (!$('#f-ed').value) $('#f-ed').value = t; } };
  let found = null, foundKey = '';
  const runFind = async (resEl, draw) => {
    const t = ficheTerms(); if (!t.base && !t.isbn) { toast('Renseigne un titre ou un ISBN'); return; }
    resEl.innerHTML = '<span class="mut" id="fs-st">Recherche…</span>';
    const key = JSON.stringify(t);
    if (!found || foundKey !== key) { found = await ficheCandidates(t, m => { const e = $('#fs-st'); if (e) e.textContent = m; }); foundKey = key; }
    draw(found);
  };
  $('#f-isbn-find').onclick = async () => {
    const t = ficheTerms(), res = $('#isbn-res'); if (!t.base) { toast('Renseigne un titre ou une série'); return; }
    res.innerHTML = '<span class="mut" id="is-st">Recherche…</span>';
    const r = await ficheIsbnCandidates(t, m => { const e = $('#is-st'); if (e) e.textContent = m; });
    const used = new Map(state.books.filter(x => x.isbn && x.id !== b.id).map(x => [isbnNorm(x.isbn), x]));
    res.innerHTML = r.list.length ? r.list.map((c, i) => { const d = used.get(c.isbn); return `<div class="card isbnpick"><div><b>${esc(c.isbn)}</b> <span class="mut">· ${esc(c.src)}</span>${c.tome ? '' : ' <span class="chip miss">autre tome ?</span>'}${d ? ` <span class="chip miss">déjà sur « ${esc(d.title)} »</span>` : ''}</div><div class="mut">${esc(c.label)}${c.publisher ? ' · ' + esc(c.publisher) : ''}${c.year ? ' · ' + esc(c.year) : ''}${c.pages ? ' · ' + c.pages + ' p.' : ''}</div><button type="button" class="ghost" data-i="${i}">Utiliser cet ISBN</button></div>`; }).join('') : `<span class="mut">Aucun ISBN trouvé${r.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}. Vérifie le titre, la série et le tome saisis.</span>`;
    res.querySelectorAll('button[data-i]').forEach(bt => bt.onclick = () => {
      const c = r.list[+bt.dataset.i]; $('#f-isbn').value = c.isbn;
      if (!$('#f-pub').value && c.publisher) $('#f-pub').value = c.publisher; if (!$('#f-pd').value && c.year) $('#f-pd').value = c.year; if (!$('#f-pg').value && c.pages) $('#f-pg').value = c.pages;
      toast('ISBN repris : pense à enregistrer');
    });
  };
  $('#f-cv-find').onclick = () => runFind($('#cv-res'), f => {
    const el = $('#cv-res'), list = f.out.filter(c => c.cover);
    el.innerHTML = list.length ? list.map((c, i) => `<button type="button" class="covpick" data-i="${i}" title="${esc(c.label + ' · ' + c.src)}"><img src="${esc(c.cover)}" alt=""><span>${esc(c.src)}</span></button>`).join('') : `<span class="mut">Aucune couverture trouvée${f.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}.</span>`;
    el.querySelectorAll('.covpick img').forEach(im => im.onerror = () => im.closest('button').remove());
    el.querySelectorAll('.covpick').forEach(bt => bt.onclick = () => { $('#f-cv').value = list[+bt.dataset.i].cover; el.querySelectorAll('.covpick').forEach(x => x.classList.toggle('on', x === bt)); toast('Couverture choisie : pense à enregistrer'); });
  });
  $('#f-sum-find').onclick = () => runFind($('#sum-res'), f => {
    const el = $('#sum-res'), list = f.out.filter(c => c.summary);
    el.innerHTML = list.length ? list.map((c, i) => `<div class="card sumpick"><div class="mut">${esc(c.src)} · ${esc(c.label)}</div><div>${esc(c.summary.slice(0, 280))}${c.summary.length > 280 ? '…' : ''}</div><button type="button" class="ghost" data-i="${i}">Utiliser ce résumé</button>${estFrancais(c.summary) ? '' : '<span class="mut"> · sera traduit en français</span>'}</div>`).join('') : `<span class="mut">Aucun résumé trouvé${f.limite ? ' (limite Google Books atteinte, réessaie plus tard)' : ''}.</span>`;
    el.querySelectorAll('button[data-i]').forEach(bt => bt.onclick = async () => { bt.disabled = true; bt.textContent = 'Traduction…'; const fr = await enFrancais(list[+bt.dataset.i].summary); bt.disabled = false; bt.textContent = 'Utiliser ce résumé'; if (!fr) return toast('Traduction impossible pour le moment : résumé non repris'); $('#f-sum').value = fr.slice(0, 4000); toast('Résumé repris en français : pense à enregistrer'); });
  });
  $('#ko').onclick = close;
  if ($('#del')) $('#del').onclick = () => { if (confirm('Supprimer ce livre ?')) { state.books = state.books.filter(x => x.id !== b.id); state.sessions = state.sessions.filter(x => x.bookId !== b.id); save(); close(); render(); } };
  $('#ok').onclick = () => {
    const title = tt.value.trim(); if (!title) { toast('Titre requis'); return; }
    const name = $('#f-ser').value.trim(); let sr = null;
    if (name) sr = getOrCreateSeries(name);
    const o = { ...b, title, authors: $('#f-auth').value.trim(), seriesId: sr?.id || null, tome: +tm.value || null, status: $('#f-st').value, rating: +$('#f-rt').value || null, startDate: $('#f-sd').value, endDate: $('#f-ed').value, isbn: $('#f-isbn').value.trim(), pages: +$('#f-pg').value || null, cover: $('#f-cv').value.trim(), page: +$('#f-page').value || null, loan: $('#f-loan').value.trim(), tags: $('#f-tags').value.trim(), review: $('#f-rv').value.trim(), pubdate: isoDate($('#f-pd').value), publisher: $('#f-pub').value.trim(), summary: $('#f-sum').value.trim(), kind: $('#f-kind').value };
    o.title = mangaTitle(o);
    if (isNew) { const d = findDuplicate(o); if (d && !confirm(`« ${d.title} » existe déjà. Ajouter quand même ?`)) return; o.id = uid(); o.addedAt = new Date().toISOString(); state.books.push(o); }
    else state.books[state.books.findIndex(x => x.id === o.id)] = o;
    save(); close(); render(); toast('Enregistré');
  };
}
function editSeries(s) {
  const own = ownedTomes(s.id), tomesSerie = state.books.filter(b => b.seriesId === s.id).sort((a, c) => (a.tome || 9999) - (c.tome || 9999));
  open(`<h2 style="margin-top:0">${esc(s.name)}</h2><p class="mut">Tomes possédés : ${own.join(', ') || 'aucun'}</p>${progressLine(s)}
  <label>Nom</label><input id="s-name" value="${esc(s.name)}">
  <label>Statut de la série</label><select id="s-pub"><option value="">— non précisé (sorties suivies)</option>${Object.entries(PUB).map(([k, l]) => `<option value="${k}" ${s.pubStatus === k ? 'selected' : ''}>${l}${k === 'ongoing' ? ' (sorties suivies)' : k === 'finished' ? ' (plus de sorties à venir)' : ' (ignorée)'}</option>`).join('')}</select>${window.PS_COL === false ? '<div class="alert" style="margin-top:6px">⚠ Pour garder ce statut, lance une fois dans Supabase (SQL Editor) : <code>alter table ml_series add column if not exists pub_status text;</code></div>' : ''}
  <label>Nombre total de tomes (laisser vide si inconnu / en cours)</label><input id="s-tot" type="number" min="1" value="${s.total || ''}">
  <label>Résumé de la série <span class="mut">(le même pour tous les tomes)</span></label><textarea id="s-sum" rows="6" style="width:100%" placeholder="Aucun résumé : clique sur « Chercher » ou écris-le ici.">${esc(s.summary || '')}</textarea><button type="button" class="ghost" id="s-sum-find" style="margin:6px 0">🔍 Chercher le résumé (Wikipédia)</button><div class="mut" id="s-sum-st"></div>
  <h2>Tomes de la série (${tomesSerie.length})</h2><div id="s-tomes">${tomesSerie.map(b => `<div class="card" data-bk="${b.id}" style="padding:8px 12px;cursor:pointer">${esc(b.title || '')} <span class="mut">${b.tome ? 'T' + b.tome : ''}${b.status === 'read' ? ' · lu' : b.status === 'reading' ? ' · en cours' : ''}</span></div>`).join('') || '<div class="mut">Aucun tome dans la bibliothèque.</div>'}</div>
  <h2>Annoncer un tome</h2><p class="mut">Pour noter une sortie que tu connais (éditeur, site, réseaux) et qui n’apparaît pas automatiquement.</p>
  <div class="row"><div style="flex:.5"><label>Tome n°</label><input id="a-t" type="number" min="1"></div><div><label>Date de sortie</label><input id="a-d" type="date"></div><div style="flex:.6"><label>&nbsp;</label><button class="ghost" id="a-ok">Ajouter</button></div></div>
  <div class="chips" id="a-list">${(s.found || []).filter(f => f.manual).map(f => `<span class="chip soon">T${f.tome} · ${esc(f.date || 'date ?')} <a href="#" data-del="${f.tome}" style="color:inherit">✕</a></span>`).join('')}</div>
  <h2>Compléter</h2><button class="ghost" id="s-full">⟳ Compléter cette série (infos, couvertures, nombre de tomes, sorties)</button><div class="mut" id="s-prog" style="margin-top:6px"></div>
  <div class="row" style="margin-top:14px"><button class="primary" id="ok">Enregistrer</button><button class="ghost" id="ko">Annuler</button></div>`);
  $('#ko').onclick = close;
  document.querySelectorAll('#s-tomes [data-bk]').forEach(c => c.onclick = () => { close(); openFiche(c.dataset.bk); });
  $('#s-sum-find').onclick = async () => { const st = $('#s-sum-st'); st.textContent = 'Recherche sur Wikipédia…'; try { const w = await wikiSummary(($('#s-name').value || s.name).trim()); if (w) { $('#s-sum').value = w; st.textContent = 'Résumé trouvé : clique sur Enregistrer pour le garder.'; } else st.textContent = 'Rien trouvé sur Wikipédia pour cette série : écris le résumé à la main.'; } catch (e) { st.textContent = 'Recherche impossible pour le moment.'; } };
  $('#s-full').onclick = async () => { await enrichSeriesFull(s, $('#s-prog')); $('#s-tot').value = s.total || ''; render(); };
  $('#a-ok').onclick = () => {
    const t = +$('#a-t').value; if (!t) return toast('Indique le numéro du tome');
    s.found = (s.found || []).filter(f => f.tome !== t); s.found.push({ tome: t, title: `${s.name} T${t}`, date: $('#a-d').value, isbn: '', manual: true });
    save(); close(); render(); toast(`Tome ${t} annoncé`);
  };
  document.querySelectorAll('#a-list [data-del]').forEach(a => a.onclick = e => { e.preventDefault(); s.found = s.found.filter(f => !(f.manual && f.tome === +a.dataset.del)); save(); close(); render(); });
  $('#ok').onclick = () => { s.name = $('#s-name').value.trim() || s.name; s.total = +$('#s-tot').value || null; s.pubStatus = $('#s-pub').value; s.summary = $('#s-sum').value.trim(); save(); close(); render(); };
}

/* ---------- Démarrage ---------- */
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; if (tab === 'releases') releasesMode = 'cal'; render(); window.scrollTo(0, 0); });
async function autoReleases() { // vérifie en tâche de fond quelques séries pas contrôlées depuis 7 jours
  if (!navigator.onLine) return;
  const old = Date.now() - 7 * 864e5;
  const list = state.series.filter(s => hasBooks(s.id) && suivie(s) && (!s.aniAt2 || !s.checkedAt || new Date(s.checkedAt).getTime() < old)).slice(0, 8);
  for (const s of list) { await autoCompleteSeries(s); await new Promise(r => setTimeout(r, 2400)); }
  if (list.length) save();
  if (list.length && (tab === 'home' || tab === 'releases')) render();
}
(async () => {
  if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, { once: true })); /* attend que tous les scripts (extras*.js) soient chargés */
  await load();
  if (window.cloudBoot) { try { await cloudBoot(); } catch (e) { console.error(e); toast('Synchronisation indisponible : mode local'); } }
  render(); autoReleases();
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
