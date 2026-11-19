/* ---------- Extras 7 : rythme de l'objectif annuel sur l'accueil ---------- */
if (typeof homeExtras === 'function') {
  const _hx7 = homeExtras;
  homeExtras = function () {
    _hx7();
    try {
      const home = view.querySelector('.home'), box = home && home.querySelector('.hstats');
      const yr = state.goal.year, tgt = +state.goal.target;
      if (!box || !tgt || yr !== new Date().getFullYear()) return;
      const read = state.books.filter(b => b.status === 'read' && (b.endDate || '').startsWith(String(yr))).length;
      const now = new Date(), start = new Date(yr, 0, 1), end = new Date(yr + 1, 0, 1);
      const attendu = tgt * (now - start) / (end - start);
      const ecart = read - attendu, reste = tgt - read;
      const joursRestants = Math.max(1, Math.ceil((end - now) / 864e5));
      let txt, ton = 'var(--mut)';
      if (reste <= 0) { txt = '🎉 Objectif atteint : ' + read + ' livres lus en ' + yr; ton = 'var(--ok)'; }
      else {
        const parMois = (reste / joursRestants * 30.4).toFixed(1).replace('.', ',');
        txt = (Math.abs(ecart) < 0.5 ? 'Pile dans le rythme' : ecart > 0 ? 'En avance de ' + Math.round(ecart) + ' livre(s)' : 'En retard de ' + Math.round(-ecart) + ' livre(s)') + ' · il en reste ' + reste + ', soit ' + parMois + ' par mois';
        if (ecart <= -0.5) ton = 'var(--acc)'; else ton = 'var(--ok)';
      }
      box.insertAdjacentHTML('afterend', `<p class="mut" style="margin:-8px 0 0;text-align:center;color:${ton}">${txt}</p>`);
    } catch (e) {}
  };
}

/* ---------- Série de jours de lecture et rappel quotidien ---------- */
const jourUTC = (d = 0) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
function serieLecture() {
  const jours = new Set((state.sessions || []).filter(s => s.pages > 0 && s.date).map(s => s.date));
  const auj = jourUTC(), lu = jours.has(auj);
  let n = 0, d = lu ? 0 : -1;
  while (jours.has(jourUTC(d))) { n++; d--; }
  let best = 0, run = 0, prev = null;
  [...jours].sort().forEach(j => { run = prev && (new Date(j) - new Date(prev)) === 864e5 ? run + 1 : 1; best = Math.max(best, run); prev = j; });
  return { n, best: Math.max(best, n), lu, total: jours.size };
}
const rappelHeure = () => { try { return localStorage.getItem('ml_rappel') || ''; } catch (e) { return ''; } };
function rappelCheck() {
  try {
    const h = rappelHeure(); if (!h || !/^\d{1,2}:\d{2}$/.test(h)) return;
    const now = new Date(), [hh, mm] = h.split(':').map(Number);
    if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm) return;
    if (serieLecture().lu) return;
    const k = 'ml_rappel_vu_' + jourUTC(); if (localStorage.getItem(k)) return; localStorage.setItem(k, '1');
    const s = serieLecture(), msg = s.n ? `Lis un peu aujourd’hui pour garder ta série de ${s.n} jour(s) 🔥` : 'Un petit moment de lecture aujourd’hui ? 📖';
    toast(msg);
    if ('Notification' in window && Notification.permission === 'granted') new Notification('Dans ma bulle', { body: msg });
  } catch (e) {}
}
setTimeout(rappelCheck, 8000); setInterval(rappelCheck, 5 * 60 * 1000);

