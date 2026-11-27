/* Extras : recherche globale, alertes de sorties, sélection multiple, statistiques, « À vérifier », sauvegardes en ligne */

/* ---------- Recherche globale ---------- */
(function () {
  const hdr = document.querySelector('header'), wrap = document.createElement('div');
  wrap.id = 'gs-wrap'; wrap.innerHTML = '<input id="gs" type="search" placeholder="Rechercher… ( / )" autocomplete="off" aria-label="Recherche globale"><button type="button" id="gsx" title="Effacer la recherche" aria-label="Effacer la recherche" hidden>✕</button><div id="gsr" hidden></div>';
  hdr.insertBefore(wrap, document.getElementById('sync'));
  const inp = wrap.querySelector('#gs'), box = wrap.querySelector('#gsr'), gsx = wrap.querySelector('#gsx');
  const majX = () => { gsx.hidden = !inp.value; };   /* ✕ visible seulement s'il y a du texte */
  inp.addEventListener('input', majX); inp.addEventListener('change', majX);
  gsx.onclick = () => { inp.value = ''; majX(); box.hidden = true; inp.focus(); };
  let authCache = null, authN = -1, sCache = null, sN = -1;
  const authors = () => {
    if (authCache && authN === state.books.length) return authCache;
    const m = new Map(); for (const b of state.books) for (const a of authorsDisp(b)) if (a) { const k = norm(a); const e = m.get(k); if (e) e.n++; else m.set(k, { name: a, k, n: 1 }); }
    authN = state.books.length; return authCache = [...m.values()];
  };
  const seriesList = () => {
    if (sCache && sN === state.series.length) return sCache; sN = state.series.length;
    return sCache = state.series.map(s => ({ s, k: norm(s.name) }));
  };
  const close = () => { box.hidden = true; };
  const run = () => {
    const q = norm(inp.value); if (q.length < 2) return close();
    const toks = q.split(' ').filter(Boolean);
    const books = []; for (const b of state.books) { if (isHidden(b)) continue; const k = skey(b); if (kwMatch(k, q)) { books.push(b); if (books.length > 400) break; } }
    books.sort((a, b) => (norm(b.title).startsWith(q) - norm(a.title).startsWith(q)) || a.title.localeCompare(b.title, 'fr'));
    const ser = seriesList().filter(x => toks.every(t => x.k.includes(t))).slice(0, 5);
    const aut = authors().filter(x => toks.every(t => x.k.includes(t))).sort((a, b) => b.n - a.n).slice(0, 5);
    const sec = (t, h) => h ? `<div class="gh">${t}</div>${h}` : '';
    const tous = books.length ? `<a href="#" data-all="1" class="gall"><span class="gt">📚 Voir les ${books.length >= 400 ? '400+' : books.length} livres sur une page</span></a>` : '';
    box.innerHTML = tous + sec('Livres', books.slice(0, 6).map(b => `<a href="#" data-b="${b.id}"><span class="gt">${esc(b.title)}</span><span class="mut">${esc((b.authors || '').split(/[,&]/)[0])}</span></a>`).join('')) +
      sec('Séries', ser.map(x => `<a href="#" data-s="${x.s.id}"><span class="gt">${esc(x.s.name)}</span><span class="mut">${state.books.filter(b => b.seriesId === x.s.id).length} tome(s)</span></a>`).join('')) +
      sec('Auteurs', aut.map(x => `<a href="#" data-a="${esc(x.name)}"><span class="gt">${esc(x.name)}</span><span class="mut">${x.n} livre(s) · <span data-bib="${esc(x.name)}" title="Bibliographie">📚</span></span></a>`).join('')) +
      (books.length > 6 ? `<a href="#" data-all="1"><span class="gt">Voir les ${books.length >= 400 ? '400+' : books.length} livres dans la bibliothèque</span></a>` : '') ||
      '<div class="gh">Aucun résultat</div>';
    box.hidden = false;
  };
  const toLib = (fn) => { query = ''; authorF = ''; pubF = ''; filter = 'all'; kindF = 'all'; Object.keys(flt).forEach(k => flt[k] = false); limit = 120; fn(); tab = 'library'; render(); window.scrollTo(0, 0); };
  box.onclick = e => {
    const a = e.target.closest('a'); if (!a) return; e.preventDefault(); close(); inp.blur();
    const bb = e.target.closest('[data-bib]'); if (bb) { openBiblio(bb.dataset.bib); return; }
    if (a.dataset.b) editBook(state.books.find(x => x.id === a.dataset.b));
    else if (a.dataset.s) toLib(() => { query = state.series.find(x => x.id === a.dataset.s).name; });
    else if (a.dataset.a) toLib(() => { authorF = a.dataset.a; });
    else if (a.dataset.all) toLib(() => { query = inp.value; });
  };
  let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(run, 120); };
  inp.onfocus = () => { if (inp.value) run(); };
  inp.onkeydown = e => { if (e.key === 'Escape') { close(); inp.blur(); } else if (e.key === 'Enter') { const f = box.querySelector('a[data-all]') || box.querySelector('a'); if (f) f.click(); } };   /* Entrée : tous les résultats sur une page (Bibliothèque filtrée) */
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); inp.focus(); inp.select(); } });
})();

