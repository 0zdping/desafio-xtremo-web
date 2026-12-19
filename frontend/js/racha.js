/* Racha diaria (Web 3.0). Tarjeta para reclamar el día y aviso en el menú de la cuenta.
   Reglas en el servidor (backend/lib/racha.js): cada 7 días seguidos, +1 papeleta del sorteo,
   hasta 5; un perdón por semana si fallas un solo día; el día cambia a las 00:00 de Madrid. */
(function () {
  'use strict';
  const esc = (s) => DX.escapeHtml(String(s == null ? '' : s));
  const CLAVE = 'dx-racha-hecha';
  // Llama de 8x10 píxeles: cada letra es un color (. = vacío).
  const LLAMA = ['....a...', '...ba...', '...cbc..', '.ccbac..', '.dcaabd.', '.dbeabd.', '.dbeebd.', '..dabd..', '...ff...', '........'];
  const COLORES = { a: '#ffd27a', b: '#ffb047', c: '#ff8a3d', d: '#ff6a2b', e: '#fff1b8', f: '#d94a1c' };
  const svgLlama = '<svg viewBox="0 0 8 10" aria-hidden="true">' + LLAMA.map((fila, y) => fila.split('').map((c, x) => (COLORES[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${COLORES[c]}"/>` : '')).join('')).join('') + '</svg>';

  async function pedir(metodo) {
    const me = await DX.me;
    if (!me || !me.user) return { anonimo: true };
    const r = await fetch('/api/racha', {
      method: metodo,
      credentials: 'include',
      headers: metodo === 'POST' ? { 'X-CSRF-Token': me.csrfToken || '' } : {},
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok && !d.requisitos) throw new Error(d.error || 'No se ha podido cargar tu racha.');
    if (!r.ok) d.errorTexto = d.error;
    return d;
  }

  function marcarHecha(d) {
    try { if (d && d.hoyHecho) localStorage.setItem(CLAVE, d.hoy); } catch (e) { /* sin almacenamiento */ }
  }
  function hechaHoyLocal() {
    try {
      const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      return localStorage.getItem(CLAVE) === hoy;
    } catch (e) { return false; }
  }

  function pista(d) {
    const r = d.reglas;
    if (d.ganadas >= r.max) return `Ya tienes las <b>${r.max} papeletas</b> que da la racha. Puedes seguir sumando días por la marca.`;
    const faltan = d.hoyHecho ? d.proxima : d.proxima - 1;
    if (d.hoyHecho && d.actual > 0 && d.actual % r.cada === 0) return `¡Papeleta ganada! La siguiente, dentro de <b>${r.cada} días</b>.`;
    if (faltan <= 0) return 'Si reclamas hoy, <b>ganas una papeleta</b>.';
    return `Te ${faltan === 1 ? 'falta <b>1 día</b>' : `faltan <b>${faltan} días</b>`} para la próxima papeleta.`;
  }

  function tarjeta(d, anonimo) {
    if (anonimo) {
      return `<div class="racha-card">
        <div class="racha-head"><span class="racha-llama" aria-hidden="true">${svgLlama}</span><div><p class="racha-kicker">Racha diaria</p><h3>Entra cada día y gana papeletas</h3></div></div>
        <p class="racha-texto">Cada <b>7 días seguidos</b> reclamando tu día en la web ganas <b>+1 papeleta</b> para el sorteo, hasta 5. Si fallas un solo día a la semana, no pasa nada.</p>
        <a class="btn btn-primary" href="${esc(DX.loginUrl())}">Entrar con Discord</a>
      </div>`;
    }
    const r = d.reglas;
    const req = d.requisitos || {};
    const enCiclo = d.ganadas >= r.max ? r.cada : d.actual % r.cada;
    const lleno = d.hoyHecho && d.actual > 0 && d.actual % r.cada === 0 ? r.cada : enCiclo;
    const cuadros = Array.from({ length: r.cada }, (_, i) => `<i class="${i < lleno ? 'on' : ''}${i === lleno - 1 && d.hoyHecho ? ' hoy' : ''}"></i>`).join('');
    let accion;
    if (!req.inscrito) accion = `<a class="btn btn-primary" href="/inscripcion">Inscríbete para empezar</a>`;
    else if (!req.enDiscord) accion = `<p class="racha-aviso">Para contar tu racha tienes que estar en nuestro Discord.</p><a class="btn btn-discord" href="/invite" target="_blank" rel="noopener">Unirme al Discord</a>`;
    else if (req.descalificada) accion = `<p class="racha-aviso">Tu inscripción está descalificada del sorteo.</p>`;
    else if (d.hoyHecho) accion = `<button class="btn btn-ghost" type="button" disabled>Hoy ya está</button><small class="racha-vuelve">Vuelve mañana: el día cambia a las 00:00, hora de Madrid.</small>`;
    else accion = `<button class="btn btn-primary racha-boton" type="button" data-reclamar>Reclamar el día</button>`;
    const perdon = d.enPeligro
      ? '<p class="racha-aviso">Ayer no viniste. Si reclamas hoy, gastas tu perdón de esta semana y la racha sigue.</p>'
      : `<small class="racha-perdon ${d.perdonDisponible ? 'ok' : ''}">${d.perdonDisponible ? 'Perdón de la semana disponible' : 'Perdón de esta semana gastado'}</small>`;
    return `<div class="racha-card${d.hoyHecho ? ' hecha' : ''}">
      <div class="racha-head">
        <span class="racha-llama${d.actual ? ' viva' : ''}" aria-hidden="true">${svgLlama}</span>
        <div><p class="racha-kicker">Racha diaria</p><h3><b class="racha-num">${d.actual}</b> ${d.actual === 1 ? 'día seguido' : 'días seguidos'}</h3></div>
        <div class="racha-papeletas" title="Papeletas ganadas con la racha"><b>${d.ganadas}/${r.max}</b><small>papeletas</small></div>
      </div>
      <div class="racha-track" role="img" aria-label="${lleno} de ${r.cada} días para la próxima papeleta">${cuadros}<span class="racha-premio" aria-hidden="true">+1</span></div>
      <p class="racha-texto">${pista(d)}</p>
      ${perdon}
      <div class="racha-acc">${accion}</div>
      <small class="racha-mejor">Mejor racha: ${d.mejor} · Días reclamados: ${d.totalDias}</small>
    </div>`;
  }

  async function montar(el) {
    if (!el) return;
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="racha-card cargando"><p class="racha-kicker">Racha diaria</p><p class="racha-texto">Cargando tu racha…</p></div>';
    let d;
    try { d = await pedir('GET'); } catch (e) { el.innerHTML = `<div class="racha-card"><p class="racha-texto">${esc(e.message)}</p></div>`; return; }
    if (d.anonimo) { el.innerHTML = tarjeta(null, true); return; }
    marcarHecha(d);
    el.innerHTML = tarjeta(d);
    el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-reclamar]');
      if (!b) return;
      b.disabled = true;
      b.textContent = 'Reclamando…';
      try {
        const n = await pedir('POST');
        if (n.errorTexto) { DX.toast(n.errorTexto, 'error'); el.innerHTML = tarjeta(n); return; }
        marcarHecha(n);
        el.innerHTML = tarjeta(n);
        el.querySelector('.racha-card').classList.add('recien');
        document.querySelectorAll('.racha-pendiente').forEach((x) => x.classList.remove('racha-pendiente'));
        if (n.papeleta) DX.toast('¡+1 papeleta para el sorteo por tu racha!', 'success');
        else if (n.perdonUsado) DX.toast('Racha salvada con el perdón de esta semana.', 'success');
        else if (!n.yaHecho) DX.toast(`Día reclamado. Llevas ${n.actual} ${n.actual === 1 ? 'día' : 'días'}.`, 'success');
      } catch (e) {
        DX.toast(e.message, 'error');
        b.disabled = false;
        b.textContent = 'Reclamar el día';
      }
    });
  }

  /** Punto en el menú de la cuenta si hoy aún no has reclamado (una consulta al día como mucho). */
  async function aviso() {
    const p = await DX.promo;
    if (!p || !p.publica || hechaHoyLocal()) return;
    let d;
    try { d = await pedir('GET'); } catch (e) { return; }
    if (d.anonimo) return;
    marcarHecha(d);
    const req = d.requisitos || {};
    if (d.hoyHecho || !req.inscrito || !req.enDiscord || req.descalificada) return;
    const chip = document.querySelector('.account-chip');
    if (chip) chip.classList.add('racha-pendiente');
    const links = document.querySelector('.account-dropdown-links');
    if (links && !links.querySelector('[data-racha-link]')) {
      const a = document.createElement('a');
      a.href = '/inscripcion#racha';
      a.dataset.rachaLink = '';
      a.className = 'racha-pendiente';
      a.textContent = d.actual ? `Reclama hoy · racha de ${d.actual}` : 'Empieza tu racha hoy';
      links.prepend(a);
    }
  }

  window.DXRacha = { montar, aviso };
})();
