/* Dans ma bulle — comptes et synchronisation Supabase (chargé avant app.js) */
'use strict';
const CFG = window.MESLIVRES_CONFIG || {};
const cloudOn = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
let sb = null, cloudUser = null, synced = { books: new Map(), series: new Map(), sessions: new Map() }, syncedGoal = '', badRows = 0;

const T = { books: 'ml_books', series: 'ml_series', sessions: 'ml_sessions', settings: 'ml_settings' }; // tables préfixées : cohabitent avec d'autres appli dans le même projet
const MAPS = {
  books: [['id', 'id', 't'], ['title', 'title', 't'], ['authors', 'authors', 't'], ['seriesId', 'series_id', 't'], ['tome', 'tome', 'i'], ['isbn', 'isbn', 't'], ['cover', 'cover', 't'], ['status', 'status', 't'], ['rating', 'rating', 'r'], ['pages', 'pages', 'i'], ['page', 'page', 'i'], ['startDate', 'start_date', 'd'], ['endDate', 'end_date', 'd'], ['publisher', 'publisher', 't'], ['pubdate', 'pubdate', 't'], ['tags', 'tags', 't'], ['review', 'review', 't'], ['summary', 'summary', 't'], ['kind', 'kind', 't'], ['calibreId', 'calibre_id', 'i'], ['fav', 'fav', 'i'], ['extra', 'extra', 'o'], ['loan', 'loan', 't'], ['addedAt', 'added_at', 'ts']],
  series: [['id', 'id', 't'], ['name', 'name', 't'], ['total', 'total', 'i'], ['found', 'found', 'j'], ['checkedAt', 'checked_at', 'ts'], ['cover', 'cover', 't'], ['pubStatus', 'pub_status', 't'], ['summary', 'summary', 't']],
  sessions: [['id', 'id', 't'], ['bookId', 'book_id', 't'], ['date', 'day', 'd'], ['pages', 'pages', 'i']]
};
/* Repère de la dernière synchro (empreinte de chaque fiche) : permet à un appareil qui a des modifications en attente de ne renvoyer QUE les fiches qu'il a vraiment modifiées, sans écraser le reste avec d'anciennes données */
function hs(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function mkBase() { const b = {}; for (const t of ['books', 'series', 'sessions']) { const o = {}; synced[t].forEach((str, id) => { o[id] = hs(str); }); b[t] = o; } return b; }
function toRow(x, tbl) {
  const r = {};
  for (const [k, c, t] of MAPS[tbl]) {
    if (c === 'summary' && tbl === 'series' && window.SUM_COL === false) continue; // colonne résumé de série pas encore créée
    if (c === 'pub_status' && window.PS_COL === false) continue; // colonne pas encore créée dans Supabase : on n'envoie rien
    let v = x[k];
    if (v === '' || v === undefined || v === null) v = t === 'o' ? {} : null;
    else if (t === 'i') { v = Math.round(+v); if (!isFinite(v)) v = null; }
    else if (t === 'r') { v = Math.round(+v * 2) / 2; if (!(v >= 0 && v <= 5)) v = null; }
    else if (t === 'd') { const d = new Date(v + 'T00:00:00Z'); v = /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(d) && d.toISOString().slice(0, 10) === v ? v : null; }
    else if (t === 'ts') { const d = new Date(v); v = isNaN(d) ? null : d.toISOString(); }
    else if (t === 'j') v = Array.isArray(v) ? v : [];
    else if (t === 'o') v = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
    else v = String(v);
    r[c] = v;
  }
  if (tbl === 'books') { r.title = r.title ?? ''; if (!['toread', 'reading', 'read', 'wish'].includes(r.status)) r.status = 'toread'; }
  if (tbl === 'series') { r.name = r.name || '?'; r.found = r.found || []; }
  if (tbl === 'sessions') { r.pages = r.pages ?? 0; r.day = r.day || new Date().toISOString().slice(0, 10); r.book_id = r.book_id || ''; }
  return r;
}
function fromRow(r, tbl) {
  const o = {};
  for (const [k, c, t] of MAPS[tbl]) {
    let v = r[c];
    if (v === null || v === undefined) v = (t === 'i' || t === 'r') ? null : t === 'j' ? [] : t === 'o' ? {} : '';
    o[k] = v;
  }
  return o;
}

function setSync(txt, cls) { const e = document.querySelector('#sync'); if (e) { e.textContent = txt; e.dataset.s = cls || ''; } }

/* ---------- Connexion ---------- */
function authScreen() {
  return new Promise(resolve => {
    document.body.classList.add('auth');
    view.innerHTML = `<div class="authbox card"><h2 style="margin-top:0">Connexion</h2>
      <label>E-mail</label><input id="a-mail" type="email" autocomplete="username">
      <label>Mot de passe</label><input id="a-pw" type="password" autocomplete="current-password">
      <div class="row" style="margin-top:12px"><button class="primary" id="a-in">Se connecter</button><button class="ghost" id="a-up">Créer le compte</button></div>
      ${CFG.GOOGLE ? '<button class="ghost" id="a-g" style="width:100%;margin-top:8px">Continuer avec Google</button>' : ''}
      <p><a href="#" id="a-fp" class="mut">Mot de passe oublié ?</a></p><div id="a-msg" class="mut"></div></div>`;
    const msg = t => { $('#a-msg').textContent = t; };
    const creds = () => ({ email: $('#a-mail').value.trim(), password: $('#a-pw').value });
    $('#a-in').onclick = async () => {
      const { data, error } = await sb.auth.signInWithPassword(creds());
      if (error) return msg('Échec : ' + error.message);
      resolve(data.session);
    };
    $('#a-up').onclick = async () => {
      const c = creds(); if (!c.email || c.password.length < 8) return msg('E-mail et mot de passe (8 caractères min.) requis.');
      const { data, error } = await sb.auth.signUp(c);
      if (error) return msg('Échec : ' + error.message);
      if (data.session) resolve(data.session); else msg('Compte créé : confirme ton e-mail puis connecte-toi.');
    };
    $('#a-fp').onclick = async e => {
      e.preventDefault(); const m = $('#a-mail').value.trim(); if (!m) return msg('Saisis ton e-mail d’abord.');
      const { error } = await sb.auth.resetPasswordForEmail(m, { redirectTo: location.origin });
      msg(error ? 'Échec : ' + error.message : 'E-mail de réinitialisation envoyé.');
    };
    const g = $('#a-g'); if (g) g.onclick = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } });
  });
}