/* ---------- Alertes de sorties ---------- */
const REL_KEY = 'ml_seenrel';
function relNow() {
  const m = {};
  for (const s of state.series) { if (!hasBooks(s.id)) continue; for (const f of upcoming(s)) m['' + s.id + '|' + f.tome] = { name: s.name, tome: f.tome, date: f.date, st: f.future ? 'f' : 'o' }; }
  return m;
}
function relSeen() { try { return JSON.parse(localStorage.getItem(REL_KEY) || 'null'); } catch (e) { return null; } }
function relMark(cur) { try { localStorage.setItem(REL_KEY, JSON.stringify(Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, v.st])))); } catch (e) {} }
function relAlerts() {
  const cur = relNow(), keys = Object.keys(cur); let seen = relSeen();
  if (!seen) { if (keys.length) relMark(cur); return []; }       // première fois : on mémorise sans alerter
  const out = [];
  for (const k of keys) { const v = cur[k]; if (seen[k] === undefined) out.push({ ...v, why: v.st === 'o' ? 'paru' : 'annoncé' }); else if (seen[k] === 'f' && v.st === 'o') out.push({ ...v, why: 'vient de paraître' }); }
  return out;
}
function homeExtras() {
  const al = relAlerts(), chk = needsCheck().length;
  let h = '';
  if (al.length) {
    const canN = 'Notification' in window && Notification.permission === 'default';
    h += `<div class="alert" id="relbox"><b>🔔 ${al.length} nouveauté(s) dans tes séries</b>${al.slice(0, 8).map(a => `<div>${esc(a.name)} · T${a.tome} <span class="mut">${a.why}${a.date ? ' · ' + a.date : ''}</span></div>`).join('')}${al.length > 8 ? `<div class="mut">… et ${al.length - 8} autre(s)</div>` : ''}
      <div class="row" style="margin-top:8px"><button class="ghost" id="relgo">Voir les sorties</button><button class="ghost" id="relok">C’est noté</button>${canN ? '<button class="ghost" id="reln">Me prévenir par notification</button>' : ''}</div></div>`;
    if ('Notification' in window && Notification.permission === 'granted' && !sessionStorage.getItem('ml_notified')) {
      try { new Notification('Dans ma bulle', { body: al.slice(0, 3).map(a => `${a.name} T${a.tome} (${a.why})`).join('\n') }); sessionStorage.setItem('ml_notified', '1'); } catch (e) {}
    }
  }
  const iso = d => d.toISOString().slice(0, 10), t0 = new Date(), auj = iso(t0), dem = iso(new Date(t0.getTime() + 864e5)), fin = iso(new Date(t0.getTime() + 7 * 864e5));
  const sem = sortiesPlanning().filter(f => f.date.length === 10 && f.date >= auj && f.date <= fin);
  if (sem.length) h += `<div class="alert" data-go="releases" style="cursor:pointer"><b>📅 Sorties des 7 prochains jours</b>${sem.slice(0, 6).map(f => `<div>${esc(f.serie)} · T${f.tome} <span class="mut">${f.date === auj ? 'aujourd’hui' : f.date === dem ? 'demain' : f.date.slice(8, 10) + '/' + f.date.slice(5, 7)}</span></div>`).join('')}${sem.length > 6 ? `<div class="mut">… et ${sem.length - 6} autre(s)</div>` : ''}</div>`;
  const nWish = state.books.filter(b => b.status === 'wish' && !isHidden(b)).length;
  if (nWish) h += `<div class="alert" data-go="shop" style="cursor:pointer">🛒 <b>${nWish}</b> livre(s) dans ta wishlist → liste de courses</div>`;
  if (chk) h += `<div class="alert" data-go="check" style="cursor:pointer">🔎 <b>${chk}</b> fiche(s) à vérifier (sans couverture, résumé ou année) → ouvrir</div>`;
  const nAl = almostList().length;
  h += `<div class="shortcuts"><button class="ghost" data-go="pick">🎲 Que lire ensuite ?</button><button class="ghost" data-go="almost">🎯 Presque finies${nAl ? ' (' + nAl + ')' : ''}</button><button class="ghost" data-go="wrap">🎁 Bilan ${new Date().getFullYear()}</button><button class="ghost" data-go="health">🩺 Santé</button></div>`;
  h += resumeHTML();
  if (!h) return;
  view.insertAdjacentHTML('afterbegin', h);
  view.querySelectorAll('[data-go]').forEach(x => { if (!x.onclick) x.onclick = () => { tab = x.dataset.go; render(); window.scrollTo(0, 0); }; });
  view.querySelectorAll('[data-resume]').forEach(x => x.onclick = () => editBook(state.books.find(b => b.id === x.dataset.resume)));
  view.querySelectorAll('[data-go="check"]').forEach(e => e.onclick = () => { tab = 'check'; render(); window.scrollTo(0, 0); });
  const ok = $('#relok'); if (ok) ok.onclick = () => { relMark(relNow()); $('#relbox').remove(); };
  const go = $('#relgo'); if (go) go.onclick = () => { relMark(relNow()); tab = 'releases'; render(); };
  const n = $('#reln'); if (n) n.onclick = async () => { const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Notifications activées (quand le site est ouvert)' : 'Notifications refusées'); n.remove(); };
}

/* ---------- Sélection multiple ---------- */
let selMode = false, sel = new Set(), selList = [];
function paintSel() { view.querySelectorAll('[data-id]').forEach(e => e.classList.toggle('sel', selMode && sel.has(e.dataset.id))); }
function toggleSel(b) { if (sel.has(b.id)) sel.delete(b.id); else sel.add(b.id); paintSel(); selBar(); }
function selBar() {
  let bar = document.getElementById('selbar');
  if (!selMode || tab !== 'library') { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; document.body.appendChild(bar); }
  const n = sel.size;
  bar.innerHTML = `<div class="sbrow"><b>${n} sélectionné(s)</b><span class="mut" style="font-size:.78rem">Clique sur un livre, ou sur le nom d’une série pour la prendre en entier</span><button class="ghost" id="sb-all">Tout (${selList.length})</button><button class="ghost" id="sb-none">Aucun</button><button class="ghost" id="sb-x">✕ Fermer</button></div>
    <div class="sbrow"><select id="sb-kind"><option value="">Genre…</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <select id="sb-st"><option value="">Statut…</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <input id="sb-ser" list="sb-sl" placeholder="Série…"><datalist id="sb-sl">${state.series.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
      <button class="primary" id="sb-ok">Appliquer la série</button><button class="ghost" id="sb-nos">Sans série</button><button class="primary" id="sb-edit">✎ Modifier un champ…</button><button class="ghost" id="sb-fav">♥ Favori</button><button class="ghost" id="sb-enr">⟳ Compléter</button></div>`;
  const chosen = () => state.books.filter(b => sel.has(b.id));
  const done = msg => { undoEnd(msg); save(); toast(msg); vLibrary(); selBar(); };
  const need = () => { if (!sel.size) { toast('Sélectionne d’abord des livres'); return false; } return true; };
  $('#sb-all').onclick = () => { selList.forEach(b => sel.add(b.id)); paintSel(); selBar(); };
  $('#sb-none').onclick = () => { sel.clear(); paintSel(); selBar(); };
  $('#sb-x').onclick = () => { selMode = false; sel.clear(); vLibrary(); selBar(); };
  $('#sb-kind').onchange = e => { if (!e.target.value || !need()) return (e.target.value = ''); const k = e.target.value; undoBegin(chosen()); chosen().forEach(b => { if (!b.calibreId) b.kind = k; }); done(`Genre « ${KINDS[k]} » appliqué à ${n} livre(s)`); };
  $('#sb-st').onchange = e => { if (!e.target.value || !need()) return (e.target.value = ''); const k = e.target.value, d = new Date().toISOString().slice(0, 10); undoBegin(chosen()); chosen().forEach(b => { b.status = k; if (k === 'read' && !b.endDate) b.endDate = d; }); done(`Statut « ${STATUS[k]} » appliqué à ${n} livre(s)`); };
  $('#sb-ok').onclick = () => { const name = $('#sb-ser').value.trim(); if (!name) return toast('Écris ou choisis une série'); if (!need()) return; undoBegin(chosen()); const s = getOrCreateSeries(name); chosen().forEach(b => b.seriesId = s.id); done(`${n} livre(s) rangé(s) dans « ${s.name} »`); };
  $('#sb-nos').onclick = () => { if (!need()) return; if (!confirm(`Retirer la série de ${n} livre(s) ?`)) return; undoBegin(chosen()); chosen().forEach(b => { b.seriesId = null; }); done('Série retirée'); };
  $('#sb-edit').onclick = () => { if (!need()) return; selEdit(chosen()); };
  $('#sb-fav').onclick = () => { if (!need()) return; const all = chosen().every(b => b.fav); undoBegin(chosen()); chosen().forEach(b => b.fav = all ? 0 : 1); done(all ? 'Favoris retirés' : 'Ajouté aux favoris'); };
  $('#sb-enr').onclick = async () => { if (!need()) return; const el = document.createElement('div'); el.className = 'mut'; bar.prepend(el); await enrichBooks(chosen(), el); vLibrary(); selBar(); };
}

/* ---------- À vérifier ---------- */
const checkMissing = b => { const m = []; if (!coverOf(b)) m.push('couverture'); if (!resumeOf(b)) m.push('résumé'); if (!(b.pubdate || '').trim()) m.push('année'); return m; };
function needsCheck() { return state.books.filter(b => !isHidden(b) && !(b.extra && b.extra.removed) && checkMissing(b).length); }
let checkF = 'all', checkLim = 60;
function vCheck() {
  const all = needsCheck(), cnt = k => all.filter(b => checkMissing(b).includes(k)).length;
  const list = checkF === 'all' ? all : all.filter(b => checkMissing(b).includes(checkF));
  view.innerHTML = `<div class="row"><h2 style="flex:3">À vérifier</h2><button class="ghost" id="ck-back" style="flex:0">← Accueil</button></div>
    <p class="mut">Fiches auxquelles il manque une information. La synchro Calibre les complète aussi toute seule (Calibre puis Internet) ; ici tu peux le faire à la demande.</p>
    <div class="filters">${[['all', `Tout (${all.length})`], ['couverture', `Sans couverture (${cnt('couverture')})`], ['résumé', `Sans résumé (${cnt('résumé')})`], ['année', `Sans année (${cnt('année')})`]].map(([k, l]) => `<button class="ghost ${checkF === k ? 'on' : ''}" data-ck="${k}">${l}</button>`).join('')}</div>
    <div class="row" style="margin:10px 0"><button class="primary" id="ck-all" ${list.length ? '' : 'disabled'}>⟳ Compléter ces ${list.length} fiches</button></div><div id="ck-p" class="mut" style="text-align:center"></div>
    ${list.slice(0, checkLim).map(b => `<div class="card ckrow" data-id="${b.id}"><div class="ckcv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}"></div>
      <div style="flex:1;min-width:0"><b>${esc(b.title)}</b><div class="mut">${esc(b.authors || '')}</div><div>${checkMissing(b).map(m => `<span class="chip miss">${m}</span>`).join('')}</div></div>
      <div class="ckbtn"><button class="ghost" data-fill="${b.id}">⟳ Compléter</button><button class="ghost" data-open="${b.id}">Ouvrir</button></div></div>`).join('') || '<p class="mut">Tout est complet 🎉</p>'}
    ${list.length > checkLim ? `<button class="ghost" id="ck-more" style="width:100%;margin:10px 0">Afficher plus (${list.length - checkLim})</button>` : ''}`;
  $('#ck-back').onclick = () => { tab = 'home'; render(); };
  view.querySelectorAll('[data-ck]').forEach(b => b.onclick = () => { checkF = b.dataset.ck; checkLim = 60; vCheck(); });
  if ($('#ck-more')) $('#ck-more').onclick = () => { checkLim += 60; vCheck(); };
  view.querySelectorAll('[data-open]').forEach(b => b.onclick = () => editBook(state.books.find(x => x.id === b.dataset.open)));
  view.querySelectorAll('[data-fill]').forEach(btn => btn.onclick = async () => {
    const b = state.books.find(x => x.id === btn.dataset.fill); btn.disabled = true; btn.innerHTML = '<span class="spin">⟳</span> Recherche…';
    let ok = false, err = false; try { ok = await fillBook(b); } catch (e) { err = true; }
    const lim = lastLimited; save(); toast(ok ? 'Fiche complétée' : err ? 'Erreur réseau' : lim ? 'Google est limité, réessaie plus tard' : 'Rien de nouveau trouvé'); vCheck();
  });
  $('#ck-all').onclick = async () => { if (list.length > 150 && !confirm(`Compléter ${list.length} fiches peut être long. Continuer ?`)) return; await enrichBooks(list.slice(), $('#ck-p')); vCheck(); };
}

/* ---------- Statistiques ---------- */
let stY = new Date().getFullYear(), stPT = 'all';
function vStats() {
  const Y = String(stY), books = state.books.filter(b => !isHidden(b));
  const readAll = books.filter(b => b.status === 'read'), readY = readAll.filter(b => (b.endDate || '').startsWith(Y));
  const MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const months = Array(12).fill(0), pages = Array(12).fill(0); readY.forEach(b => { const i = +b.endDate.slice(5, 7) - 1; if (i >= 0) { months[i]++; pages[i] += b.pages || 0; } });
  const mx = Math.max(1, ...months);
  const count = (arr, f) => { const m = new Map(); arr.forEach(b => { const v = f(b); if (v) m.set(v, (m.get(v) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const kinds = count(books, b => KINDS[b.kind] || 'Sans genre'), kTot = books.length || 1;
  const COL = ['#e85d9a', '#5b8def', '#f2b84b', '#4fc3a1', '#a78bfa', '#8892a6'];
  let acc = 0; const conic = kinds.map(([, n], i) => { const a = acc / kTot * 100; acc += n; return `${COL[i % COL.length]} ${a}% ${acc / kTot * 100}%`; }).join(',');
  const au = k => count(k, b => authorsDisp(b)[0]).slice(0, 8);
  const topAll = au(books), topRead = au(readAll), topPub = count(books, b => b.publisher).slice(0, 6);
  const years = count(readAll, b => (b.endDate || '').slice(0, 4)).sort((a, b) => a[0].localeCompare(b[0]));
  const ymx = Math.max(1, ...years.map(y => y[1]));
  const st = count(books, b => STATUS[b.status]);
  const bars = (arr, m) => arr.map(([n, c]) => `<div class="hb"><span class="hl" title="${esc(n)}">${esc(n)}</span><div class="ht"><i style="width:${Math.max(3, c / m * 100)}%"></i></div><b>${c}</b></div>`).join('') || '<p class="mut">Pas encore de données.</p>';
  /* Parutions : nombre de livres par année de publication, filtrable par type */
  const kOrder = [...Object.keys(KINDS), ''], kName = k => KINDS[k] || 'Sans genre', kCol = k => COL[Math.max(0, kOrder.indexOf(k || '')) % COL.length];
  const pubAll = books.filter(b => /^\d{4}/.test(b.pubdate || ''));
  const kAvail = kOrder.filter(k => pubAll.some(b => (b.kind || '') === k));
  if (stPT !== 'all' && !kAvail.includes(stPT)) stPT = 'all';
  const pubSel = pubAll.filter(b => stPT === 'all' || (b.kind || '') === stPT), pubNone = books.length - pubAll.length;
  const pubY = new Map(); pubSel.forEach(b => { const y = b.pubdate.slice(0, 4); pubY.set(y, (pubY.get(y) || 0) + 1); });
  const dec = new Map(); pubSel.forEach(b => { const d = b.pubdate.slice(0, 3) + '0'; dec.set(d, (dec.get(d) || 0) + 1); });
  const pubRows = [...pubY].sort((a, b) => b[0].localeCompare(a[0])), pmx = Math.max(1, ...pubRows.map(r => r[1]));
  const pubHtml = `<div class="filters">${[['all', 'Tous types', pubAll.length], ...kAvail.map(k => [k, kName(k), pubAll.filter(b => (b.kind || '') === k).length])].map(([k, l, n]) => `<button class="ghost ${stPT === k ? 'on' : ''}" data-pt="${k}">${esc(l)} (${n})</button>`).join('')}</div>
    ${pubRows.length ? `<div class="mut" style="margin:4px 0 8px">Par décennie : ${[...dec].sort((a, b) => b[0].localeCompare(a[0])).map(([d, n]) => `<b>${d}s</b> ${n}`).join(' · ')}</div>
    <div style="max-height:460px;overflow:auto">${pubRows.map(([y, n]) => `<div style="display:flex;align-items:center;gap:8px;margin:3px 0"><span style="width:2.8rem;font-size:.85rem;flex:0 0 auto">${y}</span><div style="flex:1;background:var(--bd);border-radius:5px;height:18px"><i style="display:block;height:100%;width:${Math.max(2, n / pmx * 100)}%;background:${stPT === 'all' ? 'var(--pri)' : kCol(stPT)};border-radius:5px"></i></div><b style="width:2.2rem;text-align:right;flex:0 0 auto;font-size:.9rem">${n}</b></div>`).join('')}</div>` : '<p class="mut">Aucun livre avec une date de parution pour ce type.</p>'}
    ${pubNone ? `<p class="mut" style="margin-top:8px">${pubNone} livre(s) sans date de parution ne sont pas comptés.</p>` : ''}`;
  view.innerHTML = `<div class="row"><button class="ghost" id="sy-p" style="flex:0">◀</button><h2 style="text-align:center;margin:0">Statistiques ${Y}</h2><button class="ghost" id="sy-n" style="flex:0">▶</button></div>
    <div class="row"><button class="ghost" id="sy-wrap">🎁 Bilan de l’année ${Y}</button></div>
    <div class="tiles"><div class="tile"><b>${readY.length}</b><span>lus en ${Y}</span></div><div class="tile"><b>${pagesLues(d => d.startsWith(Y), readY)}</b><span>pages lues</span></div><div class="tile"><b>${books.length}</b><span>livres au total</span></div><div class="tile"><b>${state.series.filter(s => hasBooks(s.id)).length}</b><span>séries</span></div></div>
    <h2>Livres lus par mois</h2><div class="card"><div class="mchart">${months.map((n, i) => `<div class="mc"><span class="mv">${n || ''}</span><div class="mb" style="height:${n / mx * 100}%" title="${MN[i]} : ${n} livre(s), ${pages[i]} p."></div><span class="ml">${MN[i]}</span></div>`).join('')}</div></div>
    <h2>Répartition par genre</h2><div class="card donutrow"><div class="donut" style="background:conic-gradient(${conic || '#8892a6 0 100%'})"><span>${books.length}</span></div><div>${kinds.map(([n, c], i) => `<div><i class="dot" style="background:${COL[i % COL.length]}"></i>${esc(n)} <b>${c}</b> <span class="mut">${Math.round(c / kTot * 100)} %</span></div>`).join('')}</div></div>
    <h2>Auteurs préférés (les plus lus)</h2><div class="card">${bars(topRead, topRead[0]?.[1] || 1)}</div>
    <h2>Auteurs les plus présents dans ta bibliothèque</h2><div class="card">${bars(topAll, topAll[0]?.[1] || 1)}</div>
    <h2>Éditeurs</h2><div class="card">${bars(topPub, topPub[0]?.[1] || 1)}</div>
    <h2>Lus par année</h2><div class="card">${bars(years.slice(-8), ymx)}</div>
    <h2>Parutions par année et par type</h2><div class="card">${pubHtml}</div>
    <h2>Statuts</h2><div class="card">${bars(st, st[0]?.[1] || 1)}</div>`;
  view.querySelectorAll('[data-pt]').forEach(x => x.onclick = () => { stPT = x.dataset.pt; vStats(); });
  $('#sy-wrap').onclick = () => { wrapY = stY; tab = 'wrap'; render(); };
  $('#sy-p').onclick = () => { stY--; vStats(); }; $('#sy-n').onclick = () => { stY++; vStats(); };
}

/* ---------- Réglages : sauvegardes en ligne ---------- */
async function settingsExtras() {
  view.insertAdjacentHTML('afterbegin', `<div class="row"><button class="ghost" id="st-health">🩺 Contrôle de santé</button></div>`); $('#st-health').onclick = () => { tab = 'health'; render(); };
  view.insertAdjacentHTML('beforeend', `<h2>Sauvegardes en ligne</h2><div class="card" id="bk-card"><p class="mut">Chargement…</p></div>`);
  const card = $('#bk-card');
  try {
    if (typeof sb === 'undefined' || !sb || !cloudUser) { card.innerHTML = '<p class="mut">Connecte-toi pour voir les sauvegardes automatiques.</p>'; return; }
    const { data, error } = await sb.from('ml_backups').select('id,at,counts').order('at', { ascending: false }).limit(8);
    if (error) throw error;
    card.innerHTML = (data && data.length ? data.map(r => `<div class="row" style="align-items:center"><span style="flex:3">${new Date(r.at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })} <span class="mut">· ${r.counts?.books ?? '?'} livres · ${r.counts?.series ?? '?'} séries</span></span><button class="ghost" data-dl="${r.id}" style="flex:0;white-space:nowrap">Télécharger</button></div>`).join('')
      : '<p class="mut">Aucune sauvegarde pour l’instant. Elles se font chaque dimanche à 3 h, une fois le SQL « sauvegarde hebdomadaire » lancé dans Supabase.</p>')
      + '<p class="mut" style="margin-top:8px">Un fichier téléchargé se remet en place avec « Importer » ci-dessus.</p>';
    card.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = '…';
      const { data: d, error: e } = await sb.from('ml_backups').select('at,data').eq('id', b.dataset.dl).single();
      if (e) { toast('Téléchargement impossible'); b.disabled = false; b.textContent = 'Télécharger'; return; }
      const out = { books: (d.data.books || []).map(r => fromRow(r, 'books')), series: (d.data.series || []).map(r => fromRow(r, 'series')), sessions: (d.data.sessions || []).map(r => fromRow(r, 'sessions')), goal: d.data.goal || state.goal };
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })); a.download = 'dans-ma-bulle-sauvegarde-' + d.at.slice(0, 10) + '.json'; a.click();
      b.disabled = false; b.textContent = 'Télécharger';
    });
  } catch (e) { card.innerHTML = '<p class="mut">Sauvegardes indisponibles (SQL « sauvegarde hebdomadaire » pas encore lancé, ou hors ligne).</p>'; }
}

/* ---------- Bibliographie d'un auteur (catalogue BnF) : cocher ce qu'on a, le reste en wishlist ---------- */
let biblioName = '', biblioCache = {}, biblioSel = new Set();
function openBiblio(name) { biblioName = name; biblioSel = new Set(); document.querySelectorAll('#fiche').forEach(e => e.remove()); document.body.classList.remove('fiche-on'); tab = 'biblio'; render(); window.scrollTo(0, 0); }
function biblioRaw(name) {
  for (const b of state.books) { if (!b.authors) continue; for (const r of b.authors.split(/\s*[,&]\s*/)) if (r && (r === name || nomPrenom(r) === name)) return r; }
  return name;
}
function biblioSplit(title) {
  const t = (title || '').replace(/\s*\/.*$/, '').replace(/\s*[(\[].*?[)\]]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.{2,}?)(?:\s*[.,:–-]\s*|\s+)(?:(?:tome|vol(?:ume)?\.?|t\.?|n°|#)\s*)?(\d{1,3})(?!\d)(?:\s*[:.,–-].*)?$/i);
  if (m && +m[2] > 0 && +m[2] <= 200) return { base: m[1].split(/\s:\s/)[0].replace(/[\s.,:–-]+$/, ''), n: +m[2], title: t };
  return { base: null, n: null, title: t };
}
async function biblioFetch(name, prog) {
  const q = `bib.author all "${name.replace(/"/g, '')}" and bib.doctype any "a"`, DC = 'http://purl.org/dc/elements/1.1/', SRW = 'http://www.loc.gov/zing/srw/', out = [];
  let total = 1, start = 1;
  while (start <= total && start <= 400) {
    const r = await fetch(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=50&startRecord=${start}&query=${encodeURIComponent(q)}`);
    const x = new DOMParser().parseFromString(await r.text(), 'text/xml');
    total = +(x.getElementsByTagNameNS(SRW, 'numberOfRecords')[0]?.textContent || 0);
    const recs = [...x.getElementsByTagNameNS(SRW, 'recordData')]; if (!recs.length) break;
    for (const rec of recs) {
      const g = t => [...rec.getElementsByTagNameNS(DC, t)].map(e => e.textContent.trim());
      const title = g('title')[0]; if (!title) continue;
      out.push({ title, year: +(g('date')[0] || '').slice(0, 4) || 0, publisher: (g('publisher')[0] || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^.*?:\s*/, ''), isbn: (g('identifier').find(i => /^ISBN/.test(i)) || '').replace(/\D/g, '') });
    }
    start += 50; if (prog) prog(Math.min(start - 1, total), total);
  }
  return { items: out, total };
}
function biblioBuild(items, display) {
  // regroupe en séries (≥ 2 tomes distincts) et œuvres seules ; une entrée par œuvre/tome
  const raw = items.map(i => ({ ...i, ...biblioSplit(i.title) }));
  const perBase = new Map(); raw.forEach(r => { if (r.base) { const k = norm(r.base); (perBase.get(k) || perBase.set(k, new Set()).get(k)).add(r.n); } });
  const entries = new Map();
  for (const r of raw) {
    const isSer = r.base && perBase.get(norm(r.base)).size >= 2, key = isSer ? 'S|' + norm(r.base) + '|' + r.n : 'B|' + norm(r.title);
    if (!norm(r.title) || /vivre card|calendrier|puzzle|poster|goodies|agenda|carnet de notes|jeu de cartes/i.test(r.title)) continue;
    const e = entries.get(key); if (!e) entries.set(key, { key, ser: isSer ? r.base : null, n: isSer ? r.n : null, title: r.title, year: r.year, publisher: r.publisher, isbns: r.isbn ? [r.isbn] : [] });
    else { if (r.isbn && !e.isbns.includes(r.isbn)) e.isbns.push(r.isbn); if (r.year && (!e.year || r.year < e.year)) e.year = r.year; if (!e.publisher && r.publisher) e.publisher = r.publisher; }
  }
  // ce que j'ai
  const ownIsbn = new Set(), wishIsbn = new Set(), ownT = new Map(), wishT = new Map(), ownTitle = new Set(), wishTitle = new Set();
  for (const b of state.books) {
    if (isHidden(b)) continue; const wish = b.status === 'wish';
    if (b.isbn) (wish ? wishIsbn : ownIsbn).add(b.isbn.replace(/\D/g, ''));
    const sn = seriesById(b.seriesId)?.name, sp = sn ? { base: sn, n: b.tome } : biblioSplit(b.title);
    if (sp.base && sp.n) { const m = wish ? wishT : ownT, k = norm(sp.base); (m.get(k) || m.set(k, new Set()).get(k)).add(sp.n); }
    (wish ? wishTitle : ownTitle).add(norm(b.title));
  }
  const near = (set, t) => { if (set.has(t)) return true; if (t.length < 12) return false; for (const s of set) if (s.length >= 12 && (s.includes(t) || t.includes(s))) return true; return false; };
  for (const e of entries.values()) {
    const nt = norm(e.title);
    e.owned = e.isbns.some(i => ownIsbn.has(i)) || (e.ser ? ownT.get(norm(e.ser))?.has(e.n) : near(ownTitle, nt));
    e.wish = !e.owned && (e.isbns.some(i => wishIsbn.has(i)) || (e.ser ? wishT.get(norm(e.ser))?.has(e.n) : near(wishTitle, nt)));
  }
  return [...entries.values()];
}
async function vBiblio() {
  const name = biblioName; if (!name) { tab = 'library'; return render(); }
  view.innerHTML = `<div class="row"><h2 style="flex:3">📚 ${esc(name)}</h2><button class="ghost" id="bb-back" style="flex:0;white-space:nowrap">← Retour</button></div><p class="mut" id="bb-p">Recherche dans le catalogue de la BnF…</p>`;
  $('#bb-back').onclick = () => { tab = 'library'; authorF = name; render(); };
  let data = biblioCache[name];
  if (!data) {
    try { data = biblioCache[name] = await biblioFetch(name, (a, t) => { const p = $('#bb-p'); if (p) p.textContent = `Catalogue de la BnF : ${a} / ${t} notices…`; }); }
    catch (e) { const p = $('#bb-p'); if (p) p.textContent = 'Catalogue indisponible (connexion ?). Réessaie plus tard.'; return; }
  }
  if (tab !== 'biblio' || biblioName !== name) return;
  const list = biblioBuild(data.items, name);
  const series = new Map(), alone = [];
  list.forEach(e => { if (e.ser) { const k = norm(e.ser); (series.get(k) || series.set(k, { name: e.ser, e: [] }).get(k)).e.push(e); } else alone.push(e); });
  const sers = [...series.values()].sort((a, b) => b.e.length - a.e.length); sers.forEach(s => s.e.sort((a, b) => a.n - b.n));
  alone.sort((a, b) => (b.year || 0) - (a.year || 0));
  const nOwn = list.filter(e => e.owned).length, nWish = list.filter(e => e.wish).length, miss = list.filter(e => !e.owned && !e.wish);
  const cb = e => `<label class="bbc ${e.owned ? 'own' : e.wish ? 'wsh' : ''}" title="${esc(e.title)}${e.year ? ' (' + e.year + ')' : ''}"><input type="checkbox" data-k="${esc(e.key)}" ${e.owned ? 'checked disabled' : e.wish ? 'disabled' : biblioSel.has(e.key) ? 'checked' : ''}>${e.ser ? 'T' + e.n : esc(e.title)}${e.wish ? ' ♡' : ''}${!e.ser && e.year ? ` <span class="mut">${e.year}</span>` : ''}</label>`;
  view.innerHTML = `<div class="row"><h2 style="flex:3">📚 ${esc(name)}</h2><button class="ghost" id="bb-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <p class="mut">${list.length} œuvre(s)/tome(s) trouvé(s) dans le catalogue de la BnF${data.total > 400 ? ` (les 400 notices les plus récentes sur ${data.total})` : ''} · <b>${nOwn}</b> que tu as · <b>${nWish}</b> déjà souhaité(s) · <b>${miss.length}</b> manquant(s). Coche ce que tu veux, puis ajoute à ta wishlist.</p>
    <div class="row" style="margin:8px 0"><button class="ghost" id="bb-all">Cocher tous les manquants (${miss.length})</button><button class="ghost" id="bb-none">Décocher</button><button class="primary" id="bb-add">♡ Ajouter à la wishlist (<span id="bb-n">${biblioSel.size}</span>)</button></div>
    ${sers.map(s => { const o = s.e.filter(e => e.owned).length, w = s.e.filter(e => e.wish).length, m = s.e.length - o - w; return `<details class="card bbs" ${m && m < 40 ? 'open' : ''}><summary><b>${esc(s.name)}</b> <span class="mut">${s.e.length} tomes · ${o} possédés${w ? ' · ' + w + ' souhaités' : ''} · ${m} manquants</span> ${m ? `<button class="ghost bbsel" data-ser="${esc(norm(s.name))}" style="flex:0;padding:2px 8px">cocher les manquants</button>` : ''}</summary><div class="bbg">${s.e.map(cb).join('')}</div></details>`; }).join('')}
    ${alone.length ? `<h3>Œuvres seules</h3><div class="card bbg">${alone.map(cb).join('')}</div>` : ''}
    <p class="mut">Source : catalogue général de la BnF (éditions publiées en France). Les titres peuvent comporter des éditions spéciales ou des produits dérivés.</p>`;
  const upd = () => { const n = $('#bb-n'); if (n) n.textContent = biblioSel.size; };
  $('#bb-back').onclick = () => { tab = 'library'; authorF = name; render(); };
  view.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { if (i.checked) biblioSel.add(i.dataset.k); else biblioSel.delete(i.dataset.k); upd(); });
  const setAll = (es, on) => { es.forEach(e => on ? biblioSel.add(e.key) : biblioSel.delete(e.key)); view.querySelectorAll('input[data-k]:not(:disabled)').forEach(i => { i.checked = biblioSel.has(i.dataset.k); }); upd(); };
  $('#bb-all').onclick = () => setAll(miss, true); $('#bb-none').onclick = () => setAll(miss, false);
  view.querySelectorAll('.bbsel').forEach(b => b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); setAll(miss.filter(e => e.ser && norm(e.ser) === b.dataset.ser), true); });
  $('#bb-add').onclick = () => {
    const chosen = list.filter(e => biblioSel.has(e.key) && !e.owned && !e.wish); if (!chosen.length) return toast('Coche d’abord des livres manquants');
    undoBegin([]); const raw = biblioRaw(name), now = new Date().toISOString(), kinds = new Map();
    state.books.forEach(b => { if (b.kind && (b.authors || '').includes(raw)) kinds.set(b.kind, (kinds.get(b.kind) || 0) + 1); });
    const kind = [...kinds].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    for (const e of chosen) {
      const s = e.ser ? getOrCreateSeries(e.ser) : null;
      state.books.push({ id: uid(), title: e.ser ? `${e.ser} T${e.n}` : e.title, authors: raw, seriesId: s ? s.id : null, tome: e.ser ? e.n : null, isbn: e.isbns[0] || null, status: 'wish', publisher: e.publisher || null, pubdate: e.year ? String(e.year) : null, kind, addedAt: now, extra: { src: { wish: 'BnF' } } });
    }
    biblioSel = new Set(); undoEnd(`${chosen.length} livre(s) ajouté(s) à la wishlist`); save(); toast(`${chosen.length} livre(s) ajouté(s) à ta wishlist ♡`); vBiblio();
  };
}

/* ---------- Progression des séries, tomes manquants → wishlist ---------- */
let _sb = { v: -1, n: -1, m: null };
function seriesBooks() {
  if (_sb.m && _sb.v === saveVer && _sb.n === state.books.length) return _sb.m;
  const m = new Map(); for (const b of state.books) if (b.seriesId && !isHidden(b)) (m.get(b.seriesId) || m.set(b.seriesId, []).get(b.seriesId)).push(b);
  _sb = { v: saveVer, n: state.books.length, m }; return m;
}
function seriesProgress(s) {
  const bs = (seriesBooks().get(s.id) || []).filter(b => b.tome);
  const own = bs.filter(b => b.status !== 'wish'), ownT = new Set(own.map(b => +b.tome));
  const read = own.filter(b => b.status === 'read').map(b => +b.tome), lastRead = read.length ? Math.max(...read) : 0;
  const max = Math.max(s.total || 0, ...ownT, 0);
  const cand = own.filter(b => b.status !== 'read').sort((a, b) => a.tome - b.tome);
  const nextBook = cand.find(b => b.tome > lastRead) || cand[0] || null;
  return { own: ownT.size, max, lastRead, nextBook, next: nextBook ? +nextBook.tome : null, nextMissing: lastRead && !ownT.has(lastRead + 1) && (!max || lastRead + 1 <= max) ? lastRead + 1 : null };
}
function progressLine(s) {
  const p = seriesProgress(s); if (!p.own) return '';
  const nx = p.next ? `prochain à lire : <b>T${p.next}</b>` : p.nextMissing ? `tome suivant <b>T${p.nextMissing}</b> pas encore possédé` : p.lastRead ? 'à jour dans ta lecture ✔' : '';
  return `<div class="mut" style="font-size:.85rem;margin:4px 0">${p.own}/${p.max || '?'} tomes possédés${p.lastRead ? ' · dernier lu : T' + p.lastRead : ''}${nx ? ' · ' + nx : ''}</div>`;
}
function wishMissing(s) {
  const wished = new Set((seriesBooks().get(s.id) || []).filter(b => b.status === 'wish').map(b => +b.tome));
  const tomes = tomesAAcheter(s).filter(n => !wished.has(n)); if (!tomes.length) return toast('Rien à ajouter : tout est déjà possédé ou souhaité');
  if (tomes.length > 25 && !confirm(`Ajouter ${tomes.length} tomes de « ${s.name} » à ta wishlist ?`)) return;
  const own = (seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish'), top = f => { const c = new Map(); own.forEach(b => b[f] && c.set(b[f], (c.get(b[f]) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || null; };
  const authors = top('authors'), kind = top('kind'), publisher = top('publisher'), now = new Date().toISOString();
  undoBegin([]);
  for (const n of tomes.slice(0, 200)) { const f = (s.found || []).find(x => x.tome === n); state.books.push({ id: uid(), title: `${s.name} T${n}`, authors, seriesId: s.id, tome: n, status: 'wish', kind, publisher, isbn: (f && f.isbn) || '', pubdate: (f && f.date) || '', addedAt: now, extra: { src: { wish: f ? 'sorties détectées' : 'tomes manquants' } } }); }
  undoEnd(`${Math.min(200, tomes.length)} tome(s) ajouté(s) à la wishlist`); save(); toast(`${Math.min(200, tomes.length)} tome(s) ajouté(s) à ta wishlist ♡`); render();
}

/* ---------- Doublons : comparer côte à côte ---------- */
let dupLim = 25;
function dupGroups() {
  const books = state.books.filter(b => !isHidden(b) && !(b.extra && b.extra.nodup)), par = new Map();
  const find = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) par.set(ra, rb); };
  const seen = new Map(), key = (k, id) => { if (seen.has(k)) join(seen.get(k), id); else seen.set(k, id); };
  for (const b of books) {
    par.set(b.id, b.id);
    const isbn = (b.isbn || '').replace(/\D/g, ''); if (isbn.length >= 10) key('i' + isbn, b.id);
    const t = norm(b.title); if (t) key('t' + t + '|' + norm(b.authors), b.id);
    if (b.seriesId && b.tome) key('s' + b.seriesId + ':' + b.tome, b.id);
  }
  const g = new Map(); for (const b of books) { const r = find(b.id); (g.get(r) || g.set(r, []).get(r)).push(b); }
  const sc = b => bookScore(b) + (b.calibreId ? 3 : 0);
  return [...g.values()].filter(a => a.length > 1).map(a => a.sort((x, y) => sc(y) - sc(x))).sort((a, b) => (seriesById(a[0].seriesId)?.name || a[0].title).localeCompare(seriesById(b[0].seriesId)?.name || b[0].title, 'fr'));
}
function keepBook(group, keepId) {
  const k = group.find(b => b.id === keepId); if (!k) return;
  for (const o of group) {
    if (o.id === k.id) continue;
    for (const f of ['cover', 'summary', 'pages', 'pubdate', 'publisher', 'isbn', 'kind', 'authors', 'review', 'startDate']) if (!k[f] && o[f]) k[f] = o[f];
    if (o.fav && !k.fav) k.fav = 1; if (o.rating && !k.rating) k.rating = o.rating;
    if (o.status === 'read' && k.status !== 'read') { k.status = 'read'; if (!k.endDate && o.endDate) k.endDate = o.endDate; }
    if (o.status === 'reading' && k.status === 'toread') { k.status = 'reading'; if (!k.page && o.page) k.page = o.page; }
    o.extra = Object.assign({}, o.extra || {}, { hidden: true });
  }
}
function vDups() {
  const groups = dupGroups();
  view.innerHTML = `<div class="row"><h2 style="flex:3">Doublons (${groups.length})</h2><button class="ghost" id="dp-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <p class="mut">Compare les fiches et garde la bonne : les autres sont <b>masquées</b> (jamais supprimées, filtre « Masqués » pour les retrouver) et ce qui manquait à la fiche gardée (couverture, résumé, lecture…) y est repris. Calibre n’est pas touché.</p>
    ${groups.length ? `<div class="row"><button class="ghost" id="dp-auto">Garder automatiquement la fiche conseillée pour les ${groups.length} groupes</button></div>` : '<p>Aucun doublon 🎉</p>'}
    ${groups.slice(0, dupLim).map((g, gi) => `<div class="card dpg"><div class="mut">${esc(seriesById(g[0].seriesId)?.name || g[0].title)}${g[0].tome ? ' · T' + g[0].tome : ''}</div>
      <div class="dprow">${g.map((b, j) => `<div class="dpc ${j === 0 ? 'rec' : ''}"><div class="dpcv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}"></div>
        <div class="dpt"><b>${esc(b.title)}</b>${j === 0 ? ' <span class="chip soon">conseillée</span>' : ''}</div>
        <div class="mut">${esc(authorsText(b))}</div>
        <div class="mut">${[b.tome ? 'T' + b.tome : '', b.publisher, b.pubdate && b.pubdate.slice(0, 4), b.isbn].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="mut">${b.calibreId ? '📚 Calibre' : '✎ Site'} · ${STATUS[b.status] || ''}${b.fav ? ' · ♥' : ''}${b.tags ? ' · ' + esc(b.tags.split(',').slice(-3).join(',')) : ''}</div>
        <button class="primary" data-keep="${gi}:${b.id}">Garder celle-ci</button></div>`).join('')}</div>
      <button class="ghost" data-both="${gi}" style="margin-top:8px">Ce ne sont pas des doublons (garder les deux)</button></div>`).join('')}
    ${groups.length > dupLim ? `<button class="ghost" id="dp-more" style="width:100%;margin:10px 0">Afficher plus (${groups.length - dupLim})</button>` : ''}`;
  $('#dp-back').onclick = () => { tab = 'library'; render(); };
  if ($('#dp-more')) $('#dp-more').onclick = () => { dupLim += 25; vDups(); };
  if ($('#dp-auto')) $('#dp-auto').onclick = () => { if (!confirm(`Garder la fiche conseillée et masquer les autres pour ${groups.length} groupes ?`)) return; undoBegin(groups.flat()); groups.forEach(g => keepBook(g, g[0].id)); undoEnd(`${groups.length} groupes de doublons traités`); save(); toast('Doublons traités'); vDups(); };
  view.querySelectorAll('[data-keep]').forEach(b => b.onclick = () => { const [gi, id] = b.dataset.keep.split(':'); undoBegin(groups[+gi]); keepBook(groups[+gi], id); undoEnd('Doublon masqué'); save(); toast('Fiche gardée, doublon masqué'); vDups(); });
  view.querySelectorAll('[data-both]').forEach(b => b.onclick = () => { undoBegin(groups[+b.dataset.both]); groups[+b.dataset.both].forEach(x => x.extra = Object.assign({}, x.extra || {}, { nodup: true })); undoEnd('Pas des doublons'); save(); toast('Noté : ce ne sont pas des doublons'); vDups(); });
}

/* ---------- Liste de courses (wishlist) ---------- */
function vShop() {
  const wish = state.books.filter(b => b.status === 'wish' && !isHidden(b)), groups = new Map();
  wish.forEach(b => { const n = seriesById(b.seriesId)?.name || 'Autres livres'; (groups.get(n) || groups.set(n, []).get(n)).push(b); });
  const names = [...groups.keys()].sort((a, b) => (a === 'Autres livres') - (b === 'Autres livres') || a.localeCompare(b, 'fr'));
  names.forEach(n => groups.get(n).sort((a, b) => (a.tome || 0) - (b.tome || 0) || a.title.localeCompare(b.title, 'fr')));
  const total = wish.reduce((a, b) => a + (+(b.extra && b.extra.price) || 0), 0);
  const q = b => encodeURIComponent(b.isbn || b.title + ' ' + (b.authors || '').split(/[,&]/)[0]);
  const links = b => `<a href="https://www.bdfugue.com/a/?ean=${esc((b.isbn || '').replace(/\D/g, ''))}" target="_blank" rel="noopener" class="${b.isbn ? '' : 'off'}">BDfugue</a><a href="https://www.fnac.com/SearchResult/ResultList.aspx?Search=${q(b)}" target="_blank" rel="noopener">Fnac</a><a href="https://www.decitre.fr/rechercher/result?q=${q(b)}" target="_blank" rel="noopener">Decitre</a><a href="https://www.amazon.fr/s?k=${q(b)}" target="_blank" rel="noopener">Amazon</a>`;
  view.innerHTML = `<div class="row noprint"><h2 style="flex:3">🛒 Liste de courses</h2><button class="ghost" id="sh-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <p class="mut noprint">${wish.length} livre(s) souhaité(s). Coche « acheté » quand c’est fait : le livre passe dans ta bibliothèque. Les prix sont à saisir toi-même (les librairies ne les donnent pas automatiquement).</p>
    <div class="row noprint"><button class="ghost" id="sh-print">🖨 Imprimer / PDF</button><button class="ghost" id="sh-copy">Copier la liste</button><b style="flex:1;text-align:right" id="sh-total">Total estimé : ${total.toFixed(2).replace('.', ',')} €</b></div>
    ${names.map(n => `<div class="card shg"><b>${esc(n)}</b> <span class="mut">${groups.get(n).length}</span>${groups.get(n).map(b => `<div class="shr"><label class="shl"><input type="checkbox" data-buy="${b.id}"> <span>${esc(b.tome && seriesById(b.seriesId) ? 'T' + b.tome + (b.title.replace(seriesById(b.seriesId).name, '').trim() && !/^T?\d+$/i.test(b.title.replace(seriesById(b.seriesId).name, '').trim()) ? ' · ' + b.title.replace(seriesById(b.seriesId).name, '').trim() : '') : b.title)}</span></label>
      <span class="mut shi">${esc(b.isbn || '')}${b.pubdate && b.pubdate > new Date().toISOString().slice(0, 10) ? ' · sort le ' + esc(b.pubdate) : ''}</span><input class="shp noprint-in" type="number" step="0.01" min="0" placeholder="€" data-price="${b.id}" value="${(b.extra && b.extra.price) || ''}"><span class="shk noprint">${links(b)}</span></div>`).join('')}</div>`).join('') || '<p class="mut">Ta wishlist est vide. Ajoute des tomes manquants depuis « Séries » ou une bibliographie d’auteur.</p>'}`;
  $('#sh-back').onclick = () => { tab = 'series'; render(); };
  $('#sh-print').onclick = () => window.print();
  $('#sh-copy').onclick = async () => {
    const t = names.map(n => n + '\n' + groups.get(n).map(b => `  [ ] ${b.tome ? 'T' + b.tome + ' ' : ''}${b.tome ? '' : b.title}${b.isbn ? ' (' + b.isbn + ')' : ''}${b.extra && b.extra.price ? ' – ' + b.extra.price + ' €' : ''}`).join('\n')).join('\n\n');
    try { await navigator.clipboard.writeText(t); toast('Liste copiée'); } catch (e) { toast('Copie impossible'); }
  };
  view.querySelectorAll('[data-buy]').forEach(c => c.onchange = () => { const b = state.books.find(x => x.id === c.dataset.buy); if (!c.checked) return; undoBegin([b]); b.status = 'toread'; undoEnd('Livre acheté'); save(); toast('Ajouté à ta bibliothèque ✔'); vShop(); });
  view.querySelectorAll('[data-price]').forEach(i => i.onchange = () => { const b = state.books.find(x => x.id === i.dataset.price); b.extra = Object.assign({}, b.extra || {}); if (+i.value > 0) b.extra.price = +i.value; else delete b.extra.price; save(); const t = state.books.filter(x => x.status === 'wish' && !isHidden(x)).reduce((a, x) => a + (+(x.extra && x.extra.price) || 0), 0); $('#sh-total').textContent = 'Total estimé : ' + t.toFixed(2).replace('.', ',') + ' €'; });
}

/* ---------- Accueil : reprendre où j'en étais ---------- */
function resumeHTML() {
  const rows = [];
  for (const s of state.series) {
    const bs = seriesBooks().get(s.id); if (!bs) continue;
    const reads = bs.filter(b => b.status === 'read' && b.tome); if (!reads.length) continue;
    const last = reads.map(b => b.endDate || b.startDate || '').sort().pop() || '';
    const p = seriesProgress(s); if (!p.next && !p.nextMissing) continue;
    rows.push({ s, p, last });
  }
  rows.sort((a, b) => b.last.localeCompare(a.last)); const top = rows.slice(0, 6); if (!top.length) return '';
  return `<h2>Reprendre où j’en étais</h2>` + top.map(({ s, p }) => `<div class="card" ${p.nextBook ? `data-resume="${p.nextBook.id}"` : `data-go="series"`} style="cursor:pointer"><b>${esc(s.name)}</b> <span class="mut">dernier lu : T${p.lastRead}</span><div>${p.next ? `→ prochain : <b>T${p.next}</b>` : `→ <b>T${p.nextMissing}</b> <span class="mut">pas encore possédé</span>`}</div></div>`).join('');
}

/* ---------- Séries presque terminées ---------- */
function almostList() {
  const out = [];
  for (const s of state.series) {
    const bs = seriesBooks().get(s.id); if (!bs) continue;
    const p = seriesProgress(s); if (p.own < 2) continue;
    const wished = new Set(bs.filter(b => b.status === 'wish').map(b => +b.tome));
    const miss = missingTomes(s); if (!miss.length || miss.length > 2) continue;
    const up = upcoming(s).filter(f => f.future).map(f => f.tome);
    const real = miss.filter(n => !up.includes(n));
    if (!real.length) continue;
    out.push({ s, p, miss: real, wished: real.filter(n => wished.has(n)), known: !!s.total });
  }
  return out.sort((a, b) => a.miss.length - b.miss.length || b.p.own - a.p.own || a.s.name.localeCompare(b.s.name, 'fr'));
}
function vAlmost() {
  const list = almostList();
  view.innerHTML = `<div class="row"><h2 style="flex:3">🎯 Séries presque terminées (${list.length})</h2><button class="ghost" id="al-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <p class="mut">Séries où il ne manque que 1 ou 2 tomes : les plus faciles à compléter d’abord.${list.some(x => !x.known) ? ' Quand le nombre total de tomes est inconnu, le site se base sur le dernier tome que tu possèdes.' : ''}</p>
    ${list.map(({ s, p, miss, wished, known }) => `<div class="card" data-s="${s.id}"><b>${esc(s.name)}</b> <span class="mut">${p.own}/${p.max} tomes${known ? '' : ' (total inconnu)'}</span>
      <div class="chips">${miss.map(n => `<span class="chip miss">T${n}${wished.includes(n) ? ' ♡' : ''}</span>`).join('')}</div>
      <div class="row" style="margin-top:8px">${miss.length > wished.length ? `<button class="ghost" data-wish="${s.id}">♡ Ajouter à la wishlist</button>` : '<span class="mut">déjà dans ta wishlist ♡</span>'}<button class="ghost" data-edit="${s.id}">Ouvrir la série</button></div></div>`).join('') || '<p class="mut">Aucune série n’est à 1 ou 2 tomes d’être complète pour l’instant.</p>'}`;
  $('#al-back').onclick = () => { tab = 'home'; render(); };
  view.querySelectorAll('[data-wish]').forEach(b => b.onclick = () => { wishMissing(seriesById(b.dataset.wish)); });
  view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editSeries(seriesById(b.dataset.edit)));
}

/* ---------- Que lire ensuite ? ---------- */
let pickKind = 'all', pickMood = 'any', pickId = null, pickSkip = new Set();
function pickCandidates() {
  const sb = seriesBooks();
  let c = state.books.filter(b => b.status === 'toread' && !isHidden(b) && !(b.extra && b.extra.removed) && (pickKind === 'all' || b.kind === pickKind));
  const started = s => (sb.get(s) || []).some(x => x.status === 'read' || x.status === 'reading');
  if (pickMood === 'next') c = c.filter(b => b.seriesId && started(b.seriesId) && seriesProgress(seriesById(b.seriesId)).nextBook === b);
  else if (pickMood === 'new') c = c.filter(b => !b.seriesId ? true : !started(b.seriesId) && (!b.tome || b.tome <= 1 || b.tome === Math.min(...(sb.get(b.seriesId) || []).filter(x => x.tome && x.status !== 'wish').map(x => +x.tome))));
  else if (pickMood === 'short') c = c.filter(b => b.pages ? b.pages <= 250 : false);
  return c;
}
function vPick() {
  const cands = pickCandidates(), pool = cands.filter(b => !pickSkip.has(b.id));
  let b = pickId && pool.find(x => x.id === pickId); if (!b && pool.length) { b = pool[Math.floor(Math.random() * pool.length)]; pickId = b.id; }
  const moods = { any: 'Au hasard', next: 'Suite d’une série en cours', new: 'Découverte', short: 'Court (≤ 250 p.)' };
  view.innerHTML = `<div class="row"><h2 style="flex:3">🎲 Que lire ensuite ?</h2><button class="ghost" id="pk-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <div class="mut">Humeur</div><div class="filters">${Object.entries(moods).map(([k, l]) => `<button class="ghost ${pickMood === k ? 'on' : ''}" data-mood="${k}">${l}</button>`).join('')}</div>
    <div class="mut">Genre</div><div class="filters">${[['all', 'Tous'], ...Object.entries(KINDS)].map(([k, l]) => `<button class="ghost ${pickKind === k ? 'on' : ''}" data-pk="${k}">${l}</button>`).join('')}</div>
    <p class="mut">${cands.length} livre(s) non lu(s) correspondent.</p>
    ${b ? `<div class="card pkc"><div class="pkcv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}"></div>
      <div style="flex:1;min-width:0"><h2 style="margin:0">${esc(b.title)}</h2><div class="mut">${esc(authorsText(b))}${seriesById(b.seriesId) ? ' · ' + esc(seriesById(b.seriesId).name) : ''}${b.tome ? ' T' + b.tome : ''}${b.pages ? ' · ' + b.pages + ' p.' : ''}${b.kind ? ' · ' + KINDS[b.kind] : ''}</div>
      <p style="max-height:9em;overflow:auto">${esc((b.summary || 'Pas de résumé.').slice(0, 700))}</p>
      <div class="row"><button class="primary" id="pk-go">📖 Je le commence</button><button class="ghost" id="pk-open">Ouvrir la fiche</button><button class="ghost" id="pk-next">🎲 Un autre</button></div></div></div>` : '<p>Rien à proposer avec ces choix. Essaie une autre humeur ou un autre genre.</p>'}`;
  $('#pk-back').onclick = () => { tab = 'home'; render(); };
  view.querySelectorAll('[data-mood]').forEach(x => x.onclick = () => { pickMood = x.dataset.mood; pickId = null; pickSkip.clear(); vPick(); });
  view.querySelectorAll('[data-pk]').forEach(x => x.onclick = () => { pickKind = x.dataset.pk; pickId = null; pickSkip.clear(); vPick(); });
  if (b) {
    $('#pk-next').onclick = () => { pickSkip.add(b.id); if (pickSkip.size >= cands.length) pickSkip.clear(); pickId = null; vPick(); };
    $('#pk-open').onclick = () => editBook(b);
    $('#pk-go').onclick = () => { b.status = 'reading'; b.startDate = b.startDate || new Date().toISOString().slice(0, 10); save(); toast('Bonne lecture ! Il est « En cours »'); pickId = null; tab = 'tracking'; render(); };
  }
}

/* ---------- Bilan de l'année ---------- */
let wrapY = new Date().getFullYear();
function wrapData(Y) {
  const read = state.books.filter(b => b.status === 'read' && !isHidden(b) && (b.endDate || '').startsWith(String(Y)));
  const pages = pagesLues(d => d.startsWith(String(Y)), read), months = Array(12).fill(0); read.forEach(b => { const i = +b.endDate.slice(5, 7) - 1; if (i >= 0) months[i]++; });
  const cnt = (f) => { const m = new Map(); read.forEach(b => { const v = f(b); if (v) m.set(v, (m.get(v) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  const MN = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const bm = months.indexOf(Math.max(...months));
  const longest = read.filter(b => b.pages).sort((a, b) => b.pages - a.pages)[0];
  const sers = new Set(read.filter(b => b.seriesId).map(b => b.seriesId));
  const done = [...sers].filter(id => { const s = seriesById(id); if (!s) return false; const bs = (seriesBooks().get(id) || []).filter(b => b.tome && b.status !== 'wish'); return bs.length && bs.every(b => b.status === 'read') && !missingTomes(s).length; });
  return { read, pages, authors: cnt(b => authorsDisp(b)[0]).slice(0, 5), kinds: cnt(b => KINDS[b.kind] || 'Autre'), bestMonth: months[bm] ? { name: MN[bm], n: months[bm] } : null, longest, nSeries: sers.size, done: done.map(id => seriesById(id).name) };
}
function wrapText(Y, d) {
  return `📚 Mon année de lecture ${Y}\n${d.read.length} livre(s) lu(s) · ${d.pages} pages${d.nSeries ? ' · ' + d.nSeries + ' série(s)' : ''}\n` +
    (d.authors.length ? 'Auteurs préférés : ' + d.authors.map(a => `${a[0]} (${a[1]})`).join(', ') + '\n' : '') +
    (d.kinds.length ? 'Genres : ' + d.kinds.map(a => `${a[0]} ${a[1]}`).join(', ') + '\n' : '') +
    (d.bestMonth ? `Meilleur mois : ${d.bestMonth.name} (${d.bestMonth.n} livres)\n` : '') +
    (d.longest ? `Le plus long : ${d.longest.title} (${d.longest.pages} p.)\n` : '') +
    (d.done.length ? 'Séries terminées : ' + d.done.slice(0, 8).join(', ') + '\n' : '');
}
function vWrap() {
  const Y = wrapY, d = wrapData(Y), COL = ['#e85d9a', '#5b8def', '#f2b84b', '#4fc3a1', '#a78bfa', '#8892a6'];
  view.innerHTML = `<div class="row noprint"><button class="ghost" id="wr-p" style="flex:0">◀</button><h2 style="text-align:center;margin:0;flex:3">🎁 Bilan ${Y}</h2><button class="ghost" id="wr-n" style="flex:0">▶</button><button class="ghost" id="wr-back" style="flex:0;white-space:nowrap">← Retour</button></div>
    <div class="wrapbox"><div class="wraphead"><div class="wbig">${d.read.length}</div><div>livre${d.read.length > 1 ? 's' : ''} lu${d.read.length > 1 ? 's' : ''} en ${Y}</div></div>
    <div class="tiles"><div class="tile"><b>${d.pages}</b><span>pages</span></div><div class="tile"><b>${d.read.length ? Math.round(d.pages / d.read.length) : 0}</b><span>pages par livre</span></div><div class="tile"><b>${d.nSeries}</b><span>séries</span></div><div class="tile"><b>${d.done.length}</b><span>séries terminées</span></div></div>
    ${d.bestMonth ? `<p>📅 Ton meilleur mois : <b>${d.bestMonth.name}</b> (${d.bestMonth.n} livres)</p>` : ''}
    ${d.longest ? `<p>📏 Le plus long : <b>${esc(d.longest.title)}</b> (${d.longest.pages} pages)</p>` : ''}
    ${d.authors.length ? `<h3>❤ Auteurs préférés</h3>${d.authors.map(([n, c]) => `<div class="hb"><span class="hl">${esc(n)}</span><div class="ht"><i style="width:${c / d.authors[0][1] * 100}%"></i></div><b>${c}</b></div>`).join('')}` : ''}
    ${d.kinds.length ? `<h3>Genres</h3><div>${d.kinds.map(([n, c], i) => `<span class="chip" style="border-color:${COL[i % 6]}"><i class="dot" style="background:${COL[i % 6]}"></i>${esc(n)} ${c}</span>`).join(' ')}</div>` : ''}
    ${d.done.length ? `<h3>✔ Séries terminées</h3><p>${d.done.slice(0, 12).map(esc).join(' · ')}</p>` : ''}
    ${d.read.length ? `<h3>Tous les livres lus</h3><div class="wrapgrid">${d.read.slice().sort((a, b) => a.endDate.localeCompare(b.endDate)).slice(0, 60).map(b => `<div title="${esc(b.title)}" class="wcv" style="${coverOf(b) ? `background-image:url('${esc(coverOf(b))}')` : ''}">${coverOf(b) ? '' : esc(b.title)}</div>`).join('')}</div>${d.read.length > 60 ? `<p class="mut">… et ${d.read.length - 60} autres</p>` : ''}` : '<p class="mut">Aucun livre marqué « Lu » avec une date de fin cette année-là.</p>'}</div>
    <div class="row noprint" style="margin-top:12px"><button class="primary" id="wr-share">Partager</button><button class="ghost" id="wr-copy">Copier le texte</button><button class="ghost" id="wr-print">🖨 Imprimer / PDF</button></div>`;
  $('#wr-p').onclick = () => { wrapY--; vWrap(); }; $('#wr-n').onclick = () => { wrapY++; vWrap(); }; $('#wr-back').onclick = () => { tab = 'stats'; render(); };
  $('#wr-print').onclick = () => window.print();
  $('#wr-copy').onclick = async () => { try { await navigator.clipboard.writeText(wrapText(Y, d)); toast('Texte copié'); } catch (e) { toast('Copie impossible'); } };
  $('#wr-share').onclick = async () => { const t = wrapText(Y, d); if (navigator.share) { try { await navigator.share({ title: `Bilan de lecture ${Y}`, text: t }); } catch (e) {} } else { try { await navigator.clipboard.writeText(t); toast('Partage indisponible ici : texte copié'); } catch (e) { toast('Partage indisponible'); } } };
}

/* ---------- Annuler la dernière action ---------- */
const UNDO = []; let _u = null, _undoT = null;
function undoBegin(books) { _u = { snaps: books.map(b => [b.id, JSON.stringify(b)]), bl: state.books.length, sl: state.series.length }; }
function undoEnd(label) {
  if (!_u) return;
  UNDO.push({ label, snaps: _u.snaps, addedB: state.books.slice(_u.bl).map(b => b.id), addedS: state.series.slice(_u.sl).map(s => s.id) });
  if (UNDO.length > 8) UNDO.shift(); _u = null; showUndo();
}
function showUndo() {
  let p = document.getElementById('undo'); const last = UNDO[UNDO.length - 1];
  if (!last) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement('div'); p.id = 'undo'; document.body.appendChild(p); }
  p.innerHTML = `<button id="undo-b">↶ Annuler : ${esc(last.label)}</button><button id="undo-x" title="Masquer">✕</button>`;
  $('#undo-b').onclick = undoLast; $('#undo-x').onclick = () => p.remove();
  clearTimeout(_undoT); _undoT = setTimeout(() => { const q = document.getElementById('undo'); if (q) q.remove(); }, 90000);
}
function undoLast() {
  const u = UNDO.pop(); if (!u) return toast('Rien à annuler');
  const ids = new Set(u.addedB); if (ids.size) state.books = state.books.filter(b => !ids.has(b.id));
  for (const [id, json] of u.snaps) { const b = state.books.find(x => x.id === id); if (!b) continue; Object.keys(b).forEach(k => delete b[k]); Object.assign(b, JSON.parse(json)); }
  if (u.addedS.length) { const used = new Set(state.books.map(b => b.seriesId)); state.series = state.series.filter(s => !u.addedS.includes(s.id) || used.has(s.id)); }
  save(); toast('Annulé : ' + u.label); showUndo(); render();
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && UNDO.length) { e.preventDefault(); undoLast(); } });

/* ---------- Contrôle de santé ---------- */
const ago = iso => { if (!iso) return null; const m = (Date.now() - new Date(iso).getTime()) / 60000; return m < 90 ? `il y a ${Math.round(m)} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} jours`; };
const ageDays = iso => iso ? (Date.now() - new Date(iso).getTime()) / 864e5 : Infinity;
async function vHealth() {
  view.innerHTML = `<div class="row"><h2 style="flex:3">🩺 Contrôle de santé</h2><button class="ghost" id="hl-back" style="flex:0;white-space:nowrap">← Retour</button></div><p class="mut" id="hl-p">Vérification…</p><div id="hl"></div>`;
  $('#hl-back').onclick = () => { tab = 'settings'; render(); };
  let sync = null, syncErr = '', bk = null, bkErr = '';
  const online = typeof sb !== 'undefined' && sb && cloudUser;
  if (online) {
    try { const r = await sb.from('ml_settings').select('sync_info').maybeSingle(); if (r.error) throw r.error; sync = r.data && r.data.sync_info; } catch (e) { syncErr = 'colonne manquante'; }
    try { const r = await sb.from('ml_backups').select('at,counts').order('at', { ascending: false }).limit(1); if (r.error) throw r.error; bk = r.data && r.data[0]; } catch (e) { bkErr = 'table manquante'; }
  }
  if (tab !== 'health') return;
  const books = state.books.filter(b => !isHidden(b)), withCal = state.books.filter(b => b.calibreId).length, removed = state.books.filter(b => b.extra && b.extra.removed).length;
  const inc = books.filter(b => !(b.extra && b.extra.removed) && checkMissing(b).length).length;
  const row = (lvl, t, d) => `<div class="card hrow"><span class="hdot">${lvl === 0 ? '🟢' : lvl === 1 ? '🟠' : '🔴'}</span><div><b>${t}</b><div class="mut">${d}</div></div></div>`;
  let h = '';
  // connexion / envoi
  h += !online ? row(1, 'Mode local', 'Tu n’es pas connectée : les données restent sur cet appareil (sauvegardes locales quotidiennes).') : state.dirty ? row(1, 'Modifications en attente', 'Des changements ne sont pas encore envoyés en ligne. Garde le site ouvert un instant.') : row(0, 'Compte en ligne', 'Tout est envoyé et synchronisé.');
  // synchro Calibre
  if (!online) h += row(1, 'Synchro Calibre', 'Visible une fois connectée.');
  else if (syncErr) h += row(1, 'Synchro Calibre', 'Rapport indisponible : lance dans Supabase <code>alter table ml_settings add column if not exists sync_info jsonb;</code> puis relance la synchro.');
  else if (!sync) h += row(1, 'Synchro Calibre', 'Pas encore de rapport. Relance la synchro avec la dernière version du script.');
  else { const d = ageDays(sync.at); h += row(d < 3 ? 0 : d < 7 ? 1 : 2, 'Dernière synchro Calibre : ' + ago(sync.at), `${sync.calibre ?? '?'} livres dans Calibre · ${sync.nouveaux ?? 0} nouveau(x), ${sync.maj ?? 0} mis à jour, ${sync.retires ?? 0} retiré(s) · ${sync.couvertures ?? 0} couverture(s) et ${sync.resumes ?? 0} résumé(s) repris de Calibre${d >= 3 ? '<br>La synchro n’a pas tourné récemment : le PC est-il allumé et Calibre accessible (lecteur Y:) ? Relance lancer_sync_calibre.bat.' : ''}`);
    if (sync.internet !== undefined) h += row(sync.reste > 0 ? 1 : 0, 'Complétion Internet', `${sync.internet} fiche(s) traitée(s) au dernier passage, ${sync.infos ?? 0} info(s) ajoutée(s). ${sync.reste > 0 ? `Il en reste environ <b>${sync.reste}</b> : relance la synchro (ou attends la tâche automatique).` : 'Tout a été cherché.'}`); }
  // cohérence Calibre / site
  if (sync && sync.calibre) { const gap = Math.abs(sync.calibre - (withCal - removed)); h += row(gap <= Math.max(5, sync.calibre * 0.01) ? 0 : 1, 'Cohérence Calibre ↔ site', `${withCal - removed} fiches reliées à Calibre sur le site, ${sync.calibre} livres dans Calibre${removed ? `, ${removed} marquée(s) « retirée(s) de Calibre »` : ''}${gap > 5 ? '. L’écart vient d’ajouts récents : relance la synchro.' : '.'}`); }
  // fiches
  h += row(inc > books.length * 0.5 ? 1 : 0, 'Qualité des fiches', `${inc} fiche(s) sans couverture, résumé ou année · <a href="#" data-go="check">Ouvrir « À vérifier »</a>`);
  // sauvegarde en ligne
  if (!online) h += row(1, 'Sauvegarde hebdomadaire', 'Visible une fois connectée.');
  else if (bkErr) h += row(1, 'Sauvegarde hebdomadaire', 'Pas activée : lance le SQL « sauvegarde hebdomadaire » dans Supabase.');
  else if (!bk) h += row(1, 'Sauvegarde hebdomadaire', 'Aucune sauvegarde pour l’instant (la première a lieu le dimanche à 3 h, ou lance le SQL).');
  else { const d = ageDays(bk.at); h += row(d < 9 ? 0 : 2, 'Dernière sauvegarde en ligne : ' + ago(bk.at), `${bk.counts?.books ?? '?'} livres, ${bk.counts?.series ?? '?'} séries${d >= 9 ? '<br>Plus de 9 jours : vérifie que pg_cron est actif dans Supabase.' : ''}`); }
  // sauvegarde locale
  h += row(state.lastBackup && Date.now() - state.lastBackup < 30 * 864e5 ? 0 : 1, 'Export manuel (JSON)', state.lastBackup ? 'Dernier export ' + ago(new Date(state.lastBackup).toISOString()) + '.' : 'Aucun export fait : Réglages → Exporter (JSON), pour avoir une copie sur ton ordinateur.');
  $('#hl-p').remove(); $('#hl').innerHTML = h;
  view.querySelectorAll('[data-go]').forEach(a => a.onclick = ev => { ev.preventDefault(); tab = a.dataset.go; render(); });
}

/* ---------- Modifier n'importe quel champ pour la sélection ---------- */
const FMT = { Ebook: 'Ebook', Papier: 'Papier', Audio: 'Audio', Numérique: 'Numérique' };
const BFIELDS = [
  { k: 'title', l: 'Titre', t: 'text', req: true }, { k: 'authors', l: 'Auteur(s)', t: 'text' }, { k: 'series', l: 'Série', t: 'series' },
  { k: 'tome', l: 'Numéro de tome', t: 'num', shift: true }, { k: 'publisher', l: 'Éditeur', t: 'text' }, { k: 'pubdate', l: 'Année / date de parution', t: 'text' },
  { k: 'pages', l: 'Nombre de pages', t: 'num' }, { k: 'kind', l: 'Genre', t: 'select', opts: KINDS }, { k: 'status', l: 'Statut', t: 'select', opts: STATUS, req: true },
  { k: 'x.format', l: 'Format (Ebook, Papier…)', t: 'text', list: Object.keys(FMT) }, { k: 'tags', l: 'Étiquettes', t: 'tags' }, { k: 'summary', l: 'Résumé', t: 'area' },
  { k: 'cover', l: 'Couverture (adresse de l’image)', t: 'text' }, { k: 'startDate', l: 'Date de début de lecture', t: 'date' }, { k: 'endDate', l: 'Date de fin de lecture', t: 'date' },
  { k: 'page', l: 'Page actuelle', t: 'num' }, { k: 'fav', l: 'Favori', t: 'bool' }, { k: 'x.oneshot', l: 'One-shot', t: 'bool' }, { k: 'x.hidden', l: 'Masquée', t: 'bool' }
];
function selEdit(list) {
  const f0 = BFIELDS[0];
  open(`<h2 style="margin-top:0">Modifier ${list.length} fiche(s)</h2>
    <label>Champ à modifier</label><select id="se-f">${BFIELDS.map((f, i) => `<option value="${i}">${f.l}</option>`).join('')}</select>
    <div id="se-in"></div>
    <div class="row" style="margin-top:14px"><button class="primary" id="se-ok">Appliquer à ${list.length} fiche(s)</button><button class="ghost" id="se-ko">Annuler</button></div>`);
  const draw = () => {
    const f = BFIELDS[+$('#se-f').value], box = $('#se-in');
    const clr = f.req ? '' : `<label class="valrow"><input type="checkbox" id="se-clr"> Vider ce champ pour toutes les fiches</label>`;
    let h = '';
    if (f.t === 'text') h = `<label>Nouvelle valeur</label><input id="se-v" ${f.list ? 'list="se-dl"' : ''}>${f.list ? `<datalist id="se-dl">${f.list.map(o => `<option value="${o}">`).join('')}</datalist>` : ''}`;
    else if (f.t === 'area') h = `<label>Nouvelle valeur</label><textarea id="se-v" rows="4"></textarea>`;
    else if (f.t === 'date') h = `<label>Date</label><input id="se-v" type="date">`;
    else if (f.t === 'num') h = `${f.shift ? `<label>Action</label><select id="se-m"><option value="set">Définir le numéro</option><option value="shift">Décaler de (+ / −)</option></select>` : ''}<label>Valeur</label><input id="se-v" type="number">`;
    else if (f.t === 'select') h = `<label>Nouvelle valeur</label><select id="se-v">${Object.entries(f.opts).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;
    else if (f.t === 'bool') h = `<label>Valeur</label><select id="se-v"><option value="1">Oui</option><option value="0">Non</option></select>`;
    else if (f.t === 'series') h = `<label>Nom de la série (créée si elle n’existe pas)</label><input id="se-v" list="se-sl"><datalist id="se-sl">${state.series.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>`;
    else if (f.t === 'tags') h = `<label>Action</label><select id="se-m"><option value="add">Ajouter l’étiquette</option><option value="remove">Retirer l’étiquette</option><option value="set">Remplacer toutes les étiquettes</option></select><label>Étiquette(s), séparées par des virgules</label><input id="se-v">`;
    box.innerHTML = h + (f.t === 'bool' || f.t === 'tags' && false ? '' : clr);
  };
  $('#se-f').onchange = draw; draw(); $('#se-ko').onclick = close;
  $('#se-ok').onclick = () => {
    const f = BFIELDS[+$('#se-f').value], v = $('#se-v') ? $('#se-v').value : '', m = $('#se-m') ? $('#se-m').value : '', clr = $('#se-clr') && $('#se-clr').checked;
    if (!clr && f.t !== 'bool' && f.t !== 'select' && !String(v).trim()) return toast('Indique une valeur (ou coche « Vider »)');
    if (clr && !confirm(`Vider « ${f.l} » pour ${list.length} fiche(s) ?`)) return;
    undoBegin(list);
    let ser = null; if (f.t === 'series' && !clr) ser = getOrCreateSeries(v.trim());
    for (const b of list) {
      if (f.k.startsWith('x.')) {
        const k = f.k.slice(2); b.extra = Object.assign({}, b.extra || {});
        const on = f.t === 'bool' ? v === '1' : !clr && v.trim();
        if (on) b.extra[k] = f.t === 'bool' ? true : v.trim(); else delete b.extra[k];
      } else if (f.t === 'series') b.seriesId = clr ? null : ser.id;
      else if (f.t === 'bool') b[f.k] = v === '1' ? 1 : 0;
      else if (f.t === 'num') {
        if (clr) b[f.k] = null; else if (m === 'shift') b[f.k] = Math.max(1, (+b[f.k] || 0) + (+v || 0)); else b[f.k] = +v || null;
      } else if (f.t === 'tags') {
        const cur = (b.tags || '').split(',').map(x => x.trim()).filter(Boolean), inp = v.split(',').map(x => x.trim()).filter(Boolean);
        let out = cur; if (clr) out = []; else if (m === 'add') inp.forEach(t => { if (!out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t); }); else if (m === 'remove') out = cur.filter(o => !inp.some(t => t.toLowerCase() === o.toLowerCase())); else out = inp;
        b.tags = out.join(', ') || null;
      } else {
        b[f.k] = clr ? (f.k === 'title' ? b[f.k] : null) : v.trim() || (f.t === 'select' ? v : '');
        if (f.k === 'status' && v === 'read' && !b.endDate) b.endDate = new Date().toISOString().slice(0, 10);
        if (f.k === 'authors' && b.extra && b.extra.asort) { b.extra = Object.assign({}, b.extra); delete b.extra.asort; }
      }
    }
    undoEnd(`« ${f.l} » modifié sur ${list.length} fiche(s)`); save(); close(); toast(`« ${f.l} » modifié sur ${list.length} fiche(s)`); vLibrary(); selBar();
  };
}
