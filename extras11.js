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
    /* prix : celui du format affiché (le premier « prix à payer »), pas ceux des autres formats / occasions */
    var price = '', ps = ['.apex-pricetopay-value span[aria-hidden=true]', '.priceToPay span[aria-hidden=true]', '.apex-pricetopay-accessibility-label', '#corePrice_feature_div .a-offscreen', '.a-price .a-offscreen'];
    for (var pi = 0; pi < ps.length && !/\d/.test(price); pi++) { var pe = doc.querySelector(ps[pi]); price = pe ? T(pe.textContent) : ''; }
    price = (price.replace(/\s/g, '').match(/\d+(?:[.,]\d{1,2})?/) || [''])[0].replace(',', '.');
    var MOIS = { janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
    var pd = get(/^Date de publication|^Date de parution|^Parution/i).toLowerCase(), date = '';
    var d = pd.match(/(\d{1,2})(?:er)?\s+([a-zéûè]+)\.?\s+(\d{4})/);
    if (d && MOIS[d[2]]) date = d[3] + '-' + ('0' + MOIS[d[2]]).slice(-2) + '-' + ('0' + d[1]).slice(-2); else { var y = pd.match(/\d{4}/); if (y) date = y[0]; }
    var pages = (get(/^Nombre de pages|^Pages|^Broch[ée]|^Poche|^Reli[ée]/i).match(/\d+/) || [''])[0];
    /* sous-genre : dernier élément du fil d'Ariane (« Fantastique et Terreur »), première lettre en majuscule */
    var bc = []; doc.querySelectorAll('#wayfinding-breadcrumbs_feature_div li:not(.a-breadcrumb-divider) a, #wayfinding-breadcrumbs_container li:not(.a-breadcrumb-divider) a').forEach(function (a) { var t = T(a.textContent); if (t) bc.push(t); });
    var sub = bc.length > 1 ? bc[bc.length - 1] : '';
    if (/^livres?$/i.test(sub)) sub = '';
    if (sub) sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    /* type d'après le rayon : Manga, Bandes dessinées, Comics, Roman graphique ; sinon roman */
    var rayon = bc.join(' ').toLowerCase(), kind = /roman(s)? graphique/.test(rayon) ? 'rg' : /manga|webtoon|manhwa/.test(rayon) ? 'manga' : /comics?\b/.test(rayon) ? 'comics' : /bandes? dessin|\bbd\b/.test(rayon) ? 'bd' : 'roman';
    if (kind !== 'roman' && sub && /^(manga|mangas|bandes? dessin[ée]es?|bd|comics?|romans? graphiques?|livres?)$/i.test(sub)) sub = '';
    /* série et numéro de tome : « Livre 3 sur 3 : The Horizon » (3e tome d'une série de 3), sinon « … - Tome 3 » dans le titre */
    var serie = '', tome = '', total = '', ls = TXT.match(/Livre\s+(\d+)\s+sur\s+(\d+)\s*:\s*([^\n|]+)/i);
    if (ls) { tome = ls[1]; total = ls[2]; serie = T(ls[3]); } else { for (var lk in D) { var lm = /^Livre\s+(\d+)\s+sur\s+(\d+)/i.exec(lk); if (lm) { tome = lm[1]; total = lm[2]; serie = D[lk]; break; } } }
    var tm = title.match(/^(.*?)\s*[-–,:]?\s*(?:tome|t\.?)\s*(\d+)(?:\s*[-:–].*)?$/i);
    if (tm) { if (!tome) tome = tm[2]; if (!serie) serie = T(tm[1]); }
    if (kind === 'roman') { serie = ''; tome = ''; total = ''; }   /* romans : pas de série créée d'après Amazon */
    var cov = doc.querySelector('#landingImage, #imgBlkFront, #ebooksImgBlkFront'), cover = cov ? (cov.getAttribute('data-old-hires') || cov.getAttribute('src') || '') : '';
    if (!/^https?:/.test(cover)) { var mo = doc.querySelector('meta[property="og:image"]'); cover = mo ? mo.content : ''; }
    var de = doc.querySelector('#bookDescription_feature_div .a-expander-content, #bookDescription_feature_div, #productDescription'), sm = de ? T(de.textContent) : '';
    var canon = doc.querySelector('link[rel=canonical]'), src = canon ? canon.href : url;
    return { title: serie && tome ? serie + ' T' + tome : title, authors: aut.join(', '), publisher: get(/^[ÉE]diteur/i).replace(/\s*\(.*\)\s*$/, ''), isbn: isbn, pubdate: date, summary: sm, cover: cover, kind: kind, series: serie, tome: tome, total: total, pages: pages, illus: ill.join(', '), trad: tra.join(', '), price: price, sub: sub, genraw: bc.join(' › '), src: /amazon\./i.test(src) ? src : url };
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

  const bloc = () => {
    const bd = document.getElementById('bm-box'); if (!bd || document.getElementById('bm-amz-box')) return;
    const box = document.createElement('div'); box.id = 'bm-amz-box'; box.style.cssText = 'margin-top:16px';
    box.innerHTML = '<h2>Importer depuis Amazon (romans)</h2><p class="mut">Même principe : glisse ce bouton dans ta barre de favoris, ouvre un livre sur Amazon.fr puis clique sur le favori. Titre, auteur, éditeur, date, pages, ISBN, prix, couverture, résumé et sous-genre sont repris dans la fiche.</p>'
      + '<div class="row"><a id="bm-amz-link" class="primary" style="display:inline-block;padding:8px 14px;border-radius:8px;text-decoration:none;flex:0;white-space:nowrap">📖 Importer depuis Amazon</a><button class="ghost" id="bm-amz-copy" style="flex:0;white-space:nowrap">Copier le code</button></div>';
    bd.insertAdjacentElement('afterend', box);
    const a = document.getElementById('bm-amz-link'); a.setAttribute('href', bmCode); a.onclick = e => { e.preventDefault(); toast && toast('Glisse ce bouton dans ta barre de favoris'); };
    document.getElementById('bm-amz-copy').onclick = async () => { try { await navigator.clipboard.writeText(bmCode); toast('Code copié'); } catch (_) { prompt('Copie ce code :', bmCode); } };
  };
  const qf = () => requestAnimationFrame(bloc);
  const go = () => { bloc(); new MutationObserver(qf).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
