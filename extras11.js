/* Import d'une fiche ROMAN depuis une page produit Amazon.fr, via un favori (même principe que BDfugue).
   Le favori lit la page déjà ouverte dans ton navigateur, puis rouvre l'appli avec la fiche pré-remplie ;
   la réception est celle de extras10.js (met à jour la fiche d'origine, repère « Amazon »). */
(() => {
  const APP = location.origin + location.pathname;
  function parse(doc, url, TXT) {
    var T = function (s) { return String(s || '').replace(/[‎‏ ]/g, ' ').replace(/\s+/g, ' ').trim(); };
    var q = function (sel) { var e = doc.querySelector(sel); return e ? T(e.textContent) : ''; };
    /* « Éditeur : Le Livre de Poche », « ISBN-13 : 978-… » : libellé -> valeur */
    var D = {};
    doc.querySelectorAll('#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li').forEach(function (li) {
      var sp = li.querySelectorAll('span span'); if (sp.length < 2) return;
      var k = T(sp[0].textContent).replace(/\s*:\s*$/, ''); if (k && !(k in D)) D[k] = T(sp[1].textContent);
    });
    doc.querySelectorAll('#productDetails_techSpec_section_1 tr, #productDetails_detailBullets_sections1 tr, table.prodDetTable tr').forEach(function (tr) {
      var th = tr.querySelector('th'), td = tr.querySelector('td'); if (th && td) { var k = T(th.textContent); if (!(k in D)) D[k] = T(td.textContent); }
    });
    doc.querySelectorAll('.rpi-carousel-attribute-card').forEach(function (c) {
      var l = c.querySelector('.rpi-attribute-label'), v = c.querySelector('.rpi-attribute-value');
      if (l && v) { var k = T(l.textContent); if (!(k in D)) D[k] = T(v.textContent); }
    });
    var get = function (re) { for (var k in D) if (re.test(k)) return D[k]; return ''; };
    var title = q('#productTitle') || T((doc.querySelector('h1') || {}).textContent);
    /* Amazon ajoute parfois « [Pocket Book] Auteur » après le titre : on le retire */
    title = T(title.replace(/\s*\[[^\]]*\].*$/, ''));
    var isbn = get(/^ISBN-13/i).replace(/[^0-9X]/gi, '');
    if (!/^97[89]\d{10}$/.test(isbn)) { var m = TXT.match(/97[89][\d-]{10,14}/); isbn = m ? m[0].replace(/\D/g, '') : ''; }
    if (!/^97[89]\d{10}$/.test(isbn)) isbn = '';
    /* auteurs : « Stephen King (Auteur) », « … (Traduction) », « … (Illustrations) » ; préfaciers ignorés */
    var aut = [], ill = [], tra = [];
    doc.querySelectorAll('#bylineInfo .author, #bylineInfo_feature_div .author').forEach(function (a) {
      var l = a.querySelector('a'), nom = T(l ? l.textContent : ''), c = a.querySelector('.contribution'), role = T(c ? c.textContent : '').toLowerCase();
      if (!nom) return;
      if (/tradu/.test(role)) tra.push(nom); else if (/illustr|dessin|couverture/.test(role)) ill.push(nom); else if (/pr[ée]fac|postfac|introduct|avant-propos/.test(role)) { } else aut.push(nom);
    });
    /* auteur : celui de la carte « Suivre l'auteur » (en bas à gauche), le premier ; à défaut la ligne sous le titre */
    var fa = doc.querySelector('a[href*="aufs_dp_fta_an"]'), fn = '';
    if (fa) { var ft = fa.querySelector('.a-truncate-full'); fn = T(ft ? ft.textContent : fa.textContent); }
    if (fn) aut = [fn];
    var MOIS = { janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
    var pd = get(/^Date de publication|^Date de parution|^Parution/i).toLowerCase(), date = '';
    var d = pd.match(/(\d{1,2})(?:er)?\s+([a-zéûè]+)\.?\s+(\d{4})/);
    if (d && MOIS[d[2]]) date = d[3] + '-' + ('0' + MOIS[d[2]]).slice(-2) + '-' + ('0' + d[1]).slice(-2); else { var y = pd.match(/\d{4}/); if (y) date = y[0]; }
    var pages = (get(/^Nombre de pages|^Pages|^Broch[ée]|^Poche|^Reli[ée]/i).match(/\d+/) || [''])[0];
    /* sous-genre : dernier élément du fil d'Ariane (« Fantastique et Terreur »), première lettre en majuscule */
    var bc = []; doc.querySelectorAll('#wayfinding-breadcrumbs_feature_div li:not(.a-breadcrumb-divider) a, #wayfinding-breadcrumbs_container li:not(.a-breadcrumb-divider) a').forEach(function (a) { var t = T(a.textContent); if (t) bc.push(t); });
    /* pages Kindle : « Boutique Kindle › Ebooks Kindle › Bandes dessinées › Comics » -> on ignore la boutique et le format, le rayon commence après */
    bc = ['Livres'].concat(bc.filter(function (x) { return !/^(livres?|boutique kindle|ebooks? kindle|kindle( store)?|livres? kindle)$/i.test(x); }));
    /* sous-genre = libellé exact du rayon Amazon, niveau 2 (« Mystère et suspense ») ; pour Manga / BD / Comics, le niveau qui suit le type (« Seinen ») */
    var si = 1; if (bc[1] && /^(manga|mangas|bandes? dessin[ée]es?|bd|comics?|romans? graphiques?|webtoons?)$/i.test(bc[1])) si = 2;
    var sub = bc.length > si ? bc[si] : '';
    if (/^livres?$/i.test(sub)) sub = '';
    if (sub) sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    /* type d'après le rayon : Manga, Bandes dessinées, Comics, Roman graphique ; sinon roman */
    var rayon = bc.join(' ').toLowerCase(), kind = /roman(s)? graphique/.test(rayon) ? 'rg' : /manga|webtoon|manhwa/.test(rayon) ? 'manga' : /comics?\b/.test(rayon) ? 'comics' : /bandes? dessin|\bbd\b/.test(rayon) ? 'bd' : 'roman';
    if (kind !== 'roman' && sub && /^(manga|mangas|bandes? dessin[ée]es?|bd|comics?|romans? graphiques?|livres?)$/i.test(sub)) sub = '';
    /* manga : le sous-genre (Shojo, Shonen, Seinen, Josei…) est souvent absent du fil d'Ariane ; il figure dans « Classement des meilleures ventes : 2 512 en Manga shōjo » */
    if (kind === 'manga') {
      var rk = (TXT + ' ' + doc.body.textContent).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/\ben\s+manga\s+(shojo|shoujo|shonen|shounen|seinen|josei|yaoi|yuri)(?![a-z])/);
      if (rk) { var MG = { shojo: 'Shojo', shoujo: 'Shojo', shonen: 'Shonen', shounen: 'Shonen', seinen: 'Seinen', josei: 'Josei', yaoi: 'Yaoi', yuri: 'Yuri' }; sub = MG[rk[1]]; }
    }
    /* série et numéro de tome : « Livre 3 sur 3 : The Horizon » (3e tome d'une série de 3), sinon « … - Tome 3 » dans le titre */
    var serie = '', tome = '', total = '', ls = TXT.match(/Livre\s+(\d+)\s+sur\s+(\d+)\s*:\s*([^\n|]+)/i);
    if (ls) { tome = ls[1]; total = ls[2]; serie = T(ls[3]); } else { for (var lk in D) { var lm = /^Livre\s+(\d+)\s+sur\s+(\d+)/i.exec(lk); if (lm) { tome = lm[1]; total = lm[2]; serie = D[lk]; break; } } }
    serie = T(serie.replace(/^#\s*/, ''));
    var tm = title.match(/^(.*?)\s*[-–,:]?\s*\b(?:tome|t|vol(?:ume)?|n[°o])\.?\s*(\d+)(?:\s*[-:–(\[].*)?$/i);
    /* la série d'Amazon (« Livre 1 sur 3 : 10th - à couper le souffle ») fait foi et le titre de la fiche en découle (« Série T01 ») ;
       si elle ne diffère du titre que par la casse, l'espacement ou un « # », on garde l'écriture du titre (« Les Mémés ») */
    if (tm) { var kn = function (x) { return String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, ''); }; if (!serie || kn(tm[1]) === kn(serie)) serie = T(tm[1]); if (!tome) tome = tm[2]; }
    var cov = doc.querySelector('#landingImage, #imgBlkFront, #ebooksImgBlkFront'), cover = cov ? (cov.getAttribute('data-old-hires') || cov.getAttribute('src') || '') : '';
    if (!/^https?:/.test(cover)) { var mo = doc.querySelector('meta[property="og:image"]'); cover = mo ? mo.content : ''; }
    var de = doc.querySelector('#bookDescription_feature_div .a-expander-content, #bookDescription_feature_div, #productDescription'), sm = de ? T(de.textContent) : '';
    var canon = doc.querySelector('link[rel=canonical]'), src = canon ? canon.href : url;
    return { title: serie && tome ? serie + ' T' + tome : title, authors: aut.join(', '), publisher: get(/^[ÉE]diteur/i).replace(/\s*\(.*\)\s*$/, ''), isbn: isbn, pubdate: date, summary: sm, cover: cover, kind: kind, series: serie, tome: tome, total: total, pages: pages, illus: ill.join(', '), trad: tra.join(', '), sub: sub, genraw: bc.join(' › '), src: /amazon\./i.test(src) ? src : url };
  }
  const BM = function (APP, parse) {
    try {
      var data = parse(document, location.href, document.body.innerText);
      var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      location.href = APP + '#import=' + b64;
    } catch (e) { alert('Import impossible sur cette page : ' + e.message); }
  };
  const compact = f => f.toString().replace(/\s*\n\s*/g, ' ');
  const bmCode = 'javascript:(' + compact(BM) + ')(' + JSON.stringify(APP) + ',' + compact(parse) + ');void 0';
  window._amzParse = parse;

  /* clic sur « Recherche Amazon » : mémorise la fiche d'origine (l'import la mettra à jour) */
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[target^="ml-bdf-"]'); if (a) { try { localStorage.setItem('ml_bdf_target', JSON.stringify({ id: a.getAttribute('target').slice(7), t: Date.now() })); } catch (_) {} } }, true);

  /* compteur en direct des fiches complétées avec Amazon (pastille en bas à gauche) */
  const compteur = () => {
    try {
      if (typeof state === 'undefined' || !state.books || !state.books.length) return;
      let el = document.getElementById('amz-count');
      if (!el) { el = document.createElement('div'); el.id = 'amz-count'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:10px;bottom:10px;max-width:calc(100vw - 20px);z-index:50;background:#b45309;color:#fff;font:600 .78rem system-ui,sans-serif;padding:5px 10px;border-radius:14px;opacity:.92;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.35)'; document.body.appendChild(el); }
      const auj = new Date().toISOString().slice(0, 10); let tot = 0, ok = 0, jour = 0, rec = 0; const DJ = 86400000, FEN = 14, lim = new Date(Date.now() - (FEN - 1) * DJ).toISOString().slice(0, 10); let prem = auj;
      state.books.forEach(b => { if (b.status === 'wish' || (b.extra && b.extra.removed)) return; tot++; const a = b.extra && b.extra.amazon; if (a) { ok++; if (a === auj) jour++; if (a >= lim) rec++; if (a < prem) prem = a; } });
      /* rythme = fiches faites par jour sur les 14 derniers jours (ou depuis le premier jour si moins de 14 jours) → jours restants et date de fin */
      const nbj = Math.max(1, Math.min(FEN, Math.round((Date.parse(auj) - Date.parse(prem)) / DJ) + 1)), rythme = rec / nbj, reste = tot - ok;
      let fin = '';
      if (reste <= 0) fin = ' · terminé 🎉';
      else if (rythme > 0) { const nj = Math.ceil(reste / rythme), d = new Date(Date.now() + nj * DJ); fin = ' · ~' + nj.toLocaleString('fr-FR') + ' j → ' + d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' }); }
      const txt = '📖 ' + ok.toLocaleString('fr-FR') + ' / ' + tot.toLocaleString('fr-FR') + ' · auj. ' + jour + fin;
      if (el.textContent !== txt) el.textContent = txt;
    } catch (_) {}
  };
  setInterval(compteur, 1500);
  /* ajouts / retraits faits dans Calibre : le site ne relit la base qu'à l'ouverture ; on la relit ici toutes les 2 min (si rien n'est en cours d'édition) pour que le reste à faire suive */
  let dernierRecalc = Date.now();
  const relire = async () => {
    try {
      if (document.visibilityState !== 'visible' || typeof pullAndMerge !== 'function' || typeof state === 'undefined' || state.dirty) return;
      if ((typeof pushing !== 'undefined' && pushing) || (typeof dlg !== 'undefined' && dlg.open) || Date.now() - dernierRecalc < 90000) return;
      dernierRecalc = Date.now(); await pullAndMerge(); compteur();
    } catch (_) {}
  };
  setInterval(relire, 120000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(relire, 500); });
  const bloc = () => {
    const bd = document.getElementById('impres'); if (!bd || document.getElementById('bm-amz-box')) return;
    const box = document.createElement('div'); box.id = 'bm-amz-box'; box.style.cssText = 'margin-top:16px';
    box.innerHTML = '<h2>Importer depuis Amazon</h2><p class="mut">Même principe : glisse ce bouton dans ta barre de favoris, ouvre un livre sur Amazon.fr puis clique sur le favori. Titre, auteur, éditeur, date, pages, ISBN, prix, couverture, résumé et sous-genre sont repris dans la fiche.</p>'
      + '<div class="row"><a id="bm-amz-link" class="primary" style="display:inline-block;padding:8px 14px;border-radius:8px;text-decoration:none;flex:0;white-space:nowrap">📖 Importer depuis Amazon</a><button class="ghost" id="bm-amz-copy" style="flex:0;white-space:nowrap">Copier le code</button></div>';
    bd.insertAdjacentElement('afterend', box);
    const a = document.getElementById('bm-amz-link'); a.setAttribute('href', bmCode); a.onclick = e => { e.preventDefault(); toast && toast('Glisse ce bouton dans ta barre de favoris'); };
    document.getElementById('bm-amz-copy').onclick = async () => { try { await navigator.clipboard.writeText(bmCode); toast('Code copié'); } catch (_) { prompt('Copie ce code :', bmCode); } };
  };
  const qf = () => requestAnimationFrame(bloc);
  const go = () => { bloc(); new MutationObserver(qf).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();

/* Recherche Amazon par lot : un clic affiche une liste de 10 liens (fiches sans import Amazon). Chaque lien s'ouvre par un vrai clic (jamais bloqué) dans un onglet nommé comme le bouton de la fiche, pour que le favori d'import retrouve la bonne fiche. */
document.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('#amz-batch'); if (!btn) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = state.books.filter(b => b.status !== 'wish' && !(b.extra && b.extra.amazon) && !(b.extra && b.extra.hidden) && String(b.title || '').trim()).slice(0, 10);
  let ov = document.getElementById('amz-batch-ov'); if (ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'amz-batch-ov';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px';
  ov.innerHTML = '<div style="background:var(--card,#1e2a3d);color:inherit;border-radius:14px;max-width:520px;width:100%;max-height:90vh;overflow:auto;padding:16px">'
    + '<h3 style="margin:0 0 8px">Recherches Amazon à faire (' + L.length + ')</h3>'
    + (L.length ? '<p class="mut" style="margin:0 0 10px">Clique un titre, importe avec ton favori, puis reviens ici. Les fiches faites disparaîtront au prochain affichage de la liste.</p>' : '<p>Plus aucune fiche à rechercher.</p>')
    + L.map(b => '<div style="margin:6px 0"><a class="ghost" target="ml-bdf-' + esc(b.id) + '" href="https://www.amazon.fr/s?i=stripbooks&k=' + encodeURIComponent(String(b.title).trim()) + '" style="display:block;padding:8px 12px;border:1px solid var(--line,#3a4a63);border-radius:10px;color:inherit;text-decoration:none">🔍 ' + esc(b.title) + '</a></div>').join('')
    + '<div style="text-align:right;margin-top:10px"><button class="ghost" id="amz-batch-close">Fermer</button></div></div>';
  document.body.appendChild(ov);
  ov.addEventListener('click', ev => { if (ev.target === ov || (ev.target.id === 'amz-batch-close')) ov.remove(); else { const a = ev.target.closest('a'); if (a) a.style.opacity = '.45'; } });
});
