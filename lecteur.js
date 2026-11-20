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
  const PREFS0 = { theme: 'sepia', taille: 110, police: 'serif', mode: 'auto', ajuste: 'page', inter: 155, marge: -1, lum: 100, chaud: 0 };
  const prefs = () => { try { return Object.assign({}, PREFS0, JSON.parse(lsGet('ml_rd') || '{}')); } catch (e) { return Object.assign({}, PREFS0); } };
  const setPrefs = p => lsSet('ml_rd', JSON.stringify(p));

  /* ---------- Formats disponibles dans la fiche (Calibre les ajoute aux étiquettes) ---------- */
  function formatsLisibles(b) {
    const t = (String((b && b.tags) || '') + ',' + String((b && b.extra && b.extra.fmt) || '')).toLowerCase().split(/\s*[,;]\s*/);   // le format est dans extra.fmt (plus dans les étiquettes)
    const f = LISIBLES.filter(x => t.includes(x));
    const manga = b && (b.kind === 'manga' || b.kind === 'bd' || b.kind === 'comics');
    const ordre = manga ? ['cbz', 'cbr', 'pdf', 'epub'] : ['epub', 'pdf', 'cbz', 'cbr'];
    return f.sort((a, c) => ordre.indexOf(a) - ordre.indexOf(c));
  }

  /* ---------- Durées, tome suivant ---------- */
  const fmtDuree = sec => { const m = Math.round(sec / 60); if (m < 1) return '< 1 min'; if (m < 60) return m + ' min'; return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
  function tomeSuivant(b) {
    const t = +b.tome; if (!b.seriesId || !(t > 0)) return null;
    return state.books.filter(x => x.id !== b.id && x.seriesId === b.seriesId && +x.tome > t && x.calibreId && !(x.extra && x.extra.hidden) && x.status !== 'wish' && formatsLisibles(x).length)
      .sort((x, y) => +x.tome - +y.tome)[0] || null;
  }
  window.fmtDureeLecture = fmtDuree;

  /* ---------- Définitions (Wiktionnaire, puis dictionnaire de secours) ---------- */
  const texteHtml = h => { try { return (new DOMParser().parseFromString(String(h), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return String(h).replace(/<[^>]+>/g, ''); } };
  async function jsonDe(url) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { const r = await fetch(url, { signal: c.signal }); return r.ok ? await r.json() : null; } catch (e) { return null; } finally { clearTimeout(t); }
  }
  const defCache = new Map();
  async function wiktionnaire(m) {
    const j = await jsonDe('https://fr.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(m));
    const liste = j && (j.fr || Object.values(j)[0]);
    if (!Array.isArray(liste)) return [];
    return liste.map(e => ({ nature: texteHtml(e.partOfSpeech || ''), defs: (e.definitions || []).map(d => texteHtml(d.definition)).filter(Boolean).slice(0, 4) })).filter(p => p.defs.length);
  }
  async function chercherDefinition(mot) {
    const cle = mot.toLowerCase(); if (defCache.has(cle)) return defCache.get(cle);
    let parts = await wiktionnaire(cle);
    if (!parts.length && mot !== cle) parts = await wiktionnaire(mot);
    /* forme conjuguée / pluriel / féminin : on ajoute la définition du mot de base (« … de veiller ») */
    const premiere = parts[0] && parts[0].defs[0] || '';
    const lm = /(pluriel|féminin|masculin|forme|participe|personne|singulier|subjonctif|indicatif|impératif|conditionnel|infinitif)/i.test(premiere) && premiere.match(/\bde\s+(?:l['’]\s*)?([\p{L}-]+)\s*\.?\s*$/u);
    if (lm && lm[1].toLowerCase() !== cle) { const base = await wiktionnaire(lm[1].toLowerCase()); base.slice(0, 2).forEach(p => parts.push({ nature: (p.nature ? p.nature + ' · ' : '') + lm[1], defs: p.defs.slice(0, 3) })); }
    let res = parts.length ? { source: 'Wiktionnaire', parts: parts.slice(0, 4) } : null;
    if (!res) {
      const j = await jsonDe('https://api.dictionaryapi.dev/api/v2/entries/fr/' + encodeURIComponent(cle));
      if (Array.isArray(j) && j.length) {
        const p2 = j.flatMap(en => en.meanings || []).map(mn => ({ nature: mn.partOfSpeech || '', defs: (mn.definitions || []).map(d => d.definition).filter(Boolean).slice(0, 3) })).filter(p => p.defs.length);
        if (p2.length) res = { source: 'dictionaryapi.dev', parts: p2.slice(0, 3) };
      }
    }
    if (res) defCache.set(cle, res);
    return res;
  }

  /* ---------- Accueil : rangée « Continuer la lecture » ---------- */
  const _vHome = window.vHome;
  if (typeof _vHome === 'function') window.vHome = function () {
    const r = _vHome.apply(this, arguments);
    try { rangeeReprise(); } catch (e) { console.error(e); }
    return r;
  };
  function rangeeReprise() {
    if (!srv() || !tok()) return; // lecteur non configuré sur cet appareil
    const home = document.querySelector('#view .home'); if (!home || home.querySelector('.hreprise')) return;
    const L = state.books.filter(b => b.status === 'reading' && b.calibreId && formatsLisibles(b).length && !(b.extra && b.extra.hidden))
      .sort((a, c) => String((c.extra && c.extra.rd && c.extra.rd.d) || '').localeCompare(String((a.extra && a.extra.rd && a.extra.rd.d) || ''))).slice(0, 12);
    if (!L.length) return;
    const sec = document.createElement('section'); sec.className = 'hreprise';
    sec.innerHTML = `<div class="hhead"><h2>Continuer la lecture</h2></div><div class="hscroll">${L.map(b => {
      const rd = b.extra && b.extra.rd, p = rd && rd.p ? Math.round(rd.p * 100) : (b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0);
      return `<div class="book hrp" data-rp="${E(b.id)}">${cover(b)}<div class="bar"><i style="width:${p}%"></i></div><div class="t">${E(b.title)}</div><button class="primary">📖 ${p > 0 ? 'Reprendre · ' + p + ' %' : 'Lire'}</button></div>`;
    }).join('')}</div>`;
    const hero = home.querySelector('.hhero'); (hero || home.firstElementChild || home).insertAdjacentElement(hero ? 'afterend' : 'beforebegin', sec);
    sec.querySelectorAll('[data-rp]').forEach(el => el.onclick = ev => { ev.stopPropagation(); const b = state.books.find(x => x.id === el.dataset.rp); if (b) lire(b, b.extra && b.extra.rd && b.extra.rd.f); });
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
    catch (e) { throw new Error(httpBloque(srv()) ? 'Adresse en http:// refusée depuis le site en https:// : utilise l’adresse https du serveur (voir README).' : 'Serveur injoignable. As-tu activé TAILSCALE sur cet appareil ? Ouvre l’application Tailscale, appuie sur « Connecter », puis réessaie. Vérifie aussi que le serveur est allumé.'); }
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

  async function lire(b, fmtVoulu, aller) {
    if (cur) return;
    if (!srv() || !tok()) { toast('Configure d’abord le serveur : Réglages > Lecteur', 6000); return; }
    if (!b.calibreId) { toast('Ce livre n’est pas relié à Calibre.'); return; }
    const fmts = formatsLisibles(b), fmt = fmtVoulu && fmts.includes(fmtVoulu) ? fmtVoulu : fmts[0];
    if (!fmt) { toast('Aucun format lisible (EPUB, CBZ, PDF) pour ce livre.'); return; }
    // Rappel Tailscale : test rapide du serveur avant d'ouvrir (un livre gardé hors-ligne s'ouvre quand même)
    if (!(await enCache(b.calibreId, fmt))) {
      if (httpBloque(srv())) { toast('Adresse http:// refusée depuis le site en https:// : utilise l’adresse https du serveur (Réglages > Lecteur).', 8000); return; }
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 4000);
      try { await fetch(srv() + '/ping', { headers: { Authorization: 'Bearer ' + tok() }, signal: ctl.signal }); }
      catch (e) { toast('Serveur injoignable : active TAILSCALE sur cet appareil (application Tailscale > Connecter), puis réessaie.', 9000); return; }
      finally { clearTimeout(tm); }
    }
    b.extra = b.extra && typeof b.extra === 'object' ? b.extra : {};
    const rdSave = b.extra.rd && b.extra.rd.f === fmt ? b.extra.rd : {};
    const P = prefs();
    const root = document.createElement('div'); root.id = 'lecteur';
    root.className = 'rd-' + (/"theme"/.test(lsGet('ml_rd')) || (fmt !== 'cbz' && fmt !== 'cbr') ? P.theme : 'dark') + ' rd-' + fmt;
    root.innerHTML = `
      <div class="rd-bar rd-top">
        <button id="rd-x" title="Fermer">←</button><b class="rd-title">${E(b.title)}</b>
        <button id="rd-toc" title="Sommaire et recherche" hidden>☰</button><button id="rd-nt" title="Signets et notes">🔖</button>${window.caches ? '<button id="rd-off" title="Garder sur la tablette">⬇</button>' : ''}<button id="rd-fs" title="Plein écran">⛶</button><button id="rd-set" title="Réglages d’affichage">Aa</button>
      </div>
      <div class="rd-stage" id="rd-stage"></div>
      <div class="rd-zones" id="rd-zones"></div>
      <div class="rd-dim" id="rd-dim"></div><div class="rd-warm" id="rd-warm"></div>
      <div class="rd-bar rd-bot"><input type="range" id="rd-slide" min="0" max="1000" value="0" disabled><span id="rd-info" class="rd-info"></span></div>
      <div class="rd-panel" id="rd-panel" hidden></div>
      <div class="rd-panel rd-tocp" id="rd-tocp" hidden></div>
      <div class="rd-panel rd-tocp" id="rd-notes" hidden></div>
      <div class="rd-sel" id="rd-sel" hidden></div>
      <div class="rd-def" id="rd-def" hidden></div>
      <div class="rd-fin" id="rd-fin" hidden></div>
      <div class="rd-load" id="rd-load"><div><b>${E(b.title)}</b><p id="rd-lt">Connexion au serveur…</p><div class="rd-pb"><i id="rd-pi"></i></div></div></div>`;
    document.body.appendChild(root); document.body.classList.add('fiche-on');
    history.pushState({ rd: 1 }, '');
    const $r = s => root.querySelector(s);
    const ctx = cur = { b, fmt, root, P, bytesLus: 0, pagesLues: 0, fini: false, ferme: false, moteur: null, wake: null, timerBars: null, timerSave: null, secs: 0, gain: 0, lastPct: null, derAct: Date.now(), info: '' };
    const fermer = () => { if (history.state && history.state.rd) history.back(); else arreter(); };
    ctx.arreter = () => arreter();
    $r('#rd-x').onclick = fermer;
    window.addEventListener('popstate', surPop);
    function surPop() { window.removeEventListener('popstate', surPop); arreter(); }
    ctx.surPop = surPop;

    /* panneaux : un seul ouvert à la fois */
    const PANS = ['#rd-panel', '#rd-tocp', '#rd-notes'];
    const montre = sel => PANS.forEach(s => { const p = $r(s); p.hidden = s !== sel ? true : !p.hidden; });
    const ferme = () => PANS.forEach(s => { $r(s).hidden = true; });
    ctx.montre = montre;

    /* barres : visibles 3 s au début, puis un tap au centre les bascule */
    const barres = on => { root.classList.toggle('rd-nobars', on === undefined ? !root.classList.contains('rd-nobars') : !on); if (root.classList.contains('rd-nobars')) ferme(); };
    ctx.barres = barres;
    ctx.timerBars = setTimeout(() => { if (PANS.every(x => $r(x).hidden)) barres(false); }, 3500); // pas de masquage automatique si un panneau est ouvert

    /* luminosité et filtre chaud : voiles par-dessus la page */
    const lumiere = () => { const q = prefs(); $r('#rd-dim').style.opacity = String(Math.min(0.75, (100 - q.lum) / 100)); $r('#rd-warm').style.opacity = String(Math.min(0.6, q.chaud / 100)); };
    ctx.lumiere = lumiere; lumiere();

    /* verrouillage de l'orientation (demande le plein écran sur la plupart des appareils) */
    ctx.orient = '';
    const orienter = async v => {
      try {
        if (v === 'libre') { screen.orientation.unlock(); ctx.orient = ''; toast('Orientation libre'); return; }
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
        await screen.orientation.lock(v === 'portrait' ? 'portrait' : 'landscape'); ctx.orient = v; toast(v === 'portrait' ? 'Orientation verrouillée : portrait' : 'Orientation verrouillée : paysage');
      } catch (e) { toast('Verrouillage impossible sur cet appareil (iOS ne le permet pas)'); }
    };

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

    /* temps de lecture : on compte les secondes d'activité (écran visible, geste ou page tournée depuis moins de 2 min) */
    ctx.act = () => { ctx.derAct = Date.now(); };
    root.addEventListener('pointerdown', ctx.act, true); document.addEventListener('keydown', ctx.act);
    ctx.timerAct = setInterval(() => { if (document.visibilityState === 'visible' && ctx.moteur && Date.now() - ctx.derAct < 120000) ctx.secs += 5; }, 5000);

    /* tap / balayage : une zone transparente au-dessus de l'EPUB (le texte est dans une iframe), directement sur la scène pour CBZ et PDF */
    const zones = $r('#rd-zones'), cible = fmt === 'epub' ? zones : $r('#rd-stage');
    if (fmt !== 'epub') zones.hidden = true;
    let pd = null;
    cible.addEventListener('pointerdown', e => { pd = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    if (fmt === 'epub') { /* appui long sur un mot = sa définition */
      let lp = null, lpPos = null; ctx.lpFait = false;
      cible.addEventListener('contextmenu', e => e.preventDefault());
      cible.addEventListener('pointerdown', e => { clearTimeout(lp); ctx.lpFait = false; lpPos = { x: e.clientX, y: e.clientY }; lp = setTimeout(() => { ctx.lpFait = true; ctx.defMot(lpPos.x, lpPos.y); }, 480); });
      cible.addEventListener('pointermove', e => { if (lpPos && Math.hypot(e.clientX - lpPos.x, e.clientY - lpPos.y) > 10) clearTimeout(lp); });
      ['pointerup', 'pointercancel'].forEach(t => cible.addEventListener(t, () => clearTimeout(lp)));
    }
    cible.addEventListener('pointerup', e => {
      if (!pd) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y, dt = Date.now() - pd.t; pd = null;
      if (ctx.lpFait) { ctx.lpFait = false; return; }
      if (!$r('#rd-def').hidden) { ctx.fermeDef(); return; }
      if (ctx.moteur && ctx.moteur.gestePris && ctx.moteur.gestePris()) return; // pincement ou page zoomée : le zoom s'en occupe
      const rtl = !!(ctx.moteur && ctx.moteur.rtl);
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { if ((dx < 0) !== rtl) suiv(); else prec(); return; }
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12 || dt > 700) return;
      const x = e.clientX / root.clientWidth;
      if (!root.classList.contains('rd-nobars')) { barres(false); return; }
      if (x < 0.3) (rtl ? suiv : prec)(); else if (x > 0.7) (rtl ? prec : suiv)(); else barres(true);
    });
    cible.addEventListener('pointercancel', () => { pd = null; });
    const prec = () => { ctx.fermeDef && ctx.fermeDef(); ctx.moteur && ctx.moteur.prec(); }, suiv = () => { ctx.fermeDef && ctx.fermeDef(); ctx.moteur && ctx.moteur.suiv(); };
    ctx.touche = e => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') { if (e.key === 'Escape') e.target.blur(); return; }
      const rtl = !!(ctx.moteur && ctx.moteur.rtl);
      if (e.key === 'ArrowRight') (rtl ? prec : suiv)(); else if (e.key === 'ArrowLeft') (rtl ? suiv : prec)();
      else if (e.key === 'PageDown' || e.key === ' ') suiv(); else if (e.key === 'PageUp') prec(); else if (e.key === 'Escape') { if (!$r('#rd-def').hidden) ctx.fermeDef(); else fermer(); }
    };
    document.addEventListener('keydown', ctx.touche);

    /* tome suivant de la série : proposé quand on tourne la page à la fin du livre */
    ctx.fin = () => {
      const nx = tomeSuivant(b);
      if (!nx) { toast('Dernière page'); flush(); return; }
      if (!$r('#rd-fin').hidden) return;
      flush(); const f = $r('#rd-fin');
      f.innerHTML = `<div><b>Fin de ${E(b.title)}</b><p>Tome suivant : <b>${E(nx.title)}</b></p><button class="primary" id="rd-nx">Lire le tome ${E(nx.tome)}</button><button class="ghost" id="rd-fin-x">Rester ici</button></div>`;
      f.hidden = false;
      $r('#rd-nx').onclick = () => { ctx.suite = { b: nx, fmt }; fermer(); };
      $r('#rd-fin-x').onclick = () => { f.hidden = true; };
    };

    /* progression : enregistrée dans la fiche (debounce) + temps restant estimé */
    const reste = pct => {
      const r = b.extra.rt || { s: 0, p: 0 }, s = r.s + ctx.secs, p = r.p + ctx.gain;
      return s >= 300 && p >= 0.02 && pct < 0.995 ? Math.round((1 - pct) * s / p) : null;
    };
    const maj = (pos, pct, label, page, total) => {
      ctx.pos = pos; ctx.pct = pct; ctx.derAct = Date.now();
      if (ctx.lastPct != null) { const d = pct - ctx.lastPct; if (d > 0 && d < 0.06) ctx.gain += d; }
      ctx.lastPct = pct;
      const rs = reste(pct); ctx.info = label;
      $r('#rd-info').textContent = label + (rs ? ' · reste ~' + fmtDuree(rs) : '');
      const sl = $r('#rd-slide'); if (!sl.matches(':active')) sl.value = String(Math.round(pct * 1000));
      clearTimeout(ctx.timerSave); ctx.timerSave = setTimeout(flush, 1500);
      ctx.page = page; ctx.total = total;
    };
    const flush = () => {
      clearTimeout(ctx.timerSave); if (!ctx.pos) return;
      const x = b.extra, avant = x.rd && x.rd.f === fmt ? x.rd : {}; let sauve = false;
      x.rd = Object.assign({}, ctx.pos, { f: fmt, p: Math.round(ctx.pct * 1000) / 1000, d: jour() });
      if (ctx.page) { b.page = ctx.page; if (!b.pages && ctx.total) b.pages = ctx.total; }
      else if (b.pages > 0) { // EPUB : pas de numéro de page, on le déduit du pourcentage lu
        const pg = Math.round(ctx.pct * b.pages); if (pg !== b.page) { b.page = pg; sauve = true; }
        ctx.frac = (ctx.frac || 0) + ctx.gain * b.pages; const n = Math.floor(ctx.frac); if (n > 0) { ctx.pagesLues += n; ctx.frac -= n; }
      }
      if (b.status === 'toread' || b.status === 'wish') { b.status = 'reading'; b.startDate = b.startDate || jour(); }
      if (ctx.pagesLues > 0) { state.sessions.push({ id: uid(), bookId: b.id, date: jour(), pages: ctx.pagesLues }); ctx.pagesLues = 0; }
      if (ctx.secs > 0 || ctx.gain > 0) {
        const r = x.rt || { s: 0, p: 0 }, d = x.rtd = x.rtd || {}, j = jour();
        x.rt = { s: Math.round(r.s + ctx.secs), p: Math.round((r.p + ctx.gain) * 10000) / 10000 };
        if (ctx.secs > 0) d[j] = Math.round((d[j] || 0) + ctx.secs);
        ctx.secs = 0; ctx.gain = 0; sauve = true;
      }
      if (!ctx.fini && ctx.pct >= 0.98 && b.status === 'reading') { ctx.fini = true; b.status = 'read'; b.endDate = b.endDate || jour(); toast('Livre terminé 🎉 marqué comme lu'); }
      if (sauve || JSON.stringify(avant) !== JSON.stringify(x.rd) || ctx.page) save();
    };
    ctx.flush = flush; ctx.maj = maj;

    /* signets et surlignages (dans la fiche du livre : b.extra.notes) */
    const notes = () => (b.extra.notes = Array.isArray(b.extra.notes) ? b.extra.notes : []);
    const notesDuFormat = () => notes().filter(n => n.f === fmt).reverse();
    const ajoutSignet = () => {
      if (!ctx.pos) return;
      const chap = ctx.moteur && ctx.moteur.chapitre && ctx.moteur.chapitre();
      notes().push({ id: uid(), t: 's', f: fmt, pos: ctx.pos, l: (chap ? chap + ' · ' : '') + ctx.info, p: Math.round(ctx.pct * 1000) / 1000, d: jour() });
      save(); toast('Signet ajouté'); panneauNotes();
    };
    function panneauNotes() {
      const p = $r('#rd-notes'), L = notesDuFormat();
      p.innerHTML = `<div class="rd-g"><button data-n="add">🔖 Signet ici</button>${fmt === 'epub' ? `<button data-n="sel" class="${ctx.selMode ? 'on' : ''}">✍ Surligner du texte</button>` : ''}</div>`
        + (L.length ? L.map(n => `<div class="rd-nr" data-id="${n.id}"><a data-go="${n.id}"><span>${n.t === 'h' ? '✍' : '🔖'} ${E(n.t === 'h' ? '« ' + n.txt.slice(0, 140) + (n.txt.length > 140 ? '…' : '') + ' »' : n.l)}</span>${n.n ? `<small>${E(n.n)}</small>` : ''}<small>${E(n.d || '')}</small></a>${n.t === 'h' ? `<button data-ed="${n.id}" title="Modifier la note">✎</button>` : ''}<button data-del="${n.id}" title="Supprimer">✕</button></div>`).join('')
          : '<p class="mut" style="padding:6px 4px">Aucun signet pour ce format.</p>');
      p.querySelectorAll('[data-n]').forEach(bt => bt.onclick = () => { if (bt.dataset.n === 'add') ajoutSignet(); else { ferme(); modeSel(!ctx.selMode); } });
      p.querySelectorAll('[data-go]').forEach(a => a.onclick = () => { const n = notes().find(z => z.id === a.dataset.go); if (n && ctx.moteur && ctx.moteur.aller) { ferme(); ctx.moteur.aller(n.pos); } });
      p.querySelectorAll('[data-del]').forEach(bt => bt.onclick = () => { const i = notes().findIndex(z => z.id === bt.dataset.del); if (i < 0) return; const n = notes()[i]; if (n.t === 'h' && ctx.moteur && ctx.moteur.unhl) ctx.moteur.unhl(n); notes().splice(i, 1); save(); panneauNotes(); });
      p.querySelectorAll('[data-ed]').forEach(bt => bt.onclick = () => { const n = notes().find(z => z.id === bt.dataset.ed); if (!n) return; const v = prompt('Note sur ce passage :', n.n || ''); if (v === null) return; if (v.trim()) n.n = v.trim(); else delete n.n; save(); panneauNotes(); });
    }
    $r('#rd-nt').onclick = () => { if ($r('#rd-notes').hidden) panneauNotes(); montre('#rd-notes'); };

    /* surlignage : un mode « sélection » qui libère l'iframe du texte (la zone de tap la recouvre sinon) */
    const barSel = () => {
      const s = $r('#rd-sel'); if (!ctx.selMode) { s.hidden = true; return; }
      s.hidden = false;
      s.innerHTML = ctx.sel
        ? `<div class="q">« ${E(ctx.sel.txt.slice(0, 120))}${ctx.sel.txt.length > 120 ? '…' : ''} »</div><div><button data-s="hl" class="primary">Surligner</button><button data-s="note">+ Note</button><button data-s="x">✕</button></div>`
        : `<div class="q">Sélectionne du texte à surligner</div><div><button data-s="fin">Terminer</button></div>`;
      s.querySelectorAll('button').forEach(bt => bt.onclick = () => {
        const k = bt.dataset.s;
        if (k === 'fin') modeSel(false);
        else if (k === 'x') { effaceSel(); ctx.sel = null; barSel(); }
        else { let note = ''; if (k === 'note') { const v = prompt('Note sur ce passage :', ''); if (v === null) return; note = v.trim(); } surligne(note); }
      });
    };
    const effaceSel = () => { try { ctx.sel && ctx.sel.contents.window.getSelection().removeAllRanges(); } catch (e) {} };
    const modeSel = on => { ctx.selMode = on; zones.style.pointerEvents = on ? 'none' : ''; ctx.sel = null; barSel(); if (on) toast('Sélectionne du texte, puis appuie sur Surligner'); };
    const surligne = note => {
      const s = ctx.sel; if (!s) return;
      const n = { id: uid(), t: 'h', f: fmt, pos: { cfi: s.cfi }, cfi: s.cfi, txt: s.txt.slice(0, 600), p: Math.round(ctx.pct * 1000) / 1000, d: jour() };
      if (note) n.n = note;
      notes().push(n); ctx.moteur && ctx.moteur.hl && ctx.moteur.hl(n); effaceSel(); ctx.sel = null; barSel(); save(); toast('Passage surligné');
    };
    ctx.surSelection = (cfi, contents) => {
      if (!ctx.selMode) return; ctx.derAct = Date.now();
      let txt = ''; try { txt = String(contents.window.getSelection()).trim(); } catch (e) {}
      if (!txt) return; ctx.sel = { cfi, txt, contents }; barSel();
    };

    /* définition d'un mot : Wiktionnaire (puis dictionnaire de secours) */
    ctx.fermeDef = () => { $r('#rd-def').hidden = true; if (ctx.defSel) { ctx.defSel(); ctx.defSel = null; } };
    ctx.defMot = async (x, y) => {
      const t = ctx.moteur && ctx.moteur.motA && ctx.moteur.motA(x, y); if (!t) return;
      if (ctx.defSel) ctx.defSel(); ctx.defSel = t.effacer; try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
      const box = $r('#rd-def'), tete = (src) => `<div class="dh"><b>${E(t.mot)}</b><span class="mut">${E(src || '')}</span><button data-d="x" title="Fermer">✕</button></div>`;
      const lien = `<a href="https://fr.wiktionary.org/wiki/${encodeURIComponent(t.mot.toLowerCase())}" target="_blank" rel="noopener">Voir dans le Wiktionnaire ↗</a>`;
      const lier = () => { const bt = box.querySelector('[data-d="x"]'); if (bt) bt.onclick = ctx.fermeDef; };
      box.hidden = false; box.innerHTML = tete('') + '<p class="mut">Recherche…</p>'; lier();
      const def = await chercherDefinition(t.mot);
      if (ctx.ferme || box.hidden) return;
      box.innerHTML = tete(def ? def.source : '') + (def
        ? `<div class="db">${def.parts.map(p => `<div>${p.nature ? `<i>${E(p.nature)}</i>` : ''}<ol>${p.defs.map(d => `<li>${E(d)}</li>`).join('')}</ol></div>`).join('')}</div>`
        : '<p class="mut">Pas de définition trouvée (hors connexion, ou forme rare).</p>') + lien;
      lier();
    };

    /* réglages d'affichage */
    ctx.panneau = () => { if ($r('#rd-panel').hidden) panneau(); montre('#rd-panel'); };
    $r('#rd-set').onclick = ctx.panneau;
    $r('#rd-toc').onclick = () => montre('#rd-tocp');
    function panneau() {
      const p = $r('#rd-panel'), P2 = prefs(), pageBased = fmt !== 'epub';
      const opt = (cle, lst) => lst.map(([v, l]) => `<button data-k="${cle}" data-v="${v}" class="${String(P2[cle]) === String(v) ? 'on' : ''}">${l}</button>`).join('');
      const pas = (titre, a, val) => `<div class="rd-g"><span>${titre}</span><button data-a="${a}-">−</button><b>${val}</b><button data-a="${a}+">+</button></div>`;
      const couvSeule = b.extra.couv !== false, orientOk = !!(window.screen && screen.orientation && screen.orientation.lock);
      p.innerHTML = `<div class="rd-g"><span>Thème</span>${opt('theme', [['light', 'Clair'], ['sepia', 'Sépia'], ['dark', 'Sombre']])}</div>`
        + (fmt === 'epub' ? `<div class="rd-g"><span>Texte</span><button data-a="t-">A−</button><b>${P2.taille} %</b><button data-a="t+">A+</button>${opt('police', [['serif', 'Serif'], ['sans', 'Sans']])}</div>`
          + pas('Interligne', 'i', (P2.inter / 100).toFixed(2).replace('.', ',')) + pas('Marges', 'm', P2.marge < 0 ? 'Auto' : P2.marge + ' px') : '')
        + `<div class="rd-g"><span>Sens de lecture</span>${[[null, 'Auto'], [false, 'Gauche → droite'], [true, 'Droite → gauche (manga)']].map(([v, l]) => `<button data-a="sens" data-v="${v}" class="${(b.extra.rtl == null ? null : !!b.extra.rtl) === v ? 'on' : ''}">${l}</button>`).join('')}</div>`
        + (pageBased ? `<div class="rd-g"><span>Pages</span>${opt('mode', [['auto', 'Auto'], ['1', '1 page'], ['2', '2 pages']])}</div>
           <div class="rd-g"><span>Couverture en double page</span><button data-a="couv" data-v="seule" class="${couvSeule ? 'on' : ''}">Seule</button><button data-a="couv" data-v="liee" class="${!couvSeule ? 'on' : ''}">Avec la page 2</button></div>
           <div class="rd-g"><span>Ajuster</span>${opt('ajuste', [['page', 'Page entière'], ['width', 'Largeur']])}</div>` : '')
        + pas('Luminosité', 'b', P2.lum + ' %') + pas('Filtre chaud', 'w', P2.chaud + ' %')
        + (orientOk ? `<div class="rd-g"><span>Orientation</span>${[['libre', 'Libre'], ['portrait', 'Portrait'], ['paysage', 'Paysage']].map(([v, l]) => `<button data-a="orient" data-v="${v}" class="${(ctx.orient || 'libre') === v ? 'on' : ''}">${l}</button>`).join('')}</div>` : '');
      p.querySelectorAll('button').forEach(bt => bt.onclick = () => {
        const q = prefs(), a = bt.dataset.a, reg = () => ctx.moteur && ctx.moteur.reglages && ctx.moteur.reglages();
        const pasq = (cle, d, mn, mx) => { q[cle] = Math.max(mn, Math.min(mx, q[cle] + d)); setPrefs(q); }, sg = a && a.endsWith('+') ? 1 : -1;
        if (bt.dataset.k) { q[bt.dataset.k] = bt.dataset.v; setPrefs(q); if (bt.dataset.k === 'theme') { root.className = root.className.replace(/rd-(light|sepia|dark)/, 'rd-' + q.theme); ctx.moteur && ctx.moteur.theme && ctx.moteur.theme(); } else reg(); }
        else if (a === 't-' || a === 't+') { pasq('taille', 10 * sg, 70, 220); reg(); }
        else if (a === 'i-' || a === 'i+') { pasq('inter', 10 * sg, 110, 240); reg(); }
        else if (a === 'm-' || a === 'm+') { const L = [-1, 8, 16, 24, 32, 48, 64], k = Math.max(0, L.indexOf(q.marge)); q.marge = L[Math.max(0, Math.min(L.length - 1, k + sg))]; setPrefs(q); reg(); }
        else if (a === 'b-' || a === 'b+') { pasq('lum', 10 * sg, 30, 100); lumiere(); }
        else if (a === 'w-' || a === 'w+') { pasq('chaud', 10 * sg, 0, 60); lumiere(); }
        else if (a === 'couv') { if (bt.dataset.v === 'liee') b.extra.couv = false; else delete b.extra.couv; save(); reg(); }
        else if (a === 'orient') { orienter(bt.dataset.v).then(panneau); return; }
        else if (a === 'sens') {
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
      if (aller && m.aller) m.aller(aller);
    } catch (e) {
      if (ctx.ferme) return;
      const l = $r('#rd-load'); if (l) l.innerHTML = `<div><b>Lecture impossible</b><p>${E(e.message || e)}</p><button class="primary" id="rd-err">Fermer</button></div>`;
      const eb = $r('#rd-err'); if (eb) eb.onclick = fermer; console.error(e);
    }
  }

  function arreter() {
    const c = cur; if (!c || c.ferme) return; c.ferme = true; cur = null;
    try { c.flush && c.flush(); } catch (e) {}
    clearTimeout(c.timerBars); clearTimeout(c.timerSave); clearInterval(c.timerAct);
    document.removeEventListener('keydown', c.act); document.removeEventListener('keydown', c.touche); document.removeEventListener('visibilitychange', c.surVis); window.removeEventListener('popstate', c.surPop);
    try { c.moteur && c.moteur.detruire && c.moteur.detruire(); } catch (e) {}
    try { c.wake && c.wake.release(); } catch (e) {}
    try { if (c.orient) screen.orientation.unlock(); } catch (e) {}
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    c.root.remove();
    if (c.suite) { const sv = c.suite; setTimeout(() => lire(sv.b, sv.fmt), 0); return; } // tome suivant : on enchaîne sans repasser par la fiche
    if (!document.getElementById('fiche')) document.body.classList.remove('fiche-on');
    const f = document.getElementById('fiche'); if (f && typeof openFiche === 'function') openFiche(c.b.id);
    else if (typeof render === 'function') render();
  }

  /* ---------- EPUB (epub.js) ---------- */
  async function moteurEpub(ctx, buf, rd, stage) {
    await script('lib/jszip.min.js'); await script('lib/epub.min.js');
    const book = ePub(buf), root = ctx.root, $r = s => root.querySelector(s), b = ctx.b;
    const gap0 = prefs().marge < 0 ? undefined : prefs().marge * 2;
    const rend = book.renderTo(stage, Object.assign({ width: '100%', height: '100%', flow: 'paginated', spread: 'auto', minSpreadWidth: 900 }, gap0 != null ? { gap: gap0 } : {}));
    const THEMES = {
      light: { body: { background: '#ffffff !important', color: '#1d2433 !important' }, 'a, a:link': { color: '#1f5fa8 !important' } },
      sepia: { body: { background: '#f4ecd8 !important', color: '#5b4636 !important' }, 'a, a:link': { color: '#8a4b1f !important' } },
      dark: { body: { background: '#14161a !important', color: '#d6d6d6 !important' }, 'a, a:link': { color: '#8ab4f8 !important' } }
    };
    Object.keys(THEMES).forEach(k => rend.themes.register(k, Object.assign({ 'img': { 'max-width': '100% !important' } }, THEMES[k])));
    /* interligne : feuille de style ajoutée à chaque chapitre affiché ; marges : écart entre colonnes d'epub.js */
    const injecte = c => { try { const d = c.document, P = prefs(); let st = d.getElementById('ml-dyn'); if (!st) { st = d.createElement('style'); st.id = 'ml-dyn'; d.head.appendChild(st); } st.textContent = `body,p,li,blockquote,div{line-height:${P.inter / 100} !important}`; } catch (e) {} };
    rend.hooks.content.register(injecte);
    const m = { rtlAuto: false, rtl: b.extra.rtl != null ? !!b.extra.rtl : false };
    const appliquer = () => {
      try { rend.direction && rend.direction(m.rtl ? 'rtl' : 'ltr'); } catch (e) {}
      const P = prefs(); rend.themes.select(P.theme); rend.themes.fontSize(P.taille + '%');
      rend.themes.font(P.police === 'sans' ? 'system-ui, Helvetica, Arial, sans-serif' : 'Georgia, "Times New Roman", serif');
      try {
        rend.getContents().forEach(injecte);
        const g = P.marge < 0 ? undefined : P.marge * 2;
        if (g !== m.gap) { m.gap = g; rend.settings.gap = g; if (rend.manager) rend.manager.settings.gap = g; if (derniere && !m.init) { clearTimeout(m.tr); m.tr = setTimeout(() => { try { rend.resize(); } catch (e) {} }, 120); } }
      } catch (e) {}
    };
    let derniere = null; m.gap = gap0;
    m.theme = appliquer; m.reglages = appliquer; appliquer();
    let pret = false;
    const cle = 'ml_loc_' + b.calibreId;
    const label = (loc, pct) => (pct != null && pret ? Math.round(pct * 100) + ' %' : '') + (loc && loc.start && loc.start.displayed ? (pret ? ' · ' : '') + 'page ' + loc.start.displayed.page + '/' + loc.start.displayed.total + ' du chapitre' : '');
    rend.on('relocated', loc => {
      derniere = loc; const cfi = loc.start.cfi;
      const pct = pret ? book.locations.percentageFromCfi(cfi) : (rd.p || 0);
      ctx.maj({ cfi }, loc.atEnd ? 1 : pct, label(loc, pct));
    });
    await book.ready;
    const nav = await book.loaded.navigation.catch(() => null);
    /* sommaire + recherche dans le livre */
    const plat = []; const aplatir = (l) => (l || []).forEach(it => { plat.push({ h: String(it.href || '').split('#')[0], l: (it.label || '').trim() }); aplatir(it.subitems); }); aplatir(nav && nav.toc);
    m.chapitre = () => { const h = derniere && derniere.start && derniere.start.href; if (!h) return ''; const t = plat.find(x => x.h && (h.endsWith(x.h) || x.h.endsWith(h))); return t ? t.l : ''; };
    const t = $r('#rd-tocp'); const li = (it, n) => `<a data-h="${E(it.href)}" style="padding-left:${12 + n * 16}px">${E((it.label || '').trim())}</a>` + (it.subitems || []).map(s => li(s, n + 1)).join('');
    t.innerHTML = `<div class="rd-sr"><input id="rd-q" type="search" placeholder="Rechercher dans le livre" autocomplete="off" autocapitalize="off" spellcheck="false"><div id="rd-qr" class="mut"></div></div><div id="rd-toclist">${nav && nav.toc && nav.toc.length ? nav.toc.map(it => li(it, 0)).join('') : ''}</div>`;
    const lierToc = () => t.querySelectorAll('#rd-toclist a').forEach(a => a.onclick = () => { t.hidden = true; rend.display(a.dataset.h); });
    lierToc(); $r('#rd-toc').hidden = false;
    let jetonQ = 0;
    const chercher = async q => {
      const jeton = ++jetonQ, res = $r('#rd-qr'), tl = $r('#rd-toclist'); q = q.trim();
      if (q.length < 2) { res.textContent = ''; tl.hidden = false; return; }
      tl.hidden = true; const out = [], items = book.spine.spineItems || [];
      for (let k = 0; k < items.length && out.length < 80; k++) {
        if (jeton !== jetonQ || ctx.ferme) return;
        res.textContent = `Recherche… ${k + 1}/${items.length} · ${out.length} résultat(s)`;
        const it = items[k];
        try { await it.load(book.load.bind(book)); const r = it.search ? it.search(q) : it.find(q); (r || []).forEach(x => { if (out.length < 80) out.push(x); }); } catch (e) {} finally { try { it.unload(); } catch (e) {} }
      }
      if (jeton !== jetonQ) return;
      res.innerHTML = out.length ? `${out.length}${out.length >= 80 ? '+' : ''} résultat(s)` + out.map((x, i) => `<a data-i="${i}">${E(String(x.excerpt || '').replace(/\s+/g, ' ').trim())}</a>`).join('') : 'Aucun résultat.';
      res.querySelectorAll('a').forEach(a => a.onclick = () => { t.hidden = true; rend.display(out[+a.dataset.i].cfi); });
    };
    $r('#rd-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); chercher(e.target.value); e.target.blur(); } });
    $r('#rd-q').addEventListener('input', e => { if (!e.target.value.trim()) chercher(''); });
    m.init = true; await rend.display(rd.cfi || undefined); m.init = false;
    /* surlignages enregistrés + sélection de texte pour en ajouter */
    const STYLE = { fill: '#ffd54a', 'fill-opacity': '0.4', 'mix-blend-mode': 'multiply' };
    m.hl = n => { try { rend.annotations.highlight(n.cfi, { id: n.id }, () => {}, 'ml-hl', STYLE); } catch (e) {} };
    m.unhl = n => { try { rend.annotations.remove(n.cfi, 'highlight'); } catch (e) {} };
    (b.extra.notes || []).filter(n => n.t === 'h' && n.f === 'epub' && n.cfi).forEach(m.hl);
    rend.on('selected', (cfi, contents) => ctx.surSelection && ctx.surSelection(cfi, contents));
    m.aller = pos => { if (pos && pos.cfi) rend.display(pos.cfi); };
    m.motA = (x, y) => {
      for (const c of rend.getContents()) {
        const fr = c.document.defaultView && c.document.defaultView.frameElement; if (!fr) continue;
        const r = fr.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        const d = c.document, lx = x - r.left, ly = y - r.top; let node = null, off = 0;
        if (d.caretRangeFromPoint) { const g = d.caretRangeFromPoint(lx, ly); if (g) { node = g.startContainer; off = g.startOffset; } }
        else if (d.caretPositionFromPoint) { const g = d.caretPositionFromPoint(lx, ly); if (g) { node = g.offsetNode; off = g.offset; } }
        if (!node || node.nodeType !== 3) return null;
        const t = node.textContent, lettre = /[\p{L}\p{M}-]/u; let a = Math.min(off, t.length), z = a;
        while (a > 0 && lettre.test(t[a - 1])) a--; while (z < t.length && lettre.test(t[z])) z++;
        while (a < z && t[a] === '-') a++; while (z > a && t[z - 1] === '-') z--;
        const mot = t.slice(a, z); if (mot.length < 2) return null;
        try { const g = d.createRange(); g.setStart(node, a); g.setEnd(node, z); const sel = d.defaultView.getSelection(); sel.removeAllRanges(); sel.addRange(g); } catch (e) {}
        return { mot, effacer: () => { try { d.defaultView.getSelection().removeAllRanges(); } catch (e) {} } };
      }
      return null;
    };
    /* pourcentage : positions calculées en arrière-plan, gardées sur l'appareil */
    (async () => {
      try { const sv = lsGet(cle); if (sv) book.locations.load(sv); else await book.locations.generate(1600); if (!sv) lsSet(cle, book.locations.save()); } catch (e) { return; }
      if (ctx.ferme) return; pret = true;
      const sl = $r('#rd-slide'); sl.disabled = false;
      if (derniere) { const pct = book.locations.percentageFromCfi(derniere.start.cfi); ctx.maj({ cfi: derniere.start.cfi }, derniere.atEnd ? 1 : pct, label(derniere, pct)); }
    })();
    $r('#rd-slide').onchange = e => { if (!pret) return; const c = book.locations.cfiFromPercentage(e.target.value / 1000); rend.display(c); };
    m.prec = () => rend.prev(); m.suiv = () => { if (derniere && derniere.atEnd) ctx.fin(); else rend.next(); };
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
    const couvSeule = () => b.extra.couv !== false, debut = () => couvSeule() ? 1 : 0;
    const double = () => { const P = prefs(); return P.mode === '2' || (P.mode === 'auto' && stage.clientWidth > stage.clientHeight * 1.15); };
    async function afficher(sens) {
      const mon = ++rendu, P = prefs(), deux = double(), W = stage.clientWidth, H = stage.clientHeight;
      stage.classList.toggle('rd-width', P.ajuste === 'width'); stage.scrollTop = 0;
      let groupe = [i];
      const a = await src.page(i, { w: deux ? W / 2 : W, h: H, fit: P.ajuste });
      if (mon !== rendu) return;
      let pages = [a];
      if (deux && (i > 0 || !couvSeule()) && i + 1 < n && !a.large) {
        const c = await src.page(i + 1, { w: W / 2, h: H, fit: P.ajuste });
        if (mon !== rendu) return;
        if (!c.large) { groupe = [i, i + 1]; pages = [a, c]; }
      }
      const ordre = m.rtl ? pages.slice().reverse() : pages;
      Z.s = 1; Z.x = Z.y = 0; stage.innerHTML = ''; const wrap = document.createElement('div'); wrap.className = 'rd-spread' + (pages.length === 2 ? ' two' : '');
      ordre.forEach(x => wrap.appendChild(x.el)); stage.appendChild(wrap);
      m.groupe = groupe;
      const dern = groupe[groupe.length - 1];
      ctx.maj({ i }, n > 1 ? dern / (n - 1) : 1, (groupe.length === 2 ? `pages ${i + 1}-${dern + 1}` : `page ${i + 1}`) + ` / ${n}`, dern + 1, n);
      if (src.precharger) { src.precharger(dern + 1, dern + 3); if (i > 0) src.precharger(i - 1, i - 1); }   // 3 pages devant, 1 derrière : tourner la page est instantané
    }
    m.suiv = () => { const g = m.groupe || [i], f = g[g.length - 1] + 1; if (f >= n) { ctx.fin(); return; } hist.push(i); ctx.pagesLues += g.length; i = f; afficher(1); };
    m.prec = () => { if (i <= 0) return; if (hist.length) i = hist.pop(); else { let t = i - (double() ? 2 : 1); if (double() && t < debut()) t = i > debut() ? debut() : 0; i = Math.max(0, t); } afficher(-1); };
    m.reglages = () => afficher(0); m.theme = () => {};
    m.aller = pos => { if (!pos || pos.i == null) return; hist.length = 0; i = Math.min(Math.max(0, pos.i), n - 1); afficher(0); };
    /* zoom : pincement à deux doigts, déplacement à un doigt, double tap au centre ; Ctrl + molette sur ordinateur */
    const Z = { s: 1, x: 0, y: 0 }, pts = new Map(); let d0 = 0, s0 = 1, m0 = null, pince = false, tap0 = 0;
    const roule = () => !stage.classList.contains('rd-width');
    const pose = () => {
      const w = stage.firstElementChild; if (!w) return;
      const mx = stage.clientWidth * (Z.s - 1) / 2, my = stage.clientHeight * (Z.s - 1) / 2;
      Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
      w.style.transform = Z.s > 1.01 ? `translate(${Z.x}px,${Z.y}px) scale(${Z.s})` : '';
    };
    const dist = () => { const [a, c] = [...pts.values()]; return Math.hypot(a.x - c.x, a.y - c.y) || 1; };
    const milieu = () => { const [a, c] = [...pts.values()]; return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }; };
    m.gestePris = () => pince || Z.s > 1.01;
    stage.addEventListener('pointerdown', e => {
      if (!roule()) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { pince = true; d0 = dist(); s0 = Z.s; m0 = milieu(); }
    });
    stage.addEventListener('pointermove', e => {
      if (!roule() || !pts.has(e.pointerId)) return;
      const av = pts.get(e.pointerId), dx = e.clientX - av.x, dy = e.clientY - av.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { const k = milieu(); Z.s = Math.max(1, Math.min(5, s0 * dist() / d0)); Z.x += k.x - m0.x; Z.y += k.y - m0.y; m0 = k; pose(); }
      else if (Z.s > 1.01) { Z.x += dx; Z.y += dy; pose(); }
    });
    const leve = e => { pts.delete(e.pointerId); if (!pts.size) { setTimeout(() => { pince = false; }, 0); if (Z.s <= 1.01) { Z.s = 1; Z.x = Z.y = 0; pose(); } } };
    stage.addEventListener('pointerup', e => {
      if (roule() && pts.size === 1 && !pince) {
        const x = e.clientX / root.clientWidth, t = Date.now();
        if (t - tap0 < 320 && x > 0.3 && x < 0.7) { if (Z.s > 1.01) { Z.s = 1; Z.x = Z.y = 0; } else { Z.s = 2.5; Z.x = (stage.clientWidth / 2 - e.clientX) * 1.5; Z.y = (stage.clientHeight / 2 - e.clientY) * 1.5; } pose(); tap0 = 0; }
        else tap0 = t;
      }
      leve(e);
    });
    stage.addEventListener('pointercancel', leve);
    stage.addEventListener('wheel', e => { if (!e.ctrlKey || !roule()) return; e.preventDefault(); Z.s = Math.max(1, Math.min(5, Z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (Z.s <= 1.01) { Z.s = 1; Z.x = Z.y = 0; } pose(); }, { passive: false });
    $r('#rd-slide').disabled = false;
    $r('#rd-slide').onchange = e => { hist.length = 0; i = Math.round(e.target.value / 1000 * (n - 1)); if (double() && i > 0 && i % 2 === (couvSeule() ? 0 : 1)) i -= 1; afficher(0); };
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
      if (cache.size > 10) { const vieux = [...cache.keys()].find(x => Math.abs(x - k) > 4); if (vieux != null) { cache.get(vieux).then(o => URL.revokeObjectURL(o.url)).catch(() => {}); cache.delete(vieux); } }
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
    /* temps de lecture, temps restant estimé, signets et surlignages */
    const x = b.extra || {}, tot = Object.values(x.rtd || {}).reduce((a, v) => a + v, 0), r = x.rt;
    const rs = r && r.s >= 300 && r.p >= 0.02 && pct < 98 ? Math.round((1 - pct / 100) * r.s / r.p) : null;
    const meta = [tot >= 60 ? 'Lu pendant ' + fmtDuree(tot) : '', rs ? 'reste ~' + fmtDuree(rs) : ''].filter(Boolean).join(' · ');
    if (meta) box.insertAdjacentHTML('afterend', `<div class="rd-meta mut">⏱ ${E(meta)}</div>`);
    const L = (x.notes || []).slice().reverse();
    if (L.length) {
      const nb = document.createElement('details'); nb.className = 'rd-notesf';
      const dessine = () => {
        const L2 = (b.extra.notes || []).slice().reverse();
        nb.innerHTML = `<summary><b>🔖 Signets et notes (${L2.length})</b></summary>` + L2.map(n => `<div class="nf"><div>${n.t === 'h' ? '✍ « ' + E(n.txt.slice(0, 220)) + ' »' : '🔖 ' + E(n.l || 'Signet')}${n.n ? '<br><i>' + E(n.n) + '</i>' : ''}<small>${E(n.f.toUpperCase())} · ${E(n.d || '')}</small></div><button data-go="${n.id}">Ouvrir</button><button data-del="${n.id}" title="Supprimer">✕</button></div>`).join('');
        nb.querySelectorAll('[data-go]').forEach(bt => bt.onclick = () => { const n = b.extra.notes.find(z => z.id === bt.dataset.go); if (n) lire(b, n.f, n.pos); });
        nb.querySelectorAll('[data-del]').forEach(bt => bt.onclick = () => { b.extra.notes = b.extra.notes.filter(z => z.id !== bt.dataset.del); save(); dessine(); });
      };
      dessine(); (box.nextElementSibling && box.nextElementSibling.classList.contains('rd-meta') ? box.nextElementSibling : box).insertAdjacentElement('afterend', nb);
    }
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

  /* ---------- Bandeau d'alerte : serveur de lecture injoignable (Tailscale éteint ?) ---------- */
  let derniereVerif = 0;
  async function verifierServeur() {
    if (!srv() || !tok() || document.hidden || cur || Date.now() - derniereVerif < 30000) return;
    derniereVerif = Date.now();
    const bandeau = document.getElementById('rd-alerte');
    const montrer = txt => {
      let d = bandeau || document.createElement('div');
      d.id = 'rd-alerte'; d.setAttribute('role', 'alert');
      d.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:60;background:#b3261e;color:#fff;padding:10px 12px;border-radius:10px;font-size:.9rem;display:flex;gap:10px;align-items:center;box-shadow:0 2px 10px rgba(0,0,0,.35)';
      d.innerHTML = `<span style="flex:1">${E(txt)}</span><button style="background:none;border:0;color:#fff;font-size:1.2rem;min-width:36px;min-height:36px" aria-label="Fermer">✕</button>`;
      d.querySelector('button').onclick = () => d.remove();
      if (!d.parentNode) document.body.appendChild(d);
    };
    if (httpBloque(srv())) { montrer('Lecture impossible : l’adresse du serveur est en http://. Utilise l’adresse https (Réglages > Lecteur).'); return; }
    if (navigator.onLine === false) return;   // hors réseau : les livres gardés hors-ligne restent lisibles, rien à signaler
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 5000);
    try { await fetch(srv() + '/ping', { headers: { Authorization: 'Bearer ' + tok() }, signal: ctl.signal }); if (bandeau) bandeau.remove(); }
    catch (e) { montrer('Serveur de lecture injoignable : active TAILSCALE (application Tailscale > Connecter) pour lire tes livres.'); }
    finally { clearTimeout(tm); }
  }
  setTimeout(verifierServeur, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verifierServeur(); });

  window.lireLivre = lire; window.formatsLisibles = formatsLisibles;
})();