/* Les boutons « +10 p. / +50 p. / Terminé » de l'accueil enregistrent désormais une séance */
if (typeof quickRead === 'function') {
  const _qr7 = quickRead;
  quickRead = function () {
    _qr7();
    view.querySelectorAll('.hread[data-id]').forEach(el => {
      if (el.dataset.s7) return; el.dataset.s7 = '1';
      el.addEventListener('click', e => {
        const btn = e.target.closest && e.target.closest('[data-q]'); if (!btn) return;
        const b = state.books.find(x => x.id === el.dataset.id); if (!b) return;
        const q = btn.dataset.q, reste = b.pages ? Math.max(0, b.pages - (b.page || 0)) : Infinity;
        const d = q === 'end' ? (b.pages ? reste : 0) : Math.min(+q, reste);
        if (d > 0 && isFinite(d)) state.sessions.push({ id: uid(), bookId: b.id, date: jourUTC(), pages: d });
      }, true);
    });
  };
}

if (typeof homeExtras === 'function') {
  const _hx7b = homeExtras;
  homeExtras = function () {
    _hx7b();
    try {
      const home = view.querySelector('.home'), box = home && home.querySelector('.hstats'); if (!box) return;
      const s = serieLecture(), h = rappelHeure();
      const txt = s.n ? `🔥 ${s.n} jour${s.n > 1 ? 's' : ''} de lecture d’affilée${s.lu ? '' : ' · lis aujourd’hui pour la garder'}${s.best > s.n ? ' · record ' + s.best : ''}` : (s.total ? 'Pas de lecture aujourd’hui · ta série repart à zéro' : 'Enregistre une séance de lecture pour lancer ta série');
      const anchor = box.nextElementSibling && box.nextElementSibling.tagName === 'P' ? box.nextElementSibling : box;
      anchor.insertAdjacentHTML('afterend', `<div class="row" id="serie7" style="align-items:center"><span class="mut" style="flex:1">${txt}</span><button class="ghost" id="rap7" style="flex:0;white-space:nowrap" title="Rappel quotidien">🔔 ${h ? h : 'Rappel'}</button></div>`);
      $('#rap7').onclick = async () => {
        const v = prompt('Heure du rappel quotidien (ex. 21:00). Laisse vide pour le désactiver.\nLe rappel s’affiche si le site est ouvert à cette heure et que tu n’as pas encore lu.', h || '21:00');
        if (v === null) return;
        const t = v.trim();
        if (t && !/^\d{1,2}:\d{2}$/.test(t)) return toast('Format attendu : 21:00');
        try { t ? localStorage.setItem('ml_rappel', t) : localStorage.removeItem('ml_rappel'); } catch (e) {}
        if (t && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
        toast(t ? 'Rappel réglé à ' + t : 'Rappel désactivé'); render();
      };
    } catch (e) {}
  };
}

/* ---------- Journal des recherches automatiques (nuit, Calibre) ---------- */
function vAuto() {
  const jours = 14, lim = new Date(Date.now() - jours * 864e5).toISOString().slice(0, 10), par = {};
  state.books.forEach(b => { const d = rechercheDate(b); if (d && d >= lim) (par[d] = par[d] || []).push(b); });
  const dates = Object.keys(par).sort().reverse(), fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  const champs = b => Object.entries((b.extra && b.extra.src) || {}).filter(([, v]) => /^Claude/i.test(v)).map(([k]) => k).join(', ');
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">✦ Recherches automatiques</h2></div>
    <p class="mut">Fiches examinées ou complétées par les tâches automatiques ces ${jours} derniers jours. Touche un livre pour vérifier sa fiche.</p>
    ${dates.map(d => `<h3>${fr(d)} <span class="mut">· ${par[d].length} fiche${par[d].length > 1 ? 's' : ''}</span></h3>${par[d].slice(0, 40).map(b => `<div class="card" data-auto="${b.id}" style="padding:8px 12px;cursor:pointer"><b>${esc(b.title)}</b>${champs(b) ? `<div class="mut">${esc(champs(b))}</div>` : ''}${fichManque(b).length ? `<div class="mut">Manque : ${esc(fichManque(b).join(', '))}</div>` : ''}</div>`).join('')}${par[d].length > 40 ? `<p class="mut">… et ${par[d].length - 40} autres</p>` : ''}`).join('') || '<p class="mut">Aucune recherche automatique récente.</p>'}`;
  wireBack6();
  view.querySelectorAll('[data-auto]').forEach(c => c.onclick = () => { const b = state.books.find(x => x.id === c.dataset.auto); if (b) editBook(b); });
}
const _vPlus8 = vPlus;
vPlus = function () {
  _vPlus8();
  view.insertAdjacentHTML('afterbegin', `<div class="card" data-go8="auto" style="cursor:pointer"><b>✦ Recherches automatiques</b><div class="mut">Ce que les tâches de nuit ont examiné ou complété</div></div>`);
  view.querySelectorAll('[data-go8]').forEach(c => c.onclick = () => { tab = 'auto'; render(); });
};

/* ---------- Contrôle des règles permanentes ---------- */
function vControle() {
  const bs = state.books.filter(b => !isHidden(b)), tit = b => b.title || '';
  const mangaKo = bs.filter(b => b.seriesId && b.tome && mangaTitle(b) !== tit(b)), sansTome = bs.filter(b => b.seriesId && !b.tome && !isOne(b) && b.status !== 'wish');
  const sansSerie = bs.filter(b => b.tome && !b.seriesId && b.status !== 'wish');
  const genres = {}; bs.forEach(b => { if (b.seriesId && b.kind) (genres[b.seriesId] = genres[b.seriesId] || new Set()).add(b.kind); });
  const mixtes = Object.entries(genres).filter(([, g]) => g.size > 1).map(([id, g]) => ({ nom: ((state.series.find(x => x.id === id) || {}).name || '?'), g: [...g].map(k => KINDS[k] || k).join(' / ') }));
  const bloc = (t, l, f) => `<h3>${t} <span class="mut">· ${l.length}</span></h3>${l.slice(0, 30).map(f).join('') || '<p class="mut">Rien à signaler ✓</p>'}${l.length > 30 ? `<p class="mut">… et ${l.length - 30} autres</p>` : ''}`;
  const lb = b => `<div class="card" data-ctl="${b.id}" style="padding:8px 12px;cursor:pointer">${esc(tit(b))}</div>`;
  view.innerHTML = `<div class="row">${back6}<h2 style="flex:3;margin:0;text-align:center">✔ Contrôle des règles</h2></div>
    <p class="mut">Vérifie tes règles permanentes. Touche un livre pour le corriger.</p>
    ${mangaKo.length ? `<button class="primary" id="ctl-ren">Renommer les ${mangaKo.length} titres en « Série T01 »</button>` : ''}
    ${bloc('Titres qui ne sont pas « Série T01 »', mangaKo, b => `<div class="card" data-ctl="${b.id}" style="padding:8px 12px;cursor:pointer">${esc(tit(b))} <span class="mut">→ ${esc(mangaTitle(b))}</span></div>`)}
    ${bloc('Livres d’une série sans numéro de tome', sansTome, lb)}
    ${bloc('Livres avec un numéro de tome mais sans série', sansSerie, lb)}
    ${bloc('Séries aux genres mélangés (à trancher)', mixtes, m => `<div class="card" style="padding:8px 12px"><b>${esc(m.nom)}</b> <span class="mut">${esc(m.g)}</span></div>`)}`;
  wireBack6();
  const ren = document.getElementById('ctl-ren'); if (ren) ren.onclick = () => { if (!confirm('Renommer ' + mangaKo.length + ' livres ?')) return; mangaKo.forEach(b => { b.title = mangaTitle(b); }); save(); toast(mangaKo.length + ' titres renommés'); vControle(); };
  view.querySelectorAll('[data-ctl]').forEach(c => c.onclick = () => { const b = state.books.find(x => x.id === c.dataset.ctl); if (b) editBook(b); });
}
const _vPlus9 = vPlus;
vPlus = function () {
  _vPlus9();
  view.insertAdjacentHTML('afterbegin', `<div class="card" data-go9="controle" style="cursor:pointer"><b>✔ Contrôle des règles</b><div class="mut">Titres « Série T01 », tomes sans série, genres mélangés</div></div>`);
  view.querySelectorAll('[data-go9]').forEach(c => c.onclick = () => { tab = 'controle'; render(); });
};
