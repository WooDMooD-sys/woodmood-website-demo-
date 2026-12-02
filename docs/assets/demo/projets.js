/* Scripts de la démo (js/site.js) pour les pages « Projet … ». Généré par tools/port-demo-projets.mjs. */
(function wait() {
  if (!document.querySelector('.demo-page .cta-band')) return setTimeout(wait, 100); // la page n'est pas encore affichée
  if (window.__wmDemoInit) return; window.__wmDemoInit = true;
  // lien vers un exemple (#exemple-2…) : se recaler dessus une fois les photos chargées
  if (/^#exemple-\d+$/.test(location.hash)) {
    var goto = function () { var t = document.querySelector(location.hash); if (t) t.scrollIntoView({ behavior: 'instant', block: 'start' }); };
    goto();
    var imgs = Array.prototype.slice.call(document.querySelectorAll('.demo-page img'));
    var left = imgs.filter(function (i) { return !i.complete; });
    left.forEach(function (i) { i.addEventListener('load', goto, { once: true }); i.addEventListener('error', goto, { once: true }); });
    setTimeout(goto, 1500);
  }
/* ── Fenêtre photo (lightbox) : tout [data-gallery] contenant des boutons [data-full] ── */
(function () {
  var groups = document.querySelectorAll('[data-gallery]');
  if (!groups.length) return;
  var box = document.createElement('div');
  box.className = 'lightbox'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.innerHTML = '<img class="lightbox-img" alt="">' +
    '<button type="button" class="lightbox-btn lightbox-close" aria-label="Fermer">×</button>' +
    '<button type="button" class="lightbox-btn lightbox-prev" aria-label="Photo précédente">‹</button>' +
    '<button type="button" class="lightbox-btn lightbox-next" aria-label="Photo suivante">›</button>' +
    '<p class="lightbox-count"></p>';
  document.body.appendChild(box);
  var img = box.querySelector('.lightbox-img'), count = box.querySelector('.lightbox-count');
  var prev = box.querySelector('.lightbox-prev'), next = box.querySelector('.lightbox-next');
  var items = [], cur = 0, opener = null;
  function show(i) {
    cur = (i + items.length) % items.length;
    img.src = items[cur].getAttribute('data-full');
    img.alt = (items[cur].querySelector('img') || {}).alt || '';
    count.textContent = items.length > 1 ? (cur + 1) + ' / ' + items.length : '';
    prev.hidden = next.hidden = items.length < 2;
  }
  function close() { box.hidden = true; document.body.style.overflow = ''; if (opener) opener.focus(); }
  groups.forEach(function (g) {
    var btns = Array.prototype.slice.call(g.querySelectorAll('[data-full]'));
    btns.forEach(function (b, i) {
      b.addEventListener('click', function () {
        items = btns; opener = b; box.setAttribute('aria-label', g.getAttribute('data-gallery') || 'Photos');
        show(i); box.hidden = false; document.body.style.overflow = 'hidden';
        box.querySelector('.lightbox-close').focus();
      });
    });
  });
  box.querySelector('.lightbox-close').addEventListener('click', close);
  prev.addEventListener('click', function () { show(cur - 1); });
  next.addEventListener('click', function () { show(cur + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft' && items.length > 1) show(cur - 1);
    else if (e.key === 'ArrowRight' && items.length > 1) show(cur + 1);
  });
})();


/* ── Lecteur vidéo à plusieurs vidéos (boutons Vidéo 1 / Vidéo 2) ── */
document.querySelectorAll('[data-video-duo]').forEach(function (box) {
  var video = box.querySelector('video');
  var btns = box.querySelectorAll('.video-tabs button');
  btns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.classList.contains('is-active')) return;
      btns.forEach(function (x) { x.classList.remove('is-active'); });
      b.classList.add('is-active');
      video.pause();
      video.poster = b.getAttribute('data-poster');
      video.src = b.getAttribute('data-src');
      video.load();
    });
  });
});

})();
