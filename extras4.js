/* ---------- Extras 4 : affiche des sorties, auteurs/éditeurs, ajout d'ISBN en lot, comparaison d'années, sauvegarde, accueil perso, badges, lecture rapide ---------- */
const back4 = `<button class="ghost" data-back4 style="flex:0;white-space:nowrap">← Retour</button>`;
const wireBack4 = () => { const b = view.querySelector('[data-back4]'); if (b) b.onclick = () => { tab = 'plus'; render(); }; };
const own4 = () => state.books.filter(b => b.status !== 'wish' && !isHidden(b));
const day4 = () => new Date().toISOString().slice(0, 10);
const openS4 = root => root.querySelectorAll('[data-s4]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s4)));

/* 1. Affiche des sorties */
function vAffiche() {
  const now = day4(), in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), in31 = new Date(Date.now() + 31 * 864e5).toISOString().slice(0, 10);
  const items = []; state.series.filter(s => suivie(s) && hasBooks(s.id)).forEach(s => upcoming(s).forEach(f => { if (f.future) items.push({ s, f }); }));
  items.sort((a, b) => a.f.date.localeCompare(b.f.date));
  const precise = i => i.f.date.length === 10 && !(i.f.src === 'bnf' && /-12-31$/.test(i.f.date));
  const groups = [['Cette semaine', items.filter(i => precise(i) && i.f.date <= in7)], ['Ce mois-ci', items.filter(i => precise(i) && i.f.date > in7 && i.f.date <= in31)], ['Plus tard', items.filter(i => precise(i) && i.f.date > in31)], ['Date approximative', items.filter(i => !precise(i))]];
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">🗓 Sorties à venir</h2></div>` + (items.length ? groups.filter(g => g[1].length).map(([t, l]) => `<h2>${t} (${l.length})</h2><div class="wrapgrid" style="grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px">${l.map(({ s, f }) => { const c = serieCover(s); return `<div data-s4="${s.id}" style="cursor:pointer"><div class="wcv" style="${c ? `background-image:url('${esc(c)}')` : ''}">${c ? '' : esc(s.name)}</div><div style="font-size:.78rem;margin-top:3px"><b>${esc(s.name.slice(0, 22))}</b><br>T${f.tome} · <span class="mut">${esc(dateAff(f))}</span></div></div>`; }).join('')}</div>`).join('') : '<p class="mut">Aucune sortie annoncée pour tes séries suivies. Lance « Compléter les séries automatiquement » dans l’onglet Séries.</p>');
  wireBack4(); openS4(view);
}

