/* Bouton « ⇩ Manga-News » de la fiche : lance le workflow GitHub « Mangas avec Manga-News » pour ce seul livre.
   (Manga-News bloque les serveurs du site : seul GitHub peut le lire.) Il faut un jeton GitHub limité à ce dépôt, enregistré sur cet appareil. */
(function () {
  const DEP = 'vero91186/dans-ma-bulle', K = 'ml_gh_token';
  document.addEventListener('click', async e => {
    const bt = e.target.closest && e.target.closest('[data-mn]'); if (!bt) return;
    e.preventDefault();
    const id = bt.getAttribute('data-mn'); let tok = ''; try { tok = localStorage.getItem(K) || ''; } catch (_) {}
    if (!tok) {
      tok = (prompt('Colle ton jeton GitHub (limité au dépôt dans-ma-bulle, droit « Actions : lecture et écriture »). Il reste sur cet appareil :') || '').trim();
      if (!tok) return; try { localStorage.setItem(K, tok); } catch (_) {}
    }
    const L = typeof state !== 'undefined' && state.books || [], bk = L.find(x => x.id === id), nbS = bk && bk.seriesId ? L.filter(x => x.seriesId === bk.seriesId).length : 0;
    const rep = (prompt('Manga-News : que veux-tu compléter ?\n\n1 = ce livre seulement' + (nbS > 1 ? '\nS = toute la série (' + nbS + ' tomes)' : '') + '\nun nombre (ex. 50) = les 50 prochains mangas pas encore traités, tous titres confondus', '1') || '').trim().toLowerCase();
    if (!rep) return;
    const inputs = { essai_a_blanc: '0', max_tomes: '1' };
    if (rep === '1') inputs.livre_id = id;
    else if (rep === 's' && nbS > 1) { inputs.serie_id = String(bk.seriesId); inputs.max_tomes = '1000'; }
    else if (/^\d+$/.test(rep) && +rep > 0) inputs.max_tomes = String(Math.min(+rep, 1000));
    else { toast('Réponse non comprise'); return; }
    bt.disabled = true; const t0 = bt.textContent; bt.textContent = '… envoi';
    try {
      const r = await fetch('https://api.github.com/repos/' + DEP + '/actions/workflows/manganews_mangas.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs }) });
      if (r.status === 204) toast('Manga-News lancé : ' + (rep === '1' ? 'recharge la fiche dans 1 à 2 minutes' : 'compte environ 5 secondes par tome, puis recharge le site'), 7000);
      else if (r.status === 401 || r.status === 403 || r.status === 404) { try { localStorage.removeItem(K); } catch (_) {} toast('Jeton refusé (' + r.status + ') : clique à nouveau pour en saisir un autre', 7000); }
      else toast('GitHub a répondu ' + r.status, 6000);
    } catch (_) { toast('Impossible de joindre GitHub', 6000); }
    bt.disabled = false; bt.textContent = t0;
  }, true);
})();

/* Les mangas ne sont plus identifiés par Amazon mais par Manga-News : la coche Amazon est retirée de tous les mangas (sauvegardée côté base dans ml_books_amazon_backup). */
(function () {
  const essai = n => {
    if (typeof state === 'undefined' || !state.books || !state.books.length) { if (n < 40) setTimeout(() => essai(n + 1), 1500); return; }
    let k = 0;
    for (const b of state.books) if (b.kind === 'manga' && b.extra && (b.extra.amazon || b.extra.amzInfo)) { b.extra = Object.assign({}, b.extra); delete b.extra.amazon; delete b.extra.amzInfo; k++; }
    if (k) { try { save(); if (typeof render === 'function') render(); } catch (_) {} try { toast(k + ' manga(s) : coche Amazon retirée'); } catch (_) {} }
  };
  if (document.readyState === 'complete') setTimeout(() => essai(0), 2500); else window.addEventListener('load', () => setTimeout(() => essai(0), 2500));
})();
