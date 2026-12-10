/* comunidad.js · marca en las pestañas de arriba la sección que estás viendo. */
(function () {
  const tabs = Array.from(document.querySelectorAll('.cm-tabs a'));
  const secs = tabs.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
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