window.cloudBoot = async function () {
  if (!cloudOn) { setSync('Mode local', 'off'); return; }
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange(async ev => {
    if (ev === 'PASSWORD_RECOVERY') { const p = prompt('Nouveau mot de passe (8 caractères min.) :'); if (p && p.length >= 8) { const { error } = await sb.auth.updateUser({ password: p }); toast(error ? error.message : 'Mot de passe modifié'); } }
    if (ev === 'SIGNED_OUT') {
      await new Promise(r => { try { const q = indexedDB.deleteDatabase('meslivres'); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch (_) { r(); } });
      try { localStorage.removeItem('meslivres'); } catch (_) {}
      location.reload();
    }
  });
  let { data: { session } } = await sb.auth.getSession();
  if (!session) session = await authScreen();
  cloudUser = session.user; document.body.classList.remove('auth');
  if (state.uid && state.uid !== cloudUser.id) state = { books: [], series: [], sessions: [], goal: state.goal }; // cache d'un autre compte : on l'écarte
  await pullAndMerge();
  window.addEventListener('online', () => doPush());
};

async function pullAll(tbl) {
  const all = []; let from = 0;
  for (;;) {
    const { data, error } = await sb.from(T[tbl]).select('*').order('id').range(from, from + 999);
    if (error) throw error; all.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return all;
}
/* Chargement incrémental des livres : on ne télécharge que les fiches modifiées depuis la dernière visite (colonne updated_at),
   puis on vérifie les suppressions avec la liste des id seulement. En cas d'écart : rechargement complet. */
async function pullSince(tbl, since) {
  const all = []; let from = 0;
  for (;;) {
    const { data, error } = await sb.from(T[tbl]).select('*').gt('updated_at', since).order('updated_at').order('id').range(from, from + 999);
    if (error) throw error; all.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return all;
}
async function cloudIds(tbl) {
  const all = []; let from = 0;
  for (;;) {
    const { data, error } = await sb.from(T[tbl]).select('id').order('id').range(from, from + 999);
    if (error) throw error; all.push(...data.map(r => r.id)); if (data.length < 1000) break; from += 1000;
  }
  return all;
}
const maxUpd = rows => rows.reduce((m, r) => (r.updated_at && r.updated_at > m ? r.updated_at : m), '');
async function pullBooksIncremental() {
  const c = state.cursor, since = new Date(Date.parse(c.b) - 120000).toISOString();   // petit chevauchement de sécurité (2 min)
  const rows = await pullSince('books', since);
  const map = new Map(state.books.map(x => [x.id, x]));
  rows.forEach(r => map.set(r.id, fromRow(r, 'books')));
  let idsAt = c.idsAt || 0;
  if (Date.now() - idsAt > 864e5) {   // liste des id (~300 Ko) au plus une fois par jour : détecte les suppressions, limite la bande passante Supabase
    const ids = new Set(await cloudIds('books'));
    for (const id of [...map.keys()]) if (!ids.has(id)) map.delete(id);
    if (map.size !== ids.size) throw new Error('cache incohérent');
    idsAt = Date.now();
  }
  return { books: [...map.values()], b: maxUpd(rows) > c.b ? maxUpd(rows) : c.b, idsAt };
}
let lastPull = Date.now();
window.cloudPull = async () => { if (!sb || !cloudUser || state.dirty || pushing) return false; await pullAndMerge(); lastPull = Date.now(); return true; };   // utilisé par le bouton Manga-News : rapatrie les fiches modifiées par GitHub
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !sb || !cloudUser || state.dirty || pushing) return;
  if (Date.now() - lastPull < 600000 || (typeof dlg !== 'undefined' && dlg.open)) return;   // retour sur le site après 10 min : on recharge les changements faits ailleurs
  await pullAndMerge(); if (!state.dirty && window.render) render();
});
async function pullAndMerge() {
  if (lectureSeule()) state.dirty = false;   // lecture seule : le cloud fait toujours foi
  lastPull = Date.now(); setSync('Chargement…', 'wait');
  try {
    window.PS_COL = !(await sb.from(T.series).select('pub_status').limit(1)).error;
    window.SUM_COL = !(await sb.from(T.series).select('summary').limit(1)).error;
    let incr = null;
    if (!state.dirty && state.uid === cloudUser.id && state.cursor && state.cursor.b && state.books.length && Date.now() - (state.cursor.full || 0) < 30 * 864e5) {
      try { incr = await pullBooksIncremental(); } catch (e) { console.warn('Chargement incrémental impossible, rechargement complet', e); incr = null; }
    }
    const [bs, ss, se, st] = await Promise.all([incr ? Promise.resolve([]) : pullAll('books'), pullAll('series'), pullAll('sessions'), sb.from(T.settings).select('goal,sync_info').maybeSingle().then(r => r.error ? sb.from(T.settings).select('goal').maybeSingle() : r)]);
    if (st.error) throw st.error;
    const cloud = { books: incr ? incr.books : bs.map(r => fromRow(r, 'books')), series: ss.map(r => fromRow(r, 'series')), sessions: se.map(r => fromRow(r, 'sessions')) };
    const snap = tbl => new Map(cloud[tbl].map(x => [x.id, JSON.stringify(toRow(x, tbl))]));
    const empty = !cloud.books.length && !cloud.series.length;
    if (empty) {
      synced = { books: new Map(), series: new Map(), sessions: new Map() };
      if (state.books.length && (state.uid || confirm(`Envoyer les ${state.books.length} livres présents sur cet appareil vers ton compte ?`))) { state.dirty = true; }
      else { state = { books: [], series: [], sessions: [], goal: state.goal }; }
    } else if (state.dirty && state.uid === cloudUser.id) {
      const base = state.base;
      for (const t of ['books', 'series', 'sessions']) {
        if (!base || !base[t]) { state[t] = cloud[t].slice(); continue; }   // pas de repère de synchro : le cloud fait foi (on n'écrase pas tout avec d'anciennes données)
        const cm = new Map(cloud[t].map(x => [x.id, x])), seen = new Set(), out = [];
        for (const x of state[t]) {
          const c = cm.get(x.id);
          if (c) { seen.add(x.id); out.push(base[t][x.id] === hs(JSON.stringify(toRow(x, t))) ? c : x); }   // inchangée ici : version du cloud ; modifiée ici : elle prime
          else if (base[t][x.id] === undefined) out.push(x);   // nouvelle fiche créée sur cet appareil
          /* sinon : supprimée ailleurs (synchro Calibre…) : on ne la renvoie pas */
        }
        cloud[t].forEach(c => { if (!seen.has(c.id)) out.push(c); });   // fiches ajoutées entre-temps
        state[t] = out;
      }
      synced = { books: snap('books'), series: snap('series'), sessions: snap('sessions') }; // modifications locales non envoyées : elles priment
    } else {
      state.books = cloud.books; state.series = cloud.series; state.sessions = cloud.sessions;
      state.cursor = incr ? { b: incr.b, full: state.cursor.full, idsAt: incr.idsAt } : (maxUpd(bs) ? { b: maxUpd(bs), full: Date.now() } : undefined);   // repère du prochain chargement incrémental
      if (st.data && st.data.goal && st.data.goal.year) state.goal = st.data.goal;
      synced = { books: snap('books'), series: snap('series'), sessions: snap('sessions') };
      state.base = mkBase();
      state.dirty = false;
    }
    syncedGoal = st.data && st.data.goal ? JSON.stringify(st.data.goal) : '';
    window.NEWS = (st.data && st.data.sync_info && st.data.sync_info.news) || {};
    window.SYNCAT = (st.data && st.data.sync_info && st.data.sync_info.at) || '';
    { const si = (st.data && st.data.sync_info) || {}; window.SYNCRESTE = si.vers_calibre_reste; window.SYNCPEND = new Set(si.vers_calibre_ids || []); }   // livres du site pas encore écrits dans Calibre (dernier passage de la synchro)
    window.MNAT = (st.data && st.data.sync_info && st.data.sync_info.manganews_at) || '';
    state.uid = cloudUser.id;
    if (state.dirty) await doPush(); else { writeCache(); setSync('☁ Synchronisé', 'ok'); }
  } catch (e) {
    console.error(e); state.uid = state.uid || cloudUser.id; setSync('⚠ Hors ligne : données locales', 'err');
  }
}

