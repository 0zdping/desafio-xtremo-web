/* comunidad.js · marca en las pestañas de arriba la sección que estás viendo. */
(function () {
  const tabs = Array.from(document.querySelectorAll('.cm-tabs a'));
  const secs = tabs.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  // Vídeos de las nutrias: no se descarga nada hasta que se pulsa uno, y solo suena uno a la vez.
  document.querySelectorAll('.nv').forEach((b) => b.addEventListener('click', () => {
    if (b.classList.contains('on')) return;
    document.querySelectorAll('.nv.on video').forEach((v) => v.pause());
    const v = document.createElement('video');
    v.src = b.dataset.video; v.controls = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute('aria-label', b.querySelector('.nv-pie').textContent);
    v.addEventListener('play', () => document.querySelectorAll('.nv.on video').forEach((o) => { if (o !== v) o.pause(); }));
    const caja = document.createElement('div');
    caja.className = 'nv on';
    caja.append(v);
    b.replaceWith(caja);
  }));
  if (!secs.length) return;
  let tick = false;
  function spy() {
    tick = false;
    const line = window.innerHeight * 0.35;
    let cur = secs[0];
    secs.forEach((s) => { if (s.getBoundingClientRect().top <= line) cur = s; });
    tabs.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + cur.id));
  }
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(spy); } }, { passive: true });
  spy();
})();