/* 2. Auteurs et éditeurs */
let aeMode = 'auteur', aeQ = '', aeSel = '';
function vAuteurs() {
  const bs = own4(), key = b => aeMode === 'auteur' ? authorsDisp(b) : (b.publisher ? [b.publisher] : []);
  if (aeSel) {
    const mine = bs.filter(b => key(b).includes(aeSel)), bySer = new Map(); mine.forEach(b => { const k = b.seriesId || '_' + b.id; (bySer.get(k) || bySer.set(k, []).get(k)).push(b); });
    const rows = [...bySer].map(([k, l]) => ({ s: l[0].seriesId && seriesById(l[0].seriesId), l })).sort((a, b) => (a.s?.name || a.l[0].title).localeCompare(b.s?.name || b.l[0].title, 'fr'));
    view.innerHTML = `<div class="row"><button class="ghost" id="ae-b" style="flex:0">← Retour</button><h2 style="flex:3;margin:0;text-align:center">${esc(aeSel)}</h2></div><p class="mut">${mine.length} livre(s) · ${rows.filter(r => r.s).length} série(s)</p>` + rows.map(({ s, l }) => { const c = s ? serieCover(s) : coverOf(l[0]); const miss = s ? tomesAAcheter(s) : []; return `<div class="card" ${s ? `data-s4="${s.id}" style="cursor:pointer;display:flex;gap:10px"` : 'style="display:flex;gap:10px"'}>${c ? `<img src="${esc(c)}" alt="" loading="lazy" style="width:44px;height:64px;object-fit:cover;border-radius:5px;flex:0 0 auto">` : ''}<div><b>${esc(s ? s.name : l[0].title)}</b><div class="mut">${s ? ownedTomes(s.id).length + ' tome(s) possédé(s)' : (STATUS[l[0].status] || '')}</div>${miss.length ? `<div class="chips">${miss.slice(0, 8).map(n => `<span class="chip miss">T${n}</span>`).join('')}</div>` : ''}</div></div>`; }).join('');
    $('#ae-b').onclick = () => { aeSel = ''; vAuteurs(); }; openS4(view); return;
  }
  const m = new Map(); bs.forEach(b => key(b).forEach(a => m.set(a, (m.get(a) || 0) + 1)));
  const q = norm(aeQ), list = [...m].filter(([a]) => !q || norm(a).includes(q)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">👤 Auteurs et éditeurs</h2></div>
    <div class="filters"><button class="ghost ${aeMode === 'auteur' ? 'on' : ''}" data-m="auteur">Auteurs</button><button class="ghost ${aeMode === 'editeur' ? 'on' : ''}" data-m="editeur">Éditeurs</button></div>
    <input id="ae-q" type="search" placeholder="Rechercher…" value="${esc(aeQ)}"><p class="mut">${list.length} résultat(s)</p><div id="ae-l">${list.slice(0, 150).map(([a, n]) => `<div class="card" data-a="${esc(a)}" style="cursor:pointer;padding:8px 12px"><b>${esc(a)}</b> <span class="mut">${n} livre(s)</span></div>`).join('')}</div>`;
  wireBack4(); view.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { aeMode = x.dataset.m; aeQ = ''; vAuteurs(); });
  $('#ae-q').oninput = e => { aeQ = e.target.value; const pos = e.target.selectionStart; vAuteurs(); const i = $('#ae-q'); i.focus(); i.setSelectionRange(pos, pos); };
  view.querySelectorAll('[data-a]').forEach(c => c.onclick = () => { aeSel = c.dataset.a; vAuteurs(); });
}

/* 3. Ajout d'ISBN en lot */
function vIsbn() {
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">➕ Ajouter des ISBN</h2></div>
    <p class="mut">Colle une liste d’ISBN (un par ligne, ou séparés par des espaces/virgules). Les fiches sont créées « à lire » puis complétées automatiquement (titre, couverture, auteur…). Le scan par photo n’est pas disponible : saisis le code-barres.</p>
    <textarea id="is-t" rows="8" placeholder="9782344012345&#10;978-2-8001-0000-0"></textarea><div class="row" style="margin-top:8px"><button class="primary" id="is-go">Ajouter</button></div><div class="mut" id="is-p" style="margin-top:8px"></div>`;
  wireBack4();
  $('#is-go').onclick = async () => {
    const found = [...new Set(($('#is-t').value.match(/(?:97[89][\s-]?)?(?:\d[\s-]?){9}[\dXx]/g) || []).map(x => x.replace(/[\s-]/g, '').toUpperCase()).filter(x => x.length === 10 || x.length === 13))];
    if (!found.length) { toast('Aucun ISBN reconnu'); return; }
    const have = new Set(state.books.map(b => String(b.isbn || '').replace(/\D/g, ''))), fresh = found.filter(i => !have.has(i)), added = [];
    fresh.forEach(i => { const b = { id: uid(), title: 'ISBN ' + i, isbn: i, status: 'toread', addedAt: new Date().toISOString(), seriesId: null }; state.books.push(b); added.push(b); });
    save(); $('#is-p').textContent = `${added.length} ajouté(s), ${found.length - added.length} déjà présent(s) ou ignoré(s).`;
    if (added.length) { await enrichBooks(added.slice(), $('#is-p')); toast('Fiches complétées'); }
  };
}

/* 4. Comparer deux années */
let cmpA = new Date().getFullYear() - 1, cmpB = new Date().getFullYear();
function vCompare() {
  const read = own4().filter(b => b.status === 'read' && b.endDate), yrs = [...new Set(read.map(b => b.endDate.slice(0, 4)))].sort().reverse();
  const stat = y => { const l = read.filter(b => b.endDate.startsWith(String(y))), cnt = f => { const m = new Map(); l.forEach(b => { const v = f(b); if (v) m.set(v, (m.get(v) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); }; return { n: l.length, pages: l.reduce((a, b) => a + (b.pages || 0), 0), kinds: cnt(b => KINDS[b.kind] || 'Autre'), authors: cnt(b => authorsDisp(b)[0]).slice(0, 5), series: new Set(l.map(b => b.seriesId).filter(Boolean)).size }; };
  const A = stat(cmpA), B = stat(cmpB), opt = v => yrs.map(y => `<option ${String(v) === y ? 'selected' : ''}>${y}</option>`).join(''), d = (a, b) => b === a ? '=' : (b > a ? '▲ +' : '▼ ') + (b - a);
  const kinds = [...new Set([...A.kinds, ...B.kinds].map(x => x[0]))];
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">⚖ Comparer deux années</h2></div>
    <div class="row"><select id="cm-a">${opt(cmpA)}</select><select id="cm-b">${opt(cmpB)}</select></div>
    <table class="tbl" style="margin-top:10px"><thead><tr><th></th><th>${cmpA}</th><th>${cmpB}</th><th>Écart</th></tr></thead><tbody>
    <tr style="cursor:default"><td>Livres lus</td><td>${A.n}</td><td>${B.n}</td><td>${d(A.n, B.n)}</td></tr>
    <tr style="cursor:default"><td>Pages</td><td>${A.pages}</td><td>${B.pages}</td><td>${d(A.pages, B.pages)}</td></tr>
    <tr style="cursor:default"><td>Séries lues</td><td>${A.series}</td><td>${B.series}</td><td>${d(A.series, B.series)}</td></tr>
    ${kinds.map(k => { const a = (A.kinds.find(x => x[0] === k) || [0, 0])[1], b = (B.kinds.find(x => x[0] === k) || [0, 0])[1]; return `<tr style="cursor:default"><td>${esc(k)}</td><td>${a}</td><td>${b}</td><td>${d(a, b)}</td></tr>`; }).join('')}</tbody></table>
    <div class="row" style="margin-top:12px"><div class="card"><b>Top auteurs ${cmpA}</b>${A.authors.map(([n, c]) => `<div>${esc(n)} <span class="mut">${c}</span></div>`).join('') || '<div class="mut">—</div>'}</div><div class="card"><b>Top auteurs ${cmpB}</b>${B.authors.map(([n, c]) => `<div>${esc(n)} <span class="mut">${c}</span></div>`).join('') || '<div class="mut">—</div>'}</div></div>`;
  wireBack4(); $('#cm-a').onchange = e => { cmpA = e.target.value; vCompare(); }; $('#cm-b').onchange = e => { cmpB = e.target.value; vCompare(); };
}

/* 5. Sauvegarde */
function vSauv() {
  const lb = state.lastBackup ? new Date(state.lastBackup).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'jamais';
  const old = !state.lastBackup || Date.now() - state.lastBackup > 7 * 864e5;
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">💾 Sauvegarde</h2></div>
    <div class="card"><b style="color:${old ? 'var(--acc)' : 'var(--ok)'}">${old ? '⚠ ' : '✔ '}Dernière sauvegarde téléchargée : ${lb}</b><div class="mut">${state.books.length} livres · ${state.series.length} séries</div>
    <div class="row" style="margin-top:10px"><button class="primary" id="sv-now">Sauvegarder maintenant</button></div><div class="mut" id="sv-m" style="margin-top:6px"></div></div>
    <div class="card"><b>Tester une sauvegarde</b><div class="mut">Choisis un fichier de sauvegarde : le site vérifie qu’il est lisible et affiche son contenu, sans rien modifier.</div><input type="file" id="sv-f" accept=".json,application/json" style="margin-top:8px"><div id="sv-r" style="margin-top:8px"></div></div>`;
  wireBack4();
  $('#sv-now').onclick = async () => {
    state.lastBackup = Date.now(); save(); const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })); a.download = `dans-ma-bulle-sauvegarde-${stamp}.json`; a.click();
    let m = 'Fichier téléchargé.'; try { if (window.cloudPush && typeof cloudOn !== 'undefined' && cloudOn) { await window.cloudPush(); m += ' Copie en ligne envoyée.'; } } catch (e) { m += ' (copie en ligne impossible pour le moment)'; }
    toast(m); vSauv();
  };
  $('#sv-f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const r = $('#sv-r');
    try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.books) || !Array.isArray(d.series)) throw new Error('structure inconnue'); r.innerHTML = `<b style="color:var(--ok)">✔ Fichier valide</b><div class="mut">${d.books.length} livres · ${d.series.length} séries${d.lastBackup ? ' · sauvegardé le ' + new Date(d.lastBackup).toLocaleDateString('fr-FR') : ''}. Pour le restaurer : Réglages → Importer.</div>`; }
    catch (err) { r.innerHTML = `<b style="color:var(--acc)">✘ Fichier illisible</b><div class="mut">${esc(err.message)}</div>`; }
  };
}

