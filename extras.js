/* Extras : recherche globale, alertes de sorties, sélection multiple, statistiques, « À vérifier », sauvegardes en ligne */

/* ---------- Recherche globale ---------- */
(function () {
  const hdr = document.querySelector('header'), wrap = document.createElement('div');
  wrap.id = 'gs-wrap'; wrap.innerHTML = '<input id="gs" type="search" placeholder="Rechercher… ( / )" autocomplete="off" aria-label="Recherche globale"><div id="gsr" hidden></div>';
  hdr.insertBefore(wrap, document.getElementById('sync'));
  const inp = wrap.querySelector('#gs'), box = wrap.querySelector('#gsr');
  let authCache = null, authN = -1, sCache = null, sN = -1;
  const authors = () => {
    if (authCache && authN === state.books.length) return authCache;
    const m = new Map(); for (const b of state.books) for (const a of (b.authors || '').split(/\s*[,&]\s*/)) if (a) { const k = norm(a); const e = m.get(k); if (e) e.n++; else m.set(k, { name: a, k, n: 1 }); }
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
    const books = []; for (const b of state.books) { if (isHidden(b)) continue; const k = skey(b); if (toks.every(t => k.includes(t))) { books.push(b); if (books.length > 400) break; } }
    books.sort((a, b) => (norm(b.title).startsWith(q) - norm(a.title).startsWith(q)) || a.title.localeCompare(b.title, 'fr'));
    const ser = seriesList().filter(x => toks.every(t => x.k.includes(t))).slice(0, 5);
    const aut = authors().filter(x => toks.every(t => x.k.includes(t))).sort((a, b) => b.n - a.n).slice(0, 5);
    const sec = (t, h) => h ? `<div class="gh">${t}</div>${h}` : '';
    box.innerHTML = sec('Livres', books.slice(0, 6).map(b => `<a href="#" data-b="${b.id}"><span class="gt">${esc(b.title)}</span><span class="mut">${esc((b.authors || '').split(/[,&]/)[0])}</span></a>`).join('')) +
      sec('Séries', ser.map(x => `<a href="#" data-s="${x.s.id}"><span class="gt">${esc(x.s.name)}</span><span class="mut">${state.books.filter(b => b.seriesId === x.s.id).length} tome(s)</span></a>`).join('')) +
      sec('Auteurs', aut.map(x => `<a href="#" data-a="${esc(x.name)}"><span class="gt">${esc(x.name)}</span><span class="mut">${x.n} livre(s)</span></a>`).join('')) +
      (books.length > 6 ? `<a href="#" data-all="1"><span class="gt">Voir les ${books.length >= 400 ? '400+' : books.length} livres dans la bibliothèque</span></a>` : '') ||
      '<div class="gh">Aucun résultat</div>';
    box.hidden = false;
  };
  const toLib = (fn) => { query = ''; authorF = ''; pubF = ''; filter = 'all'; kindF = 'all'; Object.keys(flt).forEach(k => flt[k] = false); limit = 120; fn(); tab = 'library'; render(); window.scrollTo(0, 0); };
  box.onclick = e => {
    const a = e.target.closest('a'); if (!a) return; e.preventDefault(); close(); inp.blur();
    if (a.dataset.b) editBook(state.books.find(x => x.id === a.dataset.b));
    else if (a.dataset.s) toLib(() => { query = state.series.find(x => x.id === a.dataset.s).name; });
    else if (a.dataset.a) toLib(() => { authorF = a.dataset.a; });
    else if (a.dataset.all) toLib(() => { query = inp.value; });
  };
  let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(run, 120); };
  inp.onfocus = () => { if (inp.value) run(); };
  inp.onkeydown = e => { if (e.key === 'Escape') { close(); inp.blur(); } else if (e.key === 'Enter') { const f = box.querySelector('a'); if (f) f.click(); } };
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
  if (chk) h += `<div class="alert" data-go="check" style="cursor:pointer">🔎 <b>${chk}</b> fiche(s) à vérifier (sans couverture, résumé ou année) → ouvrir</div>`;
  if (!h) return;
  view.insertAdjacentHTML('afterbegin', h);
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
  bar.innerHTML = `<div class="sbrow"><b>${n} sélectionné(s)</b><button class="ghost" id="sb-all">Tout (${selList.length})</button><button class="ghost" id="sb-none">Aucun</button><button class="ghost" id="sb-x">✕ Fermer</button></div>
    <div class="sbrow"><select id="sb-kind"><option value="">Genre…</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <select id="sb-st"><option value="">Statut…</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <input id="sb-ser" list="sb-sl" placeholder="Série…"><datalist id="sb-sl">${state.series.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
      <button class="primary" id="sb-ok">Appliquer la série</button><button class="ghost" id="sb-nos">Sans série</button><button class="ghost" id="sb-val">✓ Valider</button><button class="ghost" id="sb-fav">♥ Favori</button><button class="ghost" id="sb-enr">⟳ Compléter</button></div>`;
  const chosen = () => state.books.filter(b => sel.has(b.id));
  const done = msg => { save(); toast(msg); vLibrary(); selBar(); };
  const need = () => { if (!sel.size) { toast('Sélectionne d’abord des livres'); return false; } return true; };
  $('#sb-all').onclick = () => { selList.forEach(b => sel.add(b.id)); paintSel(); selBar(); };
  $('#sb-none').onclick = () => { sel.clear(); paintSel(); selBar(); };
  $('#sb-x').onclick = () => { selMode = false; sel.clear(); vLibrary(); selBar(); };
  $('#sb-kind').onchange = e => { if (!e.target.value || !need()) return (e.target.value = ''); const k = e.target.value; chosen().forEach(b => b.kind = k); done(`Genre « ${KINDS[k]} » appliqué à ${n} livre(s)`); };
  $('#sb-st').onchange = e => { if (!e.target.value || !need()) return (e.target.value = ''); const k = e.target.value, d = new Date().toISOString().slice(0, 10); chosen().forEach(b => { b.status = k; if (k === 'read' && !b.endDate) b.endDate = d; }); done(`Statut « ${STATUS[k]} » appliqué à ${n} livre(s)`); };
  $('#sb-ok').onclick = () => { const name = $('#sb-ser').value.trim(); if (!name) return toast('Écris ou choisis une série'); if (!need()) return; const s = getOrCreateSeries(name); chosen().forEach(b => b.seriesId = s.id); done(`${n} livre(s) rangé(s) dans « ${s.name} »`); };
  $('#sb-nos').onclick = () => { if (!need()) return; if (!confirm(`Retirer la série de ${n} livre(s) ?`)) return; chosen().forEach(b => { b.seriesId = null; }); done('Série retirée'); };
  $('#sb-val').onclick = () => { if (!need()) return; const all = chosen().every(isVal); chosen().forEach(b => { b.extra = Object.assign({}, b.extra || {}); if (all) delete b.extra.validated; else b.extra.validated = true; }); done(all ? 'Validation retirée' : `${n} fiche(s) validée(s) ✓`); };
  $('#sb-fav').onclick = () => { if (!need()) return; const all = chosen().every(b => b.fav); chosen().forEach(b => b.fav = all ? 0 : 1); done(all ? 'Favoris retirés' : 'Ajouté aux favoris'); };
  $('#sb-enr').onclick = async () => { if (!need()) return; const el = document.createElement('div'); el.className = 'mut'; bar.prepend(el); await enrichBooks(chosen(), el); vLibrary(); selBar(); };
}

