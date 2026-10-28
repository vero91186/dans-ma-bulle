/* ---------- Extras 3 : « Je l'ai déjà ? », recommandations, export / inventaire ---------- */
const back3 = `<button class="ghost" data-back3 style="flex:0;white-space:nowrap">← Retour</button>`;
const wireBack3 = () => { const b = view.querySelector('[data-back3]'); if (b) b.onclick = () => { tab = 'plus'; render(); }; };
const STAT3 = { toread: 'à lire', reading: 'en cours', read: 'lu', wish: 'en wishlist' };

/* 1. Je l'ai déjà ? */
let haveQ = '';
function vHave() {
  view.innerHTML = `<div class="row">${back3}<h2 style="flex:3;margin:0;text-align:center">🔎 Je l’ai déjà ?</h2></div>
    <p class="mut">Tape un titre, une série (avec le numéro du tome si tu veux, ex. « berserk 12 ») ou un ISBN.</p>
    <input id="hv-q" type="search" placeholder="Titre, série + tome, auteur, ISBN…" value="${esc(haveQ)}" autocomplete="off"><div id="hv-r" style="margin-top:12px"></div>`;
  wireBack3(); const inp = $('#hv-q'); inp.oninput = () => { haveQ = inp.value; haveResult(); }; haveResult(); setTimeout(() => inp.focus(), 50);
}
function haveResult() {
  const box = $('#hv-r'); if (!box) return; const raw = haveQ.trim(); if (!raw) { box.innerHTML = ''; return; }
  const q = norm(raw), digits = raw.replace(/[\s-]/g, ''), m = q.match(/^(.*?)(?:\s+(?:t|tome|vol|n°|#)?\s*(\d{1,3}))$/);
  const base = m ? m[1].trim() : q, tome = m ? +m[2] : 0;
  const all = state.books.filter(b => !isHidden(b));
  const pick = /^\d{9,13}$/.test(digits) ? all.filter(b => String(b.isbn || '').replace(/\D/g, '') === digits) : all.filter(b => norm(b.title + ' ' + (seriesById(b.seriesId)?.name || '') + ' ' + authorsText(b)).includes(q) || (tome && base.length > 1 && norm((seriesById(b.seriesId)?.name || '') + ' ' + b.title).includes(base) && +b.tome === tome));
  const sers = tome || base.length > 1 ? state.series.filter(s => norm(s.name).includes(base || q)).slice(0, 4) : [];
  let out = '';
  for (const s of sers) {
    const own = new Set(ownedTomes(s.id)), wish = new Set((seriesBooks().get(s.id) || []).filter(b => b.status === 'wish').map(b => +b.tome)), max = Math.max(s.total || 0, ...own, ...upcoming(s).map(f => f.tome), 0);
    let verdict = '';
    if (tome) verdict = own.has(tome) ? `<b style="color:var(--ok)">✔ Tu as le tome ${tome}</b>` : wish.has(tome) ? `<b style="color:var(--acc)">♡ Le tome ${tome} est dans ta wishlist</b>` : tome <= max || !max ? `<b style="color:var(--acc)">✘ Il te manque le tome ${tome}</b>` : `<b>Le tome ${tome} dépasse le total connu (${max})</b>`;
    const miss = tomesAAcheter(s);
    out += `<div class="card" data-s3="${s.id}" style="cursor:pointer"><b>${esc(s.name)}</b> <span class="mut">${own.size}${max ? '/' + max : ''} tomes possédés</span>${verdict ? `<div style="margin:6px 0">${verdict}</div>` : ''}<div class="mut">Possédés : ${[...own].sort((a, b) => a - b).join(', ') || '—'}</div>${miss.length ? `<div class="chips">${miss.slice(0, 20).map(n => `<span class="chip miss">T${n}</span>`).join('')}</div>` : '<div class="mut">Série complète ✔</div>'}</div>`;
  }
  const rest = pick.filter(b => !sers.some(s => s.id === b.seriesId)).slice(0, 12);
  out += (pick.length ? '' : (sers.length ? '' : '<div class="card"><b>✘ Pas dans ta bibliothèque</b><div class="mut">Aucun livre ne correspond.</div></div>')) + (pick.length && !sers.length ? pick.slice(0, 12) : rest).map(b => `<div class="card"><b>${esc(b.title)}</b> <span class="chip ${b.status === 'wish' ? 'soon' : ''}">${STAT3[b.status] || b.status}</span><div class="mut">${esc(authorsText(b))}${b.tome ? ' · T' + b.tome : ''}</div></div>`).join('');
  box.innerHTML = out; box.querySelectorAll('[data-s3]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s3)));
}

/* 2. Recommandations (à partir de tes propres goûts) */
function vReco() {
  const bs = state.books.filter(b => b.status !== 'wish' && !isHidden(b)), sc = new Map();
  bs.forEach(b => { const a = authorsDisp(b)[0]; if (!a) return; sc.set(a, (sc.get(a) || 0) + 1 + (b.status === 'read' ? 1 : 0) + (b.rating >= 4 ? 2 : 0) + (b.fav ? 2 : 0)); });
  const fav = [...sc].sort((a, b) => b[1] - a[1]).slice(0, 10), favSet = new Set(fav.map(x => x[0]));
  const pile = bs.filter(b => b.status === 'toread' && favSet.has(authorsDisp(b)[0])).sort((a, b) => (sc.get(authorsDisp(b)[0]) || 0) - (sc.get(authorsDisp(a)[0]) || 0)).slice(0, 12);
  const loved = bs.filter(b => b.rating >= 4 || b.fav), lovedSer = new Set(loved.map(b => b.seriesId).filter(Boolean));
  const toBuy = state.series.filter(s => suivie(s) && hasBooks(s.id) && (lovedSer.has(s.id) || favSet.has(authorsDisp((seriesBooks().get(s.id) || [])[0] || {})[0])) && tomesAAcheter(s).length).slice(0, 10);
  const wish = state.books.filter(b => b.status === 'wish' && favSet.has(authorsDisp(b)[0])).slice(0, 10);
  const tile = b => `<div class="card" style="display:flex;gap:10px">${coverOf(b) ? `<img src="${esc(coverOf(b))}" alt="" loading="lazy" style="width:44px;height:64px;object-fit:cover;border-radius:5px;flex:0 0 auto">` : ''}<div><b>${esc(b.title)}</b><div class="mut">${esc(authorsText(b))}</div></div></div>`;
  view.innerHTML = `<div class="row">${back3}<h2 style="flex:3;margin:0;text-align:center">💡 Pour toi</h2></div>
    <p class="mut">Suggestions calculées sur tes goûts : auteurs les plus lus et les mieux notés, favoris et séries aimées.</p>
    <h2>Tes auteurs de cœur</h2><div class="card">${fav.map(([a, n]) => `<span class="chip">${esc(a)}</span>`).join(' ') || '<span class="mut">Pas assez de données.</span>'}</div>
    <h2>À lire en priorité</h2><p class="mut">Dans ta pile, par tes auteurs préférés.</p>${pile.map(tile).join('') || '<p class="mut">Rien dans la pile pour le moment.</p>'}
    <h2>Séries aimées à compléter</h2>${toBuy.map(s => `<div class="card" data-s3="${s.id}" style="cursor:pointer"><b>${esc(s.name)}</b><div class="chips">${tomesAAcheter(s).slice(0, 10).map(n => `<span class="chip miss">T${n}</span>`).join('')}</div></div>`).join('') || '<p class="mut">Aucune.</p>'}
    ${wish.length ? `<h2>Dans ta wishlist, par tes auteurs</h2>${wish.map(tile).join('')}` : ''}`;
  wireBack3(); view.querySelectorAll('[data-s3]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s3)));
}

/* 3. Export / inventaire */
const csv3 = rows => '﻿' + rows.map(r => r.map(v => { v = String(v ?? ''); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
function dl3(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const books3 = () => state.books.filter(b => b.status !== 'wish' && !isHidden(b)).slice().sort((a, b) => (seriesById(a.seriesId)?.name || a.title).localeCompare(seriesById(b.seriesId)?.name || b.title, 'fr') || (a.tome || 0) - (b.tome || 0));
function vExport() {
  const bs = books3(), today = new Date().toISOString().slice(0, 10);
  view.innerHTML = `<div class="row noprint">${back3}<h2 style="flex:3;margin:0;text-align:center">📤 Export / inventaire</h2></div>
    <div class="noprint"><p class="mut">${bs.length} livres possédés, ${state.series.filter(s => hasBooks(s.id)).length} séries. Le CSV s’ouvre dans Excel ou LibreOffice.</p>
    <div class="row"><button class="primary" id="ex-csv">Livres (CSV)</button><button class="ghost" id="ex-ser">Séries (CSV)</button><button class="ghost" id="ex-print">🖨 Imprimer / PDF</button></div></div>
    <h2 style="margin-top:16px">Inventaire au ${today}</h2>
    <table class="tbl" style="font-size:.8rem"><thead><tr><th>Série / titre</th><th>T.</th><th>Auteur</th><th>Éditeur</th><th>Année</th></tr></thead><tbody>${bs.map(b => `<tr style="cursor:default"><td>${esc(seriesById(b.seriesId)?.name || b.title)}</td><td>${b.tome || ''}</td><td>${esc(authorsText(b))}</td><td>${esc(b.publisher || '')}</td><td>${esc((b.pubdate || '').slice(0, 4))}</td></tr>`).join('')}</tbody></table>`;
  wireBack3();
  $('#ex-csv').onclick = () => dl3(`bibliotheque-${today}.csv`, csv3([['Titre', 'Série', 'Tome', 'Auteurs', 'Éditeur', 'Date de parution', 'Type', 'Statut', 'Note', 'ISBN', 'Pages', 'Prix']].concat(bs.map(b => [b.title, seriesById(b.seriesId)?.name || '', b.tome || '', authorsText(b), b.publisher || '', b.pubdate || '', KINDS[b.kind] || '', STATUS[b.status] || '', b.rating || '', b.isbn || '', b.pages || '', (b.extra && b.extra.price) || '']))), 'text/csv;charset=utf-8');
  $('#ex-ser').onclick = () => dl3(`series-${today}.csv`, csv3([['Série', 'Type', 'Statut', 'Tomes possédés', 'Total', 'Tomes manquants']].concat(state.series.filter(s => hasBooks(s.id)).sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(s => [s.name, KINDS[serieType(s)] || '', PUB[s.pubStatus] || '', ownedTomes(s.id).length, s.total || '', missingTomes(s).join(' ')]))), 'text/csv;charset=utf-8');
  $('#ex-print').onclick = () => window.print();
}

/* Branchement : menu « Plus », accueil */
const _vPlus3 = vPlus;
vPlus = function () {
  _vPlus3();
  view.insertAdjacentHTML('afterbegin', [['have', '🔎', 'Je l’ai déjà ?', 'En librairie : vérifie un titre ou un tome'], ['reco', '💡', 'Pour toi', 'Suggestions d’après tes auteurs et séries préférés'], ['export', '📤', 'Export / inventaire', 'CSV, impression ou PDF de ta collection']].map(([k, i, t, d]) => `<div class="card" data-go2="${k}" style="cursor:pointer"><b>${i} ${t}</b><div class="mut">${d}</div></div>`).join(''));
  view.querySelectorAll('[data-go2]').forEach(c => c.onclick = () => { tab = c.dataset.go2; render(); });
};
if (typeof homeExtras === 'function') { const _h = homeExtras; homeExtras = function () { _h(); view.insertAdjacentHTML('afterbegin', '<div class="row"><button class="ghost" id="hm-have">🔎 Je l’ai déjà ?</button><button class="ghost" id="hm-plus">✨ Plus</button></div>'); $('#hm-have').onclick = () => { tab = 'have'; render(); }; $('#hm-plus').onclick = () => { tab = 'plus'; render(); }; }; }
