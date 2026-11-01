/* Dans ma bulle — lecteur intégré (EPUB, CBZ, PDF) pour tablette.
   Les fichiers viennent de ton serveur (serveur_calibre.py), la progression est enregistrée dans la fiche du livre. */
'use strict';
(function () {
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  /* Lien personnel (…/#s=ADRESSE_DU_SERVEUR&t=JETON), ou adresse du serveur elle-même (…/#t=JETON) : adresse et jeton se règlent tout seuls, une fois. */
  try {
    const h = new URLSearchParams(location.hash.slice(1)), t = h.get('t'), s = h.get('s');
    if (t && /^[\w-]{16,}$/.test(t)) {
      lsSet('ml_srv', (s && /^https?:\/\//.test(s) ? s : location.origin).replace(/\/+$/, '')); lsSet('ml_srvtoken', t);
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) {}
  const srv = () => lsGet('ml_srv').trim().replace(/\/+$/, '');
  const tok = () => lsGet('ml_srvtoken').trim();
  const LISIBLES = ['epub', 'cbz', 'cbr', 'pdf'];
  const CACHE_LIVRES = 'livres-hors-ligne';
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jour = () => new Date().toISOString().slice(0, 10);

  /* ---------- Préférences (sur cet appareil) ---------- */
  const PREFS0 = { theme: 'sepia', taille: 110, police: 'serif', mode: 'auto', ajuste: 'page' };
  const prefs = () => { try { return Object.assign({}, PREFS0, JSON.parse(lsGet('ml_rd') || '{}')); } catch (e) { return Object.assign({}, PREFS0); } };
  const setPrefs = p => lsSet('ml_rd', JSON.stringify(p));

  /* ---------- Formats disponibles dans la fiche (Calibre les ajoute aux étiquettes) ---------- */
  function formatsLisibles(b) {
    const t = String((b && b.tags) || '').toLowerCase().split(/\s*[,;]\s*/);
    const f = LISIBLES.filter(x => t.includes(x));
    const manga = b && (b.kind === 'manga' || b.kind === 'bd' || b.kind === 'comics');
    const ordre = manga ? ['cbz', 'cbr', 'pdf', 'epub'] : ['epub', 'pdf', 'cbz', 'cbr'];
    return f.sort((a, c) => ordre.indexOf(a) - ordre.indexOf(c));
  }

  /* ---------- Chargement des bibliothèques (copiées dans lib/, donc utilisables hors-ligne) ---------- */
  const chargees = {};
  const script = src => chargees[src] || (chargees[src] = new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete chargees[src]; ko(new Error('Bibliothèque introuvable : ' + src)); };
    document.head.appendChild(s);
  }));

  /* ---------- Récupération du fichier ---------- */
  const httpBloque = u => location.protocol === 'https:' && /^http:\/\/(?!localhost|127\.0\.0\.1|\[::1\])/.test(u);
  const urlFichier = (cid, fmt) => `${srv()}/fichier/${cid}/${fmt}`;
  async function enCache(cid, fmt) {
    try { const c = await caches.open(CACHE_LIVRES); return await c.match(new Request(urlFichier(cid, fmt))); } catch (e) { return null; }
  }
  async function telecharger(cid, fmt, onProg) {
    const hit = await enCache(cid, fmt); if (hit) return { buf: await hit.arrayBuffer(), local: true };
    let r;
    try { r = await fetch(urlFichier(cid, fmt), { headers: { Authorization: 'Bearer ' + tok() } }); }
    catch (e) { throw new Error(httpBloque(srv()) ? 'Adresse en http:// refusée depuis le site en https:// : utilise l’adresse https du serveur (voir README).' : 'Serveur injoignable. Il est allumé ? La tablette est sur le bon réseau (ou Tailscale) ?'); }
    if (r.status === 401) throw new Error('Jeton refusé : vérifie Réglages > Lecteur.');
    if (r.status === 404) throw new Error('Ce fichier n’existe pas sur le serveur (livre déplacé ou supprimé dans Calibre ?).');
    if (!r.ok) throw new Error('Serveur : erreur ' + r.status);
    const total = +r.headers.get('Content-Length') || 0, rd = r.body && r.body.getReader();
    if (!rd) return { buf: await r.arrayBuffer(), local: false };
    const parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (onProg) onProg(n, total); }
    const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return { buf: out.buffer, local: false };
  }

  /* ---------- Fenêtre du lecteur ---------- */
  let cur = null; // lecture en cours

  async function lire(b, fmtVoulu) {
    if (cur) return;
    if (!srv() || !tok()) { toast('Configure d’abord le serveur : Réglages > Lecteur', 6000); return; }
    if (!b.calibreId) { toast('Ce livre n’est pas relié à Calibre.'); return; }
    const fmts = formatsLisibles(b), fmt = fmtVoulu && fmts.includes(fmtVoulu) ? fmtVoulu : fmts[0];
    if (!fmt) { toast('Aucun format lisible (EPUB, CBZ, PDF) pour ce livre.'); return; }
    b.extra = b.extra && typeof b.extra === 'object' ? b.extra : {};
    const rdSave = b.extra.rd && b.extra.rd.f === fmt ? b.extra.rd : {};
    const P = prefs();
    const root = document.createElement('div'); root.id = 'lecteur';
    root.className = 'rd-' + (/"theme"/.test(lsGet('ml_rd')) || (fmt !== 'cbz' && fmt !== 'cbr') ? P.theme : 'dark') + ' rd-' + fmt;
    root.innerHTML = `
      <div class="rd-bar rd-top">
        <button id="rd-x" title="Fermer">←</button><b class="rd-title">${E(b.title)}</b>
        <button id="rd-toc" title="Sommaire" hidden>☰</button>${window.caches ? '<button id="rd-off" title="Garder sur la tablette">⬇</button>' : ''}<button id="rd-fs" title="Plein écran">⛶</button><button id="rd-set" title="Réglages d’affichage">Aa</button>
      </div>
      <div class="rd-stage" id="rd-stage"></div>
      <div class="rd-zones" id="rd-zones"></div>
      <div class="rd-bar rd-bot"><input type="range" id="rd-slide" min="0" max="1000" value="0" disabled><span id="rd-info" class="rd-info"></span></div>
      <div class="rd-panel" id="rd-panel" hidden></div>
      <div class="rd-panel rd-tocp" id="rd-tocp" hidden></div>
      <div class="rd-load" id="rd-load"><div><b>${E(b.title)}</b><p id="rd-lt">Connexion au serveur…</p><div class="rd-pb"><i id="rd-pi"></i></div></div></div>`;
    document.body.appendChild(root); document.body.classList.add('fiche-on');
    history.pushState({ rd: 1 }, '');
    const $r = s => root.querySelector(s);
    const ctx = cur = { b, fmt, root, P, bytesLus: 0, pagesLues: 0, fini: false, ferme: false, moteur: null, wake: null, timerBars: null, timerSave: null };
    const fermer = () => { if (history.state && history.state.rd) history.back(); else arreter(); };
    ctx.arreter = () => arreter();
    $r('#rd-x').onclick = fermer;
    window.addEventListener('popstate', surPop);
    function surPop() { window.removeEventListener('popstate', surPop); arreter(); }
    ctx.surPop = surPop;

    /* barres : visibles 3 s au début, puis un tap au centre les bascule */
    const barres = on => { root.classList.toggle('rd-nobars', on === undefined ? !root.classList.contains('rd-nobars') : !on); if (root.classList.contains('rd-nobars')) { $r('#rd-panel').hidden = true; $r('#rd-tocp').hidden = true; } };
    ctx.barres = barres;
    ctx.timerBars = setTimeout(() => barres(false), 3500);

    /* plein écran, mise en veille bloquée, hors-ligne */
    $r('#rd-fs').onclick = () => { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) {} };
    const veille = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') ctx.wake = await navigator.wakeLock.request('screen'); } catch (e) {} };
    veille(); ctx.surVis = () => { if (document.visibilityState === 'visible') veille(); else flush(); };
    document.addEventListener('visibilitychange', ctx.surVis);
    const majOff = async () => { const o = $r('#rd-off'); if (!o) return; const h = await enCache(b.calibreId, fmt); o.classList.toggle('on', !!h); o.title = h ? 'Gardé sur la tablette : appuie pour le retirer' : 'Garder sur la tablette (lecture hors-ligne)'; };
    if ($r('#rd-off')) $r('#rd-off').onclick = async () => {
      const o = $r('#rd-off'), url = urlFichier(b.calibreId, fmt);
      try {
        const c = await caches.open(CACHE_LIVRES);
        if (await c.match(new Request(url))) { await c.delete(new Request(url)); toast('Retiré de la tablette'); }
        else {
          o.textContent = '…'; const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tok() } });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          await c.put(new Request(url), r); toast('Gardé sur la tablette : lisible sans réseau');
        }
      } catch (e) { toast('Impossible de le garder : ' + e.message); }
      o.textContent = '⬇'; majOff();
    };
    majOff();

    /* tap / balayage : une zone transparente au-dessus de l'EPUB (le texte est dans une iframe), directement sur la scène pour CBZ et PDF (défilement natif) */
    const zones = $r('#rd-zones'), cible = fmt === 'epub' ? zones : $r('#rd-stage');
    if (fmt !== 'epub') zones.hidden = true;
    let pd = null;
    cible.addEventListener('pointerdown', e => { pd = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    cible.addEventListener('pointerup', e => {
      if (!pd) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y, dt = Date.now() - pd.t; pd = null;
      const rtl = !!(ctx.moteur && ctx.moteur.rtl);
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { if ((dx < 0) !== rtl) suiv(); else prec(); return; }
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12 || dt > 700) return;
      const x = e.clientX / root.clientWidth;
      if (!root.classList.contains('rd-nobars')) { barres(false); return; }
      if (x < 0.3) (rtl ? suiv : prec)(); else if (x > 0.7) (rtl ? prec : suiv)(); else barres(true);
    });
    cible.addEventListener('pointercancel', () => { pd = null; });
    const prec = () => ctx.moteur && ctx.moteur.prec(), suiv = () => ctx.moteur && ctx.moteur.suiv();
    ctx.touche = e => {
      const rtl = !!(ctx.moteur && ctx.moteur.rtl);
      if (e.key === 'ArrowRight') (rtl ? prec : suiv)(); else if (e.key === 'ArrowLeft') (rtl ? suiv : prec)();
      else if (e.key === 'PageDown' || e.key === ' ') suiv(); else if (e.key === 'PageUp') prec(); else if (e.key === 'Escape') fermer();
    };
    document.addEventListener('keydown', ctx.touche);

    /* progression : enregistrée dans la fiche (debounce) */
    const maj = (pos, pct, label, page, total) => {
      ctx.pos = pos; ctx.pct = pct;
      $r('#rd-info').textContent = label;
      const sl = $r('#rd-slide'); if (!sl.matches(':active')) sl.value = String(Math.round(pct * 1000));
      clearTimeout(ctx.timerSave); ctx.timerSave = setTimeout(flush, 1500);
      ctx.page = page; ctx.total = total;
    };
    const flush = () => {
      clearTimeout(ctx.timerSave); if (!ctx.pos) return;
      const x = b.extra, avant = x.rd && x.rd.f === fmt ? x.rd : {};
      x.rd = Object.assign({}, ctx.pos, { f: fmt, p: Math.round(ctx.pct * 1000) / 1000, d: jour() });
      if (ctx.page) { b.page = ctx.page; if (!b.pages && ctx.total) b.pages = ctx.total; }
      if (b.status === 'toread' || b.status === 'wish') { b.status = 'reading'; b.startDate = b.startDate || jour(); }
      if (ctx.pagesLues > 0) { state.sessions.push({ id: uid(), bookId: b.id, date: jour(), pages: ctx.pagesLues }); ctx.pagesLues = 0; }
      if (!ctx.fini && ctx.pct >= 0.98 && b.status === 'reading') { ctx.fini = true; b.status = 'read'; b.endDate = b.endDate || jour(); toast('Livre terminé 🎉 marqué comme lu'); }
      if (JSON.stringify(avant) !== JSON.stringify(x.rd) || ctx.page) save();
    };
    ctx.flush = flush; ctx.maj = maj;

    /* réglages d'affichage */
    ctx.panneau = () => { const p = $r('#rd-panel'); $r('#rd-tocp').hidden = true; if (p.hidden) panneau(); p.hidden = !p.hidden; };
    $r('#rd-set').onclick = ctx.panneau;
    $r('#rd-toc').onclick = () => { $r('#rd-panel').hidden = true; const t = $r('#rd-tocp'); t.hidden = !t.hidden; };
    function panneau() {
      const p = $r('#rd-panel'), P2 = prefs(), pageBased = fmt !== 'epub';
      const opt = (cle, lst) => lst.map(([v, l]) => `<button data-k="${cle}" data-v="${v}" class="${String(P2[cle]) === String(v) ? 'on' : ''}">${l}</button>`).join('');
      p.innerHTML = `<div class="rd-g"><span>Thème</span>${opt('theme', [['light', 'Clair'], ['sepia', 'Sépia'], ['dark', 'Sombre']])}</div>`
        + (fmt === 'epub' ? `<div class="rd-g"><span>Texte</span><button data-a="t-">A−</button><b>${P2.taille} %</b><button data-a="t+">A+</button>${opt('police', [['serif', 'Serif'], ['sans', 'Sans']])}</div>` : '')
        + `<div class="rd-g"><span>Sens de lecture</span>${[[null, 'Auto'], [false, 'Gauche → droite'], [true, 'Droite → gauche (manga)']].map(([v, l]) => `<button data-a="sens" data-v="${v}" class="${(b.extra.rtl == null ? null : !!b.extra.rtl) === v ? 'on' : ''}">${l}</button>`).join('')}</div>`
        + (pageBased ? `<div class="rd-g"><span>Pages</span>${opt('mode', [['auto', 'Auto'], ['1', '1 page'], ['2', '2 pages']])}</div>
           <div class="rd-g"><span>Ajuster</span>${opt('ajuste', [['page', 'Page entière'], ['width', 'Largeur']])}</div>` : '');
      p.querySelectorAll('button').forEach(bt => bt.onclick = () => {
        const q = prefs();
        if (bt.dataset.k) { q[bt.dataset.k] = bt.dataset.v; setPrefs(q); if (bt.dataset.k === 'theme') { root.className = root.className.replace(/rd-(light|sepia|dark)/, 'rd-' + q.theme); ctx.moteur && ctx.moteur.theme && ctx.moteur.theme(); } else ctx.moteur && ctx.moteur.reglages && ctx.moteur.reglages(); }
        else if (bt.dataset.a === 't-' || bt.dataset.a === 't+') { q.taille = Math.max(70, Math.min(220, q.taille + (bt.dataset.a === 't+' ? 10 : -10))); setPrefs(q); ctx.moteur && ctx.moteur.reglages && ctx.moteur.reglages(); }
        else if (bt.dataset.a === 'sens') {
          const v = bt.dataset.v; if (v === 'null') delete b.extra.rtl; else b.extra.rtl = v === 'true';
          if (ctx.moteur) { ctx.moteur.rtl = b.extra.rtl != null ? !!b.extra.rtl : !!ctx.moteur.rtlAuto; ctx.moteur.reglages && ctx.moteur.reglages(); }
          save(); toast(ctx.moteur && ctx.moteur.rtl ? 'Lecture de droite à gauche' : 'Lecture de gauche à droite');
        }
        panneau();
      });
    }

    /* chargement + moteur */
    const prog = (n, t) => { $r('#rd-lt').textContent = t ? `Téléchargement : ${Math.round(n / 1048576)} / ${Math.round(t / 1048576)} Mo` : `Téléchargement : ${Math.round(n / 1048576)} Mo`; $r('#rd-pi').style.width = t ? (100 * n / t) + '%' : '40%'; };
    try {
      let m;
      if (fmt === 'epub') { const d = await telecharger(b.calibreId, fmt, prog); if (ctx.ferme) return; $r('#rd-lt').textContent = 'Ouverture…'; m = await moteurEpub(ctx, d.buf, rdSave, $r('#rd-stage')); }
      else if (fmt === 'cbr') { const d = await telecharger(b.calibreId, fmt, prog); if (ctx.ferme) return; $r('#rd-lt').textContent = 'Ouverture…'; m = await moteurCbr(ctx, d.buf, rdSave, $r('#rd-stage')); }
      else if (fmt === 'cbz') { const d = await telecharger(b.calibreId, fmt, prog); if (ctx.ferme) return; $r('#rd-lt').textContent = 'Ouverture…'; m = await moteurCbz(ctx, d.buf, rdSave, $r('#rd-stage')); }
      else m = await moteurPdf(ctx, rdSave, $r('#rd-stage'), prog);
      if (ctx.ferme) { m && m.detruire && m.detruire(); return; }
      ctx.moteur = m; $r('#rd-load').remove();
    } catch (e) {
      if (ctx.ferme) return;
      const l = $r('#rd-load'); if (l) l.innerHTML = `<div><b>Lecture impossible</b><p>${E(e.message || e)}</p><button class="primary" id="rd-err">Fermer</button></div>`;
      const eb = $r('#rd-err'); if (eb) eb.onclick = fermer; console.error(e);
    }
  }

  function arreter() {
    const c = cur; if (!c || c.ferme) return; c.ferme = true; cur = null;
    try { c.flush && c.flush(); } catch (e) {}
    clearTimeout(c.timerBars); clearTimeout(c.timerSave);
    document.removeEventListener('keydown', c.touche); document.removeEventListener('visibilitychange', c.surVis); window.removeEventListener('popstate', c.surPop);
    try { c.moteur && c.moteur.detruire && c.moteur.detruire(); } catch (e) {}
    try { c.wake && c.wake.release(); } catch (e) {}
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    c.root.remove();
    if (!document.getElementById('fiche')) document.body.classList.remove('fiche-on');
    const f = document.getElementById('fiche'); if (f && typeof openFiche === 'function') openFiche(c.b.id);
    else if (typeof render === 'function') render();
  }

  /* ---------- EPUB (epub.js) ---------- */
  async function moteurEpub(ctx, buf, rd, stage) {
    await script('lib/jszip.min.js'); await script('lib/epub.min.js');
    const book = ePub(buf), root = ctx.root, $r = s => root.querySelector(s), b = ctx.b;
    const rend = book.renderTo(stage, { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', minSpreadWidth: 900 });
    const THEMES = {
      light: { body: { background: '#ffffff !important', color: '#1d2433 !important' }, 'a, a:link': { color: '#1f5fa8 !important' } },
      sepia: { body: { background: '#f4ecd8 !important', color: '#5b4636 !important' }, 'a, a:link': { color: '#8a4b1f !important' } },
      dark: { body: { background: '#14161a !important', color: '#d6d6d6 !important' }, 'a, a:link': { color: '#8ab4f8 !important' } }
    };
    Object.keys(THEMES).forEach(k => rend.themes.register(k, Object.assign({ 'p': { 'line-height': '1.55 !important' }, 'img': { 'max-width': '100% !important' } }, THEMES[k])));
    const m = { rtlAuto: false, rtl: b.extra.rtl != null ? !!b.extra.rtl : false };
    const appliquer = () => {
      try { rend.direction && rend.direction(m.rtl ? 'rtl' : 'ltr'); } catch (e) {}
      const P = prefs(); rend.themes.select(P.theme); rend.themes.fontSize(P.taille + '%');
      rend.themes.font(P.police === 'sans' ? 'system-ui, Helvetica, Arial, sans-serif' : 'Georgia, "Times New Roman", serif');
    };
    m.theme = appliquer; m.reglages = appliquer; appliquer();
    let pret = false;
    const cle = 'ml_loc_' + b.calibreId;
    const label = (loc, pct) => (pct != null && pret ? Math.round(pct * 100) + ' %' : '') + (loc && loc.start && loc.start.displayed ? (pret ? ' · ' : '') + 'page ' + loc.start.displayed.page + '/' + loc.start.displayed.total + ' du chapitre' : '');
    let derniere = null;
    rend.on('relocated', loc => {
      derniere = loc; const cfi = loc.start.cfi;
      const pct = pret ? book.locations.percentageFromCfi(cfi) : (rd.p || 0);
      ctx.maj({ cfi }, loc.atEnd ? 1 : pct, label(loc, pct));
    });
    await book.ready;
    const nav = await book.loaded.navigation.catch(() => null);
    if (nav && nav.toc && nav.toc.length) {
      const t = $r('#rd-tocp'); const li = (it, n) => `<a data-h="${E(it.href)}" style="padding-left:${12 + n * 16}px">${E((it.label || '').trim())}</a>` + (it.subitems || []).map(s => li(s, n + 1)).join('');
      t.innerHTML = nav.toc.map(it => li(it, 0)).join('');
      t.querySelectorAll('a').forEach(a => a.onclick = () => { t.hidden = true; rend.display(a.dataset.h); });
      $r('#rd-toc').hidden = false;
    }
    await rend.display(rd.cfi || undefined);
    /* pourcentage : positions calculées en arrière-plan, gardées sur l'appareil */
    (async () => {
      try { const sv = lsGet(cle); if (sv) book.locations.load(sv); else await book.locations.generate(1600); if (!sv) lsSet(cle, book.locations.save()); } catch (e) { return; }
      if (ctx.ferme) return; pret = true;
      const sl = $r('#rd-slide'); sl.disabled = false;
      if (derniere) { const pct = book.locations.percentageFromCfi(derniere.start.cfi); ctx.maj({ cfi: derniere.start.cfi }, derniere.atEnd ? 1 : pct, label(derniere, pct)); }
    })();
    $r('#rd-slide').onchange = e => { if (!pret) return; const c = book.locations.cfiFromPercentage(e.target.value / 1000); rend.display(c); };
    m.prec = () => rend.prev(); m.suiv = () => rend.next();
    m.detruire = () => { try { rend.destroy(); } catch (e) {} try { book.destroy(); } catch (e) {} };
    return m;
  }

  /* ---------- Moteur de pages (CBZ et PDF) : une page, deux pages, sens manga ---------- */
  function moteurPages(ctx, stage, src, rd) {
    const root = ctx.root, $r = s => root.querySelector(s), b = ctx.b;
    const auto = src.rtl != null ? src.rtl : b.kind === 'manga';
    const m = { rtlAuto: auto, rtl: b.extra.rtl != null ? !!b.extra.rtl : auto };
    const n = src.n; let i = Math.min(Math.max(0, (rd.i || 0)), n - 1); const hist = []; let rendu = 0;
    stage.classList.add('rd-pages');
    const double = () => { const P = prefs(); return P.mode === '2' || (P.mode === 'auto' && stage.clientWidth > stage.clientHeight * 1.15); };
    async function afficher(sens) {
      const mon = ++rendu, P = prefs(), deux = double(), W = stage.clientWidth, H = stage.clientHeight;
      stage.classList.toggle('rd-width', P.ajuste === 'width'); stage.scrollTop = 0;
      let groupe = [i];
      const a = await src.page(i, { w: deux ? W / 2 : W, h: H, fit: P.ajuste });
      if (mon !== rendu) return;
      let pages = [a];
      if (deux && i > 0 && i + 1 < n && !a.large) {
        const c = await src.page(i + 1, { w: W / 2, h: H, fit: P.ajuste });
        if (mon !== rendu) return;
        if (!c.large) { groupe = [i, i + 1]; pages = [a, c]; }
      }
      const ordre = m.rtl ? pages.slice().reverse() : pages;
      stage.innerHTML = ''; const wrap = document.createElement('div'); wrap.className = 'rd-spread' + (pages.length === 2 ? ' two' : '');
      ordre.forEach(x => wrap.appendChild(x.el)); stage.appendChild(wrap);
      m.groupe = groupe;
      const dern = groupe[groupe.length - 1];
      ctx.maj({ i }, n > 1 ? dern / (n - 1) : 1, (groupe.length === 2 ? `pages ${i + 1}-${dern + 1}` : `page ${i + 1}`) + ` / ${n}`, dern + 1, n);
      src.precharger && src.precharger(dern + 1, dern + 2);
    }
    m.suiv = () => { const g = m.groupe || [i], f = g[g.length - 1] + 1; if (f >= n) { toast('Dernière page'); ctx.flush(); return; } hist.push(i); ctx.pagesLues += g.length; i = f; afficher(1); };
    m.prec = () => { if (i <= 0) return; if (hist.length) i = hist.pop(); else i = Math.max(0, double() && i > 2 ? i - 2 : i - 1); afficher(-1); };
    m.reglages = () => afficher(0); m.theme = () => {};
    $r('#rd-slide').disabled = false;
    $r('#rd-slide').onchange = e => { hist.length = 0; i = Math.round(e.target.value / 1000 * (n - 1)); if (double() && i > 0 && i % 2 === 0) i -= 1; afficher(0); };
    const surTaille = () => { clearTimeout(m.tr); m.tr = setTimeout(() => afficher(0), 250); };
    window.addEventListener('resize', surTaille);
    m.detruire = () => { window.removeEventListener('resize', surTaille); src.detruire && src.detruire(); };
    afficher(0);
    return m;
  }

  /* ---------- CBZ ---------- */
  async function moteurCbz(ctx, buf, rd, stage) {
    await script('lib/jszip.min.js');
    const zip = await JSZip.loadAsync(buf);
    const imgs = Object.values(zip.files).filter(f => !f.dir && /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name) && !/(^|\/)(__MACOSX|\.)/.test(f.name))
      .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (!imgs.length) throw new Error('Aucune image dans ce fichier CBZ.');
    let rtl = null;
    const ci = zip.file(/(^|\/)ComicInfo\.xml$/i)[0];
    if (ci) { try { const x = await ci.async('string'); const mm = x.match(/<Manga>\s*([^<]+)\s*</i); if (mm) rtl = /righttoleft/i.test(mm[1]); } catch (e) {} }
    const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp' };
    const cache = new Map(); // index -> promesse {url, w, h}
    const charge = k => {
      if (cache.has(k)) return cache.get(k);
      const p = (async () => {
        const f = imgs[k], blob = await f.async('blob'), ext = f.name.split('.').pop().toLowerCase();
        const url = URL.createObjectURL(new Blob([blob], { type: MIME[ext] || 'image/jpeg' }));
        const im = new Image(); im.src = url; try { await im.decode(); } catch (e) { await new Promise(r => { im.onload = r; im.onerror = r; }); }
        return { url, w: im.naturalWidth, h: im.naturalHeight };
      })();
      cache.set(k, p);
      if (cache.size > 10) { const vieux = [...cache.keys()].find(x => Math.abs(x - k) > 4); if (vieux != null) { cache.get(vieux).then(o => URL.revokeObjectURL(o.url)); cache.delete(vieux); } }
      return p;
    };
    return moteurPages(ctx, stage, {
      n: imgs.length, rtl,
      async page(k) { const o = await charge(k); const el = document.createElement('img'); el.src = o.url; el.alt = 'Page ' + (k + 1); el.draggable = false; return { el, large: o.w > o.h * 1.1 }; },
      precharger(a, c) { for (let k = a; k <= c; k++) if (k < imgs.length) charge(k).catch(() => {}); },
      detruire() { cache.forEach(p => p.then(o => URL.revokeObjectURL(o.url)).catch(() => {})); cache.clear(); }
    }, rd);
  }

  /* ---------- CBR (RAR) : décompression dans le navigateur avec libarchive (WebAssembly) ---------- */
  async function moteurCbr(ctx, buf, rd, stage) {
    const mod = await import(new URL('lib/libarchive/libarchive.js', location.href).href);
    mod.Archive.init({ workerUrl: new URL('lib/libarchive/worker-bundle.js', location.href).href });
    const arc = await mod.Archive.open(new File([buf], 'livre.cbr'));
    const liste = await arc.getFilesArray();
    const imgs = liste.map(e => ({ nom: (e.path || '') + e.file.name, f: e.file }))
      .filter(x => /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(x.nom) && !/(^|\/)(__MACOSX|\.)/.test(x.nom))
      .sort((x, y) => x.nom.localeCompare(y.nom, undefined, { numeric: true, sensitivity: 'base' }));
    if (!imgs.length) throw new Error('Aucune image lisible dans ce fichier CBR (archive protégée par mot de passe ou format inhabituel).');
    const cache = new Map(), file = Promise.resolve();
    let chaine = Promise.resolve(); // une extraction à la fois : le décompresseur lit l'archive dans l'ordre
    const charge = k => {
      if (cache.has(k)) return cache.get(k);
      const p = (chaine = chaine.then(async () => {
        const f = await imgs[k].f.extract(), url = URL.createObjectURL(f);
        const im = new Image(); im.src = url; try { await im.decode(); } catch (e) { await new Promise(r => { im.onload = r; im.onerror = r; }); }
        return { url, w: im.naturalWidth, h: im.naturalHeight };
      }));
      cache.set(k, p);
      if (cache.size > 8) { const vieux = [...cache.keys()].find(x => Math.abs(x - k) > 4); if (vieux != null) { cache.get(vieux).then(o => URL.revokeObjectURL(o.url)).catch(() => {}); cache.delete(vieux); } }
      return p;
    };
    return moteurPages(ctx, stage, {
      n: imgs.length, rtl: null,
      async page(k) { const o = await charge(k); const el = document.createElement('img'); el.src = o.url; el.alt = 'Page ' + (k + 1); el.draggable = false; return { el, large: o.w > o.h * 1.1 }; },
      precharger(a, c) { for (let k = a; k <= c; k++) if (k < imgs.length) charge(k).catch(() => {}); },
      detruire() { cache.forEach(p => p.then(o => URL.revokeObjectURL(o.url)).catch(() => {})); cache.clear(); }
    }, rd);
  }

  /* ---------- PDF (pdf.js) ---------- */
  async function moteurPdf(ctx, rd, stage, prog) {
    await script('lib/pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.js', location.href).href;
    const b = ctx.b, hit = await enCache(b.calibreId, 'pdf');
    const params = hit ? { data: new Uint8Array(await hit.arrayBuffer()) } : { url: urlFichier(b.calibreId, 'pdf'), httpHeaders: { Authorization: 'Bearer ' + tok() }, withCredentials: false };
    const tache = pdfjsLib.getDocument(params);
    tache.onProgress = p => { if (prog && p.total) prog(p.loaded, p.total); };
    let pdf; try { pdf = await tache.promise; } catch (e) { throw new Error(e && e.status === 401 ? 'Jeton refusé : vérifie Réglages > Lecteur.' : (e && e.name === 'MissingPDFException') ? 'Ce fichier n’existe pas sur le serveur.' : 'PDF illisible ou serveur injoignable.'); }
    let tacheRendu = null;
    return moteurPages(ctx, stage, {
      n: pdf.numPages,
      async page(k, box) {
        const pg = await pdf.getPage(k + 1), v1 = pg.getViewport({ scale: 1 });
        const marge = 8, bw = Math.max(50, box.w - marge), bh = Math.max(50, box.h - marge);
        const sc = box.fit === 'width' ? bw / v1.width : Math.min(bw / v1.width, bh / v1.height), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const vp = pg.getViewport({ scale: sc * dpr }), cv = document.createElement('canvas');
        cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height); cv.style.width = Math.floor(vp.width / dpr) + 'px'; cv.style.height = Math.floor(vp.height / dpr) + 'px';
        if (tacheRendu) { try { tacheRendu.cancel(); } catch (e) {} }
        tacheRendu = pg.render({ canvasContext: cv.getContext('2d'), viewport: vp });
        try { await tacheRendu.promise; } catch (e) { if (!(e && e.name === 'RenderingCancelledException')) throw e; }
        return { el: cv, large: v1.width > v1.height * 1.1 };
      },
      detruire() { try { pdf.destroy(); } catch (e) {} }
    }, rd);
  }

  /* ---------- Fiche d'un livre : bouton « Lire » ---------- */
  const _openFiche = window.openFiche;
  window.openFiche = function (id) {
    const r = _openFiche.apply(this, arguments);
    try { boutonLire(id); } catch (e) { console.error(e); }
    return r;
  };
  function boutonLire(id) {
    const b = state.books.find(x => x.id === id), el = document.getElementById('fiche'); if (!b || !el || !b.calibreId) return;
    const cv = el.querySelector('.fcover'); if (!cv) return;
    const fmts = formatsLisibles(b), box = document.createElement('div'); box.className = 'rd-launch';
    if (!fmts.length) { box.innerHTML = '<p class="mut">Pas de format lisible ici (EPUB, CBZ ou PDF).</p>'; cv.insertAdjacentElement('afterend', box); return; }
    const rd = b.extra && b.extra.rd, pct = rd && rd.p ? Math.round(rd.p * 100) : 0;
    box.innerHTML = `<button class="primary rd-go" id="f-read">📖 ${pct > 0 && pct < 98 ? 'Reprendre · ' + pct + ' %' : 'Lire'}</button>` +
      (fmts.length > 1 ? `<select id="f-readfmt" title="Format">${fmts.map(f => `<option value="${f}" ${rd && rd.f === f ? 'selected' : ''}>${f.toUpperCase()}</option>`).join('')}</select>` : '');
    cv.insertAdjacentElement('afterend', box);
    el.querySelector('#f-read').onclick = () => lire(b, el.querySelector('#f-readfmt') ? el.querySelector('#f-readfmt').value : fmts[0]);
  }

  /* ---------- Réglages > Lecteur ---------- */
  const _settingsExtras = window.settingsExtras;
  window.settingsExtras = async function () {
    try { reglagesLecteur(); } catch (e) { console.error(e); }
    return _settingsExtras ? _settingsExtras.apply(this, arguments) : undefined;
  };
  async function reglagesLecteur() {
    const v = document.getElementById('view'); if (!v) return;
    v.insertAdjacentHTML('afterbegin', `<h2>Lecteur (tablette)</h2><div class="card" id="rd-set-card">
      <p class="mut">Adresse et jeton de ton serveur de fichiers (<code>serveur_calibre.py</code>). Ils restent sur cet appareil : à saisir une fois par tablette.</p>
      <label>Adresse du serveur (https://…)</label><input id="rd-srv" placeholder="https://nas.mon-reseau.ts.net" autocomplete="off" autocapitalize="off" spellcheck="false">
      <label>Jeton</label><input id="rd-tok" type="password" placeholder="affiché au lancement du serveur" autocomplete="off">
      <div class="row" style="margin-top:8px"><button class="ghost" id="rd-test">Tester la connexion</button></div><div id="rd-res" class="mut" style="margin-top:6px"></div>
      <div id="rd-offl" class="mut" style="margin-top:8px"></div></div>`);
    const s = document.getElementById('rd-srv'), t = document.getElementById('rd-tok'), res = document.getElementById('rd-res');
    s.value = lsGet('ml_srv'); t.value = lsGet('ml_srvtoken');
    s.onchange = () => { lsSet('ml_srv', s.value.trim().replace(/\/+$/, '')); };
    t.onchange = () => { lsSet('ml_srvtoken', t.value.trim()); };
    document.getElementById('rd-test').onclick = async () => {
      s.onchange(); t.onchange(); const u = srv(); if (!u) { res.textContent = 'Saisis d’abord l’adresse.'; return; }
      if (httpBloque(u)) { res.textContent = '✖ Le site est en https : une adresse http:// sera refusée par le navigateur. Utilise l’adresse https du serveur (Tailscale, voir README).'; return; }
      res.textContent = 'Test…';
      try {
        const r = await fetch(u + '/ping', { headers: { Authorization: 'Bearer ' + tok() } }), j = await r.json();
        res.textContent = j.ok ? (j.jeton_valide ? '✔ Connecté, jeton accepté.' : '⚠ Serveur trouvé, mais le jeton est refusé.') : '✖ Réponse inattendue.';
      } catch (e) { res.textContent = '✖ Serveur injoignable (allumé ? bon réseau ? adresse https correcte ?).'; }
    };
    try {
      const c = await caches.open(CACHE_LIVRES), ks = await c.keys(), o = document.getElementById('rd-offl');
      if (o) { o.innerHTML = ks.length ? `${ks.length} livre(s) gardé(s) sur cette tablette. <button class="ghost" id="rd-vider">Tout retirer</button>` : 'Aucun livre gardé hors-ligne sur cette tablette.';
        const vb = document.getElementById('rd-vider'); if (vb) vb.onclick = async () => { await caches.delete(CACHE_LIVRES); toast('Livres hors-ligne retirés'); o.textContent = 'Aucun livre gardé hors-ligne sur cette tablette.'; }; }
    } catch (e) {}
  }

  window.lireLivre = lire; window.formatsLisibles = formatsLisibles;
})();
