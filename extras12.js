/* Bouton « ⇩ Manga-News » de la fiche : lance le workflow GitHub « Mangas avec Manga-News » pour ce seul livre.
   (Manga-News bloque les serveurs du site : seul GitHub peut le lire.) Il faut un jeton GitHub limité à ce dépôt, enregistré sur cet appareil. */
(function () {
  const DEP = 'vero91186/dans-ma-bulle', K = 'ml_gh_token';
  const API = 'https://api.github.com/repos/' + DEP + '/actions/';
  const hd = tok => ({ Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' });
  const actualiser = async (fid, un) => {   // rapatrie les fiches écrites par GitHub, ferme la fiche ouverte et réaffiche la liste
    try { await new Promise(r => setTimeout(r, 4000)); if (window.cloudPull) await window.cloudPull(); } catch (_) {}
    try { const f = document.getElementById('fiche'); if (f) { f.remove(); document.body.classList.remove('fiche-on'); } if (typeof render === 'function') render(); } catch (_) {}   // la fiche se ferme à la fin de la recherche
  };
  const prevenir = (ok, un, maj) => {
    const msg = ok ? '✅ Manga-News terminé' + (maj ? ' : fiche mise à jour, rouvre-la pour la voir' : un ? ' : recharge la fiche pour voir le résultat' : ' : recharge le site pour voir les fiches mises à jour') : '⚠ Manga-News s’est terminé avec une erreur (voir l’onglet Actions de GitHub)';
    try { toast(msg, 20000); } catch (_) {}
    try { if (Notification.permission === 'granted') new Notification('Dans ma bulle', { body: msg }); } catch (_) {}
    try { const t = document.title; document.title = '✅ Terminé · ' + t; setTimeout(() => { document.title = t; }, 30000); } catch (_) {}
  };
  const barre = {
    el: null, t: 0,
    go(depuis, nb) {   // barre de progression (estimation : ~30 s de démarrage + ~5 s par tome)
      this.stop(); const el = this.el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:14px;z-index:99999;width:min(92vw,420px);background:#111827;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 4px 16px rgba(0,0,0,.35);font:14px system-ui,sans-serif';
      el.innerHTML = '<div id="mn-b-txt" style="margin-bottom:6px"></div><div style="height:8px;background:#374151;border-radius:6px;overflow:hidden"><div id="mn-b-bar" style="height:100%;width:0;background:#3b82f6;transition:width .8s"></div></div>';
      document.body.appendChild(el); const tot = 30 + 5 * Math.max(1, nb || 1);
      const maj = () => { const s = (Date.now() - depuis) / 1000, p = Math.min(95, 100 * s / tot), q = el.querySelector('#mn-b-bar'), x = el.querySelector('#mn-b-txt'); if (!q) return;
        q.style.width = p + '%'; x.textContent = '🔎 Manga-News en cours… ' + Math.floor(s / 60) + ' min ' + String(Math.floor(s % 60)).padStart(2, '0') + ' s' + (nb > 1 ? ' · ' + nb + ' tomes' : ''); };
      maj(); this.t = setInterval(maj, 1000);
    },
    stop(fin) { clearInterval(this.t); if (this.el) { if (fin) { const q = this.el.querySelector('#mn-b-bar'), x = this.el.querySelector('#mn-b-txt'); if (q) q.style.width = '100%'; if (x) x.textContent = fin; const el = this.el; setTimeout(() => el.remove(), 6000); } else this.el.remove(); this.el = null; } }
  };
  async function suivre(tok, depuis, un, fid, nb) {
    try { localStorage.setItem('ml_mn_suivi', JSON.stringify({ depuis, un, fid, nb })); } catch (_) {}
    barre.go(depuis, nb);
    let id = 0;
    for (let n = 0; n < 480; n++) {   // jusqu'à ~2 h, une vérification toutes les 15 s
      await new Promise(r => setTimeout(r, n ? 15000 : 8000));
      try {
        if (!id) {
          const j = await (await fetch(API + 'workflows/manganews_mangas.yml/runs?event=workflow_dispatch&per_page=5', { headers: hd(tok) })).json();
          const c = (j.workflow_runs || []).filter(x => Date.parse(x.created_at) >= depuis - 120000).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
          if (c) id = c.id; else continue;
        }
        const r = await (await fetch(API + 'runs/' + id, { headers: hd(tok) })).json();
        if (r.status === 'completed') { try { localStorage.removeItem('ml_mn_suivi'); } catch (_) {} await actualiser(fid, un); barre.stop(r.conclusion === 'success' ? '✅ Terminé' : '⚠ Terminé avec une erreur'); prevenir(r.conclusion === 'success', un, true); return; }
      } catch (_) {}
    }
  }
  try {   // si le site a été rechargé pendant la recherche, on reprend le suivi
    const s = JSON.parse(localStorage.getItem('ml_mn_suivi') || 'null'), tk = localStorage.getItem(K);
    if (s && tk && Date.now() - s.depuis < 3 * 3600e3) setTimeout(() => suivre(tk, s.depuis, s.un, s.fid, s.nb), 4000);
  } catch (_) {}
  document.addEventListener('click', async e => {
    const bt = e.target.closest && e.target.closest('[data-mn]'); if (!bt) return;
    e.preventDefault();
    const id = bt.getAttribute('data-mn'); let tok = ''; try { tok = localStorage.getItem(K) || ''; } catch (_) {}
    if (!tok) {
      tok = (prompt('Colle ton jeton GitHub (limité au dépôt dans-ma-bulle, droit « Actions : lecture et écriture »). Il reste sur cet appareil :') || '').trim();
      if (!tok) return; try { localStorage.setItem(K, tok); } catch (_) {}
    }
    const L = typeof state !== 'undefined' && state.books || [], bk = L.find(x => x.id === id), nbS = bk && bk.seriesId ? L.filter(x => x.seriesId === bk.seriesId).length : 0;
    const lienMN = s => /^https?:\/\/(www\.)?manga-news\.com\/index\.php\/(manga|serie)\/[^/?#\s]+(\/vol-\d+)?\/?([?#].*)?$/i.test(s);
    const brut = (prompt('Manga-News : que veux-tu compléter ?\n\n1 = ce livre seulement' + (nbS > 1 ? '\nS = toute la série (' + nbS + ' tomes)' : '') + '\nun nombre (ex. 50) = les 50 prochains mangas pas encore traités, tous titres confondus\nR = chercher ce manga moi-même sur Manga-News\nou COLLE ICI le lien de la fiche Manga-News que tu as trouvée' + (nbS > 1 ? ' (les autres tomes de la série suivent)' : ''), '1') || '').trim();
    const rep = lienMN(brut) ? '1' : brut.toLowerCase();
    if (!rep) return;
    if (rep === 'r') {   // recherche manuelle : ouvre Manga-News sur le titre (sans « T01 »), puis on recolle le lien trouvé dans ce même bouton
      const q = ((bk && bk.title) || '').replace(/\s*[-–,:(]?\s*(tome|vol\.?|volume|t\.?)\s*\d+.*$/i, '').trim();
      window.open('https://www.manga-news.com/index.php/recherche/?q=' + encodeURIComponent(q), 'manganews');
      toast('Quand tu as trouvé la bonne fiche, copie son lien, reclique sur ⇩ Manga-News et colle-le', 9000); return;
    }
    if (brut && /^https?:/i.test(brut) && !lienMN(brut)) { toast('Ce lien n’est pas une fiche Manga-News (manga-news.com/index.php/manga/…/vol-1)', 8000); return; }
    const inputs = { essai_a_blanc: '0', max_tomes: '1' };
    if (lienMN(brut)) inputs.lien = brut.split('#')[0].split('?')[0];
    if (rep === '1') inputs.livre_id = id;
    else if (rep === 's' && nbS > 1) { inputs.serie_id = String(bk.seriesId); inputs.max_tomes = '1000'; }
    else if (/^\d+$/.test(rep) && +rep > 0) inputs.max_tomes = String(Math.min(+rep, 1000));
    else { toast('Réponse non comprise'); return; }
    bt.disabled = true; const t0 = bt.textContent; bt.textContent = '… envoi';
    try {
      const r = await fetch('https://api.github.com/repos/' + DEP + '/actions/workflows/manganews_mangas.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs }) });
      if (r.status === 204) { try { Notification && Notification.permission === 'default' && Notification.requestPermission(); } catch (_) {} suivre(tok, Date.now(), rep === '1', id, rep === '1' ? 1 : rep === 's' ? nbS : +rep); }
      if (r.status === 204) toast('Manga-News lancé : ' + (rep === '1' ? 'recharge la fiche dans 1 à 2 minutes' : 'compte environ 5 secondes par tome, puis recharge le site'), 7000);
      else if (r.status === 401 || r.status === 403 || r.status === 404) { try { localStorage.removeItem(K); } catch (_) {} toast('Jeton refusé (' + r.status + ') : clique à nouveau pour en saisir un autre', 7000); }
      else toast('GitHub a répondu ' + r.status, 6000);
    } catch (_) { toast('Impossible de joindre GitHub', 6000); }
    bt.disabled = false; bt.textContent = t0;
  }, true);
})();

/* Les mangas ne sont plus identifiés par Amazon mais par Manga-News : la coche Amazon est retirée de tous les mangas, à chaque chargement et toutes les 20 secondes
   (un appareil ou un onglet resté sur l'ancienne version ne peut plus la remettre durablement). Sauvegarde côté base : ml_books_amazon_backup. */
(function () {
  const passe = () => {
    if (typeof state === 'undefined' || !state.books || !state.books.length) return;
    let k = 0;
    for (const b of state.books) if (b.kind === 'manga' && b.extra && (b.extra.amazon || b.extra.amzInfo)) { b.extra = Object.assign({}, b.extra); delete b.extra.amazon; delete b.extra.amzInfo; k++; }
    if (k) { try { save(); if (typeof render === 'function') render(); } catch (_) {} try { toast(k + ' manga(s) : coche Amazon retirée'); } catch (_) {} }
  };
  setInterval(passe, 20000); setTimeout(passe, 3000);
})();

/* Case à cocher « Manga-News » de la fiche : valide ou retire à la main la complétion Manga-News (même marque que l'import automatique). */
document.addEventListener('change', e => {
  const c = e.target.closest && e.target.closest('[data-mnchk]'); if (!c) return;
  const b = (state.books || []).find(x => x.id === c.getAttribute('data-mnchk')); if (!b) return;
  b.extra = Object.assign({}, b.extra);
  if (c.checked) b.extra.manganews = Object.assign({}, b.extra.manganews, { date: new Date().toISOString().slice(0, 10), manuel: !(b.extra.manganews && b.extra.manganews.url) }); else delete b.extra.manganews;
  save(); try { openFiche(b.id); } catch (_) { if (typeof render === 'function') render(); }
  toast(c.checked ? 'Marquée « complétée avec Manga-News »' : 'Marque Manga-News retirée');
}, true);

/* Filtres Manga-News : mangas traités / à traiter, avec le compteur « reste à traiter » (bouton de filtre, bandeau de la bibliothèque et accueil).
   Traité = marque extra.manganews ; à traiter = manga (hors liste de souhaits) sans cette marque ; « essayés » = déjà cherchés sans résultat (extra.manganews_essai). */
(function () {
  const mnStats = () => {
    let ok = 0, reste = 0, essai = 0;
    for (const b of (state.books || [])) {
      if (b.kind !== 'manga' || b.status === 'wish' || (typeof isHidden === 'function' && isHidden(b))) continue;
      if (b.extra && b.extra.manganews) ok++; else { reste++; if (b.extra && b.extra.manganews_essai) essai++; }
    }
    return { ok, reste, essai, total: ok + reste };
  };
  const fr = n => n.toLocaleString('fr-FR');
  const majLabels = () => { const s = mnStats(); FLT.mnok = '✓ Mangas traités Manga-News (' + fr(s.ok) + ')'; FLT.mnko = '⏳ Mangas à traiter Manga-News (' + fr(s.reste) + ')'; FLT.mnno = '✗ Mangas sans résultat Manga-News (' + fr(s.essai) + ')'; try { FLT.pbno = '✗ BD et comics sans résultat Planète BD (' + fr((state.books || []).filter(b => (b.kind === "bd" || b.kind === "comics") && b.extra && b.extra.planetebd_essai && !b.extra.planetebd).length) + ')'; } catch (e) {} return s; };

  if (typeof vLibrary === 'function') {
    const _vl12 = vLibrary;
    vLibrary = function () {
      let s = null; try { s = majLabels(); } catch (e) {}
      _vl12();
      try {
        if (s && (flt.mnok || flt.mnko)) {
          const pct = s.total ? Math.round(s.ok / s.total * 100) : 0;
          view.insertAdjacentHTML('afterbegin', `<div class="card" data-mnbar style="font-size:.9rem">📖 Manga-News : <b>${fr(s.ok)}</b> traités sur ${fr(s.total)} (${pct} %) · <b>reste ${fr(s.reste)} à traiter</b>${s.essai ? ` dont ${fr(s.essai)} cherché(s) sans résultat` : ''}</div>`);
        }
      } catch (e) {}
    };
  }

  if (typeof homeExtras === 'function') {
    const _hx12 = homeExtras;
    homeExtras = function () {
      _hx12();
      try {
        const home = view.querySelector('.home'); if (!home) return;
        const s = mnStats(); if (!s.total) return;
        const txt = s.reste > 0 ? `📖 Manga-News : reste <b>${fr(s.reste)}</b> manga(s) à traiter sur ${fr(s.total)}` : '📖 Manga-News : tous les mangas sont traités';
        home.insertAdjacentHTML('afterbegin', `<div class="mut" data-mn12 style="padding:6px 4px;font-size:.85rem;cursor:pointer">${txt}</div>`);
        const d = home.querySelector('[data-mn12]'); if (d) d.onclick = () => { tab = 'library'; Object.keys(flt).forEach(k => { flt[k] = false; }); flt.mnko = true; render(); };
      } catch (e) {}
    };
  }
})();
