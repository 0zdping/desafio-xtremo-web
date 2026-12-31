/* ==========================================================================
   sorteo.js · /sorteo: bases, contador hacia la meta y mis papeletas.
   Mientras la campaña no es pública, solo el staff que la revisa la ve
   (como vista previa, con los datos del panel).
   ========================================================================== */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const root = document.getElementById('sorteo-root');
  if (!root) return;

  async function markdown(texto) {
    if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
    if (window.marked && window.DOMPurify) return window.DOMPurify.sanitize(window.marked.parse(String(texto || '')));
    return String(texto || '').split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('');
  }

  async function cargar() {
    const [me, pub] = await Promise.all([DX.me, fetch('/api/sorteo').then((r) => r.json()).catch(() => ({ publica: false }))]);
    const user = me && me.user;
    let datos = pub;
    let vistaPrevia = false;
    if (!pub.publica && user && (DX.hasPerm(user, 'promo.manage') || DX.hasPerm(user, 'sorteo.manage'))) {
      const adm = await fetch('/api/admin/promo', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (adm) {
        const a = adm.ajustes;
        datos = { publica: true, apertura: a.apertura, meta: a.meta, maxReferidos: a.maxReferidos, bases: a.basesSorteo, inscritos: (adm.resumen && adm.resumen.validas) || 0 };
        vistaPrevia = true;
      }
    }
    if (!datos.publica) {
      root.innerHTML = '<div class="pg-vacio"><h2>El sorteo todavía no está abierto</h2><p>Lo anunciaremos en el Discord y en las redes del Desafío.</p><a class="btn btn-discord" href="/invite" target="_blank" rel="noopener">Unirme al Discord</a></div>';
      return;
    }
    // Dentro de /inscripcion solo hacen falta las bases: el contador y las
    // papeletas ya salen arriba, en la propia inscripción.
    if (root.dataset.solo === 'bases') {
      root.innerHTML = `<article class="pg-texto" id="so-bases"></article>
        <p class="pg-aviso" style="max-width:760px;margin-top:26px"><b>Aviso:</b> este sorteo lo organiza el equipo de Desafío Xtremo, un proyecto independiente. No está patrocinado, avalado ni administrado por Mojang, Microsoft, Discord, TikTok, YouTube ni Instagram, ni está asociado con ellos.</p>`;
      document.getElementById('so-bases').innerHTML = await markdown(datos.bases);
      const max = document.getElementById('so-max');
      if (max && datos.maxReferidos) max.textContent = datos.maxReferidos;
      return;
    }
    const mia = user ? await fetch('/api/inscripcion', { credentials: 'include' }).then((r) => r.json()).catch(() => null) : null;
    const pct = Math.min(100, Math.round(((datos.inscritos || 0) / (datos.meta || 1)) * 100));
    let tus;
    if (!user) {
      tus = `<p>Inicia sesión e inscríbete para conseguir tu primera papeleta.</p><div class="pg-acc"><a class="btn btn-primary" href="/inscripcion">Inscribirme</a></div>`;
    } else if (!mia || !mia.inscripcion) {
      tus = `<p>Todavía no estás inscrito. Inscribirte estando en el Discord te da tu primera papeleta.</p><div class="pg-acc"><a class="btn btn-primary" href="/inscripcion">Inscribirme</a></div>`;
    } else {
      const ins = mia.inscripcion;
      tus = `<div class="pg-nums"><div class="pg-num acento"><b>${ins.papeletas}</b><small>papeleta${ins.papeletas === 1 ? '' : 's'}</small></div>
        <div class="pg-num"><b>${Math.min(ins.invitados_validos, datos.maxReferidos)}/${datos.maxReferidos}</b><small>invitados válidos</small></div></div>
        ${mia.en_discord ? '' : '<p class="pg-nota">No estás en el Discord del Desafío: sin eso no tienes papeletas.</p>'}
        <div class="pg-acc"><a class="btn btn-ghost btn-sm" href="/inscripcion">Mi enlace para invitar</a></div>`;
    }
    root.innerHTML = `
      <div class="pg-wrap">
        <div class="pg-card destacada">
          ${datos.inscritos == null ? '' : `<span class="pg-kicker">Hacia ${(datos.meta || 0).toLocaleString('es-ES')} inscritos</span>
          <div class="meta">
            <div class="meta-cifras"><b>${(datos.inscritos || 0).toLocaleString('es-ES')}</b><span>${pct}%</span></div>
            <div class="meta-barra"><i style="--p:${pct}%"></i></div>
          </div>`}
          <span class="pg-kicker" style="margin-top:8px">Abrimos en</span>
          <div id="so-cuenta"></div>
          <p class="pg-nota">${esc(DX.fechaLocal(datos.apertura))}</p>
        </div>
        <div class="pg-card"><span class="pg-kicker">Tus papeletas</span>${tus}</div>
      </div>
      <h2 class="pg-h">Bases del sorteo</h2>
      <article class="pg-texto" id="so-bases"></article>
      <p class="pg-aviso" style="max-width:760px;margin-top:26px"><b>Aviso:</b> este sorteo lo organiza el equipo de Desafío Xtremo, un proyecto independiente. No está patrocinado, avalado ni administrado por Mojang, Microsoft, Discord, TikTok, YouTube ni Instagram, ni está asociado con ellos.</p>`;
    DX.cuentaAtras(document.getElementById('so-cuenta'), datos.apertura);
    document.getElementById('so-bases').innerHTML = await markdown(datos.bases);
    if (vistaPrevia) document.body.insertAdjacentHTML('beforeend', '<div class="preview-ribbon">Vista previa privada: la campaña todavía no es pública</div>');
  }
  cargar();
})();
