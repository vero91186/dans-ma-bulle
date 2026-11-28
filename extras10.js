/* Import d'une fiche depuis une page de librairie (BDfugue) via un signet.
   Le signet lit la page déjà ouverte dans le navigateur (aucune requête serveur,
   donc pas bloqué par BDfugue) et rouvre l'appli avec la fiche pré-remplie. */
(() => {
  const APP = location.origin + location.pathname;
  /* ----- Code du signet (s'exécute sur la page BDfugue) ----- */
  /* Lecture d'une page produit BDfugue (page ouverte ou page téléchargée) -> données de la fiche */
  function parse(doc, url, TXT) {
      var T = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
      var L = {};
      doc.querySelectorAll('dt,th,.label,[class*="label"]').forEach(function (e) {
        var k = T(e.textContent).replace(/\s*:\s*$/, '');
        if (k && k.length < 40 && e.nextElementSibling && !(k in L)) L[k] = T(e.nextElementSibling.textContent);
      });
      var meta = function (p) { var m = doc.querySelector('meta[property="' + p + '"]'); return m ? m.content : ''; };
      var dec = function (s) { var t = doc.createElement('textarea'); t.innerHTML = s || ''; return t.value; };
      var get = function (re) { for (var k in L) if (re.test(k)) return L[k]; return ''; };
      /* « tuiles » de la fiche (Parution / Pages / Format / Genre) : un libellé suivi de sa valeur dans le même bloc */
      var tv = function (re) {
        var els = doc.querySelectorAll('div,span,p,dt,th,strong,b,label,h2,h3,h4'), first = '';
        for (var i = 0; i < els.length; i++) {
          var e = els[i]; if (e.children.length) continue;
          var t = T(e.textContent); if (!t || t.length > 25 || !re.test(t)) continue;
          /* la valeur est dans le même bloc que le libellé, ou un cran plus haut si le libellé est seul dans son bloc */
          var par = e.parentElement, v = '';
          for (var up = 0; up < 3 && par; up++) { v = T(par.textContent.replace(t, '')); if (v) break; par = par.parentElement; }
          if (!v || v.length > 80 || /ex-libris|exclusif|parution|pages|format/i.test(v)) continue;
          if (!first) first = v;
          /* la bonne tuile est celle qui a ses voisines Parution / Pages / Format dans le même bloc */
          for (var a = par, k = 0; a && k < 3; a = a.parentElement, k++) { var at = a.textContent; if (at.length < 500 && /Parution/i.test(at) && /Pages/i.test(at) && /Format/i.test(at)) return v; }
        }
        return first;
      };
      /* repli : lecture ligne à ligne du texte de la page (« Genre » puis ses valeurs), seulement près des libellés Parution / Pages */
      var tl = function (lab) {
        var L = TXT.split('\n').map(T).filter(Boolean), re = new RegExp('^' + lab + '$', 'i');
        for (var i = 0; i < L.length; i++) {
          if (!re.test(L[i])) continue;
          var near = L.slice(Math.max(0, i - 10), i + 10).join(' | ');
          if (!(/Parution/i.test(near) && /Pages/i.test(near))) continue;
          var out = [];
          for (var j = i + 1; j < L.length && out.length < 2; j++) {
            if (/^(Parution|Pages|Format|Genre|ISBN|[ÉE]diteur|Collection|R[ée]sum[ée])$/i.test(L[j]) || /ex-libris|exclusif/i.test(L[j]) || L[j].length > 30) break;
            out.push(L[j]);
          }
          if (out.length) return out.join(' ');
        }
        return '';
      };
      var h1 = doc.querySelector('h1');
      var title = T(h1 ? h1.textContent : dec(meta('og:title')));
      var isbn = get(/^R[ée]f[ée]rence|^ISBN|^EAN/i).replace(/[^0-9X]/gi, '');
      if (!/^97[89]\d{10}$/.test(isbn)) { var m = TXT.match(/97[89]\d{10}/); isbn = m ? m[0] : ''; }
      /* « Manuel Garcia (Dessin) / Dijjo Lima (Couleurs) / Richard D. Nolane (Scénario) » : un rôle par nom */
      var aut = [], ill = [], tra = [], autAll = [];
      get(/^Auteur/i).split('/').map(T).filter(Boolean).forEach(function (p) {
        var m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(p), nom = T(m ? m[1] : p), role = (m ? m[2] : '').toLowerCase();
        if (!nom) return; autAll.push(nom);
        var r = false;
        if (/sc[ée]nar|texte|histoire|auteur|story/.test(role)) { aut.push(nom); r = true; }
        if (/dessin|illustr|couleur|colori|encr|graphi|crayonn|art\b/.test(role)) { ill.push(nom); r = true; }
        if (/tradu/.test(role)) { tra.push(nom); r = true; }
        if (!m) { aut.push(nom); r = true; }
      });
      if (!aut.length && !ill.length && !tra.length) aut = autAll;
      var auth = aut.join(', '), illus = ill.join(', '), trad = tra.join(', ');
      var MOIS = { janvier: 1, 'février': 2, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, 'août': 8, aout: 8, septembre: 9, octobre: 10, novembre: 11, 'décembre': 12, decembre: 12 };
      var pd = get(/^Parution|^Date|^Sortie/i) || tv(/^Parution$/i), date = '';
      if (!/\d{4}/.test(pd)) { var bm = TXT.match(/(?:Parution|Date de parution|Sortie)\s*:?\s*(\d{1,2}(?:er)?\s+[A-Za-zéûè]+\.?\s+\d{4})/i); if (bm) pd = bm[1]; }
      var d = pd.toLowerCase().match(/(\d{1,2})(?:er)?\s+([a-zéûè]+)\.?\s+(\d{4})/);
      var mm = d ? (MOIS[d[2]] || { janv: 1, 'févr': 2, fevr: 2, avr: 4, juil: 7, sept: 9, oct: 10, nov: 11, 'déc': 12, dec: 12 }[d[2].replace(/\.$/, '')]) : 0;
      if (d && mm) date = d[3] + '-' + ('0' + mm).slice(-2) + '-' + ('0' + d[1]).slice(-2);
      else { var y = pd.match(/\d{4}/); if (y) date = y[0]; }
      /* genre : champ Genre/Catégorie, fil d'Ariane de la page, puis adresse ; vide si inconnu (la fiche garde alors son genre) */
      var bc = doc.querySelector('.breadcrumbs, [class*=breadcrumb], nav[aria-label*=Ariane]'), gen = tv(/^Genre$/i) || tl('Genre') || get(/^Genre$/i), gtxt = (gen + ' ' + get(/^Cat[ée]gorie|^Univers|^Rayon/i) + ' ' + (bc ? bc.textContent : '') + ' ' + new URL(url).pathname).toLowerCase();
      var kind = /romans?\s+graphiques?/.test(gen.toLowerCase()) ? 'rg' : /manga|webtoon|manhwa|manhua/.test(gtxt) ? 'manga' : /comics?\b|\bcomic\b/.test(gtxt) ? 'comics' : /bande[- ]dessin|\bbd\b|\bbds\b|roman graphique/.test(gtxt) ? 'bd' : '';
      var serie = get(/^S[ée]rie/i), tome = '';
      var tm = title.match(/^(.*?)\s+(?:tome|t\.?)\s*(\d+)(?:\s*[-:–].*)?$/i);
      if (tm) { if (!serie) serie = tm[1]; tome = tm[2]; }
      /* sous-genre (« Fantastique »…) : valeurs du champ Genre / fil d'Ariane, sans le type (BD, manga, comics), le titre ni l'accueil */
      /* sous-genres uniformes : première lettre en majuscule, variantes d'écriture ramenées à une seule (Shojo, Shonen, Science-Fiction…) */
      var nsg = function (w) {
        var l = w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
        var A = { 'sf': 'Science-Fiction', 'sci-fi': 'Science-Fiction', 'scifi': 'Science-Fiction', 'science fiction': 'Science-Fiction', 'science-fiction': 'Science-Fiction', 'shojo': 'Shojo', 'shoujo': 'Shojo', 'shonen': 'Shonen', 'shounen': 'Shonen', 'seinen': 'Seinen', 'josei': 'Josei', 'polar': 'Polar', 'super heros': 'Super-héros', 'super-heros': 'Super-héros', 'superheros': 'Super-héros', 'slice of life': 'Slice of life', 'romance': 'Romance', 'sport': 'Sport', 'thriller': 'Thriller', 'western': 'Western', 'horreur': 'Horreur', 'fantasy': 'Fantasy', 'aventure': 'Aventure', 'aventure jeunesse': 'Aventure jeunesse', 'biographie': 'Biographie', 'policier': 'Polar', 'humoristique': 'Humour', 'humour': 'Humour', 'historique': 'Historique', 'fantastique': 'Fantastique', 'fantasy': 'Fantasy' };
        if (A[l]) return A[l];
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      };
      var sub = [], gparts = gen.split(/[\/,>|;»]+/);   /* uniquement la tuile « Genre » (le fil d'Ariane contient des libellés promo : « Ex-Libris exclusifs… ») */
      gparts.forEach(function (w) {
        w = T(w.replace(/\b(bds?|mangas?|comics?|webtoons?|bandes?[- ]dessin[ée]es?|romans? graphiques?)\b/gi, ' ')); var l = w.toLowerCase();
        if (!w || w.length > 40 || /^(accueil|home|bd|bds|bande|manga|mangas|comics?|romans?|livres?|nouveaut|toutes?|tous|webtoon)/.test(l) || /bande[- ]dessin|roman graphique/.test(l)) return;
        if (title && title.toLowerCase().indexOf(l) === 0) return;
        w = nsg(w); if (sub.indexOf(w) < 0 && sub.length < 3) sub.push(w);
      });
      var pages = ((get(/^Pages|^Nombre de pages/i) || tv(/^Pages$/i)).match(/\d+/) || [''])[0];
      var de = doc.querySelector('.description,[itemprop=description],#description'), sm = T(dec(meta('og:description'))), se = de ? T(de.textContent) : '';
      if (se.length > sm.length) sm = se;
      var data = { title: serie && tome ? serie + ' T' + tome : title, authors: auth, publisher: get(/^[ÉE]diteur/i), isbn: isbn, pubdate: date, summary: sm, cover: meta('og:image'), kind: kind, series: serie, tome: tome, pages: pages, illus: illus, trad: trad, sub: sub.join(', '), genraw: gen, src: url };
    return data;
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
  window._bdfParseSrc = compact(parse);

  /* ----- Réception dans l'appli ----- */
  const unb64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); };
  const recevoir = async () => {
    const m = /^#import=([\w-]+)(?:&b=([\w-]+))?$/.exec(location.hash); if (!m) return;
    /* livre d'où est partie la recherche BDfugue (nom de l'onglet, sinon dernier lien cliqué) : l'import met À JOUR cette fiche, il n'en crée pas une autre */
    let cible = m[2] || ''; if (!cible) { const wn = /^ml-bdf-([\w-]+)$/.exec(window.name || ''); if (wn) cible = wn[1]; }
    if (!cible) { try { const t = JSON.parse(localStorage.getItem('ml_bdf_target') || 'null'); if (t && t.id && Date.now() - t.t < 3 * 36e5) cible = t.id; } catch (_) {} }
    let d; try { d = unb64(m[1]); } catch (_) { return; }
    const AMZ = /amazon\./i.test(String(d.src || '')), MK = AMZ ? 'amazon' : 'bdfugue', SRC = AMZ ? 'Amazon' : 'BDfugue';   /* source de l'import : BDfugue (BD/manga/comics) ou Amazon (romans) */
    /* Onglet BDfugue ouvert depuis la fiche : l'import est transmis à l'onglet d'origine (même site) et cet onglet se ferme, au lieu d'en laisser un de plus */
    try { const o = window.opener; if (o && !o.closed && o.location.origin === location.origin && o !== window) {
      o.location.hash = '#import=' + m[1] + (cible ? '&b=' + cible : '');
      /* enchaînement : cet onglet passe tout seul à la recherche Amazon du livre suivant à compléter (sinon il se ferme) */
      try { document.body.innerHTML = '<p style="padding:24px;font:16px sans-serif">Import transmis à ta bibliothèque. Ouverture du livre suivant…</p>'; } catch (_) {}
      setTimeout(() => { try { const nx = o.__nextAmazon && o.__nextAmazon(cible); if (nx && nx.url) { window.name = 'ml-bdf-' + nx.id; location.href = nx.url; return; } } catch (_) {} try { o.focus(); } catch (_) {} window.close(); }, 1800); return; } } catch (_) {}
    history.replaceState(null, '', location.pathname + location.search);
    for (let i = 0; i < 40 && !(state.books && state.books.length); i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 600));
    const S = x => String(x || '').slice(0, x === d.summary ? 4000 : 400);
    /* après l'import (et après validation de la fiche), on reste dans la Bibliothèque sur la série du livre, pas sur l'accueil */
    if (typeof tab !== 'undefined' && tab === 'home') { tab = 'library'; query = String(d.series || d.title || '').slice(0, 120); if (typeof render === 'function') render(); }
    const nm = S(d.series).trim().toLowerCase();
    /* distance d'édition : « Antartica » ≈ « Antarctica » (faute de frappe) */
    const lev = (a, b) => { const m = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = m[0]; m[0] = i; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return m[b.length]; };
    /* mots en commun : « All I Need is Kill » ≈ « All you Need is Kill » (au moins 3 mots, 70 % de mots communs) */
    const motsCommuns = (a, b) => { const A = a.split(' ').filter(Boolean), B = b.split(' ').filter(Boolean); if (Math.min(A.length, B.length) < 3) return false; const n = A.filter(w => B.includes(w)).length; return n / Math.max(A.length, B.length) >= 0.7; };
    const proche = (a, b) => a && b && (a === b || (Math.min(a.length, b.length) >= 6 && lev(a, b) <= (Math.max(a.length, b.length) >= 10 ? 2 : 1)) || motsCommuns(a, b));
    const nomSimple = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const sr = nm ? (state.series.find(s => s.name.trim().toLowerCase() === nm) || state.series.find(s => proche(nomSimple(s.name), nomSimple(nm)))) : null;
    /* Livre déjà présent (même ISBN, ou même titre/auteur/tome) : on complète les champs vides de sa fiche */
    const cand = { id: null, title: S(d.title), isbn: S(d.isbn), authors: S(d.authors), tome: +d.tome || null };
    const nI = typeof isbnNorm === 'function' ? isbnNorm : x => String(x || '').replace(/\D/g, '');
    /* titre « simplifié » : sans accents ni article initial, pluriels ignorés ; il faut aussi un auteur en commun */
    const tk = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(les?|la|l'|un|une|des)\s*/, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, '')).join(' ');
    const ak = a => new Set(String(a || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(w => w.length > 2));
    const ca = ak(cand.authors), ct = tk(cand.title);
    const inconnu = w => w.size === 0 || [...w].every(m => ['inconnu', 'inconnue', 'unknown', 'anonyme', 'anonymous', 'auteur'].includes(m));
    const flou = x => ct && tk(x.title) === ct && (!(+x.tome || 0) || (+x.tome || 0) === (cand.tome || 0)) && ([...ak(x.authors)].some(w => ca.has(w)) || inconnu(ak(x.authors)) || inconnu(ca));
    /* même série + même numéro de tome (ou même titre, auteur absent) : c'est le même livre, même sans ISBN ni auteur commun */
    const parSerie = x => sr && cand.tome && x.seriesId === sr.id && (+x.tome || 0) === cand.tome;
    /* même tome + nom de série/titre proche (faute de frappe, T1 / T01) et auteur compatible */
    const baseDe = t => nomSimple(String(t || '').replace(/[\s,:\-–(]*(?:tome|t\.?|vol(?:ume)?\.?|n[°o]|#)\s*0*\d{1,3}\)?\s*$/i, ''));
    const tomeDe = x => +x.tome || (typeof guessTome === 'function' ? guessTome(String(x.title || '')) : 0) || 0;
    const baseCand = nomSimple(d.series) || baseDe(cand.title);
    const proprio = x => { const sn = x.seriesId && typeof seriesById === 'function' ? seriesById(x.seriesId) : null; return sn ? nomSimple(sn.name) : baseDe(x.title); };
    const procheTome = x => cand.tome && tomeDe(x) === cand.tome && (proche(proprio(x), baseCand) || proche(baseDe(x.title), baseCand));
    const ex = (cible && state.books.find(x => x.id === cible)) || state.books.find(x => cand.isbn && x.isbn && nI(x.isbn) === nI(cand.isbn)) || findDuplicate(cand) || state.books.find(flou) || state.books.find(parSerie) || state.books.find(procheTome);
    if (ex) {
      const ajout = [], fill = (k, v, nom) => { if (v && String(ex[k] || '').trim() !== String(v).trim()) { ex[k] = v; ajout.push(nom); } };   /* BDfugue prime : sa valeur remplace celle de la fiche */
      fill('summary', S(d.summary), 'résumé'); fill('pubdate', S(d.pubdate), 'date de parution'); fill('publisher', S(d.publisher), 'éditeur');
      fill('cover', S(d.cover), 'couverture'); fill('authors', S(d.authors), 'auteur'); fill('isbn', S(d.isbn), 'ISBN'); fill('kind', KINDS[d.kind] && !(AMZ && ex.kind && d.kind === 'roman') ? d.kind : '', 'type');
      if (+d.pages && ex.pages !== +d.pages) { ex.pages = +d.pages; ajout.push('pages'); }
      /* livre de série : le titre suit la règle « Série T01 » ; corrigé d'après BDfugue s'il est faux (faute de frappe, T1 au lieu de T01…) */
      if (S(d.series).trim() && cand.tome) { const bon = S(d.series).trim() + ' T' + String(cand.tome).padStart(2, '0'); if (ex.title !== bon) { ex.title = bon; ajout.push('titre'); } }
      /* one-shot (pas de numéro de tome) : le titre est celui de BDfugue */
      if (!cand.tome && S(d.title).trim() && ex.title !== S(d.title).trim()) { ex.title = S(d.title).trim(); ajout.push('titre'); }
      if (!ex.seriesId && d.series) { const sr2 = getOrCreateSeries(S(d.series)); ex.seriesId = sr2.id; ajout.push('série'); if (!ex.tome && +d.tome) ex.tome = +d.tome; }
      /* cohérence de la série : si son nom était faux (« Antartica » → « Antarctica »), on le corrige et tous ses tomes suivent (« Série T01 », « T02 »…) */
      const nomBon = S(d.series).trim(), serEx = ex.seriesId && typeof seriesById === 'function' ? seriesById(ex.seriesId) : null;
      /* BDfugue prime aussi sur la série : si le livre est rangé dans une série au nom différent, il passe dans la série du nom BDfugue (créée si besoin) et son titre suit */
      if (nomBon && serEx && serEx.name.trim() !== nomBon && !proche(nomSimple(serEx.name), nomSimple(nomBon))) {
        const s4 = getOrCreateSeries(nomBon); ex.seriesId = s4.id; if (!ex.tome && +d.tome) ex.tome = +d.tome; ajout.push('série « ' + nomBon + ' »');
        if (cand.tome) ex.title = nomBon + ' T' + String(cand.tome).padStart(2, '0');
      }
      if (nomBon && serEx && serEx.name.trim() !== nomBon && proche(nomSimple(serEx.name), nomSimple(nomBon)) && !state.series.some(x => x !== serEx && sKey(x.name) === sKey(nomBon))) {
        const ancien = nomSimple(serEx.name); let n = 0; serEx.name = nomBon;
        state.books.forEach(x => { if (x.seriesId === serEx.id && +x.tome > 0 && proche(baseDe(x.title), ancien)) { const t = nomBon + ' T' + String(+x.tome).padStart(2, '0'); if (x.title !== t) { x.title = t; n++; } } });
        ajout.push('série renommée « ' + nomBon + ' »' + (n ? ' et ' + n + ' titre(s) de tome mis à jour' : ''));
      }
      /* nombre de tomes de la série (Amazon : « Livre 3 sur 3 ») : complète le total s'il manque */
      if (+d.total && ex.seriesId && typeof seriesById === 'function') { const s5 = seriesById(ex.seriesId); if (s5 && !(+s5.total >= +d.total)) { s5.total = +d.total; ajout.push('nombre de tomes (' + d.total + ')'); } }
      /* séries en double (« #Lesmémés », « Les mémés », « Les Mémés ») : fusionnées dans la série de la fiche, titres « Série T01 » */
      if (ex.seriesId && typeof seriesById === 'function') { const cs = t => nomSimple(t).replace(/ /g, ''), s6 = seriesById(ex.seriesId);
        if (s6) state.series.filter(x => x.id !== s6.id && cs(x.name) === cs(s6.name)).forEach(x => {
          state.books.forEach(bk => { if (bk.seriesId === x.id) { bk.seriesId = s6.id; if (+bk.tome > 0) bk.title = s6.name + ' T' + String(+bk.tome).padStart(2, '0'); } });
          if (!s6.total && x.total) s6.total = x.total; state.series.splice(state.series.indexOf(x), 1); ajout.push('série « ' + x.name + ' » fusionnée'); }); }
      /* livre de série : la fiche affiche le résumé de la série, pas celui du tome */
      if (ex.seriesId && typeof seriesById === 'function') { const s3 = seriesById(ex.seriesId); const r3 = String(ex.summary || '').trim(); if (s3 && !String(s3.summary || '').trim() && r3) { s3.summary = r3; ajout.push('résumé de la série'); } }
      /* le genre d'une série s'applique à tous ses tomes */
      if (!(AMZ && d.kind === 'roman') && KINDS[d.kind] && ex.seriesId) { let nk = 0; (window.sameSerie ? window.sameSerie(ex) : state.books.filter(x => x !== ex && x.seriesId === ex.seriesId)).forEach(x => { if (x.kind !== d.kind) { x.kind = d.kind; nk++; } }); if (nk) ajout.push('genre des ' + nk + ' autre(s) tome(s)'); }
      const plus = {}; if (S(d.illus)) plus.illus = S(d.illus); if (S(d.trad)) plus.trad = S(d.trad); if (S(d.sub)) plus.subgenre = S(d.sub);
      /* sous-genre déjà renseigné (sur la fiche ou sur un tome de la série) : l'import n'y touche pas ; il ne complète que s'il manque */
      { const deja = [ex].concat(window.sameSerie ? window.sameSerie(ex) : []).some(x => x.extra && String(x.extra.subgenre || '').trim()); if (deja && !AMZ) delete plus.subgenre; }   /* Amazon fait foi : son sous-genre remplace l'ancien */
      Object.entries(plus).forEach(([k, v]) => { if (String((ex.extra || {})[k] || '') !== v) ajout.push({ illus: 'illustrateur', trad: 'traducteur', subgenre: 'sous-genre' }[k]); });
      if (plus.subgenre) (window.sameSerie ? window.sameSerie(ex) : []).forEach(x => { x.extra = Object.assign({}, x.extra, { subgenre: plus.subgenre }); });   /* le sous-genre s'applique à toute la série */
      ex.extra = Object.assign({}, ex.extra, plus, { [MK]: new Date().toISOString().slice(0, 10), [AMZ ? 'amzInfo' : 'bdfInfo']: 'Genre lu : « ' + S(d.genraw) + ' »' }, AMZ ? { bdfugue: undefined, bdfInfo: undefined } : {});   /* un import Amazon remplace l'ancien repère BDfugue */   /* repère « fiche BDfugue » (filtre de la Bibliothèque) */
      if (typeof save === 'function') { save(); if (typeof render === 'function') render(); }
      openFiche(ex.id);
      toast((ajout.length ? 'Fiche existante mise à jour d\'après ' + SRC + ' : ' + ajout.join(', ') : 'Déjà dans ta bibliothèque : rien à compléter') + (S(d.sub) ? '' : ' — sous-genre non trouvé sur la page (Genre lu : « ' + S(d.genraw) + ' »)'), 9000);
      return;
    }
    window._bdfNew = { mk: MK, isbn: S(d.isbn), title: S(d.title), at: Date.now(), info: 'Genre lu : « ' + S(d.genraw) + ' »', plus: Object.fromEntries([['illus', S(d.illus)], ['trad', S(d.trad)], ['subgenre', S(d.sub)]].filter(e => e[1])) };   /* la fiche créée sera repérée « BDfugue » à son enregistrement */
    editBookDialog({ id: null, title: S(d.series).trim() && +d.tome ? S(d.series).trim() + ' T' + String(+d.tome).padStart(2, '0') : S(d.title), authors: S(d.authors), publisher: S(d.publisher), isbn: S(d.isbn), pubdate: S(d.pubdate), summary: S(d.summary), cover: S(d.cover), kind: KINDS[d.kind] ? d.kind : (AMZ ? 'roman' : 'bd'), status: 'toread', seriesId: sr ? sr.id : null, tome: +d.tome || null, pages: +d.pages || null });
    const ser = document.getElementById('f-ser'); if (ser && !ser.value && d.series) ser.value = S(d.series);
    const tm = document.getElementById('f-tome'); if (tm && !tm.value && d.tome) tm.value = d.tome;
    if (typeof toast === 'function') toast('Fiche importée : vérifie puis enregistre');
  };
  if (typeof save === 'function' && !window._bdfSaveWrap) {
    window._bdfSaveWrap = true; const save0 = save;
    save = function () {
      const n = window._bdfNew;
      if (n && Date.now() - n.at < 30 * 60 * 1000) {
        const mk = n.mk || 'bdfugue', b = state.books.find(x => !(x.extra && x.extra[mk]) && ((n.isbn && x.isbn === n.isbn) || (n.title && x.title === n.title)));
        if (b && n.plus && n.plus.subgenre) { const sg = [b].concat(window.sameSerie ? window.sameSerie(b) : []).map(x => x.extra && String(x.extra.subgenre || '').trim()).find(Boolean); if (sg) n.plus = Object.assign({}, n.plus, { subgenre: sg }); else (window.sameSerie ? window.sameSerie(b) : []).forEach(x => { x.extra = Object.assign({}, x.extra, { subgenre: n.plus.subgenre }); }); }
        if (b) { b.extra = Object.assign({}, b.extra, n.plus, { [mk]: new Date().toISOString().slice(0, 10), [mk === 'amazon' ? 'amzInfo' : 'bdfInfo']: n.info || '' }); window._bdfNew = null; }
      }
      return save0.apply(this, arguments);
    };
  }
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[target^="ml-bdf-"]'); if (a) { try { localStorage.setItem('ml_bdf_target', JSON.stringify({ id: a.getAttribute('target').slice(7), t: Date.now() })); } catch (_) {} } }, true);
  if (document.readyState === 'complete') recevoir(); else window.addEventListener('load', recevoir);
  window.addEventListener('hashchange', recevoir);

  /* ----- Bloc dans Réglages ----- */
  const bloc = () => {
    return;   /* bloc BDfugue retiré des Réglages : tout part d'Amazon (extras11.js) */
    const imp = document.getElementById('impres'); if (!imp || document.getElementById('bm-box')) return;
    const box = document.createElement('div'); box.id = 'bm-box'; box.style.cssText = 'margin-top:16px';
    box.innerHTML = '<h2>Importer depuis BDfugue</h2><p class="mut">1. Glisse ce bouton dans ta barre de favoris (ou copie le code pour créer un favori à la main).<br>2. Ouvre un livre sur BDfugue, clique sur le favori : la fiche s’ouvre ici, pré-remplie. Tu vérifies puis tu enregistres.</p>'
      + '<div class="row"><a id="bm-link" class="primary" style="display:inline-block;padding:8px 14px;border-radius:8px;text-decoration:none;flex:0;white-space:nowrap">📚 Importer dans Dans ma bulle</a><button class="ghost" id="bm-copy" style="flex:0;white-space:nowrap">Copier le code</button></div>';
    imp.insertAdjacentElement('afterend', box);
    const a = document.getElementById('bm-link'); a.setAttribute('href', bmCode); a.onclick = e => { e.preventDefault(); toast && toast('Glisse ce bouton dans ta barre de favoris'); };
    document.getElementById('bm-copy').onclick = async () => { try { await navigator.clipboard.writeText(bmCode); toast('Code copié'); } catch (_) { prompt('Copie ce code :', bmCode); } };
  };
  const q = () => requestAnimationFrame(bloc);
  const go = () => { bloc(); new MutationObserver(q).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