/* 6. Accueil personnalisable */
const HB = [['hhero', 'Lecture en cours'], ['hstats', 'Chiffres clés'], ['Derniers ajouts', 'Derniers ajouts'], ['Prochaines sorties', 'Prochaines sorties']];
const hbGet = () => { try { const o = JSON.parse(localStorage.getItem('ml_homeblocks') || 'null'); if (o && Array.isArray(o.order)) { o.order = o.order.filter(k => HB.some(x => x[0] === k)); return o; } } catch (e) {} return { order: HB.map(x => x[0]), hide: [] }; };
const hbSet = o => { try { localStorage.setItem('ml_homeblocks', JSON.stringify(o)); } catch (e) {} };
function vHomeCfg() {
  const o = hbGet(); HB.forEach(([k]) => { if (!o.order.includes(k)) o.order.push(k); });
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">🏠 Mon accueil</h2></div><p class="mut">Choisis les blocs affichés et leur ordre.</p>` + o.order.map((k, i) => `<div class="card row" style="align-items:center"><label style="flex:3;margin:0"><input type="checkbox" data-hv="${esc(k)}" ${o.hide.includes(k) ? '' : 'checked'}> ${esc(HB.find(x => x[0] === k)?.[1] || k)}</label><button class="ghost" data-up="${i}" style="flex:0" ${i ? '' : 'disabled'}>▲</button><button class="ghost" data-dn="${i}" style="flex:0" ${i < o.order.length - 1 ? '' : 'disabled'}>▼</button></div>`).join('') + '<div class="row"><button class="ghost" id="hc-reset">Rétablir par défaut</button></div>';
  wireBack4();
  view.querySelectorAll('[data-hv]').forEach(x => x.onchange = () => { o.hide = x.checked ? o.hide.filter(h => h !== x.dataset.hv) : [...o.hide, x.dataset.hv]; hbSet(o); });
  const mv = (i, j) => { [o.order[i], o.order[j]] = [o.order[j], o.order[i]]; hbSet(o); vHomeCfg(); };
  view.querySelectorAll('[data-up]').forEach(x => x.onclick = () => mv(+x.dataset.up, +x.dataset.up - 1)); view.querySelectorAll('[data-dn]').forEach(x => x.onclick = () => mv(+x.dataset.dn, +x.dataset.dn + 1));
  $('#hc-reset').onclick = () => { hbSet({ order: HB.map(x => x[0]), hide: [] }); vHomeCfg(); };
}
function applyHomeCfg() {
  const home = view.querySelector('.home'); if (!home) return; const o = hbGet();
  const secs = [...home.children].filter(e => e.tagName === 'SECTION'), id = s => s.classList.contains('hhero') ? 'hhero' : s.classList.contains('hstats') ? 'hstats' : (s.querySelector('h2')?.textContent || '').trim().replace(/\s*\(.*$/, '');
  const byKey = new Map(secs.map(s => [HB.find(x => id(s).startsWith(x[0]))?.[0], s]));
  const anchor = secs[secs.length - 1]?.nextSibling || null;
  o.order.forEach(k => { const s = byKey.get(k); if (s) { home.insertBefore(s, anchor); s.style.display = o.hide.includes(k) ? 'none' : ''; } });
}

/* 7. Badges */
function vBadges() {
  const bs = own4(), read = bs.filter(b => b.status === 'read'), kindN = k => bs.filter(b => b.kind === k).length;
  const days = [...new Set(read.map(b => b.endDate).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort(); let best = 0, run = 0, prev = null;
  days.forEach(d => { run = prev && (new Date(d) - new Date(prev)) / 864e5 === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; });
  const done = state.series.filter(s => { const bt = (seriesBooks().get(s.id) || []).filter(b => b.tome && b.status !== 'wish'); return bt.length >= 2 && !missingTomes(s).length && (s.pubStatus === 'finished'); }).length;
  const rated = bs.filter(b => b.rating).length, nSer = state.series.filter(s => hasBooks(s.id)).length;
  const B = [['📚', 'Collectionneuse', 'livres possédés', bs.length, [100, 500, 1000, 2500, 5000, 10000]], ['📖', 'Lectrice', 'livres lus', read.length, [10, 50, 100, 250, 500, 1000]], ['🗾', 'Mangaka de salon', 'mangas', kindN('manga'), [50, 100, 500, 1000]], ['🦸', 'Super fan', 'comics', kindN('comics'), [25, 100, 250]], ['🖼', 'Amatrice de BD', 'BD', kindN('bd'), [25, 100, 500]], ['🏁', 'Séries terminées', 'séries complètes', done, [1, 5, 10, 25, 50]], ['🔗', 'Série en série', 'séries suivies', nSer, [10, 50, 100, 250, 500]], ['🔥', 'Lecture quotidienne', 'jours de lecture d’affilée', best, [3, 7, 14, 30, 60]], ['⭐', 'Critique', 'livres notés', rated, [10, 50, 100, 500]]];
  const html = B.map(([ic, name, unit, v, steps]) => { const got = steps.filter(s => v >= s), next = steps.find(s => v < s); return `<div class="card"><b>${ic} ${name}</b> <span class="mut">${v} ${unit}</span><div style="margin:6px 0">${steps.map(s => `<span class="chip" style="${v >= s ? 'background:var(--ok);color:#fff;border-color:var(--ok)' : 'opacity:.5'}">${v >= s ? '🏅 ' : ''}${s}</span>`).join(' ')}</div>${next ? `<div class="bar"><i style="width:${Math.round(v / next * 100)}%"></i></div><div class="mut" style="font-size:.8rem">Prochain palier : ${next} (encore ${next - v})</div>` : '<div class="mut">Tous les paliers atteints 🎉</div>'}</div>`; }).join('');
  view.innerHTML = `<div class="row">${back4}<h2 style="flex:3;margin:0;text-align:center">🏅 Mes badges</h2></div>${html}`; wireBack4();
}

/* 8. Lecture rapide sur l'accueil + branchements */
function quickRead() {
  view.querySelectorAll('.hread[data-id]').forEach(el => {
    const b = state.books.find(x => x.id === el.dataset.id); if (!b || el.querySelector('.qr')) return;
    el.querySelector('.hinfo').insertAdjacentHTML('beforeend', `<div class="qr row" style="margin-top:6px"><button class="ghost" data-q="10" style="flex:0;white-space:nowrap">+10 p.</button><button class="ghost" data-q="50" style="flex:0;white-space:nowrap">+50 p.</button><button class="ghost" data-q="end" style="flex:0;white-space:nowrap">Terminé ✔</button></div>`);
    el.querySelectorAll('[data-q]').forEach(btn => btn.onclick = e => {
      e.stopPropagation(); const today = day4();
      if (btn.dataset.q === 'end') { b.status = 'read'; b.endDate = b.endDate || today; if (b.pages) b.page = b.pages; toast('Livre terminé 🎉'); }
      else { b.page = (b.page || 0) + +btn.dataset.q; if (b.pages && b.page >= b.pages) { b.page = b.pages; b.status = 'read'; b.endDate = b.endDate || today; toast('Livre terminé 🎉'); } else toast('Progression : ' + b.page + ' p.'); }
      save(); render();
    });
  });
}
const _vPlus4 = vPlus;
vPlus = function () {
  _vPlus4();
  const add = [['affiche', '🗓', 'Sorties à venir', 'Les prochains tomes en couvertures, par semaine'], ['auteurs', '👤', 'Auteurs et éditeurs', 'Tous les livres et ce qui manque, par auteur ou éditeur'], ['isbn', '➕', 'Ajouter des ISBN', 'Colle une liste, les fiches se complètent seules'], ['compare', '⚖', 'Comparer deux années', 'Livres, pages, genres, auteurs côte à côte'], ['sauv', '💾', 'Sauvegarde', 'Sauvegarder maintenant et tester un fichier'], ['homecfg', '🏠', 'Mon accueil', 'Choisir et ordonner les blocs'], ['badges', '🏅', 'Mes badges', 'Paliers à débloquer']];
  view.insertAdjacentHTML('beforeend', add.map(([k, i, t, d]) => `<div class="card" data-go4="${k}" style="cursor:pointer"><b>${i} ${t}</b><div class="mut">${d}</div></div>`).join(''));
  view.querySelectorAll('[data-go4]').forEach(c => c.onclick = () => { tab = c.dataset.go4; render(); });
};
const _hx4 = homeExtras; homeExtras = function () { _hx4(); quickRead(); applyHomeCfg(); };
