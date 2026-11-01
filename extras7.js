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
