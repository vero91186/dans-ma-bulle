/* Complétion en lot avec BDfugue : l'appli prépare une liste (ISBN), un 2e favori lit BDfugue dans TON navigateur
   (BDfugue bloque les accès automatiques, seul ton navigateur peut lire le site), puis l'appli applique le résultat. */
(() => {
  /* ----- Code du favori « Lot » (s'exécute sur bdfugue.com) ----- */
  const BML = function (parse) {
    try {
      if (document.getElementById('bdl')) return;
      var box = document.createElement('div'); box.id = 'bdl';
      box.style.cssText = 'position:fixed;z-index:2147483647;top:10px;right:10px;width:380px;max-height:92vh;overflow:auto;background:#fff;color:#111;border:2px solid #0e7490;border-radius:10px;padding:12px;font:14px sans-serif;box-shadow:0 4px 20px #0006';
      box.innerHTML = '<b>Dans ma bulle · lot BDfugue</b> <button id="bdlx" style="float:right">✕</button><p style="margin:6px 0">Colle ici la liste préparée dans l’appli, puis clique Démarrer.</p><textarea id="bdli" rows="4" style="width:100%;box-sizing:border-box"></textarea><div style="margin:6px 0"><button id="bdlg">Démarrer</button> <button id="bdls" disabled>Arrêter</button></div><div id="bdlp" style="margin:6px 0"></div><textarea id="bdlo" rows="4" style="width:100%;box-sizing:border-box" readonly placeholder="Résultat (à coller dans l’appli)"></textarea><div style="margin-top:6px"><button id="bdlc">Copier le résultat</button></div>';
      document.body.appendChild(box);
      var $ = function (i) { return document.getElementById(i); };
      var stop = false, out = [], running = false;
      $('bdlx').onclick = function () { stop = true; box.remove(); };
      $('bdls').onclick = function () { stop = true; };
      var copier = function () { var v = $('bdlo').value; try { navigator.clipboard.writeText(v); } catch (e) { $('bdlo').select(); } };
      $('bdlc').onclick = copier;
      var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      var lire = async function (u) {
        var r = await fetch(u, { credentials: 'include' }), t = await r.text();
        if (r.status === 403 || r.status === 429 || r.status === 503 || /Un instant|Just a moment|challenge-platform/i.test(t.slice(0, 4000)) && !/<h1/i.test(t)) throw new Error('bloque ' + r.status + ' ' + u.slice(0, 40));
        var doc = new DOMParser().parseFromString(t, 'text/html');
        doc.querySelectorAll('script,style,noscript').forEach(function (e) { e.remove(); });
        doc.querySelectorAll('*').forEach(function (e) { e.appendChild(doc.createTextNode('\n')); });
        return { doc: doc, url: r.url, txt: doc.body ? doc.body.textContent : '' };
      };
      $('bdlg').onclick = async function () {
        if (running) return;
        var items; try { items = JSON.parse($('bdli').value); } catch (e) { $('bdlp').textContent = 'Liste invalide : colle exactement ce que l’appli a copié.'; return; }
        running = true; stop = false; out = []; $('bdls').disabled = false; $('bdlg').disabled = true;
        var ok = 0, ko = 0, msg = '';
        for (var i = 0; i < items.length && !stop; i++) {
          var it = items[i], isbn = String(it.isbn || '').replace(/\D/g, ''), found = null;
          try {
            var p = await lire('/catalogsearch/result/?q=' + isbn);
            var d = parse(p.doc, p.url, p.txt);
            if (String(d.isbn).replace(/\D/g, '') === isbn) found = d;
            else {
              var a = p.doc.querySelector('a.product-item-link, .product-item a[href], .products a[href]');
              if (a && a.getAttribute('href')) {
                await sleep(800);
                var p2 = await lire(new URL(a.getAttribute('href'), p.url).href);
                var d2 = parse(p2.doc, p2.url, p2.txt);
                if (String(d2.isbn).replace(/\D/g, '') === isbn) found = d2;
              }
            }
          } catch (e) {
            if (/^bloque/.test(e.message)) { msg = ' — BDfugue refuse la lecture automatique (' + e.message + '). Recharge bdfugue.com normalement, puis relance.'; break; }
            msg = ' — erreur : ' + e.message; break;
          }
          if (found) { ok++; out.push({ id: it.id, d: found }); } else { ko++; out.push({ id: it.id, d: null }); }
          $('bdlp').textContent = (i + 1) + ' / ' + items.length + ' · trouvés ' + ok + ' · introuvables ' + ko;
          $('bdlo').value = JSON.stringify(out);
          await sleep(1000 + Math.random() * 600);
        }
        running = false; $('bdls').disabled = true; $('bdlg').disabled = false;
        $('bdlp').textContent += (stop && !msg ? ' · arrêté' : '') + msg + (out.length ? ' · résultat copié, colle-le dans l’appli.' : '');
        copier();
      };
    } catch (e) { alert('Lot impossible sur cette page : ' + e.message); }
  };
  const compact = f => f.toString().replace(/\s*\n\s*/g, ' ');
  const bmlCode = () => 'javascript:(' + compact(BML) + ')(' + (window._bdfParseSrc || 'null') + ');void 0';

  /* ----- Application du résultat dans l'appli (BDfugue prime) ----- */
  const ns = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const isbn13 = b => String(b.isbn || '').replace(/\D/g, '');
  const candidats = () => state.books.filter(b => ['bd', 'manga', 'comics'].includes(b.kind) && !(b.extra && (b.extra.bdfugue || b.extra.removed)));
  const appliquer = res => {
    let ok = 0, ko = 0, verif = [], champs = 0;
    const day = new Date().toISOString().slice(0, 10);
    res.forEach(r => {
      const ex = state.books.find(b => b.id === r.id); if (!ex) return;
      const d = r.d; if (!d) { ko++; return; }
      const S = (x, n) => String(x || '').slice(0, n || 400);
      const fill = (k, v) => { if (v && String(ex[k] || '').trim() !== String(v).trim()) { ex[k] = v; champs++; } };
      fill('summary', S(d.summary, 4000)); fill('pubdate', S(d.pubdate)); fill('publisher', S(d.publisher));
      fill('cover', S(d.cover)); fill('authors', S(d.authors));
      if (+d.pages && ex.pages !== +d.pages) { ex.pages = +d.pages; champs++; }
      if (KINDS[d.kind]) {
        fill('kind', d.kind);
        if (ex.seriesId) state.books.forEach(x => { if (x !== ex && x.seriesId === ex.seriesId && x.kind !== d.kind) x.kind = d.kind; });
      }
      const serie = S(d.series).trim(), tome = +d.tome || 0;
      if (!ex.seriesId && serie) { const s = getOrCreateSeries(serie); ex.seriesId = s.id; if (!ex.tome && tome) ex.tome = tome; ex.title = tome ? serie + ' T' + String(tome).padStart(2, '0') : ex.title; champs++; }
      else if (ex.seriesId && serie) {
        const sr = typeof seriesById === 'function' ? seriesById(ex.seriesId) : null;
        if (sr && ns(sr.name) === ns(serie)) { if (tome) { const bon = sr.name + ' T' + String(tome).padStart(2, '0'); if (ex.title !== bon) { ex.title = bon; champs++; } } }
        else if (sr) verif.push(ex.title + ' (BDfugue : « ' + serie + ' »)');
      }
      const plus = {}; if (S(d.illus)) plus.illus = S(d.illus); if (S(d.trad)) plus.trad = S(d.trad); if (S(d.price)) plus.price = S(d.price); if (S(d.sub)) plus.subgenre = S(d.sub);
      ex.extra = Object.assign({}, ex.extra, plus, { bdfugue: day, bdfInfo: 'Genre lu : « ' + S(d.genraw) + ' »' });
      ok++;
    });
    if (ok) { save(); if (typeof render === 'function') render(); }
    return { ok, ko, verif, champs };
  };

  /* ----- Bloc dans Réglages ----- */
  const bloc = () => {
    const ref = document.getElementById('bm-box'); if (!ref || document.getElementById('lot-box')) return;
    const box = document.createElement('div'); box.id = 'lot-box'; box.style.cssText = 'margin-top:16px';
    box.innerHTML = '<h2>Compléter en lot avec BDfugue</h2>'
      + '<p class="mut">BDfugue bloque les robots : c’est ton navigateur qui lit le site. 1. Prépare un lot (copié dans le presse-papiers). 2. Sur bdfugue.com, clique le favori « Lot », colle la liste, Démarrer. 3. Colle le résultat ici et applique. Seules les fiches pas encore complétées avec BDfugue (BD, manga, comics, avec ISBN) sont prises.</p>'
      + '<div class="row"><input id="lot-n" type="number" min="1" max="300" value="30" style="width:80px;flex:0"><button class="primary" id="lot-prep" style="flex:0;white-space:nowrap">1. Préparer le lot</button><button class="ghost" id="lot-copy" style="flex:0;white-space:nowrap">Copier le code du favori Lot</button></div>'
      + '<textarea id="lot-list" rows="3" readonly placeholder="La liste préparée apparaît ici (à copier si besoin)" style="width:100%;box-sizing:border-box;margin-top:8px"></textarea>'
      + '<textarea id="lot-res" rows="3" placeholder="3. Colle ici le résultat du favori Lot" style="width:100%;box-sizing:border-box;margin-top:8px"></textarea>'
      + '<div class="row"><button class="primary" id="lot-app" style="flex:0;white-space:nowrap">Appliquer le résultat</button></div><div id="lot-st" class="mut" style="margin-top:6px"></div>';
    ref.insertAdjacentElement('afterend', box);
    const st = t => { document.getElementById('lot-st').textContent = t; };
    const clip = async txt => { try { await navigator.clipboard.writeText(txt); return true; } catch (_) { prompt('Copie :', txt); return false; } };
    document.getElementById('lot-prep').onclick = async () => {
      const n = Math.max(1, Math.min(300, +document.getElementById('lot-n').value || 30));
      const all = candidats(), avec = all.filter(b => /^97[89]\d{10}$/.test(isbn13(b)));
      const lot = avec.slice(0, n).map(b => ({ id: b.id, isbn: isbn13(b) }));
      if (!lot.length) { st('Rien à compléter : toutes les fiches avec ISBN sont déjà passées par BDfugue.'); return; }
      const js = JSON.stringify(lot); const ta = document.getElementById('lot-list'); ta.value = js;
      let copie = false; try { await navigator.clipboard.writeText(js); copie = true; } catch (_) { ta.focus(); ta.select(); }
      st(lot.length + ' fiches prêtes' + (copie ? ' et copiées' : ' : clique dans la zone, Ctrl+A puis Ctrl+C') + '. Il en restera ' + (avec.length - lot.length) + ' à faire' + (all.length - avec.length ? ' (+ ' + (all.length - avec.length) + ' sans ISBN valide, à faire une par une)' : '') + '. Va sur bdfugue.com, clique le favori « Lot » et colle.');
    };
    document.getElementById('lot-copy').onclick = async () => { if (!window._bdfParseSrc) { toast('Recharge la page puis réessaie'); return; } if (await clip(bmlCode())) toast('Code du favori Lot copié'); };
    document.getElementById('lot-app').onclick = () => {
      let res; try { res = JSON.parse(document.getElementById('lot-res').value); if (!Array.isArray(res)) throw 0; } catch (_) { st('Résultat invalide : colle exactement le texte copié depuis bdfugue.com.'); return; }
      const r = appliquer(res);
      document.getElementById('lot-res').value = '';
      st(r.ok + ' fiches complétées avec BDfugue, ' + r.ko + ' introuvables (restent dans la liste à faire)' + (r.verif.length ? '. Séries au nom différent, à vérifier : ' + r.verif.slice(0, 8).join(' ; ') + (r.verif.length > 8 ? '…' : '') : '') + '.');
      toast(r.ok + ' fiches complétées', 6000);
    };
  };
  const q = () => requestAnimationFrame(bloc);
  const go = () => { bloc(); new MutationObserver(q).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
