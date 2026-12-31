/* ==========================================================================
   admin-juego.js · Panel > Juego: Jugadores, Reportes, Informes de fallo y
   Encuestas. Lo mismo que ve el staff en el launcher, pero desde la web.
   Lo registra admin.js: window.DXPanelJuego.{jugadores,reportes,informes,encuestas}(view, alive, ctx)
   ========================================================================== */
(function () {
  const C = window.DXCharts;
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const nf = C.nf;
  const face = (n, s) => `https://vzge.me/face/${s || 64}/${encodeURIComponent(n || 'steve')}`;
  const horas = (min) => {
    const m = Number(min) || 0;
    return m < 60 ? `${m} min` : `${nf(m / 60, m < 600 ? 1 : 0)} h`;
  };
  const SANC = { ban: ['Ban', 'badge-danger'], mute: ['Mute', 'badge-warn'], kick: ['Kick', 'badge-warn'], warn: ['Warn', 'badge-accent'], other: ['Otro', ''] };
  const diasClaves = (n) => {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      out.push({ k: d.toISOString().slice(0, 10), l: d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) });
    }
    return out;
  };

  /* =====================================================================
     JUGADORES
     ===================================================================== */
  let orden = 'reciente';
  let busqueda = '';
  let turnoJug = 0; // si se escribe rápido, solo pinta la última respuesta
  async function jugadores(view, alive, ctx) {
    const turno = ++turnoJug;
    const data = await ctx.api(`/api/admin/juego/jugadores?orden=${orden}&q=${encodeURIComponent(busqueda)}`);
    if (!alive() || turno !== turnoJug) return;
    const antes = view.querySelector('#jg-q');
    const escribiendo = !!antes && document.activeElement === antes;
    const texto = escribiendo ? antes.value : busqueda; // lo tecleado mientras cargaba no se pierde
    const r = data.resumen || {};
    const con = data.conectados;
    const enLinea = new Set(con ? Object.values(con).flat().map((n) => String(n).toLowerCase()) : []);
    const total = con ? Object.values(con).reduce((a, l) => a + (Array.isArray(l) ? l.length : 0), 0) : 0;
    const srv = data.servidor || {};
    view.innerHTML = `
      ${ctx.head('Jugadores', 'Quién juega, cuánto y desde cuándo. Los minutos los suma el proxy cada 5 minutos; quien está en vanish no aparece.', `<button type="button" class="btn btn-ghost btn-sm" data-act="ficha">${ctx.icon('search')}Buscar ficha</button>`, 'game', 'Juego')}
      <div class="grid-12">
        <section class="panel c-8">
          <div class="ph"><span class="ph-ico">${ctx.icon('server')}</span><h2>Conectados ahora</h2>
            <span class="ph-r"><span class="live-pill"><span class="live-dot${con ? (total ? '' : ' off') : ' warn'}"></span><b>${con ? nf(total) : '·'}</b><span class="lp-txt">${con ? 'jugando' : 'sin señal de la red'}</span></span></span></div>
          ${con
            ? `<div class="srv">${Object.entries(con)
                .map(([k, l]) => `<div class="srv-row" style="flex-wrap:wrap"><span class="live-dot${l.length ? '' : ' off'}"></span><div><b>${esc(k)}</b><small> · ${nf(l.length)} ${l.length === 1 ? 'jugador' : 'jugadores'}</small></div>
                  ${l.length ? `<div class="srv-names" style="flex-basis:100%">${l.slice(0, 60).map((n) => `<span data-ficha="${esc(n)}" style="cursor:pointer"><img src="${face(n, 32)}" alt="" loading="lazy">${esc(n)}</span>`).join('')}</div>` : ''}</div>`)
                .join('')}</div>`
            : '<p class="panel-sub">El proxy no ha mandado la lista en los últimos 12 minutos: la red está apagada o sin conexión.</p>'}
        </section>
        <section class="panel c-4">
          <div class="ph"><span class="ph-ico">${ctx.icon('shield')}</span><h2>Estado del Desafío</h2></div>
          <div class="facts" style="grid-template-columns:1fr 1fr">
            <div><small>Desafío</small><b>${srv.desafio === 'abierto' ? '<span class="badge badge-ok">Abierto</span>' : srv.desafio === 'cerrado' ? '<span class="badge badge-warn">Cerrado</span>' : esc(srv.desafio || '?')}</b></div>
            <div><small>Acceso</small><b>${srv.acceso === 'todos' ? 'Todos' : srv.acceso === 'pase' ? 'Pase Xtremo+ y staff' : 'Solo staff'}</b></div>
          </div>
          ${srv.previsto ? `<p class="panel-sub">Previsto: ${esc(srv.previsto)}</p>` : ''}
          <div class="ph" style="margin:16px 0 10px"><h2 style="font-size:13px">Staff conectado</h2><small class="ph-r">${nf((data.staffOnline || []).length)}</small></div>
          ${(data.staffOnline || []).length
            ? `<div class="srv-names">${data.staffOnline.map((s) => `<span title="${esc(s.servidor || '')}${s.vanish ? ' · vanish' : ''}${s.modo_staff ? ' · modo staff' : ''}"><img src="${face(s.nombre, 32)}" alt="">${esc(s.nombre)}${s.vanish ? ' 👻' : ''}</span>`).join('')}</div>`
            : '<p class="panel-sub">Nadie del staff en la red.</p>'}
        </section>
      </div>
      <div class="kpis mt">
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('users')}</span><span class="kpi-label">Jugadores</span></span><span class="kpi-value" data-to="${Number(r.total) || 0}"></span><span class="kpi-sub">han entrado alguna vez</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('pulse')}</span><span class="kpi-label">Activos 24 h</span></span><span class="kpi-value" data-to="${Number(r.activos1) || 0}"></span><span class="kpi-sub">${nf(r.activos7)} en 7 días</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('star')}</span><span class="kpi-label">Nuevos 7 días</span></span><span class="kpi-value" data-to="${Number(r.nuevos7) || 0}"></span><span class="kpi-sub">primera vez en el servidor</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('clock')}</span><span class="kpi-label">Horas jugadas</span></span><span class="kpi-value" data-to="${Math.round((Number(r.minutos) || 0) / 60)}"></span><span class="kpi-sub">entre todos</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('link')}</span><span class="kpi-label">Vinculados al launcher</span></span><span class="kpi-value" data-to="${Number(r.vinculados) || 0}"></span><span class="kpi-sub">${r.vinculados ? Math.round(((r.premium || 0) / r.vinculados) * 100) : 0}% con Minecraft comprado</span></div>
      </div>
      <section class="panel"><div class="ph"><span class="ph-ico">${ctx.icon('poll')}</span><h2>Jugadores nuevos por día</h2><small class="ph-r">últimos 30 días</small></div><div id="jg-nuevos"></div></section>
      <div class="toolbar">${ctx.searchBox('jg-q', 'Buscar jugador…')}
        <div class="seg" id="jg-orden">${[['reciente', 'Recientes'], ['minutos', 'Más horas'], ['nuevos', 'Nuevos']].map(([k, l]) => `<button type="button" data-o="${k}" aria-pressed="${k === orden}">${l}</button>`).join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Jugador</th><th class="hide-sm">Clan</th><th class="num">Jugado</th><th>Última vez</th><th class="hide-sm">Cuenta web</th><th class="num hide-sm">Sanciones</th></tr></thead><tbody>
      ${(data.jugadores || []).length
        ? data.jugadores
            .map((j) => {
              const on = enLinea.has(String(j.nombre).toLowerCase());
              return `<tr class="clickable" data-ficha="${esc(j.nombre)}">
            <td><div class="cell-title"><img class="face" src="${face(j.uuid || j.nombre)}" alt="" loading="lazy"><div><b>${esc(j.nombre)}</b><small>desde ${esc(DX.formatDate(j.primera_vez, { dateStyle: 'medium' }))}</small></div></div></td>
            <td class="hide-sm">${j.clan_siglas ? `<span class="badge">[${esc(j.clan_siglas)}]</span> <span class="muted">${esc(j.clan_nombre || '')}</span>` : '<span class="muted">·</span>'}</td>
            <td class="num">${horas(j.minutos)}</td>
            <td>${on ? '<span class="badge badge-ok">En línea</span>' : `<span class="muted" title="${esc(DX.formatDate(j.ultima_real || j.ultima_vez))}">${esc(DX.relTime(j.ultima_real || j.ultima_vez || j.primera_vez))}</span>`}${j.ultimo_servidor ? ` <small class="muted">· ${esc(j.ultimo_servidor)}</small>` : ''}</td>
            <td class="hide-sm">${j.discord ? `${esc(j.discord)}${j.premium ? ' <span class="badge badge-accent">premium</span>' : ''}` : '<span class="muted">sin vincular</span>'}</td>
            <td class="num hide-sm">${j.sanciones ? `<span class="badge badge-danger">${nf(j.sanciones)}</span>` : '0'}</td></tr>`;
            })
            .join('')
        : `<tr><td colspan="6"><div class="empty-state">${busqueda ? 'Ningún jugador coincide.' : 'Todavía no ha entrado nadie al servidor.'}</div></td></tr>`}
      </tbody></table></div>`;
    C.countUp(view);
    const porDia = new Map((data.nuevosPorDia || []).map((x) => [x.d, x.n]));
    C.columns(view.querySelector('#jg-nuevos'), diasClaves(30).map((c) => ({ label: c.l, value: porDia.get(c.k) || 0 })), { height: 110, maxLabels: 10, empty: 'Nadie nuevo en los últimos 30 días.' });
    const q = view.querySelector('#jg-q');
    q.value = texto;
    const recargar = () => jugadores(view, alive, ctx).catch((err) => DX.toast(err.message, 'error'));
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        busqueda = q.value.trim();
        recargar();
      }, 350);
    });
    view.querySelector('#jg-orden').addEventListener('click', (e) => {
      const b = e.target.closest('[data-o]');
      if (!b) return;
      orden = b.dataset.o;
      recargar();
    });
    view.onclick = (e) => {
      const f = e.target.closest('[data-ficha]');
      if (f) ficha(f.dataset.ficha, ctx);
    };
    view.querySelector('[data-act="ficha"]').addEventListener('click', async () => {
      const n = await pedirNombre();
      if (n) ficha(n, ctx);
    });
    if (escribiendo) {
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
      if (texto.trim() !== busqueda) q.dispatchEvent(new Event('input'));
    }
  }

  function pedirNombre() {
    return new Promise((resolve) => {
      let ok = false;
      ctxDrawer({
        title: 'Ficha de un jugador',
        subtitle: 'Sanciones, reportes recibidos, cuenta web y tiempo jugado.',
        saveLabel: 'Ver ficha',
        body: `<div class="field"><label for="fj-n">Nombre de Minecraft</label><input id="fj-n" name="n" type="text" maxlength="16" autocomplete="off" placeholder="Steve123"></div>`,
        onSave(dr) {
          const n = dr.form.elements.n.value.trim();
          if (!/^[A-Za-z0-9_]{3,16}$/.test(n)) throw new Error('Nombre no válido (3 a 16: letras, números y _).');
          ok = true;
          setTimeout(() => resolve(n), 260);
        },
        onClose() {
          if (!ok) resolve(null);
        },
      });
    });
  }
  let ctxDrawer = null;

  async function ficha(nombre, ctx) {
    let d;
    try {
      d = await ctx.api(`/api/admin/juego/jugadores?nombre=${encodeURIComponent(nombre)}`);
    } catch (err) {
      DX.toast(err.message, 'error');
      return;
    }
    if (!d.existe) {
      DX.toast(`No hay nada de ${nombre}: nunca ha entrado, no tiene cuenta vinculada ni sanciones.`, 'info');
      return;
    }
    const j = d.jugador || {};
    ctx.drawer({
      title: d.nombre,
      subtitle: j.uuid ? `UUID ${j.uuid}` : 'Sin entrar todavía al servidor',
      wide: true,
      body: `
        <div style="display:flex;gap:18px;align-items:center;margin-bottom:18px">
          <img src="https://vzge.me/bust/160/${encodeURIComponent(j.uuid || d.nombre)}" alt="" style="width:110px;height:110px;image-rendering:pixelated;filter:drop-shadow(0 10px 24px rgba(55,214,180,.25))">
          <div class="facts" style="flex:1;margin:0">
            <div><small>Jugado</small><b>${horas(j.minutos)}</b></div>
            <div><small>Primera vez</small><b>${j.primera_vez ? esc(DX.formatDate(j.primera_vez, { dateStyle: 'medium' })) : '·'}</b></div>
            <div><small>Última conexión</small><b>${j.ultima_real || j.ultima_vez ? esc(DX.relTime(j.ultima_real || j.ultima_vez)) : '·'}</b></div>
            <div><small>Clan</small><b>${j.clan_siglas ? `[${esc(j.clan_siglas)}] ${esc(j.clan_nombre || '')}` : '·'}</b></div>
            <div><small>Cuenta web</small><b>${d.cuentaWeb ? `${esc(d.cuentaWeb.username || '?')}${d.cuentaWeb.premium ? ' · premium' : ''}` : 'sin vincular'}</b></div>
            <div><small>Inscripción</small><b>${d.inscripcion ? (d.inscripcion.descalificada ? 'descalificada' : esc(DX.relTime(d.inscripcion.created_at))) : 'no inscrito'}</b></div>
          </div>
        </div>
        <div class="ph"><span class="ph-ico">${ctx.icon('gavel')}</span><h2>Sanciones</h2><small class="ph-r">${nf(d.sanciones.length)}</small></div>
        ${d.sanciones.length ? `<ul class="timeline">${d.sanciones.map((s) => `<li><span class="badge ${(SANC[s.type] || SANC.other)[1]}">${(SANC[s.type] || SANC.other)[0]}</span> ${s.revocada_at ? '<span class="badge">revocada</span>' : ''} <b>${esc(s.reason || 'Sin motivo')}</b><small>${esc(s.staff_name || '?')} · ${esc(DX.relTime(s.created_at))}${s.origen === 'juego' ? ' · en el juego' : ' · desde la web'}${s.servidor ? ' · ' + esc(s.servidor) : ''}${s.expires_at ? ' · hasta ' + esc(DX.formatDate(s.expires_at)) : ''}</small></li>`).join('')}</ul>` : '<p class="panel-sub">Sin sanciones.</p>'}
        <div class="ph" style="margin-top:20px"><span class="ph-ico">${ctx.icon('flag')}</span><h2>Reportes recibidos</h2><small class="ph-r">${nf(d.reportes.length)}</small></div>
        ${d.reportes.length ? `<ul class="timeline">${d.reportes.map((r) => `<li><span class="badge ${r.estado === 'abierto' ? 'badge-warn' : ''}">${esc(r.estado)}</span> <b>${esc(r.motivo)}</b>${r.detalle ? ` · ${esc(r.detalle)}` : ''}<small>de ${esc(r.autor_nombre || '?')} · ${esc(DX.relTime(r.created_at))}</small></li>`).join('')}</ul>` : '<p class="panel-sub">Nadie lo ha reportado.</p>'}`,
    });
  }

  /* =====================================================================
     REPORTES
     ===================================================================== */
  let repFiltro = 'abierto';
  let turnoRep = 0;
  const REP = { abierto: ['Abierto', 'badge-warn'], revisado: ['Revisado', 'badge-ok'], descartado: ['Descartado', ''] };
  async function reportes(view, alive, ctx) {
    const turno = ++turnoRep;
    const data = await ctx.api(`/api/admin/juego/reportes?estado=${repFiltro}`);
    if (!alive() || turno !== turnoRep) return;
    const c = data.cuentas || {};
    ctx.app.setCount('reportes', c.abierto || 0, true);
    const lista = data.reportes || [];
    view.innerHTML = `
      ${ctx.head('Reportes', 'Lo que reportan los jugadores desde el launcher. Al marcarlo o responder, el autor lo ve en "Tus reportes" con un aviso.', '', 'flag', 'Juego')}
      <div class="grid-12">
        <div class="c-8">
          <div class="toolbar"><div class="seg" id="rp-f">${[['abierto', `Abiertos (${nf(c.abierto)})`], ['revisado', `Revisados (${nf(c.revisado)})`], ['descartado', `Descartados (${nf(c.descartado)})`], ['todos', 'Todos']]
            .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${k === repFiltro}">${l}</button>`)
            .join('')}</div></div>
          <div id="rp-list">${lista.length
            ? lista
                .map((r, i) => `<article class="report" data-id="${r.id}" style="--i:${i}">
              <img src="${face(r.objetivo)}" alt="" loading="lazy">
              <div><h3>${esc(r.objetivo)} <span class="badge badge-accent">${esc(r.motivo)}</span></h3>
                ${r.detalle ? `<p>${esc(r.detalle)}</p>` : ''}
                <small>de <b>${esc(r.autor_nombre || '?')}</b> · ${esc(DX.relTime(r.created_at))}${r.revisado_por ? ` · ${esc((REP[r.estado] || [r.estado])[0].toLowerCase())} por ${esc(r.revisado_por)}` : ''}</small>
                ${r.respuesta ? `<div class="resp"><b>${esc(r.respuesta_por || 'Staff')}:</b> ${esc(r.respuesta)}</div>` : ''}</div>
              <span class="badge ${(REP[r.estado] || ['', ''])[1]}">${esc((REP[r.estado] || [r.estado])[0])}</span></article>`)
                .join('')
            : `<div class="empty-state">${repFiltro === 'abierto' ? '¡Nada pendiente! No hay reportes abiertos.' : 'No hay reportes aquí.'}</div>`}</div>
        </div>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${ctx.icon('poll')}</span><h2>Motivos</h2><small class="ph-r">30 días</small></div>
          ${C.bars((data.porMotivo || []).map((m) => ({ label: esc(m.k), value: m.n, color: '#f0b03d' })), { empty: 'Sin reportes en 30 días.' })}</section>
      </div>`;
    view.querySelector('#rp-f').addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      repFiltro = b.dataset.f;
      reportes(view, alive, ctx).catch((err) => DX.toast(err.message, 'error'));
    });
    view.querySelector('#rp-list').addEventListener('click', (e) => {
      const a = e.target.closest('[data-id]');
      if (a) abrirReporte(lista.find((r) => String(r.id) === a.dataset.id), ctx);
    });
  }

  function abrirReporte(r, ctx) {
    if (!r) return;
    let estado = r.estado;
    ctx.drawer({
      title: `Reporte a ${r.objetivo}`,
      subtitle: `#${r.id} · de ${r.autor_nombre || '?'} · ${DX.relTime(r.created_at)}`,
      saveLabel: 'Guardar',
      body: `
        <div class="qa"><b>Motivo</b><div>${esc(r.motivo)}</div></div>
        ${r.detalle ? `<div class="qa"><b>Lo que cuenta</b><div>${esc(r.detalle)}</div></div>` : ''}
        <span class="field-label">Estado</span>
        <div class="quick" id="rp-e">${Object.entries(REP).map(([k, [l]]) => `<button type="button" class="chip" data-e="${k}" aria-pressed="${k === estado}">${l}</button>`).join('')}</div>
        <div class="field"><label for="rp-r">Respuesta para quien reportó</label><textarea id="rp-r" name="respuesta" maxlength="1000" style="font-family:var(--f-body)" placeholder="La verá en su launcher. Vacío = sin respuesta.">${esc(r.respuesta || '')}</textarea></div>
        <button type="button" class="btn btn-ghost btn-sm" data-ficha>${ctx.icon('search')}Ver la ficha de ${esc(r.objetivo)}</button>`,
      onOpen(dr) {
        dr.form.querySelector('#rp-e').addEventListener('click', (e) => {
          const b = e.target.closest('[data-e]');
          if (!b) return;
          estado = b.dataset.e;
          dr.form.querySelectorAll('#rp-e [data-e]').forEach((x) => x.setAttribute('aria-pressed', x === b));
          dr.markDirty();
        });
        dr.form.querySelector('[data-ficha]').addEventListener('click', () => {
          dr.forceClose();
          ficha(r.objetivo, ctx);
        });
      },
      async onSave(dr) {
        const respuesta = dr.form.elements.respuesta.value;
        const body = { id: r.id };
        if (estado !== r.estado) body.estado = estado;
        if (respuesta.trim() !== (r.respuesta || '')) body.respuesta = respuesta;
        if (Object.keys(body).length === 1) return;
        await ctx.api('/api/admin/juego/reportes', { method: 'POST', body });
        DX.toast('Reporte actualizado.');
        ctx.app.rerender();
      },
    });
  }

  /* =====================================================================
     INFORMES DE FALLO
     ===================================================================== */
  async function informes(view, alive, ctx) {
    const data = await ctx.api('/api/admin/juego/informes');
    if (!alive()) return;
    const lista = data.informes || [];
    const semana = lista.filter((x) => Date.now() - (DX.parseDate(x.created_at) || 0) < 7 * 86400000).length;
    const porDia = new Map((data.porDia || []).map((x) => [x.d, x.n]));
    view.innerHTML = `
      ${ctx.head('Informes de fallo', 'Cuando el juego se cierra con un error, el launcher manda los registros. Sirven para encontrar mods, versiones o equipos que dan problemas.', '', 'bug', 'Juego')}
      <div class="kpis">
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('bug')}</span><span class="kpi-label">Últimos 7 días</span></span><span class="kpi-value" data-to="${semana}"></span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('history')}</span><span class="kpi-label">Últimos 30 días</span></span><span class="kpi-value" data-to="${[...porDia.values()].reduce((a, b) => a + b, 0)}"></span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('users')}</span><span class="kpi-label">Jugadores afectados</span></span><span class="kpi-value" data-to="${new Set(lista.map((x) => x.nombre).filter(Boolean)).size}"></span><span class="kpi-sub">en los últimos ${nf(lista.length)} informes</span></div>
      </div>
      <div class="grid-12">
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('poll')}</span><h2>Por día</h2><small class="ph-r">30 días</small></div><div id="if-dias"></div></section>
        <section class="panel c-3"><div class="ph"><h2>Versión del launcher</h2></div>${C.bars((data.versiones || []).map((v) => ({ label: esc(v.k), value: v.n, color: '#ff9d9d' })), { empty: 'Sin informes.' })}</section>
        <section class="panel c-3"><div class="ph"><h2>Sistema</h2></div>${C.bars((data.sistemas || []).map((v) => ({ label: esc(v.k), value: v.n, color: '#7cc4ff' })), { empty: 'Sin informes.' })}</section>
      </div>
      <div class="table-wrap mt"><table class="table"><thead><tr><th>Jugador</th><th>Resumen</th><th class="hide-sm">Launcher</th><th class="hide-sm">Sistema</th><th class="hide-sm">Fecha</th></tr></thead><tbody>
      ${lista.length
        ? lista
            .map((x) => `<tr class="clickable" data-id="${x.id}"><td><div class="cell-title" style="min-width:150px"><img class="face" src="${face(x.nombre)}" alt="" loading="lazy"><b>${esc(x.nombre || '?')}</b></div></td>
          <td class="muted" style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.resumen || '')}</td>
          <td class="hide-sm"><code>${esc(x.version_launcher || '?')}</code></td><td class="hide-sm muted">${esc(x.sistema || '?')}</td>
          <td class="hide-sm muted" title="${esc(DX.formatDate(x.created_at))}">${esc(DX.relTime(x.created_at))}</td></tr>`)
            .join('')
        : '<tr><td colspan="5"><div class="empty-state">Ningún informe de fallo. ¡Bien!</div></td></tr>'}
      </tbody></table></div>`;
    C.countUp(view);
    C.columns(view.querySelector('#if-dias'), diasClaves(30).map((c) => ({ label: c.l, value: porDia.get(c.k) || 0 })), { height: 120, maxLabels: 8, empty: 'Ningún fallo en 30 días.' });
    view.querySelector('tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (tr) abrirInforme(lista.find((x) => String(x.id) === tr.dataset.id), ctx);
    });
  }

  async function abrirInforme(x, ctx) {
    if (!x) return;
    const dr = ctx.drawer({
      title: `Informe #${x.id} · ${x.nombre || '?'}`,
      subtitle: `${x.version_launcher || '?'} · ${x.sistema || '?'} · ${DX.formatDate(x.created_at)}${x.tamano ? ` · ${nf(x.tamano / 1024, 1)} KB` : ''}`,
      wide: true,
      body: `<div class="quick"><button type="button" class="btn btn-ghost btn-sm" data-copy>${ctx.icon('copy')}Copiar</button><button type="button" class="btn btn-ghost btn-sm" data-dl>${ctx.icon('download')}Descargar .txt</button></div><pre class="pre" id="if-txt">Cargando…</pre>`,
    });
    if (!dr) return;
    let texto = '';
    try {
      const res = await fetch(`/api/admin/juego/informes?id=${x.id}`, { credentials: 'include' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
      texto = await res.text();
      dr.form.querySelector('#if-txt').textContent = texto;
    } catch (err) {
      dr.form.querySelector('#if-txt').textContent = err.message;
    }
    dr.form.querySelector('[data-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(texto); DX.toast('Copiado.'); } catch (e) { DX.toast('No se pudo copiar.', 'error'); }
    });
    dr.form.querySelector('[data-dl]').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }));
      a.download = `informe-${x.id}-${x.nombre || 'jugador'}.txt`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
  }

  /* =====================================================================
     ENCUESTAS
     ===================================================================== */
  async function encuestas(view, alive, ctx) {
    const data = await ctx.api('/api/admin/juego/encuestas');
    if (!alive()) return;
    const lista = data.encuestas || [];
    const puede = data.puedeGestionar;
    view.innerHTML = `
      ${ctx.head('Encuestas', 'Encuestas que los jugadores votan desde el launcher (un voto por cuenta, se puede cambiar mientras esté abierta).', puede ? `<button type="button" class="btn btn-accent btn-sm" data-act="new">${ctx.icon('plus')}Nueva encuesta</button>` : '', 'poll', 'Juego')}
      <div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">${lista.length
        ? lista
            .map((e, i) => {
              const total = e.votos.reduce((a, b) => a + b, 0);
              const max = Math.max(...e.votos);
              return `<article class="card" style="--i:${i}"><div class="card-body" style="gap:12px">
                <div style="display:flex;gap:8px;align-items:center">${e.abierta ? '<span class="badge badge-ok">Abierta</span>' : '<span class="badge">Cerrada</span>'}<small class="muted" style="margin-left:auto;font-size:12px">${nf(total)} votos · ${esc(DX.relTime(e.fecha))}</small></div>
                <h3>${esc(e.pregunta)}</h3>
                <div class="poll">${e.opciones.map((o, k) => `<div class="poll-opt${total && e.votos[k] === max ? ' win' : ''}" style="--w:${total ? ((e.votos[k] / total) * 100).toFixed(1) : 0}%"><span>${esc(o)}</span><b>${total ? Math.round((e.votos[k] / total) * 100) : 0}% · ${nf(e.votos[k])}</b></div>`).join('')}</div>
                <div class="card-meta"><span>por ${esc(e.creadaPor || '?')}</span>${puede ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-left:auto" data-toggle="${e.id}" data-abierta="${e.abierta ? 0 : 1}">${e.abierta ? 'Cerrar' : 'Reabrir'}</button>` : ''}</div>
              </div></article>`;
            })
            .join('')
        : '<div class="empty-state">Todavía no hay encuestas.</div>'}</div>`;
    view.onclick = async (ev) => {
      const b = ev.target.closest('[data-toggle]');
      if (!b) return;
      try {
        await ctx.api('/api/admin/juego/encuestas', { method: 'POST', body: { id: Number(b.dataset.toggle), abierta: b.dataset.abierta === '1' } });
        DX.toast(b.dataset.abierta === '1' ? 'Encuesta reabierta.' : 'Encuesta cerrada.');
        ctx.app.rerender();
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    };
    const nb = view.querySelector('[data-act="new"]');
    if (nb) nb.addEventListener('click', () => nuevaEncuesta(ctx));
  }

  function nuevaEncuesta(ctx) {
    const fila = (v) => `<div class="pz-q" style="display:flex;gap:8px;margin-bottom:8px"><input type="text" class="input" data-op maxlength="80" value="${esc(v || '')}" placeholder="Opción"><button type="button" class="icon-btn danger" data-quita aria-label="Quitar">${ctx.icon('trash')}</button></div>`;
    ctx.drawer({
      title: 'Nueva encuesta',
      subtitle: 'Sale en el launcher de todos los jugadores en unos minutos.',
      saveLabel: 'Publicar',
      body: `<div class="field"><label for="en-p">Pregunta</label><input id="en-p" name="pregunta" type="text" maxlength="200" placeholder="¿Qué evento queréis el finde?"></div>
        <div class="field"><span class="field-label">Opciones (de 2 a 6)</span><div id="en-ops">${fila()}${fila()}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-anade style="align-self:flex-start">${ctx.icon('plus')}Añadir opción</button></div>`,
      onOpen(dr) {
        const ops = dr.form.querySelector('#en-ops');
        dr.form.querySelector('[data-anade]').addEventListener('click', () => {
          if (ops.children.length >= 6) return DX.toast('Máximo 6 opciones.', 'info');
          ops.insertAdjacentHTML('beforeend', fila());
          ops.lastElementChild.querySelector('input').focus();
        });
        ops.addEventListener('click', (e) => {
          if (e.target.closest('[data-quita]') && ops.children.length > 2) e.target.closest('.pz-q').remove();
        });
      },
      async onSave(dr) {
        const pregunta = dr.form.elements.pregunta.value.trim();
        const opciones = Array.from(dr.form.querySelectorAll('[data-op]')).map((x) => x.value.trim()).filter(Boolean);
        if (pregunta.length < 5) throw new Error('Escribe la pregunta.');
        if (opciones.length < 2) throw new Error('Pon al menos dos opciones.');
        await ctx.api('/api/admin/juego/encuestas', { method: 'POST', body: { pregunta, opciones } });
        DX.toast('Encuesta publicada.');
        ctx.app.rerender();
      },
    });
  }

  window.DXPanelJuego = {
    jugadores: (v, a, ctx) => ((ctxDrawer = ctx.drawer), jugadores(v, a, ctx)),
    reportes,
    informes,
    encuestas,
    ficha,
  };
})();
