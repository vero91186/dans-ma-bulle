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
    bt.disabled = true; const t0 = bt.textContent; bt.textContent = '… envoi';
    try {
      const r = await fetch('https://api.github.com/repos/' + DEP + '/actions/workflows/manganews_mangas.yml/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { livre_id: id, max_tomes: '1', essai_a_blanc: '0' } }) });
      if (r.status === 204) toast('Manga-News lancé pour ce livre : recharge la fiche dans 1 à 2 minutes');
      else if (r.status === 401 || r.status === 403 || r.status === 404) { try { localStorage.removeItem(K); } catch (_) {} toast('Jeton refusé (' + r.status + ') : clique à nouveau pour en saisir un autre', 7000); }
      else toast('GitHub a répondu ' + r.status, 6000);
    } catch (_) { toast('Impossible de joindre GitHub', 6000); }
    bt.disabled = false; bt.textContent = t0;
  }, true);
})();
