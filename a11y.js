/* Accessibilité clavier : rend les cartes cliquables atteignables au clavier (Tab, Entrée, Espace) */
(function () {
  const SEL = '.book[data-id], .t2 .cv2, .hread, .hsortie, .hnote, .hstats > div, .ckrow, [data-go]:not(button):not(a), .grp h3';
  const view = document.getElementById('view');
  if (!view) return;
  let busy = false;
  function decorate() {
    if (busy) return; busy = true;
    view.querySelectorAll(SEL).forEach(el => {
      if (el.hasAttribute('tabindex')) return;
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
    });
    document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.classList.contains('active') ? 'page' : 'false'));
    busy = false;
  }
  new MutationObserver(decorate).observe(view, { childList: true, subtree: true });
  new MutationObserver(decorate).observe(document.querySelector('nav'), { attributes: true, subtree: true, attributeFilter: ['class'] });
  view.addEventListener('keydown', e => {
    if (e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); e.target.click();
    }
  });
  decorate();
})();

/* Confort : lien d'évitement et bouton « haut de page » */
(function () {
  const main = document.getElementById('view');
  if (main && !document.querySelector('.skip')) {
    main.setAttribute('tabindex', '-1');
    const a = document.createElement('a');
    a.className = 'skip'; a.href = '#view'; a.textContent = 'Aller au contenu';
    a.addEventListener('click', e => { e.preventDefault(); main.focus(); });
    document.body.insertBefore(a, document.body.firstChild);
  }
  if (document.getElementById('totop')) return;
  const b = document.createElement('button');
  b.id = 'totop'; b.type = 'button'; b.textContent = '↑';
  b.setAttribute('aria-label', 'Remonter en haut de la page'); b.title = 'Haut de page';
  b.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  document.body.appendChild(b);
  let t = 0;
  window.addEventListener('scroll', () => {
    if (t) return;
    t = setTimeout(() => { t = 0; b.classList.toggle('on', window.scrollY > 700); }, 120);
  }, { passive: true });
})();
