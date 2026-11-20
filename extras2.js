/* ---------- Extras 2 : mur de couvertures, rythme, séries en pause, fiches à compléter, budget, bilan en image ---------- */
const back2 = `<button class="ghost" data-back2 style="flex:0;white-space:nowrap">← Retour</button>`;
const wireBack2 = () => { const b = view.querySelector('[data-back2]'); if (b) b.onclick = () => { tab = 'plus'; render(); }; };
const ownedBooks2 = () => state.books.filter(b => b.status !== 'wish' && !isHidden(b));
const prix2 = b => { const v = parseFloat(String((b.extra && b.extra.price) || '').replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
const eur2 = n => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const ymd2 = b => ((b.extra && b.extra.added) || b.addedAt || '').slice(0, 10);

/* Page d'accueil des extras */
function vPlus() {
  const items = [['wall', '🧱', 'Mur de couvertures', 'Tes séries en grille, les tomes manquants en silhouettes grises'], ['pile', '📈', 'Rythme de lecture', 'Lectures par mois, pile à lire, séries entamées'], ['stale', '💤', 'Séries en pause', 'Séries en cours que tu n’as pas suivies depuis longtemps'], ['fiches', '🧰', 'Fiches à compléter', 'Livres sans couverture, date, type ou pages'], ['prix', '💶', 'Budget de la collection', 'Dépensé, prix moyen, coût pour compléter'], ['almost', '🎯', 'Séries presque finies', 'Celles où il ne manque que 1 ou 2 tomes'], ['wrap', '🎁', 'Bilan de l’année', 'Avec image à enregistrer et partager']];
  view.innerHTML = `<h2>Plus</h2>` + items.map(([k, i, t, d]) => `<div class="card" data-go2="${k}" style="cursor:pointer"><b>${i} ${t}</b><div class="mut">${d}</div></div>`).join('');
  view.querySelectorAll('[data-go2]').forEach(c => c.onclick = () => { tab = c.dataset.go2; render(); });
}

/* 1. Mur de couvertures par série */
let wallF = 'inc', wallN = 24, wallT = 'all';
function vWall() {
  let rows = state.series.filter(s => hasBooks(s.id)).map(s => ({ s, own: new Set(ownedTomes(s.id)), max: Math.max(s.total || 0, ...ownedTomes(s.id), ...upcoming(s).map(f => f.tome), 0) })).filter(r => r.max >= 2);
  if (wallT !== 'all') rows = rows.filter(r => serieType(r.s) === wallT);
  if (wallF === 'inc') rows = rows.filter(r => r.own.size < r.max);
  rows.sort((a, b) => (b.own.size / b.max) - (a.own.size / a.max) || a.s.name.localeCompare(b.s.name, 'fr'));
  const types = Object.entries(KINDS);
  view.innerHTML = `<div class="row">${back2}<h2 style="flex:3;margin:0;text-align:center">🧱 Mur de couvertures</h2></div>
    <div class="filters"><button class="ghost ${wallF === 'inc' ? 'on' : ''}" data-wf="inc">Incomplètes</button><button class="ghost ${wallF === 'all' ? 'on' : ''}" data-wf="all">Toutes</button></div>
    <div class="filters"><button class="ghost ${wallT === 'all' ? 'on' : ''}" data-wt="all">Tous types</button>${types.map(([k, l]) => `<button class="ghost ${wallT === k ? 'on' : ''}" data-wt="${k}">${l}</button>`).join('')}</div>
    <p class="mut">${rows.length} série(s). Les cases grises sont les tomes qui te manquent (en pointillé : à paraître).</p>
    ${rows.slice(0, wallN).map(({ s, own, max }) => {
      const bs = new Map((seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish' && b.tome).map(b => [+b.tome, b]));
      const fut = new Set(upcoming(s).filter(f => f.future).map(f => f.tome));
      const cells = Array.from({ length: Math.min(max, 80) }, (_, i) => { const n = i + 1, b = bs.get(n), c = b && coverOf(b);
        return own.has(n) ? `<div class="wcv" title="T${n}" style="${c ? `background-image:url('${esc(c)}')` : ''}">${c ? '' : 'T' + n}</div>` : `<div class="wcv" title="T${n} manquant" style="background:var(--card);border:1px ${fut.has(n) ? 'dashed' : 'solid'} var(--bd);display:flex;align-items:center;justify-content:center;color:var(--mut);font-size:.8rem;opacity:.7">T${n}</div>`; }).join('');
      return `<div class="card" data-s2="${s.id}"><b>${esc(s.name)}</b> <span class="mut">${own.size}/${max}</span><div class="wrapgrid" style="margin-top:8px">${cells}</div></div>`; }).join('') || '<p class="mut">Rien à afficher.</p>'}
    ${rows.length > wallN ? `<button class="ghost" id="wall-more">Voir plus (${rows.length - wallN})</button>` : ''}`;
  wireBack2();
  view.querySelectorAll('[data-wf]').forEach(x => x.onclick = () => { wallF = x.dataset.wf; wallN = 24; vWall(); });
  view.querySelectorAll('[data-wt]').forEach(x => x.onclick = () => { wallT = x.dataset.wt; wallN = 24; vWall(); });
  if ($('#wall-more')) $('#wall-more').onclick = () => { wallN += 24; vWall(); };
  view.querySelectorAll('[data-s2]').forEach(c => c.querySelector('b').onclick = () => editSeries(seriesById(c.dataset.s2)));
}

/* 2. Rythme de lecture */
function vPile() {
  const bs = ownedBooks2(), read = bs.filter(b => b.status === 'read' && /^\d{4}-\d{2}/.test(b.endDate || ''));
  const now = new Date(), months = [];
  for (let i = 23; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  const cnt = months.map(m => read.filter(b => b.endDate.startsWith(m)).length), mx = Math.max(1, ...cnt);
  const last12 = cnt.slice(-12).reduce((a, b) => a + b, 0), perMonth = last12 / 12;
  const pile = bs.filter(b => b.status === 'toread'), reading = bs.filter(b => b.status === 'reading');
  const delays = read.filter(b => ymd2(b) && b.endDate >= ymd2(b)).map(b => (new Date(b.endDate) - new Date(ymd2(b))) / 864e5).filter(d => d < 3650);
  const avgDelay = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : 0;
  const started = state.series.map(s => { const sb = (seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish' && b.tome); const r = sb.filter(b => b.status === 'read').length; return { s, r, tot: sb.length }; }).filter(x => x.r > 0 && x.r < x.tot).sort((a, b) => (b.tot - b.r) - (a.tot - a.r));
  const ML = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  view.innerHTML = `<div class="row">${back2}<h2 style="flex:3;margin:0;text-align:center">📈 Rythme de lecture</h2></div>
    <div class="tiles"><div class="tile"><b>${pile.length}</b><span>à lire</span></div><div class="tile"><b>${reading.length}</b><span>en cours</span></div><div class="tile"><b>${perMonth.toFixed(1).replace('.', ',')}</b><span>lus / mois (12 derniers)</span></div><div class="tile"><b>${perMonth > 0 ? Math.ceil(pile.length / perMonth) : '—'}</b><span>mois pour tout lire</span></div></div>
    ${avgDelay ? `<p class="mut">Délai moyen entre l’ajout d’un livre et sa lecture : <b>${avgDelay} jours</b> (sur ${delays.length} livres).</p>` : ''}
    <h2>Livres lus par mois (24 mois)</h2><div class="card"><div class="mchart">${months.map((m, i) => `<div class="mc"><span class="mv">${cnt[i] || ''}</span><div class="mb" style="height:${cnt[i] / mx * 100}%" title="${m} : ${cnt[i]} livre(s)"></div><span class="ml">${ML[+m.slice(5) - 1]}</span></div>`).join('')}</div><div class="mut" style="text-align:center">${months[0]} → ${months[23]}</div></div>
    <h2>Séries entamées, pas terminées (${started.length})</h2>${started.slice(0, 40).map(x => `<div class="card" data-s2="${x.s.id}" style="cursor:pointer"><b>${esc(x.s.name)}</b> <span class="mut">${x.r} lu(s) sur ${x.tot} possédé(s)</span>${progressLine(x.s)}</div>`).join('') || '<p class="mut">Aucune.</p>'}`;
  wireBack2(); view.querySelectorAll('[data-s2]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s2)));
}

/* 3. Séries en pause */
function vStale() {
  const lim = new Date(); lim.setFullYear(lim.getFullYear() - 1); const L = lim.toISOString().slice(0, 10);
  const rows = state.series.filter(s => suivie(s) && hasBooks(s.id)).map(s => { const bs = (seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish'); const last = bs.map(ymd2).filter(Boolean).sort().pop() || ''; return { s, last, miss: tomesAAcheter(s) }; })
    .filter(x => x.last && x.last < L && x.miss.length).sort((a, b) => a.last.localeCompare(b.last));
  view.innerHTML = `<div class="row">${back2}<h2 style="flex:3;margin:0;text-align:center">💤 Séries en pause</h2></div>
    <p class="mut">Séries suivies où tu n’as rien acheté depuis plus d’un an et où il reste des tomes à prendre (${rows.length}). Marque-les « abandonnées » dans leur fiche pour les ignorer.</p>
    ${rows.map(({ s, last, miss }) => `<div class="card" data-s2="${s.id}" style="cursor:pointer;display:flex;gap:12px">${serieCover(s) ? `<img src="${esc(serieCover(s))}" alt="" loading="lazy" style="width:48px;height:68px;object-fit:cover;border-radius:6px;flex:0 0 auto">` : ''}<div><b>${esc(s.name)}</b><div class="mut">Dernier ajout : ${last} · ${miss.length} tome(s) à prendre</div><div class="chips">${miss.slice(0, 10).map(n => `<span class="chip miss">T${n}</span>`).join('')}${miss.length > 10 ? '<span class="chip">…</span>' : ''}</div></div></div>`).join('') || '<p class="mut">Aucune série en pause 🎉</p>'}`;
  wireBack2(); view.querySelectorAll('[data-s2]').forEach(c => c.onclick = () => editSeries(seriesById(c.dataset.s2)));
}

/* 4. Fiches à compléter */
function vFiches() {
  const bs = ownedBooks2(), crit = [['cover', 'Sans couverture', b => !coverOf(b)], ['pubdate', 'Sans date de parution', b => !b.pubdate], ['kind', 'Sans type', b => !b.kind], ['pages', 'Sans nombre de pages', b => !b.pages], ['summary', 'Sans résumé', b => !resumeOf(b)], ['authors', 'Sans auteur', b => !b.authors], ['isbn', 'Sans ISBN', b => !b.isbn]];
  const todo = bs.filter(b => b.isbn && (!b.cover || !b.pubdate || !b.pages || !resumeOf(b) || !b.authors));
  view.innerHTML = `<div class="row">${back2}<h2 style="flex:3;margin:0;text-align:center">🧰 Fiches à compléter</h2></div>
    <p class="mut">${bs.length} livres possédés. Plus les fiches sont complètes, plus les statistiques sont justes.</p>
    ${crit.map(([k, l, f]) => { const n = bs.filter(f).length; return `<div class="hb"><span class="hl" style="width:50%">${l}</span><div class="ht"><i style="width:${bs.length ? n / bs.length * 100 : 0}%"></i></div><b>${n}</b></div>`; }).join('')}
    <div class="row" style="margin-top:12px"><button class="primary" id="fc-go" ${todo.length ? '' : 'disabled'}>Compléter ${todo.length} fiche(s) avec un ISBN</button><button class="ghost" id="fc-chk">Ouvrir le contrôle</button></div><div class="mut" id="fc-p" style="margin-top:8px"></div>`;
  wireBack2(); $('#fc-chk').onclick = () => { tab = 'check'; render(); };
  $('#fc-go').onclick = async () => { if (todo.length > 150 && !confirm(`Compléter ${todo.length} fiches peut être long. Continuer ?`)) return; await enrichBooks(todo.slice(), $('#fc-p')); vFiches(); };
}

/* 5. Budget */
function vPrix() {
  const bs = ownedBooks2(), withP = bs.filter(prix2), tot = withP.reduce((a, b) => a + prix2(b), 0), avg = withP.length ? tot / withP.length : 0;
  const byKind = Object.entries(KINDS).concat([['', 'Sans type']]).map(([k, l]) => { const x = withP.filter(b => (b.kind || '') === k); return [l, x.length, x.reduce((a, b) => a + prix2(b), 0)]; }).filter(r => r[1]);
  const bySer = state.series.map(s => { const x = (seriesBooks().get(s.id) || []).filter(b => b.status !== 'wish' && prix2(b)); return [s.name, x.length, x.reduce((a, b) => a + prix2(b), 0)]; }).filter(r => r[1]).sort((a, b) => b[2] - a[2]).slice(0, 10);
  const rem = state.series.filter(s => suivie(s) && hasBooks(s.id)).reduce((a, s) => a + tomesAAcheter(s).length, 0);
  view.innerHTML = `<div class="row">${back2}<h2 style="flex:3;margin:0;text-align:center">💶 Budget</h2></div>
    <div class="tiles"><div class="tile"><b>${eur2(tot)}</b><span>dépensé (prix saisis)</span></div><div class="tile"><b>${withP.length}</b><span>livres avec un prix</span></div><div class="tile"><b>${avg ? eur2(avg) : '—'}</b><span>prix moyen</span></div><div class="tile"><b>${avg ? eur2(avg * rem) : '—'}</b><span>pour les ${rem} tomes à prendre</span></div></div>
    <p class="mut">Les prix sont ceux que tu as saisis dans les fiches (champ « Prix »). ${bs.length - withP.length} livre(s) n’en ont pas : le total est donc un minimum. L’estimation à droite = prix moyen × tomes manquants ou à paraître des séries suivies.</p>
    ${byKind.length ? `<h2>Par type</h2><div class="card">${byKind.map(([l, n, t]) => `<div class="hb"><span class="hl" style="width:30%">${l}</span><div class="ht"><i style="width:${t / Math.max(...byKind.map(r => r[2])) * 100}%"></i></div><b style="white-space:nowrap">${eur2(t)}</b></div>`).join('')}</div>` : ''}
    ${bySer.length ? `<h2>Séries les plus coûteuses</h2><div class="card">${bySer.map(([l, n, t]) => `<div class="hb"><span class="hl" style="width:50%">${esc(l)}</span><div class="ht"><i style="width:${t / bySer[0][2] * 100}%"></i></div><b style="white-space:nowrap">${eur2(t)}</b></div>`).join('')}</div>` : ''}`;
  wireBack2();
}

/* 6. Bilan en image */
function wrapImage(Y) {
  const d = wrapData(Y), W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, '#2b1a4a'); grd.addColorStop(1, '#e85d9a'); g.fillStyle = grd; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 48px sans-serif'; g.fillText('Mon année de lecture ' + Y, W / 2, 120);
  g.font = '700 260px sans-serif'; g.fillText(String(d.read.length), W / 2, 400); g.font = '500 48px sans-serif'; g.fillText('livre' + (d.read.length > 1 ? 's' : '') + ' lu' + (d.read.length > 1 ? 's' : ''), W / 2, 470);
  g.font = '400 40px sans-serif'; g.fillText(`${d.pages} pages · ${d.nSeries} séries · ${d.done.length} terminées`, W / 2, 545);
  let y = 640; g.textAlign = 'left';
  if (d.authors.length) { g.font = '600 38px sans-serif'; g.fillText('Auteurs préférés', 90, y); y += 20; d.authors.slice(0, 4).forEach(([n, k]) => { y += 54; g.font = '400 36px sans-serif'; g.fillText(`${n} (${k})`.slice(0, 40), 110, y); }); y += 50; }
  if (d.bestMonth) { g.font = '400 38px sans-serif'; g.fillText(`Meilleur mois : ${d.bestMonth.name} (${d.bestMonth.n})`, 90, y); y += 56; }
  if (d.longest) { g.font = '400 38px sans-serif'; g.fillText(('Le plus long : ' + d.longest.title).slice(0, 44), 90, y); y += 56; }
  g.textAlign = 'center'; g.font = '400 30px sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('Dans ma bulle', W / 2, H - 50);
  return c;
}
const _vWrap0 = vWrap;
vWrap = function () {
  _vWrap0();
  const row = view.querySelector('#wr-share')?.parentElement; if (!row) return;
  row.insertAdjacentHTML('beforeend', '<button class="ghost" id="wr-img">🖼 Image</button>');
  $('#wr-img').onclick = () => {
    const c = wrapImage(wrapY);
    c.toBlob(async blob => {
      const f = new File([blob], `bilan-${wrapY}.png`, { type: 'image/png' });
      try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Bilan ' + wrapY }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.name; a.click(); toast('Image enregistrée');
    });
  };
};

/* Accès depuis les statistiques */
const _vStats0 = vStats;
vStats = function () { _vStats0(); view.insertAdjacentHTML('afterbegin', '<div class="row"><button class="ghost" id="st-plus">✨ Plus : mur de couvertures, rythme, budget…</button></div>'); $('#st-plus').onclick = () => { tab = 'plus'; render(); }; };
