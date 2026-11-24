/* Import d'une fiche depuis une page de librairie (BDfugue) via un signet.
   Le signet lit la page déjà ouverte dans le navigateur (aucune requête serveur,
   donc pas bloqué par BDfugue) et rouvre l'appli avec la fiche pré-remplie. */
(() => {
  const APP = location.origin + location.pathname;
  /* ----- Code du signet (s'exécute sur la page BDfugue) ----- */
  const BM = function (APP) {
    try {
      var T = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
      var L = {};
      document.querySelectorAll('dt,th,.label,[class*="label"]').forEach(function (e) {
        var k = T(e.textContent).replace(/\s*:\s*$/, '');
        if (k && k.length < 40 && e.nextElementSibling && !(k in L)) L[k] = T(e.nextElementSibling.textContent);
      });
      var meta = function (p) { var m = document.querySelector('meta[property="' + p + '"]'); return m ? m.content : ''; };
      var dec = function (s) { var t = document.createElement('textarea'); t.innerHTML = s || ''; return t.value; };
      var get = function (re) { for (var k in L) if (re.test(k)) return L[k]; return ''; };
      var h1 = document.querySelector('h1');
      var title = T(h1 ? h1.textContent : dec(meta('og:title')));
      var isbn = get(/^R[ée]f[ée]rence|^ISBN|^EAN/i).replace(/[^0-9X]/gi, '');
      if (!/^97[89]\d{10}$/.test(isbn)) { var m = document.body.innerText.match(/97[89]\d{10}/); isbn = m ? m[0] : ''; }
      var auth = get(/^Auteur/i).replace(/\([^)]*\)/g, '').split('/').map(T).filter(Boolean).join(', ');
      var MOIS = { janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
      var pd = get(/^Parution|^Date|^Sortie/i), date = '';
      if (!/\d{4}/.test(pd)) { var bm = document.body.innerText.match(/(?:Parution|Date de parution|Sortie)\s*:?\s*(\d{1,2}\s+[A-Za-zéûè]+\s+\d{4})/i); if (bm) pd = bm[1]; }
      var d = pd.toLowerCase().match(/(\d{1,2})\s+([a-zéûè]+)\s+(\d{4})/);
      if (d && MOIS[d[2]]) date = d[3] + '-' + ('0' + MOIS[d[2]]).slice(-2) + '-' + ('0' + d[1]).slice(-2);
      else { var y = pd.match(/\d{4}/); if (y) date = y[0]; }
      var genre = get(/^Genre/i).toLowerCase();
      var kind = /manga/.test(genre) ? 'manga' : /comics/.test(genre) ? 'comics' : 'bd';
      var serie = get(/^S[ée]rie/i), tome = '';
      var tm = title.match(/^(.*?)\s+(?:tome|t\.?)\s*(\d+)(?:\s*[-:–].*)?$/i);
      if (tm) { if (!serie) serie = tm[1]; tome = tm[2]; }
      var pages = (get(/^Pages|^Nombre de pages/i).match(/\d+/) || [''])[0];
      var de = document.querySelector('.description,[itemprop=description],#description'), sm = T(dec(meta('og:description'))), se = de ? T(de.textContent) : '';
      if (se.length > sm.length) sm = se;
      var bab = null;
      if (/babelio\.com$/.test(location.hostname)) {
        var ld = null;
        document.querySelectorAll('script[type="application/ld+json"]').forEach(function (x) { try { var j = JSON.parse(x.textContent); (j['@graph'] || [j]).forEach(function (o) { if (o['@type'] === 'Book' && !ld) ld = o; }); } catch (e) {} });
        ld = ld || {};
        var bt = T(ld.name || (h1 ? h1.textContent : ''));
        var bsn = '';
        document.querySelectorAll('a[href*="/serie/"]').forEach(function (a) { var t = T(a.textContent); if (!bsn && t && !/^Voir/i.test(t)) bsn = t; });
        var bt2 = bt.match(/^(.*?),?\s+tome\s*(\d+)\s*(?::.*)?$/i), btome = '', bser = bsn;
        if (bt2) { btome = bt2[2]; if (!bser) bser = bt2[1]; }
        var bau = (ld.author || []); if (!Array.isArray(bau)) bau = [bau];
        var bsum = T(ld.description || ''), bd = document.querySelector('#d_bio'); if (bd && T(bd.textContent).length > bsum.length) bsum = T(bd.textContent).replace(/\s*…?\s*(Voir plus|Lire la suite|Voir moins)\s*$/i, '');
        var bg = Array.prototype.map.call(document.querySelectorAll('a[href^="/livres-/"]'), function (a) { return a.textContent.toLowerCase(); }).join(' | ');
        var bk = /manga|webtoon/.test(bg) ? 'manga' : /comics|super-?h[ée]ros/.test(bg) ? 'comics' : /bande dessin|\bbd\b/.test(bg) && !/roman/.test(bg) ? 'bd' : 'roman';
        var bp = (document.body.innerText.match(/(\d{2,4})\s+pages/i) || [])[1] || '';
        bab = { title: bser && btome ? bser + ' T' + btome : bt, authors: bau.map(function (a) { return a.name; }).join(', '), publisher: T((ld.publisher || {}).name || ''), isbn: String(ld.isbn || '').replace(/\D/g, ''), pubdate: ld.datePublished || '', summary: bsum, cover: (ld.image || meta('og:image')).replace('_SX195_', '_SL500_'), kind: bk, series: bser, tome: btome, pages: bp, src: location.href };
      }
      var data = bab || { title: serie && tome ? serie + ' T' + tome : title, authors: auth, publisher: get(/^[ÉE]diteur/i), isbn: isbn, pubdate: date, summary: sm, cover: meta('og:image'), kind: kind, series: serie, tome: tome, pages: pages, src: location.href };
      var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      var url = APP + '#import=' + b64, w = null;
      try { w = window.open(url, '_blank'); } catch (e2) {}
      if (!w) { var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
    } catch (e) { alert('Import impossible sur cette page : ' + e.message); }
  };
  const bmCode = 'javascript:(' + BM.toString().replace(/\s*\n\s*/g, ' ') + ')(' + JSON.stringify(APP) + ');void 0';

  /* ----- Réception dans l'appli ----- */
  const unb64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); };
  const recevoir = async () => {
    const m = /^#import=([\w-]+)$/.exec(location.hash); if (!m) return;
    let d; try { d = unb64(m[1]); } catch (_) { return; }
    history.replaceState(null, '', location.pathname + location.search);
    for (let i = 0; i < 40 && !(state.books && state.books.length); i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 600));
    const S = x => String(x || '').slice(0, x === d.summary ? 4000 : 400);
    const nm = S(d.series).trim().toLowerCase();
    const sr = nm ? state.series.find(s => s.name.trim().toLowerCase() === nm) : null;
    /* Livre déjà présent (même ISBN, ou même titre/auteur/tome) : on complète les champs vides de sa fiche */
    const cand = { id: null, title: S(d.title), isbn: S(d.isbn), authors: S(d.authors), tome: +d.tome || null };
    const nI = typeof isbnNorm === 'function' ? isbnNorm : x => String(x || '').replace(/\D/g, '');
    /* titre « simplifié » : sans accents ni article initial, pluriels ignorés ; il faut aussi un auteur en commun */
    const tk = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(les?|la|l'|un|une|des)\s*/, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, '')).join(' ');
    const ak = a => new Set(String(a || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(w => w.length > 2));
    const ca = ak(cand.authors), ct = tk(cand.title);
    const flou = x => ct && tk(x.title) === ct && (!(+x.tome || 0) || (+x.tome || 0) === (cand.tome || 0)) && [...ak(x.authors)].some(w => ca.has(w));
    const ex = state.books.find(x => cand.isbn && x.isbn && nI(x.isbn) === nI(cand.isbn)) || findDuplicate(cand) || state.books.find(flou);
    if (ex) {
      const ajout = [], fill = (k, v, nom) => { if (v && !String(ex[k] || '').trim()) { ex[k] = v; ajout.push(nom); } };
      fill('summary', S(d.summary), 'résumé'); fill('pubdate', S(d.pubdate), 'date de parution'); fill('publisher', S(d.publisher), 'éditeur');
      fill('cover', S(d.cover), 'couverture'); fill('authors', S(d.authors), 'auteur'); fill('isbn', S(d.isbn), 'ISBN'); fill('kind', KINDS[d.kind] ? d.kind : '', 'type');
      if (!ex.pages && +d.pages) { ex.pages = +d.pages; ajout.push('pages'); }
      if (!ex.seriesId && d.series) { const sr2 = getOrCreateSeries(S(d.series)); ex.seriesId = sr2.id; ajout.push('série'); if (!ex.tome && +d.tome) ex.tome = +d.tome; }
      if (ajout.length) { save(); if (typeof render === 'function') render(); }
      openFiche(ex.id);
      toast(ajout.length ? 'Fiche existante complétée : ' + ajout.join(', ') : 'Déjà dans ta bibliothèque : rien à compléter');
      return;
    }
    editBookDialog({ id: null, title: S(d.title), authors: S(d.authors), publisher: S(d.publisher), isbn: S(d.isbn), pubdate: S(d.pubdate), summary: S(d.summary), cover: S(d.cover), kind: KINDS[d.kind] ? d.kind : 'bd', status: 'toread', seriesId: sr ? sr.id : null, tome: +d.tome || null, pages: +d.pages || null });
    const ser = document.getElementById('f-ser'); if (ser && !ser.value && d.series) ser.value = S(d.series);
    const tm = document.getElementById('f-tome'); if (tm && !tm.value && d.tome) tm.value = d.tome;
    if (typeof toast === 'function') toast('Fiche importée : vérifie puis enregistre');
  };
  if (document.readyState === 'complete') recevoir(); else window.addEventListener('load', recevoir);
  window.addEventListener('hashchange', recevoir);

  /* ----- Bloc dans Réglages ----- */
  const bloc = () => {
    const imp = document.getElementById('impres'); if (!imp || document.getElementById('bm-box')) return;
    const box = document.createElement('div'); box.id = 'bm-box'; box.style.cssText = 'margin-top:16px';
    box.innerHTML = '<h2>Importer depuis BDfugue ou Babelio</h2><p class="mut">1. Glisse ce bouton dans ta barre de favoris (ou copie le code pour créer un favori à la main).<br>2. Ouvre un livre sur BDfugue ou Babelio, clique sur le favori : la fiche s’ouvre ici, pré-remplie. Tu vérifies puis tu enregistres.</p>'
      + '<div class="row"><a id="bm-link" class="primary" style="display:inline-block;padding:8px 14px;border-radius:8px;text-decoration:none;flex:0;white-space:nowrap">📚 Importer dans Dans ma bulle</a><button class="ghost" id="bm-copy" style="flex:0;white-space:nowrap">Copier le code</button></div>';
    imp.insertAdjacentElement('afterend', box);
    const a = document.getElementById('bm-link'); a.setAttribute('href', bmCode); a.onclick = e => { e.preventDefault(); toast && toast('Glisse ce bouton dans ta barre de favoris'); };
    document.getElementById('bm-copy').onclick = async () => { try { await navigator.clipboard.writeText(bmCode); toast('Code copié'); } catch (_) { prompt('Copie ce code :', bmCode); } };
  };
  const q = () => requestAnimationFrame(bloc);
  const go = () => { bloc(); new MutationObserver(q).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
