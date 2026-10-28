/* ---------- Extras 6 : achats par éditeur, prochain tome, éditions, historique, résumé de la semaine ---------- */
const back6 = `<button class="ghost" data-back6 style="flex:0;white-space:nowrap">← Retour</button>`;
const wireBack6 = () => { const b = view.querySelector('[data-back6]'); if (b) b.onclick = () => { tab = 'plus'; render(); }; };
const own6 = () => state.books.filter(b => b.status !== 'wish' && !isHidden(b));
const day6 = (d = 0) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const pubOf6 = s => { const m = new Map(); (seriesBooks().get(s.id) || []).forEach(b => { if (b.publisher) m.set(b.publisher, (m.get(b.publisher) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
const openS6 = r => r.querySelectorAll('[data-s6]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s6)));

/* 1. Achats groupés par éditeur */
function vAchats() {
  const by = new Map(); let total = 0;
  state.series.filter(s => suivie(s) && hasBooks(s.id)).forEach(s => { const miss = tomesAAcheter(s); if (!miss.length) return; const p = pubOf6(s) || 'Éditeur inconnu'; (by.get(p) || by.set(p, []).get(p)).push({ s, miss }); total += miss.length; });
  const groups = [...by].sort((a, b) => b[1].reduce((x, y) => x + y.miss.length, 0) - a[1].reduce((x, y) => x + y.miss.length, 0));
  const fmt = miss => { const out = []; let i = 0; while (i < miss.length) { let j = i; while (j + 1 < miss.length && miss[j + 1] === miss[j] + 1) j++; out.push(j - i >= 2 ? `T${miss[i]}-${miss[j]}` : miss.slice(i, j + 1).map(n => 'T' + n).join(', ')); i = j + 1; } return out.join(', '); };
  const text = groups.map(([p, l]) => p + '\n' + l.sort((a, b) => a.s.name.localeCompare(b.s.name, 'fr')).map(x => `  [ ] ${x.s.name} : ${fmt(x.miss)}`).join('\n')).join('\n\n');
  view.innerHTML = `<div class="row noprint">${back6}<h2 style="flex:3;margin:0;text-align:center">🛒 Achats par éditeur</h2></div>
    <p class="mut noprint">${total} tome(s) à prendre dans ${groups.reduce((a, g) => a + g[1].length, 0)} séries suivies, regroupés par éditeur.</p>
    <div class="row noprint"><button class="primary" id="ac-copy">Copier la liste</button><button class="ghost" id="ac-share">Envoyer</button><button class="ghost" id="ac-print">🖨 Imprimer</button></div>
    ${groups.map(([p, l]) => `<h2>${esc(p)} <span class="mut">(${l.reduce((a, x) => a + x.miss.length, 0)})</span></h2>${l.sort((a, b) => a.s.name.localeCompare(b.s.name, 'fr')).map(x => `<div class="card" data-s6="${x.s.id}" style="cursor:pointer;padding:8px 12px"><b>${esc(x.s.name)}</b> <span class="mut">${esc(fmt(x.miss))}</span></div>`).join('')}`).join('') || '<p class="mut">Rien à acheter 🎉</p>'}`;
  wireBack6(); openS6(view);
  $('#ac-copy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Liste copiée'); } catch (e) { toast('Copie impossible'); } };
  $('#ac-share').onclick = async () => { try { if (navigator.share) await navigator.share({ title: 'Mes achats', text }); else { await navigator.clipboard.writeText(text); toast('Liste copiée'); } } catch (e) {} };
  $('#ac-print').onclick = () => window.print();
}

/* 2. Prochain tome à lire (séries entamées) */
function nextReads() {
  const out = [];
  state.series.forEach(s => { const p = seriesProgress(s); if (p.lastRead && p.nextBook) out.push({ s, b: p.nextBook, last: p.lastRead }); });
  return out.sort((a, b) => a.s.name.localeCompare(b.s.name, 'fr'));
}
function nextCard(x) { const c = coverOf(x.b); return `<div class="card" style="display:flex;gap:10px;align-items:center">${c ? `<img src="${esc(c)}" alt="" loading="lazy" style="width:44px;height:64px;object-fit:cover;border-radius:5px;flex:0 0 auto">` : ''}<div style="flex:1;min-width:0"><b>${esc(x.s.name)}</b> <span class="mut">dernier lu T${x.last}</span><div>Prochain : <b>T${x.b.tome}</b></div></div><button class="ghost" data-go6="${x.b.id}" style="flex:0;white-space:nowrap">Commencer</button></div>`; }
function wireNext(root) { root.querySelectorAll('[data-go6]').forEach(btn => btn.onclick = e => { e.stopPropagation(); const b = state.books.find(z => z.id === btn.dataset.go6); if (!b) return; b.status = 'reading'; b.startDate = b.startDate || day6(); save(); toast('Bonne lecture ! 📖'); tab = 'home'; render(); }); }
function vSuite() {
  const l = nextReads();
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">⏭ Prochains tomes à lire</h2></div><p class="mut">${l.length} série(s) entamée(s) dont le tome suivant est déjà chez toi.</p>${l.map(nextCard).join('') || '<p class="mut">Rien en attente.</p>'}`;
  wireBack6(); wireNext(view);
}

/* 3. Éditions d'une même série */
function vEditions() {
  const rows = state.series.map(s => { const m = new Map(); (seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish' && b.publisher).forEach(b => (m.get(b.publisher) || m.set(b.publisher, []).get(b.publisher)).push(b.tome || '?')); return { s, m }; }).filter(r => r.m.size >= 2).sort((a, b) => b.m.size - a.m.size || a.s.name.localeCompare(b.s.name, 'fr'));
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">📖 Éditions mélangées</h2></div><p class="mut">${rows.length} série(s) dont les tomes viennent de plusieurs éditeurs. Normal pour une réédition, à vérifier si tu voulais une collection homogène.</p>
    ${rows.map(({ s, m }) => `<div class="card" data-s6="${s.id}" style="cursor:pointer"><b>${esc(s.name)}</b> <span class="mut">${m.size} éditeurs</span>${[...m].sort((a, b) => b[1].length - a[1].length).map(([p, t]) => `<div class="mut" style="font-size:.85rem">${esc(p)} : ${t.sort((a, b) => a - b).map(n => 'T' + n).join(', ')}</div>`).join('')}</div>`).join('') || '<p class="mut">Aucune série mélangée.</p>'}`;
  wireBack6(); openS6(view);
}

/* 4. Historique des modifications (avec annulation) */
const HK = 'ml_hist', SNK = 'ml_hist_snap';
const hLoad = () => { try { return JSON.parse(localStorage.getItem(HK) || '[]'); } catch (e) { return []; } };
const hSave = h => { try { localStorage.setItem(HK, JSON.stringify(h.slice(-400))); } catch (e) {} };
let histSnap = null, histT = null;
const snapOf = () => { const m = new Map(); state.books.forEach(b => m.set(b.id, b)); return m; };
function histCheck() {
  if (!state.books || !state.books.length) return;
  const cur = snapOf();
  if (!histSnap) { histSnap = new Map([...cur].map(([id, b]) => [id, { s: b.status, t: b.title }])); return; }
  const ev = [], now = new Date().toISOString();
  for (const [id, b] of cur) { const o = histSnap.get(id); if (!o) ev.push({ at: now, k: 'add', id, t: b.title }); else if (o.s !== b.status) ev.push({ at: now, k: 'st', id, t: b.title, from: o.s, to: b.status }); }
  for (const [id, o] of histSnap) if (!cur.has(id)) ev.push({ at: now, k: 'del', id, t: o.t, book: window.__lastBooks && window.__lastBooks.get(id) || null });
  window.__lastBooks = cur;
  histSnap = new Map([...cur].map(([id, b]) => [id, { s: b.status, t: b.title }]));
  if (!ev.length) return;
  const h = hLoad();
  if (ev.length > 60) h.push({ at: now, k: 'bulk', t: ev.length + ' changements (synchronisation ou import)' }); else h.push(...ev);
  hSave(h);
}
const _save6 = save;
save = function () { _save6.apply(this, arguments); clearTimeout(histT); histT = setTimeout(histCheck, 500); };
setTimeout(() => { histCheck(); window.__lastBooks = snapOf(); }, 6000);
const HL = { add: '➕ Ajouté', del: '🗑 Supprimé', st: '🔁 Statut', bulk: '⚙ Lot' };
function vHistorique() {
  const h = hLoad().slice().reverse().slice(0, 150);
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">🕘 Historique</h2></div><p class="mut">Les dernières modifications faites sur cet appareil (ajouts, suppressions, changements de statut). Tu peux annuler une erreur.</p>
    ${h.map((e, i) => `<div class="card" style="padding:8px 12px;display:flex;gap:8px;align-items:center"><div style="flex:1;min-width:0"><b>${HL[e.k] || e.k}</b> ${esc(e.t || '')}${e.k === 'st' ? ` <span class="mut">${STATUS[e.from] || e.from} → ${STATUS[e.to] || e.to}</span>` : ''}<div class="mut" style="font-size:.78rem">${new Date(e.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</div></div>${(e.k === 'st' || (e.k === 'del' && e.book) || e.k === 'add') ? `<button class="ghost" data-un="${i}" style="flex:0;white-space:nowrap">Annuler</button>` : ''}</div>`).join('') || '<p class="mut">Aucune modification enregistrée pour l’instant.</p>'}`;
  wireBack6();
  view.querySelectorAll('[data-un]').forEach(btn => btn.onclick = () => {
    const e = h[+btn.dataset.un]; if (!e) return;
    if (e.k === 'st') { const b = state.books.find(x => x.id === e.id); if (!b) return toast('Livre introuvable'); b.status = e.from; }
    else if (e.k === 'del') { if (state.books.some(x => x.id === e.id)) return toast('Déjà présent'); state.books.push(e.book); }
    else if (e.k === 'add') { if (!confirm('Retirer ce livre ajouté ?')) return; state.books = state.books.filter(x => x.id !== e.id); }
    histSnap = null; save(); toast('Modification annulée'); vHistorique();
  });
}

/* 5. Résumé de la semaine */
function weekData() {
  const from = day6(-7), to = day6(7), bs = state.books.filter(b => !isHidden(b));
  const added = bs.filter(b => b.status !== 'wish' && (((b.extra && b.extra.added) || b.addedAt || '').slice(0, 10) >= from)), read = bs.filter(b => b.status === 'read' && (b.endDate || '') >= from);
  const sorties = []; state.series.filter(s => suivie(s) && hasBooks(s.id)).forEach(s => upcoming(s).forEach(f => { if (f.future && f.date.length === 10 && f.date <= to) sorties.push({ s, f }); }));
  return { added, read, sorties: sorties.sort((a, b) => a.f.date.localeCompare(b.f.date)), pages: read.reduce((a, b) => a + (b.pages || 0), 0), next: nextReads().slice(0, 3) };
}
const weekHtml = d => `<div class="tiles"><div class="tile"><b>${d.added.length}</b><span>livres ajoutés</span></div><div class="tile"><b>${d.read.length}</b><span>lus</span></div><div class="tile"><b>${d.pages}</b><span>pages lues</span></div><div class="tile"><b>${d.sorties.length}</b><span>sorties à venir</span></div></div>
  ${d.read.length ? `<h3>Lus cette semaine</h3>${d.read.slice(0, 8).map(b => `<div>✔ ${esc(b.title)}</div>`).join('')}` : ''}
  ${d.sorties.length ? `<h3>Sorties des 7 prochains jours</h3>${d.sorties.slice(0, 10).map(x => `<div>🗓 ${esc(x.s.name)} T${x.f.tome} <span class="mut">${esc(x.f.date)}</span></div>`).join('')}` : ''}
  ${d.next.length ? `<h3>À lire ensuite</h3>${d.next.map(x => `<div>⏭ ${esc(x.s.name)} T${x.b.tome}</div>`).join('')}` : ''}`;
function vSemaine() {
  const d = weekData();
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">📅 Ma semaine</h2></div><p class="mut">Les 7 derniers jours et les 7 prochains.</p>${weekHtml(d)}
    <div class="row" style="margin-top:12px"><button class="ghost" id="wk-n">🔔 Me prévenir le dimanche</button></div>`;
  wireBack6();
  $('#wk-n').onclick = async () => { try { if (!('Notification' in window)) return toast('Notifications indisponibles'); const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Je te préviendrai le dimanche à l’ouverture du site' : 'Notifications refusées'); } catch (e) {} };
}
function weekNotify() {
  try { if (!('Notification' in window) || Notification.permission !== 'granted') return; const now = new Date(); if (now.getDay() !== 0) return; const k = 'ml_week_' + day6(); if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); const d = weekData(); new Notification('Dans ma bulle · ta semaine', { body: `${d.added.length} ajoutés · ${d.read.length} lus · ${d.sorties.length} sorties à venir` }); } catch (e) {}
}
setTimeout(weekNotify, 10000);

/* Branchements : menu Plus + accueil */
const _vPlus6 = vPlus;
vPlus = function () {
  _vPlus6();
  view.insertAdjacentHTML('afterbegin', [['achats', '🛒', 'Achats par éditeur', 'Tomes manquants regroupés, à copier ou imprimer'], ['suite', '⏭', 'Prochains tomes à lire', 'Le tome suivant de chaque série entamée'], ['editions', '📖', 'Éditions mélangées', 'Séries dont les tomes viennent de plusieurs éditeurs'], ['histo', '🕘', 'Historique', 'Dernières modifications, avec annulation'], ['semaine', '📅', 'Ma semaine', 'Ajouts, lectures et sorties à venir']].map(([k, i, t, d]) => `<div class="card" data-go6b="${k}" style="cursor:pointer"><b>${i} ${t}</b><div class="mut">${d}</div></div>`).join(''));
  view.querySelectorAll('[data-go6b]').forEach(c => c.onclick = () => { tab = c.dataset.go6b; render(); });
};
const _hx6 = homeExtras;
homeExtras = function () {
  _hx6();
  const home = view.querySelector('.home'); if (!home) return;
  const nx = nextReads().slice(0, 4), wk = weekData();
  home.insertAdjacentHTML('beforeend', `${nx.length ? `<section class="h6"><div class="hhead"><h2>Prochains tomes à lire</h2></div>${nx.map(nextCard).join('')}<a class="hnote" data-go6c="suite">Voir tout</a></section>` : ''}<section class="h6"><details><summary><b>📅 Ma semaine</b> <span class="mut">${wk.added.length} ajoutés · ${wk.read.length} lus · ${wk.sorties.length} sorties</span></summary>${weekHtml(wk)}</details></section>`);
  wireNext(home); home.querySelectorAll('[data-go6c]').forEach(a => a.onclick = () => { tab = a.dataset.go6c; render(); });
};
