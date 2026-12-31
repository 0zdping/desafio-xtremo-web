/* nutrias-web.js · Bubu y Tofu por la web.
   - [data-nutrias="acto"] monta una escena (js/mundo/actos.js) cuando se acerca a la pantalla.
   - DXNutriasWeb.acto(nombre) -> Promise con el mando de esa escena (o null si no se puede pintar).
   - Aviso al quedarse sin internet y salmones escondidos (el secreto: /api/salmones). */
(function () {
  'use strict';
  const DX = window.DX || (window.DX = {});
  const mandos = {};
  const esperas = {};
  let motor = null;
  function guion(src) {
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = src; s.async = false; s.onload = ok; s.onerror = mal;
      document.head.appendChild(s);
    });
  }
  function cargarMotor() {
    if (!motor) {
      motor = (window.DXNutrias ? Promise.resolve() : guion('/js/mundo/nutrias.js'))
        .then(() => (DXNutrias.actos.romper ? null : guion('/js/mundo/actos.js')))
        .then(() => window.DXNutrias);
      motor.catch(() => { motor = null; });
    }
    return motor;
  }
  function montar(caja) {
    const acto = caja.dataset.nutrias;
    if (caja.dataset.lista) return Promise.resolve(mandos[acto] || null);
    caja.dataset.lista = '1';
    const lienzo = document.createElement('canvas');
    lienzo.setAttribute('role', 'img');
    lienzo.setAttribute('aria-label', caja.dataset.dice || 'Bubu y Tofu, las nutrias del Desafío');
    caja.appendChild(lienzo);
    return cargarMotor()
      .then((N) => N.escena(lienzo, acto, { letras: caja.dataset.letras, aspecto: Number(caja.dataset.aspecto) || undefined }))
      .then((m) => { mandos[acto] = m; caja.classList.add('lista'); return m; })
      .catch(() => { caja.hidden = true; return null; }) // sin WebGL2: la página se queda como si nada
      .then((m) => { (esperas[acto] || []).forEach((f) => f(m)); esperas[acto] = []; return m; });
  }
  const mira = 'IntersectionObserver' in window
    ? new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { mira.unobserve(e.target); montar(e.target); } }), { rootMargin: '250px' })
    : null;
  function buscar(raiz) { (raiz || document).querySelectorAll('[data-nutrias]:not([data-lista])').forEach((c) => (mira ? mira.observe(c) : montar(c))); }

  window.DXNutriasWeb = {
    buscar, montar,
    acto: (n) => (mandos[n] ? Promise.resolve(mandos[n]) : new Promise((ok) => { (esperas[n] = esperas[n] || []).push(ok); })),
  };
  buscar();

  /* ---------- sin internet ---------- */
  let aviso = null;
  function sinRed() {
    if (aviso || document.querySelector('[data-nutrias="cable"]')) return;
    aviso = document.createElement('div');
    aviso.className = 'sin-red';
    aviso.setAttribute('role', 'status');
    aviso.innerHTML = '<div class="nut-escena" data-nutrias="cable" data-dice="Tofu mordiendo el cable de internet"></div><p><b>Te has quedado sin internet</b><span>Tofu está con el cable. En cuanto vuelva, seguimos.</span></p>';
    document.body.appendChild(aviso);
    montar(aviso.firstChild);
  }
  function conRed() {
    const m = mandos.cable;
    if (m && m.arreglado) m.arreglado();
    if (document.body.dataset.sinConexion != null) { setTimeout(() => location.reload(), 1800); return; }
    if (!aviso) return;
    const a = aviso; aviso = null;
    setTimeout(() => a.classList.add('fuera'), 2200);
    setTimeout(() => { a.remove(); delete mandos.cable; }, 2700);
  }
  window.addEventListener('offline', sinRed);
  window.addEventListener('online', conRed);
  // La página «sin conexión» y lo que necesitan las nutrias se guardan para cuando no haya red.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  /* ---------- salmones escondidos ---------- */
  const TOTAL = 7;
  const CLAVE = 'dx-salmones';
  const leer = () => { try { const l = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const guardar = (l) => { try { localStorage.setItem(CLAVE, JSON.stringify(l)); } catch (e) {} };
  const FRASES = ['¡Un salmón! Tofu lo ha olido.', '¡Otro! Bubu está tomando nota.', '¡Tres! Tofu ya no se fía de ti.', '¡Cuatro! Vas mejor que Tofu.', '¡Cinco! Esto huele a pescado.', '¡Seis! Solo queda uno.'];
  async function sincronizar(nuevo) {
    const me = await (DX.me || Promise.resolve(null));
    if (!me || !me.user) return null;
    const mios = leer();
    if (!nuevo && !mios.length) return null;
    try {
      const r = await fetch('/api/salmones', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken || '' }, body: JSON.stringify({ salmones: mios }) });
      const j = await r.json();
      if (!r.ok) return null;
      guardar(j.encontrados);
      try { sessionStorage.setItem('dx-salmones-ok', '1'); } catch (e) {}
      return j;
    } catch (e) { return null; }
  }
  function premio(j) {
    if (j && j.capa) DX.toast('¡Los siete! La capa de nutria ya es tuya: póntela en el launcher, en Capas.', 'ok', { duration: 9000 });
    else if (j) DX.toast('¡Los siete! Vincula tu cuenta de Minecraft en el launcher (Ajustes, Discord) y la capa de nutria será tuya.', 'ok', { duration: 9000 });
    else DX.toast('¡Los siete! Inicia sesión con Discord y vuelve a esta página para quedarte la capa de nutria.', 'ok', { duration: 9000 });
  }
  document.querySelectorAll('[data-salmon]').forEach((b) => {
    if (leer().includes(b.dataset.salmon)) { b.remove(); return; }
    b.innerHTML = '<img src="/assets/nutrias/salmon.png" alt="" width="16" height="16">';
    b.addEventListener('click', async () => {
      if (b.classList.contains('pillado')) return;
      b.classList.add('pillado');
      const l = leer(); if (!l.includes(b.dataset.salmon)) l.push(b.dataset.salmon); guardar(l);
      setTimeout(() => b.remove(), 900);
      const j = await sincronizar(true);
      const n = Math.min(TOTAL, (j ? j.encontrados : l).length);
      if (n >= TOTAL) premio(j);
      else DX.toast(`${FRASES[n - 1]} Llevas ${n} de ${TOTAL}${n === 1 ? ', y alguno está en el launcher' : ''}.`, 'ok', { duration: 5000 });
    });
  });
  // Lo que encontraste sin sesión se apunta en tu cuenta la primera vez que entras con ella.
  try { if (leer().length && !sessionStorage.getItem('dx-salmones-ok')) sincronizar(false); } catch (e) {}
})();
