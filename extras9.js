/* ---------- Extras 9 : onglet « Manquants » — tous les tomes qui manquent, série par série ---------- */
let manqEtat = { q: '', filtre: 'tous', tri: 'peu', n: 40 };
const MANQ_FILTRES = { tous: 'Toutes', presque: 'Presque complètes (1 à 2)', finie: 'Séries terminées', cours: 'En cours' };
const MANQ_TRIS = { peu: 'Le moins manquant d’abord', beaucoup: 'Le plus manquant d’abord', az: 'A → Z' };

function manqPlages(l) {   // [3,7,8,9,12] -> « T3, T7–T9, T12 »
  const out = []; let i = 0;
  while (i < l.length) { let j = i; while (j + 1 < l.length && l[j + 1] === l[j] + 1) j++; out.push(j > i ? `T${l[i]}–T${l[j]}` : `T${l[i]}`); i = j + 1; }
  return out.join(', ');
}
function manqListe() {
  const q = norm(manqEtat.q);
  return state.series.map(s => ({ s, miss: missingTomes(s), poss: ownedTomes(s.id) })).filter(x => x.miss.length)
    .filter(x => !q || norm(x.s.name).includes(q))
    .filter(x => manqEtat.filtre === 'tous' || (manqEtat.filtre === 'presque' && x.miss.length <= 2) || (manqEtat.filtre === 'finie' && x.s.pubStatus === 'finished') || (manqEtat.filtre === 'cours' && suivie(x.s)))
    .sort((a, b) => manqEtat.tri === 'az' ? a.s.name.localeCompare(b.s.name, 'fr') : manqEtat.tri === 'beaucoup' ? (b.miss.length - a.miss.length) || a.s.name.localeCompare(b.s.name, 'fr') : (a.miss.length - b.miss.length) || a.s.name.localeCompare(b.s.name, 'fr'));
}
function manqVoeu(s, t) { const n = { s: s.name, t }; const ex = newsBook(n); return !!(ex && ex.status === 'wish'); }
function vManquants() {
  const tout = state.series.map(s => missingTomes(s).length).filter(n => n > 0), liste = manqListe(), montre = liste.slice(0, manqEtat.n);
  const chips = (obj, cle, lab) => Object.entries(obj).map(([k, l]) => `<button class="${manqEtat[cle] === k ? 'primary' : 'ghost'}" data-mq-${cle}="${k}" style="padding:6px 12px">${l}</button>`).join(' ');
  view.innerHTML = `<h2 style="margin:0 0 4px">🧩 Tomes manquants</h2>
    <p class="mut" style="margin:0 0 10px"><b>${tout.reduce((a, n) => a + n, 0).toLocaleString('fr-FR')}</b> tome(s) manquant(s) dans <b>${tout.length}</b> série(s). Touche un tome pour l’ajouter à ta wishlist ♡, une série pour la modifier.</p>
    <input id="mq-q" type="search" placeholder="Chercher une série…" value="${esc(manqEtat.q)}" autocomplete="off" style="width:100%;margin-bottom:8px">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${chips(MANQ_FILTRES, 'filtre')}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${chips(MANQ_TRIS, 'tri')}</div>
    <p class="mut">${liste.length} série(s)</p>
    ${montre.map(x => {
      const s = x.s, c = serieCover(s), tot = s.total || Math.max(...x.poss, ...x.miss), sorties = sortiesAjoutees(s).length;
      return `<div class="card" style="display:flex;gap:12px;align-items:flex-start">
        ${c ? `<img src="${esc(c)}" alt="" loading="lazy" style="width:56px;border-radius:6px;flex:none">` : '<div style="width:56px;height:80px;background:var(--bd);border-radius:6px;flex:none"></div>'}
        <div style="flex:1;min-width:0"><b data-mq-s="${s.id}" style="cursor:pointer">${esc(s.name)}</b>
          <div class="mut" style="font-size:.85rem">${x.poss.length} possédé(s) sur ${tot}${s.pubStatus === 'finished' ? ' · terminée' : s.pubStatus === 'ongoing' ? ' · en cours' : ''}${sorties ? ` · ${sorties} sortie(s) à venir` : ''}</div>
          <div style="margin:4px 0;font-size:.9rem"><b>Manque :</b> ${esc(manqPlages(x.miss))}</div>
          <div class="chips">${x.miss.slice(0, 12).map(t => `<button class="chip miss" data-mq-w="${s.id}|${t}" style="${manqVoeu(s, t) ? 'outline:2px solid var(--pri)' : ''}">${manqVoeu(s, t) ? '♥' : '♡'} T${t}</button>`).join('')}${x.miss.length > 12 ? `<button class="chip" data-mq-s="${s.id}">+${x.miss.length - 12} autres…</button>` : ''}</div></div></div>`;
    }).join('') || '<p class="mut">Aucun tome manquant pour ce filtre ✓</p>'}
    ${liste.length > manqEtat.n ? `<button class="ghost" id="mq-plus" style="width:100%">Voir plus (${liste.length - manqEtat.n})</button>` : ''}`;
  const q = document.getElementById('mq-q');
  q.oninput = () => { manqEtat.q = q.value; manqEtat.n = 40; const pos = q.selectionStart; vManquants(); const q2 = document.getElementById('mq-q'); q2.focus(); q2.setSelectionRange(pos, pos); };
  view.querySelectorAll('[data-mq-filtre]').forEach(b => b.onclick = () => { manqEtat.filtre = b.dataset.mqFiltre; manqEtat.n = 40; vManquants(); });
  view.querySelectorAll('[data-mq-tri]').forEach(b => b.onclick = () => { manqEtat.tri = b.dataset.mqTri; vManquants(); });
  view.querySelectorAll('[data-mq-s]').forEach(el => el.onclick = () => { const s = state.series.find(x => x.id === el.dataset.mqS); if (s) editSeries(s); });
  view.querySelectorAll('[data-mq-w]').forEach(b => b.onclick = () => { const [id, t] = b.dataset.mqW.split('|'), s = state.series.find(x => x.id === id); if (!s) return; const y = scrollY; newsWish({ s: s.name, t: +t }); vManquants(); scrollTo(0, y); });
  const p = document.getElementById('mq-plus'); if (p) p.onclick = () => { manqEtat.n += 40; const y = scrollY; vManquants(); scrollTo(0, y); };
}