/* ---------- Envoi des modifications ---------- */
let badMsg = '', pushing = false, pushAgain = false, pushT;
/* Appareil en lecture seule : il affiche la base mais n'y écrit jamais (seul l'appareil de référence modifie) */
const lectureSeule = () => { try { return localStorage.getItem('ml_readonly') === '1'; } catch (e) { return false; } };
window.lectureSeule = lectureSeule;
window.cloudPush = function () {
  if (!sb || !cloudUser) return;
  if (lectureSeule()) { state.dirty = false; setSync('👁 Lecture seule', 'ok'); return; }
  clearTimeout(pushT); setSync('Modifications en attente…', 'wait'); pushT = setTimeout(doPush, 1200);
};
async function pushTable(tbl) {
  const arr = state[tbl], prev = synced[tbl], cur = new Map(), up = [];
  for (const x of arr) { const row = toRow(x, tbl), s = JSON.stringify(row); cur.set(x.id, s); if (prev.get(x.id) !== s) up.push(row); }
  const del = [...prev.keys()].filter(id => !cur.has(id));
  for (let i = 0; i < up.length; i += 400) {
    const chunk = up.slice(i, i + 400).map(r => ({ ...r, user_id: cloudUser.id }));
    const { error } = await sb.from(T[tbl]).upsert(chunk, { onConflict: 'user_id,id' });
    if (error) {
      if (!error.code) throw error;              // réseau : on réessaiera
      for (const r of chunk) {                   // donnée refusée : on isole la ligne fautive
        const e = (await sb.from(T[tbl]).upsert(r, { onConflict: 'user_id,id' })).error;
        if (e) { if (!e.code) throw e; badRows++; badMsg = badMsg || ((r.title || r.name || r.id) + ' : ' + e.message); console.warn('Ligne refusée', tbl, r.id, e.message); cur.delete(r.id); }
      }
    }
  }
  for (let i = 0; i < del.length; i += 150) {
    const { error } = await sb.from(T[tbl]).delete().in('id', del.slice(i, i + 150)); if (error) throw error;
  }
  synced[tbl] = cur;
}
async function doPush() {
  if (!sb || !cloudUser) return;
  if (lectureSeule()) { state.dirty = false; return; }
  if (pushing) { pushAgain = true; return; }
  pushing = true; badRows = 0; badMsg = ''; const ver = saveVer;
  try {
    setSync('Synchronisation…', 'wait');
    for (const t of ['series', 'books', 'sessions']) await pushTable(t);
    const g = JSON.stringify(state.goal);
    if (g !== syncedGoal) { const { error } = await sb.from(T.settings).upsert({ user_id: cloudUser.id, goal: state.goal }, { onConflict: 'user_id' }); if (error) throw error; syncedGoal = g; }
    state.base = mkBase();
    if (ver === saveVer) { state.dirty = false; writeCache(); }
    setSync(badRows ? `⚠ ${badRows} fiche(s) refusée(s) — ${badMsg}` : '☁ Synchronisé', badRows ? 'err' : 'ok');
  } catch (e) {
    console.warn('Synchro échouée', e); setSync('⚠ Hors ligne : modifications gardées sur l’appareil', 'err'); setTimeout(doPush, 30000);
  } finally {
    pushing = false; if (pushAgain) { pushAgain = false; doPush(); }
  }
}

/* ---------- Bloc « Compte » des réglages ---------- */
function accountHTML() {
  if (!cloudOn || !cloudUser) return '<h2>Compte</h2><p class="mut">Mode local : les données restent sur cet appareil. Renseigne <b>config.js</b> (voir le README) pour activer le compte et la synchronisation.</p>';
  return `<h2>Compte</h2><p class="mut">Connectée : ${esc(cloudUser.email)}</p><div class="row"><button class="ghost" id="so">Se déconnecter</button><button class="ghost" id="rs">Tout renvoyer vers le cloud</button></div>`;
}
function bindAccount() {
  const so = $('#so'); if (so) so.onclick = async () => {
    await doPush(); if (state.dirty && !confirm('Des modifications ne sont pas encore synchronisées. Se déconnecter quand même ?')) return;
    await sb.auth.signOut();
  };
  const rs = $('#rs'); if (rs) rs.onclick = () => { synced = { books: new Map(), series: new Map(), sessions: new Map() }; syncedGoal = ''; doPush(); toast('Renvoi en cours…'); };
}
