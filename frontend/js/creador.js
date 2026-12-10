/* ==========================================================================
   creador.js · /creador: Creador Xtremo. Bases y estado de las postulaciones;
   si eres creador, tu enlace de invitación y lo que ha traído.
   ========================================================================== */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const root = document.getElementById('creador-root');
  if (!root) return;

  async function markdown(texto) {
    if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
    if (window.marked && window.DOMPurify) return window.DOMPurify.sanitize(window.marked.parse(String(texto || '')));
    return String(texto || '').split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('');
  }

  function panelCreador(c) {
    return `
      <div class="pg-wrap" style="margin-bottom:44px">
        <div class="pg-card destacada">
          <span class="pg-kicker">Tu panel de creador${c.fundador ? ' · Fundador' : ''}</span>
          <h2>Hola, ${esc(c.nombre)}</h2>
          <p>Comparte este enlace en tus vídeos y directos. Cada persona que se inscriba con él cuenta para ti.</p>
          <div class="pg-enlace"><code id="cr-enlace">${esc(c.enlace)}</code><button class="btn btn-accent btn-sm" type="button" data-copiar>Copiar</button></div>
          <p class="pg-nota">Código: <b>${esc(c.codigo)}</b>. Si quieres otro, pídeselo al staff.</p>
        </div>
        <div class="pg-card">
          <span class="pg-kicker">Lo que has traído</span>
          <div class="pg-nums">
            <div class="pg-num"><b>${(c.visitas || 0).toLocaleString('es-ES')}</b><small>visitas</small></div>
            <div class="pg-num acento"><b>${(c.inscritos_validos || 0).toLocaleString('es-ES')}</b><small>inscritos</small></div>
          </div>
          <p class="pg-nota">${c.mc ? `Tu capa de ${c.fundador ? 'Fundador y la de ' : ''}Creador sale en el launcher con la cuenta <b>${esc(c.mc)}</b>.` : 'Vincula tu cuenta de Minecraft en el launcher (o pídele al staff que ponga tu nick) para recibir tu capa.'}</p>
        </div>
      </div>`;
  }

  async function cargar() {
    const [me, info] = await Promise.all([DX.me, fetch('/api/creador/info').then((r) => r.json()).catch(() => null)]);
    const yo = me && me.user ? await fetch('/api/creador/yo', { credentials: 'include' }).then((r) => r.json()).catch(() => null) : null;
    const c = yo && yo.creador;
    const abierto = info && info.abierto;
    const cta = c
      ? ''
      : abierto
        ? '<div class="pg-acc" style="margin:26px 0 8px"><a class="btn btn-primary" href="/comunidad?puesto=creador#postular">Postularme como Creador</a></div>'
        : '<p class="pg-aviso" style="max-width:760px;margin:0 0 26px"><b>Postulaciones cerradas por ahora.</b> Síguenos en las redes o en el Discord para saber cuándo abrimos.</p>';
    const fund = info && info.fundadores && info.fundadores.length
      ? `<h2 class="pg-h">Creadores fundadores</h2><div class="pg-acc">${info.fundadores
          .map((f) => (f.canal ? `<a class="btn btn-ghost btn-sm" href="${esc(f.canal)}" target="_blank" rel="noopener nofollow">${esc(f.nombre)}</a>` : `<span class="btn btn-ghost btn-sm">${esc(f.nombre)}</span>`))
          .join('')}</div>`
      : '';
    root.innerHTML = `${c ? panelCreador(c) : ''}${cta}<article class="pg-texto" id="cr-bases"><p class="pg-nota">Cargando…</p></article>${fund}`;
    document.getElementById('cr-bases').innerHTML = info ? await markdown(info.bases) : '<p>No se pudieron cargar las bases.</p>';
    const copiar = root.querySelector('[data-copiar]');
    if (copiar) {
      copiar.addEventListener('click', async () => {
        const t = document.getElementById('cr-enlace').textContent;
        try { await navigator.clipboard.writeText(t); DX.toast('Enlace copiado.', 'ok'); } catch (e) { DX.toast(t, 'info'); }
      });
    }
  }
  cargar();
})();