/* ---------- À vérifier ---------- */
const checkMissing = b => { const m = []; if (!coverOf(b)) m.push('couverture'); if (!(b.summary || '').trim()) m.push('résumé'); if (!(b.pubdate || '').trim()) m.push('année'); return m; };
function needsCheck() { return state.books.filter(b => !isHidden(b) && !isVal(b) && !(b.extra && b.extra.removed) && checkMissing(b).length); }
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
let stY = new Date().getFullYear();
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
  const au = k => count(k, b => (b.authors || '').split(/[,&]/)[0].trim()).slice(0, 8);
  const topAll = au(books), topRead = au(readAll), topPub = count(books, b => b.publisher).slice(0, 6);
  const years = count(readAll, b => (b.endDate || '').slice(0, 4)).sort((a, b) => a[0].localeCompare(b[0]));
  const ymx = Math.max(1, ...years.map(y => y[1]));
  const st = count(books, b => STATUS[b.status]);
  const bars = (arr, m) => arr.map(([n, c]) => `<div class="hb"><span class="hl" title="${esc(n)}">${esc(n)}</span><div class="ht"><i style="width:${Math.max(3, c / m * 100)}%"></i></div><b>${c}</b></div>`).join('') || '<p class="mut">Pas encore de données.</p>';
  view.innerHTML = `<div class="row"><button class="ghost" id="sy-p" style="flex:0">◀</button><h2 style="text-align:center;margin:0">Statistiques ${Y}</h2><button class="ghost" id="sy-n" style="flex:0">▶</button></div>
    <div class="tiles"><div class="tile"><b>${readY.length}</b><span>lus en ${Y}</span></div><div class="tile"><b>${pages.reduce((a, b) => a + b, 0)}</b><span>pages lues</span></div><div class="tile"><b>${books.length}</b><span>livres au total</span></div><div class="tile"><b>${state.series.filter(s => hasBooks(s.id)).length}</b><span>séries</span></div></div>
    <h2>Livres lus par mois</h2><div class="card"><div class="mchart">${months.map((n, i) => `<div class="mc"><span class="mv">${n || ''}</span><div class="mb" style="height:${n / mx * 100}%" title="${MN[i]} : ${n} livre(s), ${pages[i]} p."></div><span class="ml">${MN[i]}</span></div>`).join('')}</div></div>
    <h2>Répartition par genre</h2><div class="card donutrow"><div class="donut" style="background:conic-gradient(${conic || '#8892a6 0 100%'})"><span>${books.length}</span></div><div>${kinds.map(([n, c], i) => `<div><i class="dot" style="background:${COL[i % COL.length]}"></i>${esc(n)} <b>${c}</b> <span class="mut">${Math.round(c / kTot * 100)} %</span></div>`).join('')}</div></div>
    <h2>Auteurs préférés (les plus lus)</h2><div class="card">${bars(topRead, topRead[0]?.[1] || 1)}</div>
    <h2>Auteurs les plus présents dans ta bibliothèque</h2><div class="card">${bars(topAll, topAll[0]?.[1] || 1)}</div>
    <h2>Éditeurs</h2><div class="card">${bars(topPub, topPub[0]?.[1] || 1)}</div>
    <h2>Lus par année</h2><div class="card">${bars(years.slice(-8), ymx)}</div>
    <h2>Statuts</h2><div class="card">${bars(st, st[0]?.[1] || 1)}</div>`;
  $('#sy-p').onclick = () => { stY--; vStats(); }; $('#sy-n').onclick = () => { stY++; vStats(); };
}

/* ---------- Réglages : sauvegardes en ligne ---------- */
async function settingsExtras() {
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
