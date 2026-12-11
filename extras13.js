/* Bouton « ⇩ Planète BD » de la fiche des BD : lance le workflow GitHub « BD avec Planète BD » (copie du bouton Manga-News). */
/* Bouton « ⇩ Planète BD » de la fiche : lance le workflow GitHub « BD avec Planète BD » pour ce seul livre.
   (Planète BD ne se lit que depuis GitHub.) Il faut un jeton GitHub limité à ce dépôt, enregistré sur cet appareil. */
(function () {
  const DEP = 'vero91186/dans-ma-bulle', K = 'ml_gh_token';
  const API = 'https://api.github.com/repos/' + DEP + '/actions/';
  const hd = tok => ({ Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' });
  const actualiser = async (fid, un) => {   // rapatrie les fiches écrites par GitHub, ferme la fiche ouverte et réaffiche la liste
    try { await new Promise(r => setTimeout(r, 4000)); if (window.cloudPull) await window.cloudPull(); } catch (_) {}
    try { const f = document.getElementById('fiche'); if (f) { f.remove(); document.body.classList.remove('fiche-on'); } if (typeof render === 'function') render(); } catch (_) {}   // la fiche se ferme à la fin de la recherche
  };
  const prevenir = (ok, un, maj) => {
    const msg = ok ? '✅ Planète BD terminé' + (maj ? ' : fiche mise à jour, rouvre-la pour la voir' : un ? ' : recharge la fiche pour voir le résultat' : ' : recharge le site pour voir les fiches mises à jour') : '⚠ Planète BD s’est terminé avec une erreur (voir l’onglet Actions de GitHub)';
    try { toast(msg, 20000); } catch (_) {}
    try { if (Notification.permission === 'granted') new Notification('Dans ma bulle', { body: msg }); } catch (_) {}
    try { const t = document.title; document.title = '✅ Terminé · ' + t; setTimeout(() => { document.title = t; }, 30000); } catch (_) {}
  };
  const barre = {
    el: null, t: 0,
    go(depuis, nb) {   // barre de progression (estimation : ~30 s de démarrage + ~5 s par tome)
      this.stop(); const el = this.el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:14px;z-index:99999;width:min(92vw,420px);background:#111827;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 4px 16px rgba(0,0,0,.35);font:14px system-ui,sans-serif';
      el.innerHTML = '<div id="pb-b-txt" style="margin-bottom:6px"></div><div style="height:8px;background:#374151;border-radius:6px;overflow:hidden"><div id="pb-b-bar" style="height:100%;width:0;background:#3b82f6;transition:width .8s"></div></div>';
      document.body.appendChild(el); const tot = 30 + 5 * Math.max(1, nb || 1);
      const maj = () => { const s = (Date.now() - depuis) / 1000, p = Math.min(95, 100 * s / tot), q = el.querySelector('#pb-b-bar'), x = el.querySelector('#pb-b-txt'); if (!q) return;
        q.style.width = p + '%'; x.textContent = '🔎 Planète BD en cours… ' + Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0') + ' s' + (nb > 1 ? ' · ' + nb + ' tomes' : ''); };
      maj(); this.t = setInterval(maj, 1000);
    },
    stop(fin) { clearInterval(this.t); if (this.el) { if (fin) { const q = this.el.querySelector('#pb-b-bar'), x = this.el.querySelector('#pb-b-txt'); if (q) q.style.width = '100%'; if (x) x.textContent = fin; const el = this.el; setTimeout(() => el.remove(), 6000); } else this.el.remove(); this.el = null; } }
  };
  async function suivre(tok, depuis, un, fid, nb) {
    try { localStorage.setItem('ml_pb_suivi', JSON.stringify({ depuis, un, fid, nb })); } catch (_) {}
    barre.go(depuis, nb);
    let id = 0;
    for (let n = 0; n < 480; n++) {   // jusqu'à ~2 h, une vérification toutes les 15 s
      await new Promise(r => setTimeout(r, n ? 15000 : 8000));
      try {
        if (!id) {
          const j = await (await fetch(API + 'workflows/planetebd_bd.yml/runs?event=workflow_dispatch&per_page=5', { headers: hd(tok) })).json();
          const c = (j.workflow_runs || []).filter(x => Date.parse(x.created_at) >= depuis - 120000).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
          if (c) id = c.id; else continue;
        }
        const r = await (await fetch(API + 'runs/' + id, { headers: hd(tok) })).json();
        if (r.status === 'completed') { try { localStorage.removeItem('ml_pb_suivi'); } catch (_) {} await actualiser(fid, un); barre.stop(r.conclusion === 'success' ? '✅ Terminé' : '⚠ Terminé avec une erreur'); prevenir(r.conclusion === 'success', un, true); return; }
      } catch (_) {}
    }
  }
  try {   // si le site a été rechargé pendant la recherche, on reprend le suivi
    const s = JSON.parse(localStorage.getItem('ml_pb_suivi') || 'null'), tk = localStorage.getItem(K);
    if (s && tk && Date.now() - s.depuis < 3 * 3600e3) setTimeout(() => suivre(tk, s.depuis, s.un, s.fid, s.nb), 4000);
  } catch (_) {}
  document.addEventListener('click', async e => {
    const bt = e.target.closest && e.target.closest('[data-pb]'); if (!bt) return;
    e.preventDefault();
    const id = bt.getAttribute('data-pb'); let tok = ''; try { tok = localStorage.getItem(K) || ''; } catch (_) {}
    if (!tok) {
      tok = (prompt('Colle ton jeton GitHub (limité au dépôt dans-ma-bulle, droit « Actions : lecture et écriture »). Il reste sur cet appareil :') || '').trim();
      if (!tok) return; try { localStorage.setItem(K, tok); } catch (_) {}
    }
    const L = typeof state !== 'undefined' && state.books || [], bk = L.find(x => x.id === id), nbS = bk && bk.seriesId ? L.filter(x => x.seriesId === bk.seriesId).length : 0;
    const lienPB = s => /^https?:\/\/(www\.)?planetebd\.com\/(bd|manga|comics)\/[^/]+\/[^/]+\/[^/]+\/\d+\.html/i.test(s);
    const brut = (prompt('Planète BD : que veux-tu compléter ?\n\n1 = ce livre seulement' + (nbS > 1 ? '\nS = toute la série (' + nbS + ' tomes)' : '') + '\nun nombre (ex. 50) = les 50 prochaines BD pas encore traitées, tous titres confondus\nR = chercher ce livre moi-même sur Planète BD\nou COLLE ICI le lien de la fiche Planète BD que tu as trouvée', '1') || '').trim();
    const rep = lienPB(brut) ? '1' : brut.toLowerCase();
    if (!rep) return;
    if (rep === 'r') {   // recherche manuelle : ouvre Planète BD sur le titre (sans « T01 »), puis on recolle le lien trouvé dans ce même bouton
      const q = ((bk && bk.title) || '').replace(/\s*[-–,:(]?\s*(tome|vol\.?|volume|t\.?)\s*\d+.*$/i, '').trim();
      window.open('https://www.planetebd.com/recherche.html?mot-clef=' + encodeURIComponent(q), 'planetebd');
      toast('Quand tu as trouvé la bonne fiche, copie son lien, reclique sur ⇩ Planète BD et colle-le', 9000); return;
    }
    if (brut && /^https?:/i.test(brut) && !lienPB(brut)) { toast('Ce lien n’est pas une fiche d’album Planète BD (planetebd.com/bd/…/….html)', 8000); return; }
    const inputs = { essai_a_blanc: '0', max_tomes: '1' };
    if (lienPB(brut)) inputs.lien = brut.split('#')[0];
    if (rep === '1') inputs.livre_id = id;
    else if (rep === 's' && nbS > 1) { inputs.serie_id = String(bk.seriesId); inputs.max_tomes = '1000'; }
    else if (/^\d+$/.test(rep) && +rep > 0) inputs.max_tomes = String(Math.min(+rep, 1000));
    else { toast('Réponse non comprise'); return; }
    bt.disabled = true; const t0 = bt.textContent; bt.textContent = '… envoi';
    try {
      const r = await fetch('https://api.github.com/repos/' + DEP + '/actions/workflows/planetebd_bd.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs }) });
      if (r.status === 204) { try { Notification && Notification.permission === 'default' && Notification.requestPermission(); } catch (_) {} suivre(tok, Date.now(), rep === '1', id, rep === '1' ? 1 : rep === 's' ? nbS : +rep); }
      if (r.status === 204) toast('Planète BD lancé : ' + (rep === '1' ? 'recharge la fiche dans 1 à 2 minutes' : 'compte environ 5 secondes par tome, puis recharge le site'), 7000);
      else if (r.status === 401 || r.status === 403 || r.status === 404) { try { localStorage.removeItem(K); } catch (_) {} toast('Jeton refusé (' + r.status + ') : clique à nouveau pour en saisir un autre', 7000); }
      else toast('GitHub a répondu ' + r.status, 6000);
    } catch (_) { toast('Impossible de joindre GitHub', 6000); }
    bt.disabled = false; bt.textContent = t0;
  }, true);
})();

/* Case à cocher « Planète BD » de la fiche : valide ou retire à la main la complétion Planète BD (même marque que l'import automatique). */
document.addEventListener('change', e => {
  const c = e.target.closest && e.target.closest('[data-pbchk]'); if (!c) return;
  const b = (state.books || []).find(x => x.id === c.getAttribute('data-pbchk')); if (!b) return;
  b.extra = Object.assign({}, b.extra);
  if (c.checked) b.extra.planetebd = Object.assign({}, b.extra.planetebd, { date: new Date().toISOString().slice(0, 10), manuel: !(b.extra.planetebd && b.extra.planetebd.url) }); else delete b.extra.planetebd;
  save(); try { openFiche(b.id); } catch (_) { if (typeof render === 'function') render(); }
  toast(c.checked ? 'Marquée « complétée avec Planète BD »' : 'Marque Planète BD retirée');
}, true);

/* Filtres Planète BD : BD traitées / à traiter, avec le compteur « reste à traiter » (bouton de filtre, bandeau de la bibliothèque et accueil), comme pour Manga-News.
   Traitée = marque extra.planetebd ; à traiter = BD (hors liste de souhaits) sans cette marque ; « essayées » = déjà cherchées sans résultat (extra.planetebd_essai). */
(function () {
  const pbStats = () => {
    let ok = 0, reste = 0, essai = 0;
    for (const b of (state.books || [])) {
      if ((b.kind !== 'bd' && b.kind !== 'comics') || b.status === 'wish' || (typeof isHidden === 'function' && isHidden(b))) continue;
      if (b.extra && b.extra.planetebd) ok++; else { reste++; if (b.extra && b.extra.planetebd_essai) essai++; }
    }
    return { ok, reste, essai, total: ok + reste };
  };
  const fr = n => n.toLocaleString('fr-FR');
  const majLabels = () => { const s = pbStats(); FLT.pbok = '✓ BD et comics traités Planète BD (' + fr(s.ok) + ')'; FLT.pbko = '⏳ BD et comics à traiter Planète BD (' + fr(s.reste) + ')'; return s; };

  if (typeof vLibrary === 'function') {
    const _vl13 = vLibrary;
    vLibrary = function () {
      let s = null; try { s = majLabels(); } catch (e) {}
      _vl13();
      try {
        if (s && (flt.pbok || flt.pbko)) {
          const pct = s.total ? Math.round(s.ok / s.total * 100) : 0;
          view.insertAdjacentHTML('afterbegin', `<div class="card" data-pbbar style="font-size:.9rem">📗 Planète BD : <b>${fr(s.ok)}</b> traitées sur ${fr(s.total)} (${pct} %) · <b>reste ${fr(s.reste)} à traiter</b>${s.essai ? ` dont ${fr(s.essai)} cherchée(s) sans résultat` : ''}</div>`);
        }
      } catch (e) {}
    };
  }

  if (typeof homeExtras === 'function') {
    const _hx13 = homeExtras;
    homeExtras = function () {
      _hx13();
      try {
        const home = view.querySelector('.home'); if (!home) return;
        const s = pbStats(); if (!s.total) return;
        const txt = s.reste > 0 ? `📗 Planète BD : reste <b>${fr(s.reste)}</b> BD et comics à traiter sur ${fr(s.total)}` : '📗 Planète BD : toutes les BD et comics sont traités';
        home.insertAdjacentHTML('afterbegin', `<div class="mut" data-pb13 style="padding:6px 4px;font-size:.85rem;cursor:pointer">${txt}</div>`);
        const d = home.querySelector('[data-pb13]'); if (d) d.onclick = () => { tab = 'library'; Object.keys(flt).forEach(k => { flt[k] = false; }); flt.pbko = true; render(); };
      } catch (e) {}
    };
  }
})();
