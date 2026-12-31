/* ==========================================================================
   admin.js · panel de staff (/admin.html), "centro de mando" (2026-12).
   Usa app-ui.js (shell, drawer, api), panel-ui.js (gráficos) y las secciones
   grandes en archivos propios: admin-stats.js (Estadísticas) y admin-juego.js
   (Jugadores, Reportes, Informes, Encuestas).
   Secciones: Resumen · Estadísticas · Anuncios, Equipo, Capas · Jugadores,
   Reportes, Informes, Encuestas, Juego limpio · Sanciones, Postulaciones ·
   Campaña, Sorteo, Creadores, Tienda · Uso de recursos, Rangos, Registro.
   Todo cambio se comprueba también en el servidor: los permisos de aquí solo
   deciden qué se enseña.
   ========================================================================== */
(function () {
  const DX = window.DX;
  const { api, drawer, shell, icon, denied } = window.DXApp;
  const C = window.DXCharts;
  const esc = DX.escapeHtml;
  const root = document.getElementById('app-root');
  let me = null;
  let app = null;
  const can = (k) => DX.hasPerm(me, k);
  const TZ = new Date().getTimezoneOffset();

  const slugify = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const num = (n) => (Number(n) || 0).toLocaleString('es-ES');
  // Igual que backend/lib/permissions.js, para no ofrecer lo que el servidor va a rechazar.
  const myRank = () => {
    const roles = (me && me.roles) || [];
    if (!roles.length) return -Infinity;
    if (roles.some((r) => r.is_locked)) return Infinity;
    return Math.max(...roles.map((r) => Number(r.position) || 0));
  };
  const isOwner = () => myRank() === Infinity;
  const canTouchRole = (r) => myRank() === Infinity || (!r.is_locked && (Number(r.position) || 0) < myRank());
  const canEditRole = (r) => !r.is_locked && canTouchRole(r);
  const canTouchUser = (u) => {
    if (myRank() === Infinity || String(u.id) === String(me.id)) return true;
    const ranks = (u.roles || []).map((ur) => rolesCache.find((r) => r.id === ur.id)).filter(Boolean);
    const theirs = ranks.some((r) => r.is_locked) ? Infinity : ranks.length ? Math.max(...ranks.map((r) => Number(r.position) || 0)) : -Infinity;
    return theirs < myRank();
  };
  // Una skin por nick puede fallar (cuenta renombrada, el servicio caído): bloque neutro.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && (img.classList.contains('face') || img.closest('.srv-names, .person-img, .report, .hbar-l')) && img.getAttribute('src') !== DX.defaultAvatar) {
      img.src = DX.defaultAvatar;
    }
  }, true);
  const hex6 = (c, fb) => {
    const v = DX.safeColor(c, fb || '#37d6b4');
    return /^#[0-9a-f]{3}$/i.test(v) ? '#' + v.slice(1).split('').map((x) => x + x).join('') : v.slice(0, 7);
  };
  const face = (m, size) => `https://vzge.me/face/${size || 64}/${encodeURIComponent(m.mc_uuid || m.mc_nick || 'steve')}`;
  const bust = (n, size) => `https://vzge.me/bust/${size || 128}/${encodeURIComponent(n || 'steve')}`;

  function head(title, sub, actions, ico, eyebrow) {
    return `<div class="view-head"><div>${eyebrow ? `<div class="vh-eyebrow">${esc(eyebrow)}</div>` : ''}<h1>${ico ? `<span class="vh-ico">${icon(ico)}</span>` : ''}${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="view-actions">${actions || ''}</div></div>`;
  }
  function searchBox(id, ph) {
    return `<label class="search-input">${icon('search')}<span class="sr-only">${esc(ph)}</span><input type="search" id="${id}" placeholder="${esc(ph)}" autocomplete="off"></label>`;
  }
  function emptyRow(cols, text) {
    return `<tr><td colspan="${cols}"><div class="empty-state">${esc(text)}</div></td></tr>`;
  }
  function charCounter(input, max) {
    const hint = input.parentElement.querySelector('.field-hint[data-count]');
    if (!hint) return;
    const upd = () => (hint.textContent = `${input.value.length}/${max}`);
    input.addEventListener('input', upd);
    upd();
  }
  const kpiBox = (label, value, ico, sub, extra) =>
    `<div class="kpi no-spark"${extra || ''}><span class="kpi-top"><span class="kpi-ico">${icon(ico)}</span><span class="kpi-label">${esc(label)}</span></span><span class="kpi-value">${value}</span>${sub ? `<span class="kpi-sub">${sub}</span>` : ''}</div>`;
  const to = (n) => `<span data-to="${Number(n) || 0}"></span>`;
  // Contexto que reciben las secciones de admin-stats.js y admin-juego.js.
  const ctx = () => ({ api, can, me, get app() { return app; }, drawer, icon, head, searchBox, esc, num, face });

  /* =====================================================================
     RESUMEN
     ===================================================================== */
  let countdownTimer = null;
  // El lobby en 3D detrás del saludo del Resumen. Un solo lienzo y un solo motor para todo el
  // panel: al volver al Resumen se reutiliza, y se para solo cuando no se ve.
  let mundoPanel = null;
  function montarMundo(hero) {
    if (!window.DXMundo || (navigator.connection && navigator.connection.saveData)) return;
    if (!mundoPanel) {
      const canvas = document.createElement('canvas');
      canvas.className = 'hero-mundo';
      canvas.setAttribute('aria-hidden', 'true');
      mundoPanel = { canvas, listo: false };
      hero.prepend(canvas);
      DXMundo.montar(canvas, { giro: 2.2, zoom: 0.62, alPerder: () => { mundoPanel.listo = false; canvas.closest('.hero')?.classList.remove('con-mundo'); }, lente: (asp) => (asp > 1.6 ? [0.52, -0.02] : [0, -0.3]) })
        .then(() => { mundoPanel.listo = true; canvas.closest('.hero')?.classList.add('con-mundo'); })
        .catch(() => { canvas.remove(); });
      return;
    }
    hero.prepend(mundoPanel.canvas);
    if (mundoPanel.listo) hero.classList.add('con-mundo');
  }

  async function renderOverview(view, alive) {
    const d = await api(`/api/admin/resumen?tz=${TZ}`);
    if (!alive()) return;
    const ahora = new Date();
    const h = ahora.getHours();
    const hello = h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
    const escena = h < 9 ? 'lobby' : h < 17 ? 'isla' : h < 21 ? 'atardecer' : 'lobby2';
    const p = d.pendientes || {};
    const web = d.web;
    const j = d.juego || {};
    const camp = d.campana;
    setPendientes(p);

    // visitantes de los últimos 14 días (días UTC, como los resúmenes del servidor)
    const hoyUTC = (web && web.hoy) || new Date().toISOString().slice(0, 10);
    const dias = [];
    for (let i = 13; i >= 0; i--) {
      const x = new Date(Date.parse(hoyUTC + 'T12:00:00Z') - i * 86400000);
      dias.push({ k: x.toISOString().slice(0, 10), l: x.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }), d: x });
    }
    const W = new Map(((web && web.dias) || []).map((r) => [r.d, r]));
    const I = new Map(((camp && camp.dias) || []).map((r) => [r.d, r.n]));
    const hoy = W.get(dias[13].k) || { uv: 0, pv: 0 };
    const ayer = W.get(dias[12].k) || { uv: 0, pv: 0 };

    const stat = (href, ic, val, label) => `<a class="hero-stat" href="${href}">${icon(ic)}<b>${val}</b>${esc(label)}</a>`;
    const heroStats = [
      web ? stat('#estadisticas', 'pulse', `${num(web.ahora)}`, 'en la web ahora') : '',
      web ? stat('#estadisticas', 'users', num(hoy.uv), 'visitantes hoy') : '',
      j.online != null ? stat(can('sanctions.access') ? '#jugadores' : '#resumen', 'game', num(j.online), 'jugando') : '',
      camp ? stat('#promocion', 'target', num(camp.inscritos), 'inscritos') : '',
    ].join('');
    const quick = [
      can('announcements.manage') ? `<a class="btn btn-accent btn-sm" href="#anuncios/new">${icon('plus')}Nuevo anuncio</a>` : '',
      can('sanctions.access') ? `<a class="btn btn-ghost btn-sm" href="#sanciones/new">${icon('gavel')}Registrar sanción</a>` : '',
      can('panel.view_stats') ? `<a class="btn btn-ghost btn-sm" href="#estadisticas">${icon('chart')}Estadísticas</a>` : '',
    ].join('');

    const todo = [
      p.postulaciones != null ? ['#postulaciones', 'file', 'Postulaciones por revisar', 'Staff, Desarrollo y Creador', p.postulaciones] : null,
      p.reportes != null ? ['#reportes', 'flag', 'Reportes abiertos', 'de jugadores, desde el launcher', p.reportes] : null,
      p.informes != null ? ['#informes', 'bug', 'Informes de fallo', 'en los últimos 7 días', p.informes, true] : null,
      p.sanciones24 != null ? ['#sanciones', 'gavel', 'Sanciones', 'en las últimas 24 h', p.sanciones24, true] : null,
    ].filter(Boolean);

    view.innerHTML = `
      <section class="hero">
        <div class="hero-bg" style="background-image:url('/assets/escenas/${escena}.webp')"></div>
        <span class="hero-date">${esc(ahora.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
        <h1>${hello}, ${esc(me.username || 'staff')}</h1>
        <p>${resumenFrase(d, hoy, ayer)}</p>
        ${heroStats ? `<div class="hero-stats">${heroStats}</div>` : ''}
        ${quick ? `<div class="hero-actions">${quick}</div>` : ''}
      </section>
      <div class="grid-12">
        ${web ? `<section class="panel c-8"><div class="ph"><span class="ph-ico">${icon('chart')}</span><h2>Visitantes, últimos 14 días</h2><small class="ph-r">${delta2(hoy.uv, ayer.uv)} hoy frente a ayer</small></div><div id="ov-chart"></div></section>` : ''}
        <section class="panel ${web ? 'c-4' : 'c-6'}"><div class="ph"><span class="ph-ico">${icon('check')}</span><h2>Por hacer</h2></div>
          <div class="todo-list">${todo.length
            ? todo.map(([href, ic, t, s, n, info]) => `<a class="todo ${n ? (info ? 'on' : 'alert') : 'zero'}" href="${href}"><span>${icon(ic)}</span><div><b>${esc(t)}</b><small>${esc(s)}</small></div><span class="n">${num(n)}</span></a>`).join('')
            : '<p class="panel-sub">Nada que revisar con tus permisos.</p>'}</div></section>
        ${camp ? `<section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('target')}</span><h2>Campaña de apertura</h2><span class="ph-r">${camp.publica ? '<span class="badge badge-ok">Pública</span>' : '<span class="badge badge-warn">Privada</span>'}</span></div>
          <div class="camp"><div class="camp-ring">${C.ring((camp.inscritos / camp.meta) * 100)}<div><b>${Math.round((camp.inscritos / camp.meta) * 100)}%</b><small>de ${num(camp.meta)}</small></div></div>
          <div><div class="countdown" id="ov-cd"></div><p class="panel-sub">${num(camp.inscritos)} inscritos · ${num(camp.ultimas24)} en 24 h</p></div></div></section>` : ''}
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('server')}</span><h2>La red</h2><span class="ph-r">${j.desafio === 'abierto' ? '<span class="badge badge-ok">Desafío abierto</span>' : j.desafio === 'cerrado' ? '<span class="badge badge-warn">Desafío cerrado</span>' : ''}</span></div>
          ${j.servidores
            ? `<div class="srv">${Object.entries(j.servidores).map(([k, n]) => `<div class="srv-row"><span class="live-dot${n ? '' : ' off'}"></span><b>${esc(k)}</b><span class="n">${num(n)}</span></div>`).join('')}</div>`
            : '<div class="srv-row"><span class="live-dot warn"></span><div><b>Sin señal</b><br><small>El proxy no ha publicado en 12 minutos.</small></div></div>'}
          ${j.jugadores ? `<div class="stat-strip" style="margin:14px -22px -22px;padding:14px 22px"><div><b>${num(j.jugadores.total)}</b>jugadores</div><div><b>${num(j.jugadores.activos1)}</b>activos 24 h</div><div><b>${num(j.jugadores.nuevos7)}</b>nuevos 7 d</div></div>` : ''}</section>
        ${web ? `<section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('globe')}</span><h2>Webs que traen gente</h2><small class="ph-r">7 días</small></div>
          ${C.bars((web.refs || []).map((r) => { const c = window.DXPanelStats.canal(r.k); return { label: `<span class="tag-net" style="--c:${c.c}">${esc(c.n[0])}</span>${esc(r.k)}`, value: r.n, color: c.c }; }), { empty: 'Nadie ha llegado desde otra web esta semana.' })}</section>` : ''}
        <section class="panel ${web ? 'c-6' : 'c-6'}"><div class="ph"><span class="ph-ico">${icon('news')}</span><h2>Últimos anuncios</h2><a class="btn btn-ghost btn-sm ph-r" href="#anuncios">Ver todos</a></div>
          ${(d.anuncios || []).length
            ? `<div class="todo-list">${d.anuncios.map((a) => `<a class="todo" href="/anuncios/${encodeURIComponent(a.slug || '')}" target="_blank" rel="noopener"><span style="background:#0d1212 center/cover url('${esc(a.hero_image_url || '')}')">${a.hero_image_url ? '' : icon('news')}</span><div><b>${a.pinned ? '★ ' : ''}${esc(a.title)}</b><small>${esc(DX.relTime(a.created_at))} · ${num(a.views)} visitas · ${num(a.likes)} me gusta</small></div></a>`).join('')}</div>`
            : '<p class="panel-sub">Todavía no hay anuncios.</p>'}</section>
        ${d.actividad ? `<section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('history')}</span><h2>Actividad del staff</h2><a class="btn btn-ghost btn-sm ph-r" href="#registro">Ver registro</a></div>
          ${d.actividad.length ? `<ul class="feed">${d.actividad.map((x) => `<li><div><b>${esc(x.username || '?')}</b> ${esc(x.accion)} ${x.objetivo ? `<b>${esc(x.objetivo)}</b>` : ''} <span class="muted">en ${esc(x.seccion)}</span><small>${esc(DX.relTime(x.created_at))}</small></div></li>`).join('')}</ul>` : '<p class="panel-sub">Aún no hay actividad registrada (o falta aplicar la migración 0024).</p>'}</section>`
          : `<section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('shield')}</span><h2>Tus rangos</h2></div><div>${(me.roles || []).map((r) => `<span class="role-pill" style="color:${DX.safeColor(r.color)}"><span class="swatch" style="background:${DX.safeColor(r.color)}"></span>${esc(r.name)}</span>`).join('') || '<p class="panel-sub">Sin rangos.</p>'}</div></section>`}
        ${d.uso && d.uso.some((u) => u.pct >= 50) ? `<section class="panel c-12"><div class="ph"><span class="ph-ico">${icon('gauge')}</span><h2>Cloudflare: lo más gastado hoy</h2><a class="btn btn-ghost btn-sm ph-r" href="#uso">Ver todo</a></div>${C.bars(d.uso.map((u) => ({ label: esc((RESOURCE_LABELS[u.k] || [u.k])[0]), value: Math.round(u.pct), color: u.pct >= 90 ? 'var(--danger)' : u.pct >= 70 ? 'var(--warn)' : 'var(--ok)' })), { fmt: (v) => v + '%', pct: false })}</section>` : ''}
      </div>`;

    montarMundo(view.querySelector('.hero'));
    if (web) {
      C.area(view.querySelector('#ov-chart'), {
        labels: dias.map((x) => x.l),
        series: [{ name: 'Visitantes', values: dias.map((x) => Number((W.get(x.k) || {}).uv) || 0), color: '#37d6b4' }],
        bars: camp ? { name: 'Inscripciones', values: dias.map((x) => I.get(x.k) || 0), color: 'rgba(240,176,61,.6)' } : null,
        height: 220,
        tip: (i) => `<b>${esc(dias[i].d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }))}</b>
          <div class="tr"><i style="--c:#37d6b4"></i>Visitantes<span>${num((W.get(dias[i].k) || {}).uv)}</span></div>
          <div class="tr"><i style="--c:#7cc4ff"></i>Páginas vistas<span>${num((W.get(dias[i].k) || {}).pv)}</span></div>
          ${camp ? `<div class="tr"><i style="--c:#f0b03d"></i>Inscripciones<span>${num(I.get(dias[i].k))}</span></div>` : ''}`,
      });
    }
    if (camp) {
      const cd = view.querySelector('#ov-cd');
      const objetivo = Date.parse(camp.apertura);
      const pinta = () => {
        if (!cd.isConnected) return clearInterval(countdownTimer);
        const s = Math.max(0, Math.floor((objetivo - Date.now()) / 1000));
        if (!s) {
          cd.innerHTML = '<div style="flex:1"><b>¡Abierto!</b><small>apertura</small></div>';
          return;
        }
        const parts = [[Math.floor(s / 86400), 'días'], [Math.floor((s % 86400) / 3600), 'h'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 's']];
        cd.innerHTML = parts.map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join('');
      };
      clearInterval(countdownTimer);
      pinta();
      countdownTimer = setInterval(pinta, 1000);
    }
  }
  function delta2(c, p) {
    c = Number(c) || 0;
    p = Number(p) || 0;
    if (!p) return c ? '<b style="color:var(--ok)">nuevo</b>' : 'sin datos';
    const d = ((c - p) / p) * 100;
    return `<b style="color:${d >= 0 ? 'var(--ok)' : 'var(--danger)'}">${d > 0 ? '+' : ''}${d.toFixed(0)}%</b>`;
  }
  function resumenFrase(d, hoy, ayer) {
    const partes = [];
    if (d.web) partes.push(`${num(hoy.uv)} ${hoy.uv === 1 ? 'persona ha' : 'personas han'} visitado la web hoy${ayer.uv ? ` (ayer, ${num(ayer.uv)})` : ''}`);
    if (d.juego && d.juego.online != null) partes.push(`${num(d.juego.online)} ${d.juego.online === 1 ? 'está' : 'están'} jugando`);
    const pend = d.pendientes || {};
    const n = (pend.postulaciones || 0) + (pend.reportes || 0);
    if (n) partes.push(`tienes ${num(n)} ${n === 1 ? 'cosa' : 'cosas'} por revisar`);
    return partes.length ? esc(partes.join(' · ')) + '.' : 'Esto es lo que está pasando en Desafío Xtremo.';
  }
  function setPendientes(p) {
    if (!app || !p) return;
    if (p.postulaciones != null) app.setCount('postulaciones', p.postulaciones, true);
    if (p.reportes != null) app.setCount('reportes', p.reportes, true);
  }

  /* =====================================================================
     ANUNCIOS
     ===================================================================== */
  let annCache = [];
  async function renderAnnouncements(view, alive) {
    const data = await api('/api/admin/announcements');
    if (!alive()) return;
    annCache = data.announcements || [];
    app.setCount('anuncios', annCache.length);
    const manage = can('announcements.manage');
    const cats = [...new Set(annCache.map((a) => a.category || 'Anuncio'))];
    const totalViews = annCache.reduce((a, b) => a + (Number(b.views) || 0), 0);
    const totalLikes = annCache.reduce((a, b) => a + (Number(b.likes) || 0), 0);
    const top = annCache.slice().sort((a, b) => (b.views || 0) - (a.views || 0))[0];
    view.innerHTML = `
      ${head('Anuncios', 'Las noticias de la web (Comunidad). Los fijados salen primero.', manage ? `<button class="btn btn-ghost btn-sm" data-act="cleanup">${icon('broom')}Limpiar imágenes</button><button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Nuevo anuncio</button>` : '', 'news', 'Contenido')}
      <div class="kpis">
        ${kpiBox('Anuncios', to(annCache.length), 'news', `${num(annCache.filter((a) => a.pinned).length)} fijados`)}
        ${kpiBox('Visitas totales', to(totalViews), 'eye', annCache.length ? `${num(Math.round(totalViews / annCache.length))} de media` : '')}
        ${kpiBox('Me gusta', to(totalLikes), 'heart', totalViews ? `${((totalLikes / totalViews) * 100).toFixed(1)}% de las visitas` : '')}
        ${kpiBox('El más leído', top ? `<span style="font-size:16px;line-height:1.3;display:block">${esc(top.title)}</span>` : '·', 'star', top ? `${num(top.views)} visitas` : '')}
      </div>
      <div class="toolbar">${searchBox('ann-q', 'Buscar anuncios…')}
        <div class="chips" id="ann-cat"><button type="button" class="chip" data-c="" aria-pressed="true">Todas</button>${cats.map((c) => `<button type="button" class="chip" data-c="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
      </div>
      <div class="cards" id="ann-cards"></div>`;
    C.countUp(view);
    const box = view.querySelector('#ann-cards');
    const q = view.querySelector('#ann-q');
    let cat = '';
    const maxV = Math.max(1, ...annCache.map((a) => Number(a.views) || 0));
    function draw() {
      const needle = norm(q.value.trim());
      const list = annCache.filter((a) => (!cat || (a.category || 'Anuncio') === cat) && (!needle || norm(a.title + ' ' + a.slug).includes(needle)));
      box.innerHTML = list.length
        ? list
            .map(
              (a, i) => `<article class="card${manage ? ' clickable' : ''}" data-id="${a.id}" style="--i:${i}">
            <div class="card-img" style="${a.hero_image_url ? `background-image:url('${esc(a.hero_image_url)}')` : ''}">${a.hero_image_url ? '' : '<span class="ph-dx">DX</span>'}
              <div class="card-badges"><span class="badge badge-accent">${esc(a.category || 'Anuncio')}</span>${a.pinned ? `<span class="badge card-pin">${icon('pin')}Fijado</span>` : ''}</div></div>
            <div class="card-actions">
              ${manage ? `<button class="icon-btn" data-pin="${a.id}" aria-pressed="${a.pinned ? 'true' : 'false'}" title="${a.pinned ? 'Quitar de fijados' : 'Fijar'}">${icon('pin')}</button>` : ''}
              ${a.slug ? `<a class="icon-btn" href="/anuncios/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener" title="Ver en la web">${icon('ext')}</a>` : ''}
              ${manage ? `<button class="icon-btn danger" data-del="${a.id}" title="Eliminar">${icon('trash')}</button>` : ''}</div>
            <div class="card-body"><h3>${esc(a.title)}</h3>${a.excerpt ? `<p>${esc(a.excerpt)}</p>` : ''}
              <div class="hbar-track" title="${num(a.views)} visitas" style="margin-top:6px"><i style="--w:${(((Number(a.views) || 0) / maxV) * 100).toFixed(1)}%;--c:var(--accent)"></i></div>
              <div class="card-meta"><span title="${esc(DX.formatDate(a.created_at))}">${icon('clock')}${esc(DX.relTime(a.created_at))}</span><span>${icon('eye')}${num(a.views)}</span><span>${icon('heart')}${num(a.likes)}</span></div></div>
          </article>`
            )
            .join('')
        : `<div class="empty-state">${annCache.length ? 'Ningún anuncio coincide con el filtro.' : 'Todavía no hay anuncios.'}</div>`;
    }
    q.addEventListener('input', draw);
    view.querySelector('#ann-cat').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      cat = b.dataset.c;
      view.querySelectorAll('#ann-cat [data-c]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      draw();
    });
    draw();
    box.addEventListener('click', async (e) => {
      if (e.target.closest('a')) return;
      const pin = e.target.closest('[data-pin]');
      const del = e.target.closest('[data-del]');
      if (pin) {
        const a = annCache.find((x) => x.id === Number(pin.dataset.pin));
        try {
          await api(`/api/admin/announcements/${a.id}`, { method: 'PATCH', body: annPayload(a, { pinned: !a.pinned }) });
          DX.toast(a.pinned ? 'Anuncio desfijado.' : 'Anuncio fijado.');
          renderAnnouncements(view, alive);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
        return;
      }
      if (del) {
        const a = annCache.find((x) => x.id === Number(del.dataset.del));
        if (!(await DX.confirm(`Se eliminará "${a.title}" de la web. No se puede deshacer.`, { title: '¿Eliminar anuncio?' }))) return;
        try {
          await api(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
          DX.toast('Anuncio eliminado.');
          renderAnnouncements(view, alive);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
        return;
      }
      const card = e.target.closest('[data-id]');
      if (card && manage) openAnnouncement(annCache.find((x) => x.id === Number(card.dataset.id)));
    });
    view.querySelector('.view-actions').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'new') openAnnouncement(null);
      if (b.dataset.act === 'cleanup') cleanupMedia();
    });
  }

  function annPayload(a, over) {
    return Object.assign(
      { title: a.title, slug: a.slug || '', category: a.category || '', excerpt: a.excerpt || '', hero_image_url: a.hero_image_url || null, pinned: !!a.pinned, body: a.body || '' },
      over || {}
    );
  }

  async function cleanupMedia() {
    try {
      const dry = await api('/api/admin/media/cleanup?dry=1', { method: 'POST' });
      if (!dry.deletedCount) {
        DX.toast('No hay imágenes huérfanas: todo lo subido se está usando.', 'info');
        return;
      }
      const ok = await DX.confirm(`Hay ${dry.deletedCount} imagen(es) subidas que ya no usa ningún anuncio (se conservan ${dry.keptCount}). ¿Borrarlas del almacenamiento?`, { title: 'Limpiar imágenes', okLabel: 'Borrar' });
      if (!ok) return;
      const res = await api('/api/admin/media/cleanup', { method: 'POST' });
      DX.toast(`${res.deletedCount} imagen(es) eliminadas.`);
    } catch (err) {
      DX.toast(err.message, 'error');
    }
  }

  async function uploadMedia(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await api('/api/admin/media', { method: 'POST', form: fd });
    return res.url;
  }

  function openAnnouncement(a) {
    const isEdit = !!a;
    const cats = [...new Set(annCache.map((x) => x.category || 'Anuncio'))];
    let heroUrl = (a && a.hero_image_url) || null;
    let slugTouched = isEdit;
    let subiendo = 0; // imágenes a medio subir: guardar ahora las perdería
    let quill = null;
    return drawer({
      title: isEdit ? 'Editar anuncio' : 'Nuevo anuncio',
      subtitle: isEdit ? (a.slug ? `/anuncios/${a.slug} · ${num(a.views)} visitas · ${num(a.likes)} me gusta` : 'Sin URL todavía') : 'Se publica en cuanto guardes.',
      wide: true,
      saveLabel: isEdit ? 'Guardar cambios' : 'Publicar',
      body: `
        <div class="field"><label for="f-title">Título</label><input id="f-title" name="title" type="text" maxlength="140" required value="${esc(a ? a.title : '')}"></div>
        <div class="field-row-2">
          <div class="field"><label for="f-slug">Slug (URL)</label><input id="f-slug" name="slug" type="text" maxlength="120" value="${esc(a ? a.slug || '' : '')}" placeholder="se genera desde el título"><span class="field-hint">Cambiarlo rompe los enlaces ya compartidos.</span></div>
          <div class="field"><label for="f-cat">Categoría</label><input id="f-cat" name="category" type="text" maxlength="40" list="cat-list" value="${esc(a ? a.category || '' : '')}" placeholder="Anuncio"><datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        </div>
        <div class="field"><label for="f-ex">Extracto</label><textarea id="f-ex" name="excerpt" maxlength="220" style="min-height:70px;font-family:var(--f-body)">${esc(a ? a.excerpt || '' : '')}</textarea><span class="field-hint" data-count></span></div>
        <div class="field"><span class="field-label">Portada</span>
          <div class="upload" id="hero-box"></div>
        </div>
        <div class="field"><label class="check-inline"><input type="checkbox" name="pinned" ${a && a.pinned ? 'checked' : ''}> Fijar arriba en la web</label></div>
        <div class="field"><span class="field-label">Cuerpo</span><div id="f-body"></div><span class="field-hint">Pega o arrastra imágenes: se suben solas. Máximo 50.000 caracteres.</span></div>`,
      onOpen(dr) {
        const f = dr.form;
        const title = f.elements.title;
        const slug = f.elements.slug;
        title.addEventListener('input', () => {
          if (!slugTouched) slug.value = slugify(title.value);
        });
        slug.addEventListener('input', () => (slugTouched = true));
        charCounter(f.elements.excerpt, 220);
        const box = f.querySelector('#hero-box');
        function drawHero(status) {
          box.innerHTML = `${heroUrl ? `<img src="${esc(heroUrl)}" alt="Portada">` : '<div class="upload-ph">Sin portada</div>'}
            <div><input type="file" class="file-input" aria-label="Imagen de portada" accept="image/png,image/jpeg,image/webp,image/gif">
            ${heroUrl ? `<button type="button" class="btn btn-ghost btn-sm" data-rm style="margin-top:8px">Quitar portada</button>` : ''}</div>
            <span class="field-hint">${esc(status || 'PNG, JPG, WEBP o GIF, hasta 5 MB. Recomendado 1600×900.')}</span>`;
          box.querySelector('input').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            drawHero('Subiendo…');
            subiendo++;
            try {
              heroUrl = await uploadMedia(file);
              dr.markDirty();
              drawHero('Portada subida.');
            } catch (err) {
              drawHero('');
              dr.setError(err.message);
            } finally {
              subiendo--;
            }
          });
          const rm = box.querySelector('[data-rm]');
          if (rm)
            rm.addEventListener('click', () => {
              heroUrl = null;
              dr.markDirty();
              drawHero();
            });
        }
        drawHero();
        if (!window.Quill) {
          f.querySelector('#f-body').innerHTML = '<div class="banner banner-danger">No se pudo cargar el editor. Recarga la página.</div>';
          return;
        }
        quill = new Quill(f.querySelector('#f-body'), {
          theme: 'snow',
          placeholder: 'Escribe el anuncio…',
          modules: {
            toolbar: {
              container: [[{ header: [2, 3, false] }], ['bold', 'italic', 'underline'], [{ list: 'ordered' }, { list: 'bullet' }], ['blockquote', 'link', 'image'], ['clean']],
              handlers: {
                image() {
                  const inp = document.createElement('input');
                  inp.type = 'file';
                  inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
                  inp.addEventListener('change', () => inp.files[0] && insertImage(inp.files[0]));
                  inp.click();
                },
              },
            },
          },
        });
        if (a && a.body) quill.clipboard.dangerouslyPasteHTML(a.body, 'silent');
        quill.on('text-change', (delta, old, source) => source === 'user' && dr.markDirty());
        async function insertImage(file) {
          const range = quill.getSelection(true) || { index: quill.getLength() };
          subiendo++;
          try {
            const url = await uploadMedia(file);
            quill.insertEmbed(range.index, 'image', url, 'user');
            quill.setSelection(range.index + 1);
          } catch (err) {
            DX.toast(err.message, 'error');
          } finally {
            subiendo--;
          }
        }
        // Las imágenes pegadas o arrastradas irían como base64 enorme: se suben a R2.
        const intercept = (e) => {
          // Word y Excel copian el texto junto con una foto de ese texto: manda el texto.
          if (e.clipboardData && e.clipboardData.getData('text/plain').trim()) return;
          const files = (e.clipboardData || e.dataTransfer || {}).files;
          const img = files && Array.from(files).find((x) => x.type.startsWith('image/'));
          if (!img) return;
          e.preventDefault();
          e.stopPropagation();
          insertImage(img);
        };
        quill.root.addEventListener('paste', intercept, true);
        quill.root.addEventListener('drop', intercept, true);
      },
      async onSave(dr) {
        const f = dr.form;
        if (!quill) throw new Error('El editor no está disponible.');
        if (subiendo) throw new Error('Espera a que termine de subir la imagen.');
        // getSemanticHTML() convierte las listas internas de Quill 2 en <ul>/<ol> reales.
        const html = typeof quill.getSemanticHTML === 'function' ? quill.getSemanticHTML() : quill.root.innerHTML;
        const payload = {
          title: f.elements.title.value.trim(),
          slug: f.elements.slug.value.trim(),
          category: f.elements.category.value.trim(),
          excerpt: f.elements.excerpt.value.trim(),
          hero_image_url: heroUrl,
          pinned: f.elements.pinned.checked,
          body: window.DOMPurify ? DOMPurify.sanitize(html) : html,
        };
        if (!payload.title) throw new Error('Falta el título.');
        if (quill.getText().trim().length === 0 && !/<img/i.test(html)) throw new Error('El cuerpo está vacío.');
        if (payload.body.length > 50000) throw new Error(`El cuerpo es demasiado largo (${payload.body.length.toLocaleString('es-ES')} caracteres, máx. 50.000).`);
        if (isEdit) await api(`/api/admin/announcements/${a.id}`, { method: 'PATCH', body: payload });
        else await api('/api/admin/announcements', { method: 'POST', body: payload });
        DX.toast(isEdit ? 'Anuncio actualizado.' : 'Anuncio publicado.');
        app.rerender();
      },
      onDelete: isEdit
        ? async () => {
            await api(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
            DX.toast('Anuncio eliminado.');
            app.rerender();
          }
        : null,
      deleteTitle: '¿Eliminar anuncio?',
    });
  }

  /* =====================================================================
     EQUIPO
     ===================================================================== */
  let teamCache = [];
  const TEAM_LABEL = { staff: 'Staff', dev: 'Desarrollo' };
  async function renderTeam(view, alive) {
    const data = await api('/api/admin/team');
    if (!alive()) return;
    const TEAM_ORDER = { staff: 0, dev: 1 };
    teamCache = (data.members || [])
      .slice()
      .sort((a, b) => (TEAM_ORDER[a.team] ?? 9) - (TEAM_ORDER[b.team] ?? 9) || (Number(b.position) || 0) - (Number(a.position) || 0));
    app.setCount('equipo', teamCache.length);
    const manage = can('team.manage');
    const grupos = ['staff', 'dev'].map((t) => [t, teamCache.filter((m) => m.team === t)]).filter(([, l]) => l.length);
    const otros = teamCache.filter((m) => !TEAM_ORDER.hasOwnProperty(m.team));
    if (otros.length) grupos.push(['otros', otros]);
    view.innerHTML = `
      ${head('Equipo', 'Las tarjetas de "El equipo" en Comunidad. Dentro de cada equipo, de mayor a menor posición.', manage ? `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Añadir miembro</button>` : '', 'users', 'Contenido')}
      ${grupos.length
        ? grupos
            .map(([t, l]) => `<div class="ph" style="margin:6px 0 12px"><h2>${esc(TEAM_LABEL[t] || 'Otros')}</h2><small class="ph-r">${num(l.length)}</small></div>
          <div class="cards" style="margin-bottom:24px">${l
            .map((m, i) => {
              const c = DX.safeColor(m.rank_color);
              return `<article class="card${manage ? ' clickable' : ''}" data-id="${m.id}" style="--i:${i}">
                <div class="card-actions">${manage ? `<button class="icon-btn danger" data-del="${m.id}" title="Quitar">${icon('trash')}</button>` : ''}</div>
                <div class="person"><div class="person-img" style="--c:${c}"><img src="${esc(bust(m.mc_uuid || m.mc_nick, 128))}" alt="" loading="lazy"></div>
                <div style="min-width:0"><b>${esc(m.mc_nick)}</b><small>${esc(m.function_text || '')}</small><span class="role-pill" style="color:${c}"><span class="swatch" style="background:${c}"></span>${esc(m.rank_label)}</span></div></div>
                <div class="stat-strip"><div><b>${Number(m.position) || 0}</b>posición</div><div><b style="font-size:13px;margin-top:4px">${m.mc_uuid ? 'UUID resuelto' : 'por nick'}</b>skin</div></div></article>`;
            })
            .join('')}</div>`)
            .join('')
        : '<div class="empty-state">Todavía no hay miembros.</div>'}`;
    view.onclick = async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        const m = teamCache.find((x) => x.id === Number(del.dataset.del));
        if (!(await DX.confirm(`${m.mc_nick} dejará de aparecer en la web.`, { title: '¿Quitar del equipo?', okLabel: 'Quitar' }))) return;
        try {
          await api(`/api/admin/team/${m.id}`, { method: 'DELETE' });
          DX.toast('Miembro eliminado.');
          renderTeam(view, alive);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
        return;
      }
      if (e.target.closest('[data-act="new"]')) return openMember(null);
      const card = e.target.closest('.card[data-id]');
      if (card && manage) openMember(teamCache.find((x) => x.id === Number(card.dataset.id)));
    };
  }

  function openMember(m) {
    const isEdit = !!m;
    const color = m ? hex6(m.rank_color) : '#37d6b4';
    drawer({
      title: isEdit ? `Editar ${m.mc_nick}` : 'Añadir miembro',
      body: `
        <div class="field" style="flex-direction:row;align-items:flex-end;gap:14px">
          <div style="flex:1" class="field" ><label for="t-nick">Nick de Minecraft</label><input id="t-nick" name="mc_nick" type="text" maxlength="16" value="${esc(m ? m.mc_nick : '')}" placeholder="Steve123" autocomplete="off"><span class="field-hint">Se resuelve su UUID con Mojang al guardar para mostrar la skin actual.</span></div>
          <img class="face" id="t-face" style="width:64px;height:64px;border-radius:10px" src="${m ? esc(face(m, 128)) : ''}" alt="" ${m ? '' : 'hidden'}>
        </div>
        <div class="field-row-2">
          <div class="field"><label for="t-rank">Rango</label><input id="t-rank" name="rank_label" type="text" maxlength="40" value="${esc(m ? m.rank_label : '')}" placeholder="Administrador"></div>
          <div class="field"><label for="t-color">Color del rango</label><div style="display:flex;gap:10px;align-items:center"><input id="t-color" name="rank_color" type="color" value="${esc(color)}"><code id="t-hex" class="mono" style="font-size:12px;color:var(--text-dim)">${esc(color)}</code></div></div>
        </div>
        <div class="field"><label for="t-fn">Función</label><input id="t-fn" name="function_text" type="text" maxlength="140" value="${esc(m ? m.function_text || '' : '')}" placeholder="Organización general"><span class="field-hint" data-count></span></div>
        <div class="field-row-2">
          <div class="field"><label for="t-team">Equipo</label><select id="t-team" name="team"><option value="staff" ${!m || m.team === 'staff' ? 'selected' : ''}>Staff</option><option value="dev" ${m && m.team === 'dev' ? 'selected' : ''}>Desarrollo</option></select></div>
          <div class="field"><label for="t-pos">Posición (mayor = antes)</label><input id="t-pos" name="position" type="number" value="${m ? Number(m.position) || 0 : 0}"></div>
        </div>`,
      onOpen(dr) {
        const f = dr.form;
        const img = f.querySelector('#t-face');
        let t = null;
        f.elements.mc_nick.addEventListener('input', () => {
          clearTimeout(t);
          t = setTimeout(() => {
            const nick = f.elements.mc_nick.value.trim();
            img.hidden = !nick;
            if (nick) img.src = `https://vzge.me/face/128/${encodeURIComponent(nick)}`;
          }, 350);
        });
        f.elements.rank_color.addEventListener('input', () => (f.querySelector('#t-hex').textContent = f.elements.rank_color.value));
        charCounter(f.elements.function_text, 140);
      },
      async onSave(dr) {
        const f = dr.form;
        const payload = {
          mc_nick: f.elements.mc_nick.value.trim(),
          rank_label: f.elements.rank_label.value.trim(),
          rank_color: f.elements.rank_color.value,
          function_text: f.elements.function_text.value.trim(),
          team: f.elements.team.value,
          position: Number(f.elements.position.value) || 0,
        };
        if (!/^[A-Za-z0-9_]{1,16}$/.test(payload.mc_nick)) throw new Error('Nick de Minecraft inválido (letras, números y _; máx. 16).');
        if (!payload.rank_label) throw new Error('Falta el rango.');
        if (isEdit) await api(`/api/admin/team/${m.id}`, { method: 'PATCH', body: payload });
        else await api('/api/admin/team', { method: 'POST', body: payload });
        DX.toast(isEdit ? 'Miembro actualizado.' : 'Miembro añadido.');
        app.rerender();
      },
      onDelete: isEdit
        ? async () => {
            await api(`/api/admin/team/${m.id}`, { method: 'DELETE' });
            DX.toast('Miembro eliminado.');
            app.rerender();
          }
        : null,
      deleteTitle: '¿Quitar del equipo?',
    });
  }

  /* =====================================================================
     CAPAS DEL LAUNCHER (solo owners)
     ===================================================================== */
  const CAPA_INFO = { dev: { nombre: 'Capa del Equipo', desc: 'Para el equipo de desarrollo, el staff y quien elijáis.' } };
  async function renderCapas(view, alive) {
    const data = await api('/api/admin/capas');
    if (!alive()) return;
    const filas = data.capas || [];
    app.setCount('capas', filas.length);
    view.innerHTML = `
      ${head('Capas del launcher', 'Capas exclusivas que se ven en el juego con el launcher. Se dan por nombre de Minecraft; solo los owners pueden darlas o quitarlas. Tardan unos 2 minutos en llegar.', `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Dar capa</button>`, 'shield', 'Contenido')}
      <section class="panel" style="display:flex;gap:16px;align-items:center"><span class="vh-ico">${icon('star')}</span><div><h2 style="font-size:15px;margin:0">${esc(CAPA_INFO.dev.nombre)}</h2><p class="panel-sub" style="margin:4px 0 0">${esc(CAPA_INFO.dev.desc)} La ven en la sección Capas del launcher.</p></div><b style="margin-left:auto;font-family:var(--f-display);font-size:26px">${num(filas.length)}</b></section>
      <div class="cards">${filas.length
        ? filas
            .map((f, i) => `<article class="card" style="--i:${i}"><div class="card-actions"><button class="icon-btn danger" data-del="${esc(f.nombre)}" data-capa="${esc(f.capa)}" title="Quitar">${icon('trash')}</button></div>
              <div class="person"><div class="person-img"><img src="${esc(bust(f.nombre, 128))}" alt="" loading="lazy"></div><div><b>${esc(f.nombre)}</b><small>${esc((CAPA_INFO[f.capa] || {}).nombre || f.capa)}</small><small>por ${esc(f.dado_por || '?')} · ${esc(DX.relTime(f.created_at))}</small></div></div></article>`)
            .join('')
        : '<div class="empty-state">Nadie tiene todavía una capa exclusiva.</div>'}</div>`;
    view.onclick = async (e) => {
      if (e.target.closest('[data-act="new"]')) return openCapa();
      const del = e.target.closest('[data-del]');
      if (!del) return;
      if (!(await DX.confirm(`${del.dataset.del} dejará de llevar la ${(CAPA_INFO[del.dataset.capa] || {}).nombre || 'capa'}.`, { title: '¿Quitar la capa?', okLabel: 'Quitar' }))) return;
      try {
        await api(`/api/admin/capas?nombre=${encodeURIComponent(del.dataset.del)}&capa=${encodeURIComponent(del.dataset.capa)}`, { method: 'DELETE' });
        DX.toast('Capa quitada.');
        renderCapas(view, alive);
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    };
  }

  function openCapa() {
    drawer({
      title: 'Dar capa',
      body: `
        <div class="field" style="flex-direction:row;align-items:flex-end;gap:14px">
          <div style="flex:1" class="field"><label for="c-nick">Nombre de Minecraft</label><input id="c-nick" name="nombre" type="text" maxlength="16" placeholder="Steve123" autocomplete="off"><span class="field-hint">El nombre con el que entra al servidor (con o sin Minecraft comprado).</span></div>
          <img class="face" id="c-face" style="width:64px;height:64px;border-radius:10px" src="" alt="" hidden>
        </div>
        <div class="field"><label for="c-capa">Capa</label><select id="c-capa" name="capa"><option value="dev">${esc(CAPA_INFO.dev.nombre)}</option></select></div>`,
      onOpen(dr) {
        const f = dr.form;
        const img = f.querySelector('#c-face');
        let t = null;
        f.elements.nombre.addEventListener('input', () => {
          clearTimeout(t);
          t = setTimeout(() => {
            const n = f.elements.nombre.value.trim();
            img.hidden = !n;
            if (n) img.src = `https://vzge.me/face/128/${encodeURIComponent(n)}`;
          }, 350);
        });
      },
      async onSave(dr) {
        const f = dr.form;
        const nombre = f.elements.nombre.value.trim();
        if (!/^[A-Za-z0-9_]{3,16}$/.test(nombre)) throw new Error('Nombre no válido (3 a 16: letras, números y _).');
        await api('/api/admin/capas', { method: 'POST', body: { nombre, capa: f.elements.capa.value } });
        DX.toast(`Capa dada a ${nombre}.`);
        app.rerender();
      },
    });
  }

  /* =====================================================================
     POSTULACIONES
     ===================================================================== */
  const POST_ESTADOS = { pendiente: 'Pendiente', en_revision: 'En revisión', aceptada: 'Aceptada', rechazada: 'Rechazada' };
  const POST_BADGE = { pendiente: 'badge-accent', en_revision: 'badge-warn', aceptada: 'badge-ok', rechazada: 'badge-danger' };
  let postFiltro = 'activas';
  async function renderPostulaciones(view, alive) {
    const pedido = postFiltro;
    const [data, pz] = await Promise.all([api(`/api/admin/postulaciones?estado=${encodeURIComponent(pedido)}`), api('/api/admin/postulaciones/puestos')]);
    if (!alive() || pedido !== postFiltro) return; // ya se ha pedido otro filtro
    const lista = data.postulaciones || [];
    const c = data.cuentas || {};
    const porRevisar = (c.pendiente || 0) + (c.en_revision || 0);
    app.setCount('postulaciones', porRevisar, true);
    const nombres = Object.fromEntries((pz.puestos || []).map((p) => [p.slug, p.nombre]));
    const filtros = [['activas', `Por revisar (${porRevisar})`], ['aceptada', `Aceptadas (${c.aceptada || 0})`], ['rechazada', `Rechazadas (${c.rechazada || 0})`], ['todas', 'Todas']];
    view.innerHTML = `
      ${head('Postulaciones', 'Al Staff, al Equipo de Desarrollo y a Creador Xtremo, desde Comunidad. Aceptar no da ningún rango: dáselo tú en Rangos y permisos.', '<a class="btn btn-ghost btn-sm" href="/comunidad#postular" target="_blank" rel="noopener">' + icon('ext') + 'Página pública</a>', 'file', 'Moderación')}
      <div class="kpis">
        ${kpiBox('Pendientes', to(c.pendiente), 'clock', 'sin abrir')}
        ${kpiBox('En revisión', to(c.en_revision), 'eye', '')}
        ${kpiBox('Aceptadas', to(c.aceptada), 'check', '')}
        ${kpiBox('Rechazadas', to(c.rechazada), 'close', '')}
      </div>
      <div class="cards" style="margin-bottom:22px">${(pz.puestos || [])
        .map((p, i) => `<article class="card" style="--i:${i}"><div class="card-body">
          <div style="display:flex;align-items:center;gap:8px"><h3>${esc(p.nombre)}</h3><span class="badge ${p.abierta ? 'badge-ok' : 'badge-danger'}" style="margin-left:auto">${p.abierta ? 'Abierta' : 'Cerrada'}</span></div>
          <p>${esc(p.descripcion)}</p>
          <div class="card-meta"><span>${icon('file')}${p.preguntas.length} preguntas</span><span>${icon('clock')}${Number(p.espera_dias) || 0} días de espera</span></div>
          ${pz.puedeGestionar ? `<button class="btn btn-ghost btn-sm" data-puesto="${esc(p.slug)}" style="align-self:flex-start;margin-top:8px">${icon('edit')}Editar puesto y preguntas</button>` : ''}
        </div></article>`)
        .join('')}</div>
      <div class="toolbar"><div class="seg" id="pz-f" role="group" aria-label="Estado">${filtros
        .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${k === postFiltro}">${esc(l)}</button>`)
        .join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Persona</th><th>Puesto</th><th>Estado</th><th class="hide-sm">Enviada</th></tr></thead><tbody>
      ${
        lista.length
          ? lista
              .map((x) => `<tr class="clickable" data-id="${x.id}">
            <td><div class="cell-title"><img class="face" src="${esc(x.mc_nombre ? face({ mc_nick: x.mc_nombre }, 64) : DX.defaultAvatar)}" alt="" loading="lazy"><div><b>${esc(x.username || x.user_id)}</b>${x.mc_nombre ? `<small>${esc(x.mc_nombre)}</small>` : ''}</div></div></td>
            <td>${esc(nombres[x.puesto] || x.puesto)}</td>
            <td><span class="badge ${POST_BADGE[x.estado] || ''}">${esc(POST_ESTADOS[x.estado] || x.estado)}</span></td>
            <td class="muted hide-sm">${esc(DX.relTime(x.created_at))}</td></tr>`)
              .join('')
          : emptyRow(4, postFiltro === 'activas' ? '¡Al día! No hay postulaciones por revisar.' : 'No hay postulaciones aquí.')
      }</tbody></table></div>`;
    C.countUp(view);
    view.querySelector('#pz-f').addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      postFiltro = b.dataset.f;
      renderPostulaciones(view, alive);
    });
    view.querySelectorAll('[data-puesto]').forEach((b) => b.addEventListener('click', () => openPuesto(pz.puestos.find((p) => p.slug === b.dataset.puesto))));
    view.querySelector('tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (tr) openPostulacion(lista.find((x) => String(x.id) === tr.dataset.id), nombres);
    });
  }

  function openPostulacion(x, nombres) {
    if (!x) return;
    drawer({
      title: `${x.username || x.user_id} · ${nombres[x.puesto] || x.puesto}`,
      subtitle: `Enviada ${DX.relTime(x.created_at)}${x.mc_nombre ? ` · Minecraft: ${x.mc_nombre}` : ' · sin cuenta de Minecraft vinculada'} · Discord ID ${x.user_id}`,
      wide: true,
      body: `
        ${(x.respuestas || []).map((r) => `<div class="qa"><b>${esc(r.texto)}</b><div>${r.respuesta ? esc(r.respuesta) : '<span class="muted">(sin respuesta)</span>'}</div></div>`).join('')}
        <span class="field-label">Estado</span>
        <div class="quick" id="pz-q">${Object.entries(POST_ESTADOS).map(([k, v]) => `<button type="button" class="chip" data-e="${k}" aria-pressed="${k === x.estado}">${v}</button>`).join('')}</div>
        <input type="hidden" name="estado" value="${esc(x.estado)}">
        <div class="field"><label for="pz-resp">Respuesta para la persona</label><textarea id="pz-resp" name="respuesta" maxlength="1000" style="font-family:var(--f-body)" placeholder="La verá en la página de postulaciones.">${esc(x.respuesta || '')}</textarea></div>
        <div class="field"><label for="pz-nota">Nota interna</label><textarea id="pz-nota" name="nota_interna" maxlength="2000" style="font-family:var(--f-body)" placeholder="Solo la ve quien revisa postulaciones.">${esc(x.nota_interna || '')}</textarea>${x.revisado_por_nombre ? `<span class="field-hint">Último cambio: ${esc(x.revisado_por_nombre)} · ${esc(DX.relTime(x.updated_at))}</span>` : ''}</div>`,
      onOpen(dr) {
        dr.form.querySelector('#pz-q').addEventListener('click', (e) => {
          const b = e.target.closest('[data-e]');
          if (!b) return;
          dr.form.elements.estado.value = b.dataset.e;
          dr.form.querySelectorAll('#pz-q [data-e]').forEach((y) => y.setAttribute('aria-pressed', y === b));
          dr.markDirty();
        });
      },
      async onSave(dr) {
        const f = dr.form;
        await api(`/api/admin/postulaciones/${x.id}`, { method: 'PATCH', body: { estado: f.elements.estado.value, respuesta: f.elements.respuesta.value, nota_interna: f.elements.nota_interna.value } });
        DX.toast('Postulación actualizada.');
        app.rerender();
      },
    });
  }

  function openPuesto(p) {
    if (!p) return;
    const fila = (q) => `<div class="pz-q panel" style="margin:0 0 10px;display:grid;gap:8px;padding:14px">
        <input type="text" class="input" data-k="texto" maxlength="300" value="${esc(q.texto || '')}" placeholder="Texto de la pregunta">
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <select class="input" data-k="tipo" style="width:auto"><option value="corto" ${q.tipo === 'corto' ? 'selected' : ''}>Respuesta corta</option><option value="largo" ${q.tipo !== 'corto' ? 'selected' : ''}>Respuesta larga</option></select>
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-k="obligatoria" ${q.obligatoria !== false ? 'checked' : ''}>Obligatoria</label>
          <input type="hidden" data-k="id" value="${esc(q.id || '')}">
          <span style="flex:1"></span>
          <button type="button" class="icon-btn" data-sube title="Subir" aria-label="Subir">&uarr;</button>
          <button type="button" class="icon-btn danger" data-quita title="Quitar" aria-label="Quitar">${icon('trash')}</button>
        </div></div>`;
    drawer({
      title: `Puesto: ${p.nombre}`,
      subtitle: 'Los cambios en las preguntas solo afectan a las postulaciones nuevas.',
      wide: true,
      body: `
        <label style="display:flex;gap:10px;align-items:center;font-weight:600;margin-bottom:14px"><input type="checkbox" name="abierta" ${p.abierta ? 'checked' : ''}>Postulaciones abiertas</label>
        <div class="field"><label for="pp-desc">Descripción del puesto</label><textarea id="pp-desc" name="descripcion" maxlength="500" style="font-family:var(--f-body)">${esc(p.descripcion)}</textarea></div>
        <div class="field"><label for="pp-espera">Días de espera tras un rechazo</label><input id="pp-espera" name="espera_dias" type="number" min="0" max="365" value="${Number(p.espera_dias) || 0}"></div>
        <div class="field"><span class="field-label">Preguntas</span><div id="pp-qs">${p.preguntas.map(fila).join('')}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-anade style="align-self:flex-start">${icon('plus')}Añadir pregunta</button></div>`,
      onOpen(dr) {
        const qs = dr.form.querySelector('#pp-qs');
        dr.form.querySelector('[data-anade]').addEventListener('click', () => {
          qs.insertAdjacentHTML('beforeend', fila({ tipo: 'largo', obligatoria: true }));
          qs.lastElementChild.querySelector('[data-k="texto"]').focus();
        });
        qs.addEventListener('click', (e) => {
          const q = e.target.closest('.pz-q');
          if (!q) return;
          if (e.target.closest('[data-quita]')) q.remove();
          else if (e.target.closest('[data-sube]') && q.previousElementSibling) q.parentElement.insertBefore(q, q.previousElementSibling);
          else return;
          dr.form.dispatchEvent(new Event('input'));
        });
      },
      async onSave(dr) {
        const f = dr.form;
        const preguntas = Array.from(f.querySelectorAll('.pz-q'))
          .map((q) => ({
            id: q.querySelector('[data-k="id"]').value,
            texto: q.querySelector('[data-k="texto"]').value.trim(),
            tipo: q.querySelector('[data-k="tipo"]').value,
            obligatoria: q.querySelector('[data-k="obligatoria"]').checked,
          }))
          .filter((q) => q.texto);
        await api('/api/admin/postulaciones/puestos', {
          method: 'PUT',
          body: { slug: p.slug, abierta: f.elements.abierta.checked, descripcion: f.elements.descripcion.value, espera_dias: Number(f.elements.espera_dias.value), preguntas },
        });
        DX.toast('Puesto guardado.');
        app.rerender();
      },
    });
  }

  /* =====================================================================
     PROMOCIÓN (campaña de apertura)
     ===================================================================== */
  const isoALocal = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const localAIso = (v) => {
    const d = new Date(v);
    return isNaN(d) ? null : d.toISOString().replace('.000Z', 'Z');
  };
  const PAIS = (() => {
    try {
      const dn = new Intl.DisplayNames(['es'], { type: 'region' });
      return (c) => dn.of(c) || c;
    } catch (e) {
      return (c) => c;
    }
  })();
  const flag = (c) => (c && c.length === 2 ? String.fromCodePoint(...[...c.toUpperCase()].map((x) => 127397 + x.charCodeAt(0))) : '');
  const ORIGEN_NOMBRE = { directo: 'Directo', tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', creador: 'Creadores', discord: 'Discord', twitch: 'Twitch', launcher: 'Launcher' };

  async function renderPromo(view, alive) {
    const data = await api('/api/admin/promo');
    if (!alive()) return;
    const a = data.ajustes;
    const r = data.resumen || {};
    const puede = data.puedeGestionar;
    const fechaEs = new Date(a.apertura).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' });
    const pendiente = /\[POR DECIDIR/i.test(a.basesSorteo);
    const pctMeta = Math.min(100, ((Number(r.validas) || 0) / a.meta) * 100);
    const diasM = new Map((r.dias || []).map((x) => [x.d, x.n]));
    const dias30 = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      dias30.push({ k: d.toISOString().slice(0, 10), l: d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) });
    }
    view.innerHTML = `
      ${head('Campaña de apertura', 'Inscripción, referidos, sorteo y cuenta atrás de Desafío Xtremo 2. Mientras sea privada no sale nada en la web ni en el launcher (solo quien tiene permiso lo ve como vista previa).', `<a class="btn btn-ghost btn-sm" href="/inscripcion" target="_blank" rel="noopener">${icon('ext')}Inscripción</a><a class="btn btn-ghost btn-sm" href="/inscripcion#sorteo" target="_blank" rel="noopener">${icon('ext')}Sorteo</a>`, 'target', 'Promoción')}
      <section class="hero" style="min-height:0">
        <div class="hero-bg" style="background-image:url('/assets/escenas/atardecer.webp')"></div>
        <div class="camp camp-hero">
          <div class="camp-ring" style="width:150px;height:150px">${C.ring(pctMeta, { width: 9 })}<div><b style="font-size:30px">${Math.round(pctMeta)}%</b><small>${num(r.validas)} de ${num(a.meta)}</small></div></div>
          <div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="font-size:22px;margin:0">Campaña ${a.publica ? 'pública' : 'privada'}</h2>${a.publica ? '<span class="badge badge-ok">Se ve en la web</span>' : '<span class="badge badge-warn">Solo vista previa</span>'}</div>
            <div class="countdown" id="pr-cd"></div>
            <p style="font-size:13.5px">Apertura: <b>${esc(fechaEs)}</b> (hora de España) · hasta ${num(a.maxReferidos)} invitados con papeleta.</p>
            ${pendiente ? '<p style="margin-top:6px;color:var(--warn);font-size:13px">Las bases del sorteo tienen partes [POR DECIDIR] (el premio): complétalas antes de hacerla pública.</p>' : ''}
            ${puede ? `<div class="hero-actions"><button type="button" class="btn ${a.publica ? 'btn-danger' : 'btn-accent'} btn-sm" id="pr-toggle">${a.publica ? 'Volver a privada' : 'Hacer pública'}</button></div>` : ''}
          </div>
        </div>
      </section>
      <div class="kpis">
        ${kpiBox('Inscritos', to(r.validas), 'target', `${num((r.total || 0) - (r.validas || 0))} descalificados`)}
        ${kpiBox('En el Discord', to(r.en_discord), 'users', r.validas ? `${Math.round(((r.en_discord || 0) / r.validas) * 100)}% de los inscritos` : '')}
        ${kpiBox('Con invitación', to(r.invitados), 'link', r.validas ? `${Math.round(((r.invitados || 0) / r.validas) * 100)}% vienen invitados` : '')}
        ${kpiBox('Premium', to(r.premium), 'star', r.validas ? `${Math.round(((r.premium || 0) / r.validas) * 100)}% con Minecraft comprado` : '')}
      </div>
      <section class="panel"><div class="ph"><span class="ph-ico">${icon('chart')}</span><h2>Inscripciones por día</h2><small class="ph-r">últimos 30 días</small></div><div id="pr-dias"></div></section>
      <div class="grid-12">
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('globe')}</span><h2>De dónde llegan</h2><small class="ph-r">?origen= del enlace</small></div>${C.bars((r.origenes || []).map((x) => ({ label: esc(ORIGEN_NOMBRE[x.k] || x.k), value: x.n, color: (window.DXPanelStats && x.k !== 'directo') ? undefined : '#808d8a' })), { empty: 'Todavía sin inscritos.' })}</section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('flag')}</span><h2>Países</h2></div>${C.bars((r.paises || []).map((x) => ({ label: `<span>${flag(x.k)}</span>${esc(PAIS(x.k))}`, value: x.n, color: '#7cc4ff' })), { empty: 'Todavía sin inscritos.' })}</section>
      </div>
      ${puede ? `
      <form class="panel" id="pr-form" novalidate>
        <div class="ph"><span class="ph-ico">${icon('edit')}</span><h2>Ajustes</h2></div>
        <div class="grid-3">
          <div class="field"><label for="pr-fecha">Apertura (tu hora)</label><input id="pr-fecha" type="datetime-local" class="input" value="${esc(isoALocal(a.apertura))}"></div>
          <div class="field"><label for="pr-meta">Meta de inscritos</label><input id="pr-meta" type="number" min="1" class="input" value="${Number(a.meta)}"></div>
          <div class="field"><label for="pr-max">Máx. invitados con papeleta</label><input id="pr-max" type="number" min="0" max="100" class="input" value="${Number(a.maxReferidos)}"></div>
        </div>
        <div class="view-actions"><button class="btn btn-accent btn-sm" type="submit">Guardar ajustes</button></div>
      </form>
      <div class="grid-2">
        <section class="panel"><div class="ph"><span class="ph-ico">${icon('scroll')}</span><h2>Bases del sorteo</h2></div><p class="panel-sub" style="margin-bottom:12px">Las ve todo el mundo en /inscripcion. Markdown.</p><button class="btn btn-ghost btn-sm" data-bases="bases_sorteo">${icon('edit')}Editar</button></section>
        <section class="panel"><div class="ph"><span class="ph-ico">${icon('scroll')}</span><h2>Bases de Creador Xtremo</h2></div><p class="panel-sub" style="margin-bottom:12px">Las ve todo el mundo en /comunidad. Markdown.</p><button class="btn btn-ghost btn-sm" data-bases="bases_creador">${icon('edit')}Editar</button></section>
      </div>` : ''}`;
    C.countUp(view);
    C.columns(view.querySelector('#pr-dias'), dias30.map((x) => ({ label: x.l, value: diasM.get(x.k) || 0 })), { height: 130, maxLabels: 10, empty: 'Sin inscripciones en los últimos 30 días.' });
    const cd = view.querySelector('#pr-cd');
    const objetivo = Date.parse(a.apertura);
    const pinta = () => {
      if (!cd.isConnected) return clearInterval(countdownTimer);
      const s = Math.max(0, Math.floor((objetivo - Date.now()) / 1000));
      cd.innerHTML = s
        ? [[Math.floor(s / 86400), 'días'], [Math.floor((s % 86400) / 3600), 'horas'], [Math.floor((s % 3600) / 60), 'min'], [s % 60, 'seg']].map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join('')
        : '<div><b>¡Ya!</b><small>abierto</small></div>';
    };
    clearInterval(countdownTimer);
    pinta();
    countdownTimer = setInterval(pinta, 1000);
    if (!puede) return;
    view.querySelector('#pr-toggle').addEventListener('click', async () => {
      const ok = await DX.confirm(
        a.publica ? 'La cuenta atrás, la inscripción y el sorteo dejan de verse en la web y el launcher. Los inscritos se conservan.' : 'Se verán la cuenta atrás, el botón de inscribirse, el sorteo y la nueva imagen al compartir, en la web y en el launcher.',
        { title: a.publica ? '¿Volver a privada?' : '¿Hacer pública la campaña?', okLabel: a.publica ? 'Volver a privada' : 'Hacer pública', danger: !!a.publica }
      );
      if (!ok) return;
      try {
        await api('/api/admin/promo', { method: 'PUT', body: { publica: !a.publica } });
        try { sessionStorage.removeItem('dx-promo'); } catch (e) {}
        DX.toast(a.publica ? 'Campaña privada.' : '¡Campaña pública!');
        app.rerender();
      } catch (e) {
        DX.toast(e.message, 'error');
      }
    });
    view.querySelector('#pr-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const iso = localAIso(view.querySelector('#pr-fecha').value);
      if (!iso) return DX.toast('Fecha no válida.', 'error');
      try {
        await api('/api/admin/promo', { method: 'PUT', body: { apertura: iso, meta: Number(view.querySelector('#pr-meta').value), max_referidos: Number(view.querySelector('#pr-max').value) } });
        DX.toast('Ajustes guardados.');
        app.rerender();
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    });
    view.querySelectorAll('[data-bases]').forEach((b) =>
      b.addEventListener('click', () => {
        const clave = b.dataset.bases;
        const actual = clave === 'bases_sorteo' ? a.basesSorteo : a.basesCreador;
        const defecto = clave === 'bases_sorteo' ? a.basesSorteoDefecto : a.basesCreadorDefecto;
        drawer({
          title: clave === 'bases_sorteo' ? 'Bases del sorteo' : 'Bases de Creador Xtremo',
          subtitle: 'Markdown: ## título, **negrita**, - lista. Vacío = volver al texto por defecto.',
          wide: true,
          body: `<div class="field"><textarea name="texto" rows="26" style="font-family:var(--f-mono);font-size:13px">${esc(actual)}</textarea></div>
            <button type="button" class="btn btn-ghost btn-sm" data-defecto style="align-self:flex-start">Restablecer el texto por defecto</button>`,
          onOpen(dr) {
            dr.form.querySelector('[data-defecto]').addEventListener('click', () => {
              dr.form.elements.texto.value = defecto;
              dr.form.dispatchEvent(new Event('input'));
            });
          },
          async onSave(dr) {
            await api('/api/admin/promo', { method: 'PUT', body: { [clave]: dr.form.elements.texto.value } });
            DX.toast('Bases guardadas.');
            app.rerender();
          },
        });
      })
    );
  }

  /* =====================================================================
     SORTEO
     ===================================================================== */
  let sorteoFiltro = 'todos';
  async function renderSorteo(view, alive) {
    const data = await api('/api/admin/sorteo');
    if (!alive()) return;
    const todos = data.inscritos || [];
    const validos = todos.filter((x) => !x.descalificada);
    const filtros = [
      ['todos', `Todos (${todos.length})`],
      ['papeletas', `Con papeletas (${todos.filter((x) => x.papeletas > 0).length})`],
      ['sindiscord', `Sin Discord (${validos.filter((x) => !x.en_discord).length})`],
      ['racha', `Con racha (${validos.filter((x) => x.racha && x.racha.actual > 0).length})`],
      ['descalificados', `Descalificados (${todos.length - validos.length})`],
    ];
    const top = validos.slice().sort((a, b) => (b.invitados_validos || 0) - (a.invitados_validos || 0)).filter((x) => x.invitados_validos > 0).slice(0, 5);
    const conRacha = validos.filter((x) => x.racha && x.racha.actual > 0);
    const rachaHoy = validos.filter((x) => x.racha && x.racha.hoy).length;
    const papRacha = validos.reduce((s, x) => s + ((x.racha && x.racha.ganadas) || 0), 0);
    const topRacha = conRacha.slice().sort((a, b) => b.racha.actual - a.racha.actual).slice(0, 5);
    const dist = new Map();
    validos.forEach((x) => dist.set(Math.min(6, x.papeletas || 0), (dist.get(Math.min(6, x.papeletas || 0)) || 0) + 1));
    view.innerHTML = `
      ${head('Sorteo', 'Inscritos y sus papeletas: 1 por estar en el Discord, +1 por cada invitado válido y +1 por cada 7 días de racha (como mucho 5), con un tope de 15 por persona.', `
        <a class="btn btn-accent btn-sm" href="/api/admin/sorteo/exportar?modo=papeletas" download>${icon('download')}Exportar papeletas</a>
        <a class="btn btn-ghost btn-sm" href="/api/admin/sorteo/exportar" download>Exportar inscritos</a>
        <a class="btn btn-ghost btn-sm" href="/api/admin/sorteo/exportar?modo=todos" download>Exportar todo</a>`, 'board', 'Promoción')}
      <div class="kpis">
        ${kpiBox('Inscritos válidos', to(validos.length), 'users', `${num(todos.length - validos.length)} descalificados`)}
        ${kpiBox('Papeletas en juego', to(data.totalPapeletas), 'star', validos.length ? `${(data.totalPapeletas / validos.length).toFixed(2)} por persona` : '')}
        ${kpiBox('Máx. invitados', to(data.maxReferidos), 'link', 'con papeleta por persona')}
        ${kpiBox('Rachas activas', to(conRacha.length), 'flame', `${num(rachaHoy)} han entrado hoy · ${num(papRacha)} papeletas por racha`)}
      </div>
      <div class="grid-12">
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('star')}</span><h2>Quien más invita</h2></div>
          ${top.length ? `<div class="todo-list">${top.map((x, i) => `<div class="todo rank-${i + 1}"><span class="rank-n" style="background:none">${i + 1}</span><div><b>${esc(x.mc_nombre)}</b><small>${esc(x.username || '')}</small></div><span class="n">${num(x.invitados_validos)}</span></div>`).join('')}</div>` : '<p class="panel-sub">Nadie ha invitado todavía.</p>'}</section>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('flame')}</span><h2>Rachas más largas</h2></div>
          ${topRacha.length ? `<div class="todo-list">${topRacha.map((x, i) => `<div class="todo rank-${i + 1}"><span class="rank-n">${i + 1}</span><div><b>${esc(x.mc_nombre)}</b><small>mejor: ${num(x.racha.mejor)} ${x.racha.mejor === 1 ? 'día' : 'días'}${x.racha.hoy ? ' · hoy sí' : ''}</small></div><span class="n">${num(x.racha.actual)}</span></div>`).join('')}</div>` : '<p class="panel-sub">Nadie lleva racha todavía.</p>'}</section>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('poll')}</span><h2>Papeletas por persona</h2></div><div id="so-dist"></div></section>
      </div>
      <div class="toolbar mt">${searchBox('so-q', 'Buscar por Discord, nick o código')}<div class="seg" id="so-f" role="group">${filtros
        .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${k === sorteoFiltro}">${esc(l)}</button>`)
        .join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Persona</th><th class="hide-sm">País</th><th>Discord</th><th class="hide-sm">Invitados</th><th class="hide-sm">Racha</th><th>Papeletas</th><th class="hide-sm">Inscrito</th></tr></thead><tbody id="so-body"></tbody></table></div>
      ${can('promo.manage') ? `<section class="panel" style="margin-top:28px;border-color:rgba(255,93,93,.35)"><div class="ph"><span class="ph-ico" style="color:var(--danger)">${icon('trash')}</span><h2>Después del sorteo</h2></div><p class="panel-sub" style="margin-bottom:12px">El aviso de privacidad promete borrar las inscripciones como mucho 30 días después del sorteo. Exporta antes lo que necesites del ganador.</p><button class="btn btn-danger btn-sm" id="so-borrar">${icon('trash')}Borrar todas las inscripciones</button></section>` : ''}`;
    C.countUp(view);
    C.columns(view.querySelector('#so-dist'), Array.from({ length: 7 }, (_, i) => ({ label: i === 6 ? '6+' : String(i), value: dist.get(i) || 0 })), { height: 120, empty: 'Sin inscritos.' });
    const body = view.querySelector('#so-body');
    const pintar = () => {
      const q = norm(view.querySelector('#so-q').value);
      const lista = todos.filter((x) => {
        if (sorteoFiltro === 'papeletas' && !x.papeletas) return false;
        if (sorteoFiltro === 'sindiscord' && (x.descalificada || x.en_discord)) return false;
        if (sorteoFiltro === 'descalificados' && !x.descalificada) return false;
        if (sorteoFiltro === 'racha' && (x.descalificada || !x.racha || !x.racha.actual)) return false;
        return !q || norm(`${x.username} ${x.mc_nombre} ${x.codigo} ${x.user_id}`).includes(q);
      });
      body.innerHTML = lista.length
        ? lista
            .slice(0, 500)
            .map((x) => `<tr class="clickable" data-id="${esc(x.user_id)}">
            <td><div class="cell-title"><img class="face" src="${esc(face({ mc_nick: x.mc_nombre }, 64))}" alt="" loading="lazy"><div><b>${esc(x.mc_nombre)}</b><small>${esc(x.username || x.user_id)}${x.premium ? ' · premium' : ''}</small>${x.descalificada ? ' <span class="badge badge-danger">Descalificado</span>' : ''}</div></div></td>
            <td class="hide-sm">${flag(x.pais)} ${esc(PAIS(x.pais))}</td>
            <td>${x.en_discord ? '<span class="badge badge-ok">Sí</span>' : x.en_discord === false ? '<span class="badge badge-warn">No</span>' : '<span class="muted">?</span>'}</td>
            <td class="hide-sm">${num(x.invitados_validos)}${x.invitados > x.invitados_validos ? `<small class="muted"> / ${num(x.invitados)}</small>` : ''}</td>
            <td class="hide-sm">${x.racha && x.racha.actual ? `${num(x.racha.actual)} d${x.racha.hoy ? ' <span class="badge badge-ok">hoy</span>' : ''}` : '<span class="muted">·</span>'}</td>
            <td><b>${num(x.papeletas)}</b></td>
            <td class="muted hide-sm">${esc(DX.relTime(x.created_at))}</td></tr>`)
            .join('') + (lista.length > 500 ? emptyRow(7, `Se enseñan 500 de ${num(lista.length)}. Busca por nombre para ver al resto.`) : '')
        : emptyRow(7, 'No hay inscritos aquí.');
    };
    pintar();
    view.querySelector('#so-q').addEventListener('input', pintar);
    view.querySelector('#so-f').addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      sorteoFiltro = b.dataset.f;
      view.querySelectorAll('#so-f [data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      pintar();
    });
    body.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]');
      const x = tr && todos.find((i) => i.user_id === tr.dataset.id);
      if (!x) return;
      const r = x.racha || { actual: 0, mejor: 0, ganadas: 0, dias: 0 };
      drawer({
        title: `${x.mc_nombre} · ${x.username || x.user_id}`,
        subtitle: `Discord ID ${x.user_id} · código ${x.codigo}${x.invitado_por ? ` · invitado por ${x.invitado_por}` : ''}${x.origen ? ` · llegó por ${x.origen}` : ''}`,
        body: `
          <div class="facts"><div><small>Papeletas</small><b>${num(x.papeletas)}</b></div><div><small>Invitados válidos</small><b>${num(x.invitados_validos)} de ${num(x.invitados)}</b></div><div><small>País</small><b>${flag(x.pais)} ${esc(PAIS(x.pais))}</b></div><div><small>Cuenta</small><b>${x.premium ? 'Premium' : 'No premium'}</b></div></div>
          <label style="display:flex;gap:10px;align-items:center;font-weight:600;margin-bottom:12px"><input type="checkbox" name="desc" ${x.descalificada ? 'checked' : ''}>Descalificado del sorteo</label>
          <div class="field"><label for="so-motivo">Motivo (lo ve el staff)</label><textarea id="so-motivo" name="motivo" maxlength="300" style="font-family:var(--f-body)" placeholder="Cuentas falsas, varias inscripciones...">${esc(x.motivo || '')}</textarea></div>
          <h3 class="drawer-sec">Racha diaria</h3>
          <div class="facts"><div><small>Racha</small><b>${num(r.actual)} días</b></div><div><small>Mejor racha</small><b>${num(r.mejor)} días</b></div><div><small>Papeletas por racha</small><b>${num(r.ganadas)} de 5</b></div><div><small>Días en total</small><b>${num(r.dias)}</b></div></div>
          <p class="panel-sub">Corrígela solo si un fallo de la web le impidió entrar. Queda como si hubiera entrado ayer y el cambio se guarda en el registro con el motivo.</p>
          <div class="form-row"><div class="field"><label for="so-ra">Días de racha</label><input id="so-ra" name="ra" type="number" min="0" max="3650" value="${r.actual}"></div>
          <div class="field"><label for="so-rg">Papeletas por racha</label><input id="so-rg" name="rg" type="number" min="0" max="5" value="${r.ganadas}"></div></div>
          <div class="field"><label for="so-rm">Motivo de la corrección</label><input id="so-rm" name="rm" maxlength="300" placeholder="Solo si cambias la racha"></div>`,
        async onSave(dr) {
          const ra = Number(dr.form.elements.ra.value), rg = Number(dr.form.elements.rg.value);
          const cambiaRacha = ra !== r.actual || rg !== r.ganadas;
          if (cambiaRacha && dr.form.elements.rm.value.trim().length < 4) throw new Error('Escribe el motivo de la corrección de la racha.');
          await api(`/api/admin/sorteo/${encodeURIComponent(x.user_id)}`, { method: 'PATCH', body: { descalificada: dr.form.elements.desc.checked, motivo: dr.form.elements.motivo.value } });
          if (cambiaRacha) await api('/api/admin/racha', { method: 'POST', body: { userId: x.user_id, actual: ra, ganadas: rg, motivo: dr.form.elements.rm.value } });
          DX.toast('Guardado.');
          app.rerender();
        },
      });
    });
    const borrar = view.querySelector('#so-borrar');
    if (borrar) {
      borrar.addEventListener('click', async () => {
        if (!(await DX.confirm(`Se borran las ${num(todos.length)} inscripciones, sus enlaces y sus papeletas. No se puede deshacer.`, { title: '¿Borrar todas las inscripciones?', okLabel: 'Borrar todo' }))) return;
        try {
          const r = await api('/api/admin/sorteo', { method: 'DELETE', body: { confirmar: 'BORRAR' } });
          DX.toast(`Borradas ${num(r.borradas)} inscripciones.`);
          app.rerender();
        } catch (e) {
          DX.toast(e.message, 'error');
        }
      });
    }
  }

  /* =====================================================================
     CREADORES
     ===================================================================== */
  async function renderCreadores(view, alive) {
    const data = await api('/api/admin/creadores');
    if (!alive()) return;
    const lista = (data.creadores || []).slice().sort((a, b) => (b.inscritos_validos || 0) - (a.inscritos_validos || 0) || (b.visitas || 0) - (a.visitas || 0));
    const cand = data.candidatos || [];
    const tv = lista.reduce((a, c) => a + (c.visitas || 0), 0);
    const ti = lista.reduce((a, c) => a + (c.inscritos_validos || 0), 0);
    const maxI = Math.max(1, ...lista.map((c) => c.inscritos_validos || 0));
    view.innerHTML = `
      ${head('Creadores', 'Creador Xtremo: cada creador tiene su enlace de invitación, el rango Creador (no es staff) y la capa Creador en el launcher. Los fundadores llevan además una capa con su nombre.', `<button class="btn btn-accent btn-sm" id="cr-nuevo">${icon('plus')}Añadir creador</button><a class="btn btn-ghost btn-sm" href="/comunidad#creador" target="_blank" rel="noopener">${icon('ext')}Página pública</a>`, 'star', 'Promoción')}
      <div class="kpis">
        ${kpiBox('Creadores activos', to(lista.filter((c) => c.activo).length), 'star', `${num(lista.filter((c) => c.fundador).length)} fundadores`)}
        ${kpiBox('Visitas con su enlace', to(tv), 'eye', 'desde siempre')}
        ${kpiBox('Inscritos con su enlace', to(ti), 'target', tv ? `${((ti / tv) * 100).toFixed(1)}% de conversión` : '')}
      </div>
      ${cand.length ? `<section class="panel"><div class="ph"><span class="ph-ico">${icon('file')}</span><h2>Postulaciones aceptadas sin dar de alta</h2><small class="ph-r">${num(cand.length)}</small></div><div class="todo-list">${cand
        .map((c, i) => `<div class="todo on"><span>${icon('star')}</span><div><b>${esc(c.username || c.user_id)}</b><small>${c.mc_nombre ? esc(c.mc_nombre) : 'sin Minecraft'}</small></div><button class="btn btn-accent btn-sm" data-cand="${i}">Dar de alta</button></div>`)
        .join('')}</div></section>` : ''}
      <div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">${lista.length
        ? lista
            .map((c, i) => `<article class="card clickable rank-${i + 1}" data-id="${esc(c.user_id)}" style="--i:${i}">
          <div class="person"><span class="rank-n">${i + 1}</span><div class="person-img"><img src="${esc(c.mc_nombre || c.mc_vinculado ? bust(c.mc_nombre || c.mc_vinculado, 128) : DX.defaultAvatar)}" alt="" loading="lazy"></div>
            <div style="min-width:0"><b>${esc(c.nombre)}</b><small>${esc(c.username || c.user_id)}</small><div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">${c.fundador ? '<span class="badge badge-accent">Fundador</span>' : ''}${c.activo ? '<span class="badge badge-ok">Activo</span>' : '<span class="badge badge-warn">Inactivo</span>'}</div></div></div>
          <div style="padding:0 16px 12px"><div class="hbar-track"><i style="--w:${(((c.inscritos_validos || 0) / maxI) * 100).toFixed(1)}%;--c:#f0b03d"></i></div></div>
          <div class="stat-strip"><div><b>${num(c.visitas)}</b>visitas</div><div><b>${num(c.inscritos_validos)}</b>inscritos</div><div><b>${c.visitas ? ((c.inscritos_validos / c.visitas) * 100).toFixed(1) + '%' : '·'}</b>conversión</div>
            <button class="icon-btn" style="margin-left:auto" data-copiar="${esc(c.enlace)}" title="Copiar enlace ${esc(c.codigo)}" aria-label="Copiar enlace">${icon('copy')}</button></div></article>`)
            .join('')
        : '<div class="empty-state">Todavía no hay creadores.</div>'}</div>`;
    C.countUp(view);
    view.querySelector('#cr-nuevo').addEventListener('click', () => openCreador(null));
    view.querySelectorAll('[data-cand]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = cand[Number(b.dataset.cand)];
        const canal = ((c.respuestas || '').match(/https:\/\/[^\s"\\]+/) || [''])[0];
        openCreador(null, { user_id: c.user_id, nombre: c.username || '', mc_nombre: c.mc_nombre || '', canal, codigo: slugify(c.username || c.mc_nombre || '').slice(0, 24) });
      })
    );
    view.querySelector('.cards').addEventListener('click', async (e) => {
      const cp = e.target.closest('[data-copiar]');
      if (cp) {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(cp.dataset.copiar); DX.toast('Enlace copiado.'); } catch (err) { DX.toast(cp.dataset.copiar, 'info'); }
        return;
      }
      const card = e.target.closest('[data-id]');
      if (card) openCreador(lista.find((c) => c.user_id === card.dataset.id));
    });
  }

  function openCreador(c, pre) {
    const v = c || pre || {};
    drawer({
      title: c ? `Creador: ${c.nombre}` : 'Añadir creador',
      subtitle: c ? `Enlace: ${c.enlace}` : 'La persona tiene que haber iniciado sesión en la web al menos una vez. Su Discord ID está en su postulación.',
      body: `
        <div class="field"><label for="cr-uid">Discord ID</label><input id="cr-uid" name="user_id" type="text" inputmode="numeric" value="${esc(v.user_id || '')}" ${c ? 'disabled' : ''}></div>
        <div class="field"><label for="cr-nombre">Nombre del creador</label><input id="cr-nombre" name="nombre" type="text" maxlength="40" value="${esc(v.nombre || '')}"></div>
        <div class="field"><label for="cr-codigo">Código del enlace</label><input id="cr-codigo" name="codigo" type="text" maxlength="24" value="${esc(v.codigo || '')}" placeholder="p. ej. nombre-del-canal"><span class="field-hint">desafioxtremo.site/?ref=<b>código</b>&amp;origen=creador</span></div>
        <div class="field"><label for="cr-canal">Canal principal</label><input id="cr-canal" name="canal" type="url" value="${esc(v.canal || '')}" placeholder="https://..."></div>
        <div class="field"><label for="cr-mc">Nick de Minecraft (para su capa)</label><input id="cr-mc" name="mc_nombre" type="text" maxlength="16" value="${esc(v.mc_nombre || '')}" placeholder="${esc(v.mc_vinculado || 'Si lo dejas vacío, el vinculado en el launcher')}"></div>
        <label style="display:flex;gap:10px;align-items:center;font-weight:600;margin-bottom:10px"><input type="checkbox" name="fundador" ${v.fundador ? 'checked' : ''}>Creador fundador (capa con su nombre)</label>
        ${c ? `<label style="display:flex;gap:10px;align-items:center;font-weight:600;margin-bottom:14px"><input type="checkbox" name="activo" ${c.activo ? 'checked' : ''}>Activo (enlace, rango y capa)</label>` : ''}
        <div class="field"><label for="cr-nota">Nota interna</label><textarea id="cr-nota" name="nota" maxlength="500" style="font-family:var(--f-body)">${esc(v.nota || '')}</textarea></div>`,
      async onSave(dr) {
        const f = dr.form.elements;
        const body = { nombre: f.nombre.value, codigo: f.codigo.value.toLowerCase(), canal: f.canal.value, mc_nombre: f.mc_nombre.value, fundador: f.fundador.checked, nota: f.nota.value };
        if (c) {
          body.activo = f.activo.checked;
          await api(`/api/admin/creadores/${encodeURIComponent(c.user_id)}`, { method: 'PATCH', body });
        } else {
          body.user_id = f.user_id.value.trim();
          await api('/api/admin/creadores', { method: 'POST', body });
        }
        DX.toast('Creador guardado.');
        app.rerender();
      },
      onDelete: c
        ? async () => {
            await api(`/api/admin/creadores/${encodeURIComponent(c.user_id)}`, { method: 'DELETE' });
            DX.toast('Creador dado de baja.');
            app.rerender();
          }
        : null,
      deleteLabel: 'Dar de baja',
      deleteTitle: '¿Dar de baja a este creador?',
      deleteConfirm: 'Pierde el rango Creador, su capa y su enlace deja de contar. Sus inscritos se quedan.',
    });
  }

  /* =====================================================================
     JUEGO LIMPIO
     ===================================================================== */
  const LIMPIO_TIPO = { modrinth: ['Modrinth', '#37d6b4'], mod: ['Id de mod', '#7cc4ff'], palabra: ['Palabra', '#f0b03d'], permitido: ['Aprobado a mano', '#3fd98a'] };
  async function renderJuegoLimpio(view, alive) {
    const data = await api('/api/admin/juego-limpio');
    if (!alive()) return;
    const lista = data.lista || [];
    const cuenta = (t) => lista.filter((j) => j.tipo === t).length;
    view.innerHTML = `
      ${head('Juego limpio', 'Los jugadores pueden poner sus propios mods, paquetes de texturas y shaders en el launcher. Al pulsar JUGAR, el launcher los mira por dentro (no por el nombre) y aparta lo que da ventaja. Aquí se prohíbe algo más, al momento y sin sacar otra versión.', `<button class="btn btn-accent btn-sm" id="jl-nuevo">${icon('plus')}Prohibir algo</button>`, 'shield', 'Juego')}
      <div class="kpis">${Object.entries(LIMPIO_TIPO).map(([k, [l]]) => kpiBox(l, to(cuenta(k)), k === 'permitido' ? 'check' : 'close', k === 'permitido' ? 'archivos permitidos' : 'prohibidos')).join('')}</div>
      <section class="panel"><div class="ph"><span class="ph-ico">${icon('shield')}</span><h2>Lo que el launcher ya aparta siempre</h2></div>
        <p class="muted" style="margin:0;line-height:1.65;font-size:13.5px">Paquetes de texturas con <b>piedra o tierra transparente</b>, bloques macizos sin modelo o de cristal, <b>menas visibles a través de la piedra</b> y cualquier paquete con <b>shaders</b> (brillo total, contornos o niebla), salvo los que solo cambian el color del texto. Mods y shaders que <b>no están en Modrinth</b> (no se pueden comprobar), copias de los que ya trae el launcher y los que no son para Fabric 1.21.11. Y una lista fija: rayos X, cámara libre, brillo total, ESP y contornos, radares y minimapas con radar (Xaero's Minimap Fair-Play sí vale), autoclickers, impresoras de Litematica, Tweakeroo, indicadores de vida de otros jugadores y clientes de trampas. Esa lista va dentro del launcher: desde aquí solo se puede añadir.</p>
      </section>
      <div class="table-wrap"><table class="table"><thead><tr><th>Prohibido</th><th>Tipo</th><th class="hide-sm">Motivo</th><th class="hide-sm">Por</th><th></th></tr></thead><tbody>
      ${lista.length
        ? lista
            .map((j) => `<tr data-id="${j.id}">
          <td><b>${esc(j.nombre || j.valor)}</b>${j.tipo === 'permitido' ? ' <span class="badge badge-ok">Permitido</span>' : ''}<br><small class="muted"><code>${esc(j.tipo === 'permitido' ? j.valor.slice(0, 16) + '…' : j.valor)}</code></small></td>
          <td><span class="badge" style="color:${(LIMPIO_TIPO[j.tipo] || [, '#fff'])[1]}">${esc((LIMPIO_TIPO[j.tipo] || [j.tipo])[0])}</span></td>
          <td class="hide-sm">${esc(j.motivo || '')}</td>
          <td class="hide-sm muted">${esc(j.autor || '')}</td>
          <td class="actions"><button class="icon-btn danger" data-quitar="${j.id}" title="Quitar de la lista" aria-label="Quitar de la lista">${icon('trash')}</button></td></tr>`)
            .join('')
        : emptyRow(5, 'Nada añadido todavía: solo se aplica lo de arriba.')}
      </tbody></table></div>`;
    C.countUp(view);
    view.querySelector('#jl-nuevo').addEventListener('click', () => openJuegoLimpio());
    view.querySelector('tbody').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-quitar]');
      if (!b) return;
      const j = lista.find((x) => String(x.id) === b.dataset.quitar);
      if (!j || !(await DX.confirm(`Se podrá volver a usar en cuanto el launcher lo vea (unos minutos).`, { title: `¿Quitar «${j.nombre || j.valor}» de la lista?`, okLabel: 'Quitar' }))) return;
      try {
        await api(`/api/admin/juego-limpio/${j.id}`, { method: 'DELETE' });
        DX.toast('Quitado de la lista.');
        app.rerender();
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    });
  }

  function openJuegoLimpio() {
    drawer({
      title: 'Prohibir algo en el launcher',
      subtitle: 'Se aplica la próxima vez que cada jugador pulse JUGAR (y en el juego, al cambiar de paquetes). Lo prohibido se aparta, no se borra.',
      body: `
        <div class="field"><label for="jl-tipo">Qué es</label><select id="jl-tipo" name="tipo">
          <option value="modrinth">Un mod, paquete de texturas o shader de Modrinth</option>
          <option value="mod">Un mod por su id (también pilla copias renombradas)</option>
          <option value="palabra">Una palabra en el nombre o la descripción</option>
          <option value="permitido">Aprobar a mano un archivo que no está en Modrinth</option>
        </select></div>
        <div class="field"><label for="jl-valor" id="jl-valor-l">Enlace de Modrinth</label><input id="jl-valor" name="valor" type="text" maxlength="200" placeholder="https://modrinth.com/mod/..."><span class="field-hint" id="jl-hint">Se reconoce por el archivo, aunque el jugador le cambie el nombre.</span></div>
        <div class="field" id="jl-nombre-f" hidden><label for="jl-nombre">Nombre para reconocerlo</label><input id="jl-nombre" name="nombre" type="text" maxlength="80"></div>
        <div class="field"><label for="jl-motivo">Motivo (lo ve el jugador)</label><input id="jl-motivo" name="motivo" type="text" maxlength="120" placeholder="p. ej. Enseña dónde hay cofres"></div>`,
      onOpen(dr) {
        const f = dr.form.elements;
        const TXT = {
          modrinth: ['Enlace de Modrinth', 'https://modrinth.com/mod/...', 'Se reconoce por el archivo, aunque el jugador le cambie el nombre.'],
          mod: ['Id del mod', 'p. ej. freecam', 'Está en el fabric.mod.json del .jar ("id"). Pilla el mod aunque esté renombrado o modificado.'],
          palabra: ['Palabra', 'p. ej. chestfinder', 'Si aparece en el nombre del archivo, del mod o en la descripción del paquete. Cuidado con palabras muy cortas.'],
          permitido: ['SHA-512 del archivo', '128 caracteres', 'Para un mod o shader que no está en Modrinth y el equipo ha revisado. Solo vale ese archivo exacto.'],
        };
        const pintar = () => {
          const [l, ph, h] = TXT[f.tipo.value];
          dr.form.querySelector('#jl-valor-l').textContent = l;
          f.valor.placeholder = ph;
          dr.form.querySelector('#jl-hint').textContent = h;
          dr.form.querySelector('#jl-nombre-f').hidden = f.tipo.value !== 'permitido';
        };
        f.tipo.addEventListener('change', pintar);
        pintar();
      },
      async onSave(dr) {
        const f = dr.form.elements;
        const r = await api('/api/admin/juego-limpio', { method: 'POST', body: { tipo: f.tipo.value, valor: f.valor.value, nombre: f.nombre.value, motivo: f.motivo.value } });
        DX.toast(f.tipo.value === 'permitido' ? `Aprobado: ${r.nombre}` : `Prohibido: ${r.nombre}`);
        app.rerender();
      },
    });
  }

  /* =====================================================================
     TIENDA
     ===================================================================== */
  async function renderTienda(view, alive) {
    const [data, conf, com] = await Promise.all([api('/api/admin/tienda'), api('/api/admin/tienda/ajustes'), api('/api/admin/tienda/compras')]);
    if (!alive()) return;
    const lista = data.productos || [];
    const compras = com.compras || [];
    const activas = compras.filter((c) => c.estado === 'activa');
    const cobrado = activas.filter((c) => c.origen === 'tebex').reduce((n, c) => n + (c.importe_centimos || 0), 0);
    const euros = (c) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
    const PASE = { xtremo: 'Pase Xtremo', plus: 'Pase Xtremo+', mejora: 'Mejora a Xtremo+' };
    const EST = { activa: ['Activo', 'badge-ok'], reembolsada: ['Reembolsado', 'badge-warn'], disputa: ['En disputa', 'badge-danger'], retirada: ['Retirado', ''] };
    const a = conf.ajustes, sec = conf.secretos;
    const paso = (ok, t, d) => `<div class="todo"><span class="rank-n" style="color:var(${ok ? '--accent' : '--warn'})">${icon(ok ? 'check' : 'clock')}</span><div><b>${t}</b><small>${d}</small></div><span class="badge ${ok ? 'badge-ok' : 'badge-warn'}" style="margin-left:auto">${ok ? 'Listo' : 'Falta'}</span></div>`;
    const campo = (k, l, ph) => `<div class="field"><label for="tc-${k}">${l}</label><input id="tc-${k}" name="${k}" type="text" autocomplete="off" value="${esc(a[k] || '')}" placeholder="${ph}"></div>`;
    const precio = (p) => (p.precio_centimos == null ? 'Sin precio' : (p.precio_centimos / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
    view.innerHTML = `
      ${head('Tienda', 'Los pases y sus compras. Se cobra en Tebex; aquí se ve quién los tiene y se dan o retiran a mano.', `<button class="btn btn-accent btn-sm" id="ti-dar">${icon('plus')}Dar un pase</button>${conf.configurada ? '<button class="btn btn-ghost btn-sm" id="ti-prueba">Compra de prueba</button>' : ''}<button class="btn btn-ghost btn-sm" id="ti-nuevo">Nuevo producto</button><a class="btn btn-ghost btn-sm" href="/tienda" target="_blank" rel="noopener">${icon('ext')}Ver /tienda</a>`, 'scroll', 'Promoción')}
      ${com.falta_migracion ? '<div class="empty-state">Falta aplicar la migración 0027_pases.sql en D1: hasta entonces la tienda sale en «Muy pronto».</div>' : ''}
      <div class="kpis">${kpiBox('Pases activos', to(activas.filter((c) => c.pase !== 'mejora').length), 'scroll', '')}${kpiBox('Con Xtremo+', to(new Set(activas.filter((c) => c.pase !== 'xtremo').map((c) => c.nombre.toLowerCase())).size), 'star', '')}${kpiBox('Cobrado', `<span>${esc(euros(cobrado))}</span>`, 'chart', 'Antes de comisiones, sin contar reembolsos')}</div>
      <div class="grid-12">
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('shield')}</span><h2>Puesta en marcha</h2></div><div class="todo-list">
          ${paso(!com.falta_migracion, 'Base de datos', 'Migración 0027')}
          ${paso(sec.TEBEX_PRIVADA && a.token_publico, 'Claves de Tebex', 'Token público aquí y TEBEX_PRIVADA en Cloudflare')}
          ${paso(sec.TEBEX_WEBHOOK_SECRETO, 'Avisos de compra', 'TEBEX_WEBHOOK_SECRETO en Cloudflare')}
          ${paso(a.paquete_xtremo && a.paquete_plus && a.paquete_mejora, 'Paquetes', 'Los tres ids de Tebex')}
          ${paso(sec.DISCORD_BOT_TOKEN && a.rol_xtremo && a.rol_plus, 'Roles de Discord', 'DISCORD_BOT_TOKEN en Cloudflare y los dos roles')}
          ${paso(conf.lista, 'Tienda abierta', conf.lista ? 'Ya se puede comprar' : 'Se vende cuando esté todo y la abras')}
        </div></section>
        <section class="panel c-8"><div class="ph"><span class="ph-ico">${icon('scroll')}</span><h2>Ajustes</h2></div><form id="ti-conf">
          ${campo('token_publico', 'Token público de Tebex', 'xxxx-xxxxxxxx')}
          <div class="field-row-2">${campo('paquete_xtremo', 'Paquete del Pase Xtremo', '1234567')}${campo('paquete_plus', 'Paquete del Pase Xtremo+', '1234567')}</div>
          <div class="field-row-2">${campo('paquete_mejora', 'Paquete de la mejora a Xtremo+', '1234567')}${campo('rol_xtremo', 'Rol de Discord del Pase Xtremo', '1234567890123456789')}</div>
          <div class="field-row-2">${campo('rol_plus', 'Rol de Discord del Pase Xtremo+', '1234567890123456789')}<label style="display:flex;gap:10px;align-items:center;font-weight:600;font-size:13.5px"><input type="checkbox" name="abierta" ${a.abierta === '1' ? 'checked' : ''}>Vender en /tienda</label></div>
          <button class="btn btn-accent btn-sm" type="submit">Guardar ajustes</button></form></section>
      </div>
      <div class="toolbar mt">${searchBox('ti-q', 'Buscar por nick o Discord')}</div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Jugador</th><th>Pase</th><th>Estado</th><th class="hide-sm">Importe</th><th class="hide-sm">Cuándo</th><th></th></tr></thead><tbody id="ti-body"></tbody></table></div>
      <div class="toolbar mt"><h2 style="margin:0;font-size:18px">Otros productos</h2></div>
      <div class="cards">${lista.length
        ? lista
            .map((p, i) => `<article class="card clickable" data-id="${p.id}" style="--i:${i}">
          <div class="card-img" style="${p.imagen ? `background-image:url('${esc(p.imagen)}');background-size:contain;background-color:#0d1212` : ''}">${p.imagen ? '' : '<span class="ph-dx">DX</span>'}<div class="card-badges"><span class="badge">${esc(p.tipo)}</span>${p.visible ? '<span class="badge badge-ok" style="margin-left:auto">Visible</span>' : '<span class="badge badge-warn" style="margin-left:auto">Oculto</span>'}</div></div>
          <div class="card-body"><h3>${esc(p.nombre)}</h3>${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}
            <div class="card-meta"><span><b style="font-family:var(--f-display);font-size:16px;color:var(--text)">${esc(precio(p))}</b></span>${p.cosmetico ? `<span><code>${esc(p.cosmetico)}</code></span>` : ''}<span style="margin-left:auto">#${Number(p.orden) || 0}</span></div></div></article>`)
            .join('')
        : '<div class="empty-state">Todavía no hay productos.</div>'}</div>`;
    C.countUp(view);
    const pintar = () => {
      const q = norm(view.querySelector('#ti-q').value);
      const l = compras.filter((c) => !q || norm(`${c.nombre} ${c.discord || ''}`).includes(q));
      view.querySelector('#ti-body').innerHTML = l.length
        ? l.map((c) => { const [et, cl] = EST[c.estado] || [c.estado, '']; return `<tr>
            <td><div class="cell-title"><img class="face" src="${esc(face({ mc_nick: c.nombre }, 64))}" alt="" loading="lazy"><div><b>${esc(c.nombre)}</b><small>${esc(c.discord || 'Sin Discord')}</small></div></div></td>
            <td>${esc(PASE[c.pase] || c.pase)}${c.nota ? `<br><small class="muted">${esc(c.nota)}</small>` : ''}</td>
            <td><span class="badge ${cl}">${esc(et)}</span></td>
            <td class="hide-sm">${c.origen === 'manual' ? '<span class="muted">Dado a mano</span>' : esc(c.importe_centimos == null ? '' : (c.importe_centimos / 100).toLocaleString('es-ES', { style: 'currency', currency: c.moneda || 'EUR' }))}</td>
            <td class="muted hide-sm">${esc(DX.relTime(c.created_at))}</td>
            <td>${c.origen === 'manual' ? `<button class="btn btn-ghost btn-sm" data-pase="${esc(c.id)}" data-a="${c.estado === 'activa' ? 'retirada' : 'activa'}" data-n="${esc(c.nombre)}">${c.estado === 'activa' ? 'Retirar' : 'Devolver'}</button>` : ''}</td></tr>`; }).join('')
        : emptyRow(6, 'Todavía no hay pases.');
    };
    pintar();
    view.querySelector('#ti-q').addEventListener('input', pintar);
    view.querySelector('#ti-body').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pase]');
      if (!b) return;
      if (b.dataset.a === 'retirada' && !(await DX.confirm(`${b.dataset.n} perderá los beneficios de su pase en un minuto. Se lo puedes devolver después.`, { title: 'Retirar pase' }))) return;
      try { await api('/api/admin/tienda/compras', { method: 'PATCH', body: { id: b.dataset.pase, estado: b.dataset.a } }); DX.toast(b.dataset.a === 'activa' ? 'Pase devuelto.' : 'Pase retirado.'); app.rerender(); } catch (err) { DX.toast(err.message, 'error'); }
    });
    view.querySelector('#ti-conf').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const body = { abierta: f.abierta.checked ? '1' : '0' };
      for (const k of ['token_publico', 'paquete_xtremo', 'paquete_plus', 'paquete_mejora', 'rol_xtremo', 'rol_plus']) body[k] = f[k].value.trim();
      try { await api('/api/admin/tienda/ajustes', { method: 'PATCH', body }); DX.toast('Ajustes guardados.'); app.rerender(); } catch (err) { DX.toast(err.message, 'error'); }
    });
    view.querySelector('#ti-dar').addEventListener('click', () => drawer({
      title: 'Dar un pase',
      body: `<div class="field"><label for="td-n">Nick de Minecraft</label><input id="td-n" name="nombre" type="text" maxlength="16" autocomplete="off"></div>
        <div class="field"><label for="td-p">Pase</label><select id="td-p" name="pase"><option value="xtremo">Pase Xtremo</option><option value="plus">Pase Xtremo+</option></select></div>
        <div class="field"><label for="td-m">Motivo (solo lo ve el equipo)</label><input id="td-m" name="nota" type="text" maxlength="200"></div>`,
      async onSave(dr) {
        const f = dr.form.elements;
        await api('/api/admin/tienda/compras', { method: 'POST', body: { nombre: f.nombre.value.trim(), pase: f.pase.value, nota: f.nota.value } });
        DX.toast('Pase dado. En el servidor se nota en un minuto.');
        app.rerender();
      },
    }));
    const prueba = view.querySelector('#ti-prueba');
    if (prueba) prueba.addEventListener('click', () => drawer({
      title: 'Compra de prueba',
      subtitle: 'Recorre todo el camino sin abrir la tienda: pago en Tebex, aviso, rol y servidor.',
      saveLabel: 'Ir a pagar',
      body: `<div class="banner banner-warn">${icon('clock')}<div>Tebex tiene que estar en modo de prueba. Si la tienda ya está aprobada y el modo de prueba apagado, se cobra de verdad.</div></div>
        <div class="field"><label for="tp-n">Nick de Minecraft</label><input id="tp-n" name="nombre" type="text" maxlength="16" autocomplete="off"></div>
        <div class="field"><label for="tp-p">Pase</label><select id="tp-p" name="pase"><option value="xtremo">Pase Xtremo</option><option value="plus">Pase Xtremo+</option><option value="mejora">Mejora a Xtremo+</option></select></div>`,
      async onSave(dr) {
        const f = dr.form.elements;
        const r = await api('/api/admin/tienda/prueba', { method: 'POST', body: { nombre: f.nombre.value.trim(), pase: f.pase.value } });
        location.href = r.url;
      },
    }));
    view.querySelector('#ti-nuevo').addEventListener('click', () => openProducto(null, data.tipos));
    view.querySelector('.cards').addEventListener('click', (e) => {
      const c = e.target.closest('[data-id]');
      if (c) openProducto(lista.find((p) => String(p.id) === c.dataset.id), data.tipos);
    });
  }

  function openProducto(p, tipos) {
    const v = p || { tipo: 'capa' };
    drawer({
      title: p ? `Producto: ${p.nombre}` : 'Nuevo producto',
      body: `
        <div class="field-row-2"><div class="field"><label for="ti-nombre">Nombre</label><input id="ti-nombre" name="nombre" type="text" maxlength="60" value="${esc(v.nombre || '')}"></div>
        <div class="field"><label for="ti-slug">Identificador</label><input id="ti-slug" name="slug" type="text" maxlength="40" value="${esc(v.slug || '')}" placeholder="capa-aurora"></div></div>
        <div class="field-row-2"><div class="field"><label for="ti-tipo">Tipo</label><select id="ti-tipo" name="tipo">${(tipos || []).map((t) => `<option ${t === v.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        <div class="field"><label for="ti-cos">Id del cosmético en el launcher</label><input id="ti-cos" name="cosmetico" type="text" maxlength="40" value="${esc(v.cosmetico || '')}" placeholder="capa_camuflaje"></div></div>
        <div class="field"><label for="ti-img">Imagen</label><input id="ti-img" name="imagen" type="text" value="${esc(v.imagen || '')}" placeholder="https://media.desafioxtremo.site/... o /assets/..."></div>
        <div class="field-row-2"><div class="field"><label for="ti-precio">Precio en céntimos (vacío = sin decidir)</label><input id="ti-precio" name="precio" type="number" min="0" value="${v.precio_centimos == null ? '' : Number(v.precio_centimos)}"></div>
        <div class="field"><label for="ti-orden">Orden</label><input id="ti-orden" name="orden" type="number" min="0" max="999" value="${Number(v.orden) || 0}"></div></div>
        <div class="field"><label for="ti-desc">Descripción</label><textarea id="ti-desc" name="descripcion" maxlength="500" style="font-family:var(--f-body)">${esc(v.descripcion || '')}</textarea></div>
        <label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="visible" ${v.visible ? 'checked' : ''}>Visible en /tienda</label>`,
      async onSave(dr) {
        const f = dr.form.elements;
        const body = { nombre: f.nombre.value, slug: f.slug.value, tipo: f.tipo.value, cosmetico: f.cosmetico.value, imagen: f.imagen.value, precio_centimos: f.precio.value === '' ? null : Number(f.precio.value), descripcion: f.descripcion.value, orden: Number(f.orden.value), visible: f.visible.checked };
        if (p) await api(`/api/admin/tienda/${p.id}`, { method: 'PATCH', body });
        else await api('/api/admin/tienda', { method: 'POST', body });
        DX.toast('Producto guardado.');
        app.rerender();
      },
      onDelete: p
        ? async () => {
            await api(`/api/admin/tienda/${p.id}`, { method: 'DELETE' });
            DX.toast('Producto borrado.');
            app.rerender();
          }
        : null,
    });
  }

  /* =====================================================================
     SANCIONES
     ===================================================================== */
  const SANCTION_TYPES = { ban: 'Ban', mute: 'Mute', kick: 'Kick', warn: 'Warn', other: 'Otro' };
  const SANCTION_BADGE = { ban: 'badge-danger', mute: 'badge-warn', kick: 'badge-warn', warn: 'badge-accent', other: '' };
  const SANCTION_COLOR = { ban: '#ff5d5d', mute: '#f0b03d', kick: '#ff7a3d', warn: '#37d6b4', other: '#808d8a' };
  async function renderSanctions(view, alive) {
    const data = await api('/api/staff/sanctions');
    if (!alive()) return;
    const list = data.sanctions || [];
    const manage = can('sanctions.manage');
    const semana = list.filter((s) => Date.now() - (DX.parseDate(s.created_at) || 0) < 7 * 86400000).length;
    const porTipo = Object.keys(SANCTION_TYPES).map((k) => ({ label: SANCTION_TYPES[k], value: list.filter((s) => s.type === k).length, color: SANCTION_COLOR[k] })).filter((x) => x.value);
    const porStaff = new Map();
    list.forEach((s) => porStaff.set(s.staff_name || '?', (porStaff.get(s.staff_name || '?') || 0) + 1));
    view.innerHTML = `
      ${head('Sanciones', 'Registro interno con pruebas. Las pruebas solo las ve el staff.', `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Registrar sanción</button>`, 'gavel', 'Moderación')}
      <div class="grid-12">
        <div class="c-4" style="display:flex;flex-direction:column;gap:16px">
          ${kpiBox('Sanciones', to(list.length), 'gavel', `${num(semana)} en los últimos 7 días`)}
          ${kpiBox('Jugadores sancionados', to(new Set(list.map((s) => String(s.target_nick).toLowerCase())).size), 'users', '')}
        </div>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('poll')}</span><h2>Por tipo</h2></div><div id="sn-tipo"></div></section>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('shield')}</span><h2>Por miembro del staff</h2></div>${C.bars([...porStaff.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => ({ label: esc(k), value: n })), { empty: 'Sin sanciones.' })}</section>
      </div>
      <div class="toolbar mt">${searchBox('s-q', 'Buscar por jugador o motivo…')}
        <div class="seg" id="s-type" role="group" aria-label="Tipo"><button type="button" data-t="" aria-pressed="true">Todas</button>${Object.entries(SANCTION_TYPES)
          .map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="false">${v}</button>`)
          .join('')}</div>
      </div>
      <div id="s-list"></div>`;
    C.countUp(view);
    C.donut(view.querySelector('#sn-tipo'), porTipo, { center: num(list.length), centerLabel: 'en total' });
    const listEl = view.querySelector('#s-list');
    const q = view.querySelector('#s-q');
    let type = '';
    function evidenceHtml(ev) {
      const url = `/api/staff/evidence/${Number(ev.id)}`;
      const t = ev.content_type || '';
      if (t.startsWith('image/')) return `<a href="${url}" target="_blank" rel="noopener" title="${esc(ev.filename || '')}"><img src="${url}" alt="" loading="lazy"></a>`;
      if (t.startsWith('video/')) return `<video src="${url}" controls preload="metadata"></video>`;
      return `<a class="file" href="${url}" target="_blank" rel="noopener">${esc(ev.filename || 'archivo')}</a>`;
    }
    function draw() {
      const needle = norm(q.value.trim());
      const items = list.filter((s) => (!type || s.type === type) && (!needle || norm(s.target_nick + ' ' + s.reason).includes(needle)));
      listEl.innerHTML = items.length
        ? items
            .map(
              (s, i) => `<article class="sanction" style="border-left:3px solid ${SANCTION_COLOR[s.type] || '#808d8a'};animation:viewIn .35s var(--ease) both;animation-delay:${Math.min(i, 12) * 25}ms">
          <div class="sanction-head"><img class="face" src="${esc(face({ mc_nick: s.target_nick }, 64))}" alt="" loading="lazy"><b>${esc(s.target_nick)}</b><span class="badge ${SANCTION_BADGE[s.type] || ''}">${esc(SANCTION_TYPES[s.type] || s.type)}</span>
            <span class="muted">por ${esc(s.staff_name || s.staff_id || 'desconocido')} · <span title="${esc(DX.formatDate(s.created_at))}">${esc(DX.relTime(s.created_at))}</span></span>
            ${manage ? `<button class="icon-btn danger" data-del="${s.id}" title="Eliminar">${icon('trash')}</button>` : ''}</div>
          ${s.reason ? `<p>${esc(s.reason)}</p>` : ''}
          ${(s.evidence || []).length ? `<div class="evidence">${s.evidence.map(evidenceHtml).join('')}</div>` : ''}
        </article>`
            )
            .join('')
        : `<div class="empty-state">${list.length ? 'Ninguna sanción coincide.' : 'Todavía no hay sanciones registradas.'}</div>`;
    }
    q.addEventListener('input', draw);
    view.querySelector('#s-type').addEventListener('click', (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      type = b.dataset.t;
      view.querySelectorAll('#s-type button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      draw();
    });
    listEl.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (!del) return;
      if (!(await DX.confirm('Se borrará la sanción y todas sus pruebas.', { title: '¿Eliminar sanción?' }))) return;
      try {
        await api(`/api/staff/sanctions/${del.dataset.del}`, { method: 'DELETE' });
        DX.toast('Sanción eliminada.');
        renderSanctions(view, alive);
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    });
    view.querySelector('[data-act="new"]').addEventListener('click', openSanction);
    draw();
  }

  function openSanction() {
    drawer({
      title: 'Registrar sanción',
      saveLabel: 'Registrar',
      body: `
        <div class="field-row-2">
          <div class="field"><label for="s-nick">Nick del jugador</label><input id="s-nick" name="target_nick" type="text" maxlength="32" autocomplete="off"></div>
          <div class="field"><label for="s-type2">Tipo</label><select id="s-type2" name="type">${Object.entries(SANCTION_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label for="s-reason">Motivo</label><textarea id="s-reason" name="reason" maxlength="2000" style="font-family:var(--f-body)"></textarea><span class="field-hint" data-count></span></div>
        <div class="field"><label for="s-files">Pruebas (opcional)</label><input id="s-files" name="files" type="file" class="file-input" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"><span class="field-hint">Hasta 6 archivos PNG, JPG, WEBP, GIF, MP4 o WEBM, de 8 MB como máximo cada uno.</span></div>`,
      onOpen(dr) {
        charCounter(dr.form.elements.reason, 2000);
      },
      async onSave(dr) {
        const f = dr.form;
        const nick = f.elements.target_nick.value.trim();
        const reason = f.elements.reason.value.trim();
        const files = Array.from(f.elements.files.files || []);
        if (!nick) throw new Error('Falta el nick del jugador.');
        if (!reason) throw new Error('Explica el motivo.');
        if (files.length > 6) throw new Error('Máximo 6 archivos.');
        // Se comprueba antes de enviar: la sanción se crea primero y un archivo rechazado la dejaría sin pruebas.
        const OK_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
        const bad = files.find((x) => !OK_TYPES.includes(x.type) || x.size > 8 * 1024 * 1024);
        if (bad) throw new Error(`"${bad.name}" no vale: solo PNG, JPG, WEBP, GIF, MP4 o WEBM de hasta 8 MB.`);
        const fd = new FormData();
        fd.append('target_nick', nick);
        fd.append('type', f.elements.type.value);
        fd.append('reason', reason);
        files.forEach((file) => fd.append('files', file));
        const res = await api('/api/staff/sanctions', { method: 'POST', form: fd });
        if (res && res.fileErrors && res.fileErrors.length) DX.toast('Sanción registrada, pero algunos archivos fallaron: ' + res.fileErrors.map((x) => `${x.filename} (${x.error})`).join(', '), 'error');
        else DX.toast('Sanción registrada.');
        app.rerender();
      },
    });
  }

  /* =====================================================================
     USO DE RECURSOS
     ===================================================================== */
  const RESOURCE_LABELS = {
    d1_reads: ['D1 · filas leídas', 'hoy', 'Cada consulta a la base de datos'],
    d1_writes: ['D1 · filas escritas', 'hoy', 'Inscripciones, cambios del panel, analítica...'],
    kv_reads: ['KV · lecturas', 'hoy', 'Sesiones y límites'],
    kv_writes: ['KV · escrituras', 'hoy', 'Iniciar sesión crea una'],
    kv_deletes: ['KV · borrados', 'hoy', 'Cerrar sesión'],
    r2_class_a: ['R2 · operaciones A', 'este mes', 'Subir archivos'],
    r2_class_b: ['R2 · operaciones B', 'este mes', 'Leer archivos'],
    analytics_writes: ['Analítica y visitas', 'hoy', 'Tope propio: al llegar, la analítica para hasta mañana'],
    fn_requests: ['Peticiones a la API', 'hoy', 'Functions de Cloudflare Pages'],
  };
  async function renderUsage(view, alive) {
    const data = await api('/api/admin/usage');
    if (!alive()) return;
    const usage = data.usage || {};
    const entries = Object.entries(usage);
    const hot = entries.filter(([, u]) => u.limit && u.current / u.limit >= 0.8);
    // los contadores diarios se reinician a medianoche UTC
    const reset = new Date();
    reset.setUTCHours(24, 0, 0, 0);
    view.innerHTML = `
      ${head('Uso de recursos', `Contadores propios frente a los límites gratis de Cloudflare. Al llegar al límite, lo que lo necesite se bloquea en vez de cobrarse. Los diarios se reinician a las ${reset.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} (dentro de ${Math.round((reset - Date.now()) / 3600000)} h).`, `<button class="btn btn-ghost btn-sm" data-act="refresh">${icon('refresh')}Actualizar</button>`, 'gauge', 'Sistema')}
      ${hot.length ? `<div class="banner banner-warn">${icon('gauge')}<div><b>Atención:</b> ${hot.map(([k]) => esc((RESOURCE_LABELS[k] || [k])[0])).join(', ')} por encima del 80%.</div></div>` : ''}
      ${data.note ? `<div class="banner banner-info">${icon('gauge')}<div>${esc(data.note)}</div></div>` : ''}
      <div class="grid-12">${entries
        .map(([k, u]) => {
          const pct = u.limit ? Math.min(100, (u.current / u.limit) * 100) : 0;
          const cls = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : '';
          const [label, period, desc] = RESOURCE_LABELS[k] || [k, '', ''];
          return `<section class="panel c-4"><div class="gauge ${cls}"><div class="gauge-ring">${C.ring(pct, { width: 9 })}<b>${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%</b></div>
            <div><h3>${esc(label)}</h3><p><b>${num(u.current)}</b> de ${num(u.limit)} · ${esc(period)}</p><p>${esc(desc)}${u.current >= u.limit - 1 ? ' · <b style="color:var(--danger)">BLOQUEADO</b>' : ''}</p></div></div></section>`;
        })
        .join('')}</div>`;
    view.querySelector('[data-act="refresh"]').addEventListener('click', () => app.rerender());
  }

  /* =====================================================================
     RANGOS Y PERMISOS
     ===================================================================== */
  let rolesCache = [];
  let permsCache = [];
  const PERM_GROUPS = { panel: 'Panel', wiki: 'Wiki', announcements: 'Anuncios', team: 'Equipo', sanctions: 'Sanciones', devzone: 'Dev Zone', postulaciones: 'Postulaciones', promo: 'Promoción', sorteo: 'Promoción', creadores: 'Promoción', tienda: 'Promoción', juegolimpio: 'Juego' };
  async function renderRoles(view, alive) {
    const [r, p] = await Promise.all([api('/api/admin/roles'), permsCache.length ? { permissions: permsCache } : api('/api/admin/permissions')]);
    if (!alive()) return;
    rolesCache = r.roles || [];
    permsCache = p.permissions || [];
    const manage = can('panel.manage_roles');
    view.innerHTML = `
      ${head('Rangos y permisos', 'Owner y Co-Owner tienen todos los permisos y no se pueden editar. Solo puedes gestionar rangos por debajo del tuyo y conceder permisos que tú tengas.', manage ? `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Crear rango</button>` : '', 'shield', 'Sistema')}
      <div class="role-grid" style="margin-bottom:24px">${rolesCache
        .map((x, i) => {
          const c = DX.safeColor(x.color);
          const ed = manage && canEditRole(x);
          return `<div class="role-card${ed ? ' clickable' : ''}" data-id="${x.id}" style="--c:${c};animation:viewIn .35s var(--ease) both;animation-delay:${i * 30}ms">
            <span class="swatch" style="background:${c};width:14px;height:14px;box-shadow:0 0 12px ${c}"></span>
            <div style="min-width:0"><b style="color:${c}">${esc(x.name)}</b>${x.is_locked ? ' <span class="badge">Fijo</span>' : ''}<small>${x.is_locked ? 'Todos los permisos' : `${x.permissions.length} permiso${x.permissions.length === 1 ? '' : 's'}`} · posición ${Number(x.position) || 0}</small></div>
            <div class="rc-n"><b>${num(x.miembros)}</b>miembros</div>
            ${ed ? `<button class="icon-btn danger" data-del="${x.id}" title="Eliminar">${icon('trash')}</button>` : ''}</div>`;
        })
        .join('')}</div>
      <section class="panel">
        <div class="ph"><span class="ph-ico">${icon('users')}</span><h2>Asignar rangos a usuarios</h2></div>
        <div class="toolbar">${searchBox('u-q', 'Nombre de usuario o ID de Discord…')}<button class="btn btn-ghost btn-sm" data-act="search">Buscar</button></div>
        <div id="u-results"><p class="panel-sub">Busca a alguien para ver y cambiar sus rangos. Puedes pegar el ID de Discord de alguien que aún no ha iniciado sesión.</p></div>
      </section>`;
    view.querySelector('.role-grid').addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        const role = rolesCache.find((x) => x.id === Number(del.dataset.del));
        if (!(await DX.confirm(`Quien tenga "${role.name}" perderá sus permisos.`, { title: '¿Eliminar rango?' }))) return;
        try {
          await api(`/api/admin/roles/${role.id}`, { method: 'DELETE' });
          DX.toast('Rango eliminado.');
          renderRoles(view, alive);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
        return;
      }
      const card = e.target.closest('[data-id]');
      if (!card || !manage) return;
      const role = rolesCache.find((x) => x.id === Number(card.dataset.id));
      if (role && canEditRole(role)) openRole(role);
    });
    const nb = view.querySelector('[data-act="new"]');
    if (nb) nb.addEventListener('click', () => openRole(null));
    const input = view.querySelector('#u-q');
    const go = () => searchUsers(view, input.value.trim());
    view.querySelector('[data-act="search"]').addEventListener('click', go);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  }

  let turnoUsuarios = 0;
  async function searchUsers(view, q) {
    const out = view.querySelector('#u-results');
    const turno = ++turnoUsuarios;
    out.innerHTML = '<div class="skeleton" style="height:48px"></div>';
    try {
      let { users } = await api(`/api/admin/users?q=${encodeURIComponent(q)}`);
      if (turno !== turnoUsuarios) return;
      if (!users.length && /^\d{15,25}$/.test(q)) users = [{ id: q, username: null, avatar: null, roles: [] }];
      const manage = can('panel.manage_roles');
      out.innerHTML = users.length
        ? `<div class="table-wrap" style="box-shadow:none"><table class="table"><tbody>${users
            .map(
              (u) => `<tr data-user="${esc(u.id)}">
            <td><div class="cell-title"><img class="avatar" src="${esc(u.avatar || DX.defaultAvatar)}" alt="" data-avatar-id="${esc(u.id)}"><div><b>${esc(u.username || '(aún no ha iniciado sesión)')}</b><small>${esc(u.id)}</small></div></div></td>
            <td>${(u.roles || []).map((r) => `<span class="role-pill" style="color:${DX.safeColor(r.color)}"><span class="swatch" style="background:${DX.safeColor(r.color)}"></span>${esc(r.name)}${manage && canTouchUser(u) && canTouchRole(r) ? `<button type="button" data-rm="${r.id}" aria-label="Quitar ${esc(r.name)}">×</button>` : ''}</span>`).join('') || '<span class="muted">Sin rangos</span>'}</td>
            <td class="actions">${
              manage && canTouchUser(u)
                ? `<select class="input" data-assign style="width:auto;display:inline-block;padding:6px 10px"><option value="">Añadir rango…</option>${rolesCache
                    .filter((r) => canTouchRole(r) && !(u.roles || []).some((x) => x.id === r.id))
                    .map((r) => `<option value="${r.id}">${esc(r.name)}</option>`)
                    .join('')}</select>`
                : ''
            }</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '<p class="panel-sub">Sin resultados. Prueba con el ID de Discord completo.</p>';
      out.onclick = async (e) => {
        const rm = e.target.closest('[data-rm]');
        if (!rm) return;
        const uid = rm.closest('[data-user]').dataset.user;
        try {
          await api(`/api/admin/users/${encodeURIComponent(uid)}/roles/${rm.dataset.rm}`, { method: 'DELETE' });
          DX.toast('Rango retirado.');
          searchUsers(view, q);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
      };
      out.onchange = async (e) => {
        const sel = e.target.closest('[data-assign]');
        if (!sel || !sel.value) return;
        const uid = sel.closest('[data-user]').dataset.user;
        try {
          await api(`/api/admin/users/${encodeURIComponent(uid)}/roles`, { method: 'POST', body: { roleId: Number(sel.value) } });
          DX.toast('Rango asignado.');
          searchUsers(view, q);
        } catch (err) {
          DX.toast(err.message, 'error');
          sel.value = '';
        }
      };
    } catch (err) {
      if (turno === turnoUsuarios) out.innerHTML = `<div class="banner banner-danger">${esc(err.message)}</div>`;
    }
  }

  function openRole(role) {
    const isEdit = !!role;
    const active = new Set(role ? role.permissions : []);
    const groups = {};
    permsCache.forEach((p) => {
      const g = PERM_GROUPS[p.key.split('.')[0]] || 'Otros';
      (groups[g] = groups[g] || []).push(p);
    });
    const color = role ? hex6(role.color) : '#37d6b4';
    const ownPerms = new Set(me.permissions || []);
    const defaultPos = myRank() === Infinity ? 10 : Math.max(0, Math.min(10, myRank() - 1));
    drawer({
      title: isEdit ? `Editar ${role.name}` : 'Crear rango',
      wide: true,
      body: `
        <div class="field-row-2">
          <div class="field"><label for="r-name">Nombre</label><input id="r-name" name="name" type="text" maxlength="40" value="${esc(role ? role.name : '')}" placeholder="Moderador"></div>
          <div class="field"><label for="r-color">Color</label><input id="r-color" name="color" type="color" value="${esc(color)}"></div>
        </div>
        <div class="field"><label for="r-pos">Posición (mayor = más arriba)</label><input id="r-pos" name="position" type="number" value="${role ? Number(role.position) || 0 : defaultPos}"><span class="field-hint">Debe ser menor que la de tu rango más alto.</span></div>
        <div class="field"><span class="field-label">Permisos</span><div class="perm-groups">${Object.entries(groups)
          .map(
            ([g, list]) => `<div class="perm-group"><h3>${esc(g)}</h3>${list
              .map((p) => `<label class="perm-check"${ownPerms.has(p.key) || myRank() === Infinity ? '' : ' title="No tienes este permiso, así que no puedes concederlo ni quitarlo"'}><input type="checkbox" name="perm" value="${esc(p.key)}" ${active.has(p.key) ? 'checked' : ''} ${ownPerms.has(p.key) || myRank() === Infinity ? '' : 'disabled'}><span><b>${esc(p.label)}</b><small>${esc(p.description || '')}</small><br><code>${esc(p.key)}</code></span></label>`)
              .join('')}</div>`
          )
          .join('')}</div></div>`,
      async onSave(dr) {
        const f = dr.form;
        const payload = {
          name: f.elements.name.value.trim(),
          color: f.elements.color.value,
          position: Number(f.elements.position.value) || 0,
          permissionKeys: Array.from(f.querySelectorAll('input[name="perm"]:checked:not(:disabled)')).map((x) => x.value),
        };
        if (!payload.name) throw new Error('Falta el nombre.');
        if (isEdit) await api(`/api/admin/roles/${role.id}`, { method: 'PATCH', body: payload });
        else await api('/api/admin/roles', { method: 'POST', body: payload });
        DX.toast(isEdit ? 'Rango actualizado.' : 'Rango creado.');
        app.rerender();
      },
      onDelete: isEdit
        ? async () => {
            await api(`/api/admin/roles/${role.id}`, { method: 'DELETE' });
            DX.toast('Rango eliminado.');
            app.rerender();
          }
        : null,
      deleteTitle: '¿Eliminar rango?',
    });
  }

  /* =====================================================================
     SEGURIDAD (Seguridad 3.0): tus passkeys, tus sesiones y, para los
     owners, el estado de passkey de todo el staff con códigos de alta.
     ===================================================================== */
  const segT = (seg) => (seg ? DX.relTime(new Date(seg * 1000).toISOString()) : 'nunca');
  async function renderSeguridad(view, alive) {
    const [pk, ses, staff] = await Promise.all([
      api('/api/auth/passkey'),
      api('/api/auth/sesiones'),
      isOwner() ? api('/api/admin/seguridad') : Promise.resolve(null),
    ]);
    if (!alive()) return;
    view.innerHTML = `
      ${head('Seguridad', 'Tus passkeys y los navegadores donde tienes la sesión abierta. El staff confirma su passkey cada 12 horas; las acciones peligrosas la piden otra vez.', `<button type="button" class="btn btn-accent btn-sm" id="sg-nueva">${icon('plus')}Añadir passkey</button>`, 'shield', 'Sistema')}
      <div class="grid-12">
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('shield')}</span><h2>Tus passkeys</h2></div>
          <div class="seg-lista">${pk.passkeys.length ? pk.passkeys.map((p) => `<div class="seg-fila"><div><b>${esc(p.nombre || 'Passkey')}</b><small>creada ${esc(segT(p.creada))} · usada ${esc(segT(p.ultima))} · ${esc(p.corto)}</small></div><button type="button" class="btn btn-ghost btn-sm" data-quitar="${esc(p.id)}">${icon('trash')}</button></div>`).join('') : '<p class="panel-sub">Aún no tienes ninguna.</p>'}</div>
          <p class="panel-sub" style="margin-top:12px">Consejo: añade dos (por ejemplo el PC y el móvil). Si pierdes la única, un owner tendrá que darte un código de alta nuevo.</p>
        </section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${icon('globe')}</span><h2>Sesiones abiertas</h2><button type="button" class="btn btn-ghost btn-sm ph-r" id="sg-todas">Cerrar las demás</button></div>
          <div class="seg-lista">${ses.sesiones.map((x) => `<div class="seg-fila"><div><b>${esc(x.navegador || 'Navegador')}${x.actual ? ' · esta' : ''}</b><small>${x.pais ? esc(x.pais) + ' · ' : ''}abierta ${esc(segT(x.creada))} · última vez ${esc(segT(x.ultima))}</small></div>${x.actual ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-cerrar="${esc(x.id)}">${icon('logout')}</button>`}</div>`).join('')}</div>
        </section>
        ${staff ? `<section class="panel c-12"><div class="ph"><span class="ph-ico">${icon('users')}</span><h2>Staff y passkeys</h2><small class="ph-r">solo owners</small></div>
          <div class="seg-lista">${staff.staff.map((u) => `<div class="seg-fila"><div><b>${esc(u.username || u.id)}</b><small>${esc(u.rangos || '')} · ${num(u.sesiones)} sesiones${u.ultima_passkey ? ' · passkey usada ' + esc(segT(u.ultima_passkey)) : ''}${u.codigo_hasta ? ' · código de alta pendiente' : ''}</small></div>
            <span class="seg-estado ${u.passkeys ? 'ok' : 'no'}">${u.passkeys ? num(u.passkeys) + ' passkey' + (u.passkeys > 1 ? 's' : '') : 'sin passkey'}</span>
            ${u.id === me.id ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-codigo="${esc(u.id)}" data-nombre="${esc(u.username || u.id)}">Código de alta</button><button type="button" class="btn btn-ghost btn-sm" data-reiniciar="${esc(u.id)}" data-nombre="${esc(u.username || u.id)}" title="Quita sus passkeys y cierra todas sus sesiones">Reiniciar</button>`}</div>`).join('')}</div></section>` : ''}
      </div>`;
    const otra = () => app.rerender();
    view.querySelector('#sg-nueva').addEventListener('click', async () => {
      try {
        if (!pk.passkeys.length) await window.DXPasskey.asegurar({ mfa: 'alta', owner: isOwner() });
        else {
          // Para añadir otra hay que confirmar antes una de las que ya tienes.
          await window.DXPasskey.confirmar();
          await window.DXPasskey.crear(window.DXPasskey.nombrePorDefecto(), '');
          DX.toast('Passkey añadida.');
        }
        otra();
      } catch (err) {
        DX.toast(err.message, 'error');
      }
    });
    view.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await DX.confirm('Esta passkey dejará de servir para entrar.', { title: '¿Quitar passkey?', okLabel: 'Quitar' }))) return;
      try { await api(`/api/auth/passkey?id=${encodeURIComponent(b.dataset.quitar)}`, { method: 'DELETE' }); DX.toast('Passkey quitada.'); otra(); } catch (err) { DX.toast(err.message, 'error'); }
    }));
    view.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', async () => {
      try { await api(`/api/auth/sesiones?id=${encodeURIComponent(b.dataset.cerrar)}`, { method: 'DELETE' }); DX.toast('Sesión cerrada.'); otra(); } catch (err) { DX.toast(err.message, 'error'); }
    }));
    view.querySelector('#sg-todas').addEventListener('click', async () => {
      if (!(await DX.confirm('Se cerrará tu sesión en todos los demás navegadores y dispositivos.', { title: '¿Cerrar las demás sesiones?', okLabel: 'Cerrar' }))) return;
      try { await api('/api/auth/sesiones?todas=1', { method: 'DELETE' }); DX.toast('Sesiones cerradas.'); otra(); } catch (err) { DX.toast(err.message, 'error'); }
    });
    view.querySelectorAll('[data-codigo]').forEach((b) => b.addEventListener('click', async () => {
      try {
        const r = await api('/api/admin/seguridad', { method: 'POST', body: { accion: 'codigo', userId: b.dataset.codigo } });
        const ov = document.createElement('div');
        ov.className = 'dialog-overlay';
        ov.innerHTML = `<div class="dialog" role="dialog" aria-modal="true"><h2>Código de alta</h2><p>Para <b></b>. Sirve una sola vez y caduca en 24 horas. Dáselo en privado: no se vuelve a enseñar.</p><div class="seg-codigo"></div><div class="dialog-actions"><button type="button" class="btn btn-ghost btn-sm" data-c="copiar">Copiar</button><button type="button" class="btn btn-accent btn-sm" data-c="ok">Hecho</button></div></div>`;
        ov.querySelector('b').textContent = b.dataset.nombre;
        ov.querySelector('.seg-codigo').textContent = r.codigo;
        ov.addEventListener('click', (e) => {
          const c = e.target.closest('[data-c]');
          if (!c) return;
          if (c.dataset.c === 'copiar') navigator.clipboard.writeText(r.codigo).then(() => DX.toast('Copiado.'));
          else { ov.remove(); otra(); }
        });
        document.body.appendChild(ov);
      } catch (err) { DX.toast(err.message, 'error'); }
    }));
    view.querySelectorAll('[data-reiniciar]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await DX.confirm(`Se quitan todas las passkeys de ${b.dataset.nombre} y se cierran sus sesiones de la web y del launcher. Úsalo si ha perdido el dispositivo o su cuenta está comprometida.`, { title: '¿Reiniciar su acceso?', okLabel: 'Reiniciar' }))) return;
      try { await api('/api/admin/seguridad', { method: 'POST', body: { accion: 'reiniciar', userId: b.dataset.reiniciar } }); DX.toast('Acceso reiniciado.'); otra(); } catch (err) { DX.toast(err.message, 'error'); }
    }));
  }

  /* =====================================================================
     REGISTRO DE ACTIVIDAD (solo owners)
     ===================================================================== */
  const SECCION_ICO = { anuncios: ['news', '#37d6b4'], equipo: ['users', '#7cc4ff'], capas: ['star', '#a4f5c9'], rangos: ['shield', '#b06bff'], seguridad: ['shield', '#3fd98a'], sanciones: ['gavel', '#ff5d5d'], postulaciones: ['file', '#7cc4ff'], 'promoción': ['target', '#f0b03d'], sorteo: ['board', '#f0b03d'], creadores: ['star', '#f0b03d'], tienda: ['scroll', '#a4f5c9'], 'juego limpio': ['shield', '#3fd98a'], reportes: ['flag', '#f0b03d'], encuestas: ['poll', '#37d6b4'] };
  let regFiltro = { seccion: '', quien: '' };
  async function renderRegistro(view, alive) {
    const qs = new URLSearchParams(Object.entries(regFiltro).filter(([, v]) => v));
    const pedido = JSON.stringify(regFiltro);
    const data = await api(`/api/admin/registro?${qs}`);
    if (!alive() || pedido !== JSON.stringify(regFiltro)) return; // ya se ha pedido otro filtro
    let filas = data.filas || [];
    view.innerHTML = `
      ${head('Registro de actividad', 'Quién del staff ha cambiado qué y cuándo: anuncios, rangos, sorteo, creadores, sanciones, reportes... Solo lo ven los owners.', '', 'history', 'Sistema')}
      ${data.falta ? `<div class="banner banner-warn">${icon('gauge')}<div>${esc(data.falta)}</div></div>` : ''}
      <div class="grid-12">
        <div class="c-8">
          <div class="toolbar"><div class="chips" id="rg-sec"><button type="button" class="chip" data-s="" aria-pressed="${!regFiltro.seccion}">Todo</button>${(data.secciones || []).map((s) => `<button type="button" class="chip" data-s="${esc(s.k)}" aria-pressed="${regFiltro.seccion === s.k}"><i style="--c:${(SECCION_ICO[s.k] || [, '#808d8a'])[1]}"></i>${esc(s.k)} · ${num(s.n)}</button>`).join('')}</div></div>
          <div id="rg-list"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="rg-mas" ${data.hayMas ? '' : 'hidden'}>Cargar más</button>
        </div>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${icon('users')}</span><h2>Quién más ha tocado</h2><small class="ph-r">30 días</small></div>
          ${(data.personas || []).length ? `<div class="todo-list">${data.personas.map((p) => `<button type="button" class="todo${regFiltro.quien === p.id ? ' on' : ''}" data-q="${esc(p.id)}" style="text-align:left;cursor:pointer;font:inherit;color:inherit"><span>${icon('users')}</span><div><b>${esc(p.nombre || p.id)}</b><small>${regFiltro.quien === p.id ? 'filtrando · pulsa para quitar' : 'ver solo lo suyo'}</small></div><span class="n">${num(p.n)}</span></button>`).join('')}</div>` : '<p class="panel-sub">Sin actividad todavía.</p>'}</section>
      </div>`;
    const list = view.querySelector('#rg-list');
    const pinta = () => {
      let dia = '';
      list.innerHTML = filas.length
        ? filas
            .map((f, i) => {
              const d = DX.parseDate(f.created_at);
              const k = d ? d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
              const sep = k !== dia ? `<div class="log-day">${esc(k)}</div>` : '';
              dia = k;
              const [ic, col] = SECCION_ICO[f.seccion] || ['history', '#808d8a'];
              let det = f.detalle || '';
              try { const o = JSON.parse(det); if (o && typeof o === 'object') det = Object.entries(o).map(([a, b]) => `${a}: ${b}`).join(' · '); } catch (e) {}
              return `${sep}<div class="log-item" style="--c:${col};animation-delay:${Math.min(i, 15) * 20}ms"><span class="log-ico">${icon(ic)}</span><div><p><b>${esc(f.username || f.user_id || '?')}</b> ${esc(f.accion)}${f.objetivo ? ` <b>${esc(f.objetivo)}</b>` : ''} <span class="muted">· ${esc(f.seccion)}</span></p>${det ? `<small>${esc(det)}</small>` : ''}</div><time title="${esc(d ? d.toLocaleString('es-ES') : '')}">${d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}</time></div>`;
            })
            .join('')
        : '<div class="empty-state">Nada registrado con este filtro.</div>';
    };
    pinta();
    view.querySelector('#rg-sec').addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      regFiltro.seccion = b.dataset.s;
      renderRegistro(view, alive);
    });
    view.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      regFiltro.quien = regFiltro.quien === b.dataset.q ? '' : b.dataset.q;
      renderRegistro(view, alive);
    }));
    const mas = view.querySelector('#rg-mas');
    mas.addEventListener('click', async () => {
      mas.disabled = true;
      try {
        const qs2 = new URLSearchParams(Object.entries({ ...regFiltro, antes: filas[filas.length - 1].id }).filter(([, v]) => v));
        const more = await api(`/api/admin/registro?${qs2}`);
        filas = filas.concat(more.filas || []);
        pinta();
        mas.hidden = !more.hayMas;
      } catch (err) {
        DX.toast(err.message, 'error');
      } finally {
        mas.disabled = false;
      }
    });
  }

  /* =====================================================================
     BARRA SUPERIOR EN DIRECTO
     ===================================================================== */
  let liveTop = null;
  function topLive() {
    const box = document.getElementById('app-top-actions');
    if (!box) return;
    const clock = () => new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    box.innerHTML = `${can('panel.view_stats') ? `<a class="live-pill" href="#estadisticas" id="tl-web" title="Personas en la web en los últimos 5 minutos"><span class="live-dot off"></span><b>·</b><span class="lp-txt">en la web</span></a><a class="live-pill" href="${can('sanctions.access') ? '#jugadores' : '#resumen'}" id="tl-mc" title="Jugadores conectados a la red"><span class="live-dot off"></span><b>·</b><span class="lp-txt">jugando</span></a>` : ''}<span class="app-clock" id="tl-clock">${clock()}</span>`;
    const tick = async () => {
      const c = document.getElementById('tl-clock');
      if (c) c.textContent = clock();
      if (!can('panel.view_stats') || document.hidden) return;
      try {
        const l = await api('/api/admin/stats/live');
        const w = document.getElementById('tl-web');
        const m = document.getElementById('tl-mc');
        if (w) {
          w.querySelector('b').textContent = num(l.ahora);
          w.querySelector('.live-dot').className = 'live-dot' + (l.ahora ? '' : ' off');
        }
        if (m) {
          m.querySelector('b').textContent = l.jugadores ? num(l.jugadores.total) : '·';
          m.querySelector('.live-dot').className = 'live-dot' + (l.jugadores ? (l.jugadores.total ? '' : ' off') : ' warn');
          m.title = l.jugadores ? Object.entries(l.jugadores.servidores).map(([k, n]) => `${k}: ${n}`).join(' · ') : 'Sin señal de la red en 12 minutos';
        }
      } catch (e) {
        /* sin conexión: se vuelve a intentar en el siguiente tic */
      }
    };
    tick();
    clearInterval(liveTop);
    let n = 0;
    liveTop = setInterval(() => {
      n++;
      const c = document.getElementById('tl-clock');
      if (c) c.textContent = clock();
      if (n % 12 === 0) tick(); // cada 3 minutos: cada consulta cuenta para los límites gratis
    }, 15000);
    let ultimo = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - ultimo < 120000) return;
      ultimo = Date.now();
      tick();
    });
  }

  /* =====================================================================
     ARRANQUE
     ===================================================================== */
  DX.me.then(async (session) => {
    if (!session || !session.user) return denied(root, 'Panel de Desafío Xtremo', 'Inicia sesión con Discord para entrar.', true, '/admin.html');
    me = session.user;
    if (!can('panel.access')) return denied(root, 'Sin acceso', 'Tu cuenta no tiene acceso al panel de administración.', false);
    // Passkey del staff (Seguridad 3.0): se pide nada más entrar, antes de cargar ninguna sección.
    const seg = session.seguridad;
    if (seg && !seg.confirmada && window.DXPasskey) {
      try {
        await window.DXPasskey.asegurar({ mfa: seg.passkey ? 'confirmar' : 'alta', owner: (me.roles || []).some((r) => r.is_locked) });
      } catch {
        return denied(root, 'Falta tu passkey', 'El staff necesita confirmar su passkey para entrar. Recarga la página cuando la tengas a mano.', false);
      }
    }
    const S = window.DXPanelStats;
    const J = window.DXPanelJuego;
    app = shell({
      root,
      user: me,
      name: 'Panel',
      brand: `<a class="app-brand" href="/"><img src="/assets/wordmark.png" alt="Desafío Xtremo"><span class="app-brand-tag pixel">Panel</span></a>`,
      onRoute: () => {
        if (S) S.stopLive();
        clearInterval(countdownTimer);
      },
      groups: [
        { items: [{ id: 'resumen', label: 'Resumen', icon: 'home', render: renderOverview }] },
        {
          title: 'Análisis',
          items: [{ id: 'estadisticas', label: 'Estadísticas', icon: 'chart', visible: can('panel.view_stats'), render: (v, alive) => S.render(v, alive, ctx()) }],
        },
        {
          title: 'Contenido',
          items: [
            { id: 'anuncios', label: 'Anuncios', icon: 'news', render: renderAnnouncements, onSub: (s) => s === 'new' && can('announcements.manage') && openAnnouncement(null) },
            { id: 'equipo', label: 'Equipo', icon: 'users', render: renderTeam, onSub: (s) => s === 'new' && can('team.manage') && openMember(null) },
            { id: 'capas', label: 'Capas del launcher', icon: 'star', visible: isOwner(), render: renderCapas },
          ],
        },
        {
          title: 'Juego',
          items: [
            { id: 'jugadores', label: 'Jugadores', icon: 'game', visible: can('sanctions.access'), render: (v, alive) => J.jugadores(v, alive, ctx()) },
            { id: 'reportes', label: 'Reportes', icon: 'flag', visible: can('sanctions.access'), render: (v, alive) => J.reportes(v, alive, ctx()) },
            { id: 'informes', label: 'Informes de fallo', icon: 'bug', visible: can('sanctions.access') || can('devzone.access'), render: (v, alive) => J.informes(v, alive, ctx()) },
            { id: 'encuestas', label: 'Encuestas', icon: 'poll', render: (v, alive) => J.encuestas(v, alive, ctx()) },
            { id: 'juego-limpio', label: 'Juego limpio', icon: 'shield', visible: can('juegolimpio.manage'), render: renderJuegoLimpio },
          ],
        },
        {
          title: 'Moderación',
          items: [
            { id: 'sanciones', label: 'Sanciones', icon: 'gavel', visible: can('sanctions.access'), render: renderSanctions, onSub: (s) => s === 'new' && openSanction() },
            { id: 'postulaciones', label: 'Postulaciones', icon: 'file', visible: can('postulaciones.review'), render: renderPostulaciones },
          ],
        },
        {
          title: 'Promoción',
          items: [
            { id: 'promocion', label: 'Campaña de apertura', icon: 'target', visible: can('promo.manage') || can('sorteo.manage'), render: renderPromo },
            { id: 'sorteo', label: 'Sorteo', icon: 'board', visible: can('sorteo.manage'), render: renderSorteo },
            { id: 'creadores', label: 'Creadores', icon: 'star', visible: can('creadores.manage'), render: renderCreadores },
            { id: 'tienda', label: 'Tienda', icon: 'scroll', visible: can('tienda.manage'), render: renderTienda },
          ],
        },
        {
          title: 'Sistema',
          items: [
            { id: 'uso', label: 'Uso de recursos', icon: 'gauge', visible: can('panel.view_usage'), render: renderUsage },
            { id: 'rangos', label: 'Rangos y permisos', icon: 'shield', render: renderRoles },
            { id: 'seguridad', label: 'Seguridad', icon: 'shield', render: renderSeguridad },
            { id: 'registro', label: 'Registro de actividad', icon: 'history', visible: isOwner(), render: renderRegistro },
          ],
        },
      ],
      footLinks: [{ href: '/', label: 'Ver la web', icon: 'ext' }].concat(can('devzone.access') ? [{ href: '/devzone.html', label: 'Dev Zone', icon: 'code' }] : []),
      commands: [
        can('announcements.manage') && { group: 'Acciones', label: 'Nuevo anuncio', icon: 'plus', run: () => (location.hash = 'anuncios/new') },
        can('team.manage') && { group: 'Acciones', label: 'Añadir miembro del equipo', icon: 'plus', run: () => (location.hash = 'equipo/new') },
        can('sanctions.access') && { group: 'Acciones', label: 'Registrar sanción', icon: 'gavel', run: () => (location.hash = 'sanciones/new') },
        can('sanctions.access') && { group: 'Acciones', label: 'Buscar la ficha de un jugador', icon: 'search', keywords: 'jugador minecraft nick', run: () => (location.hash = 'jugadores') },
        can('panel.view_stats') && { group: 'Estadísticas', label: 'Visitantes en directo', icon: 'pulse', keywords: 'ahora live', run: () => (location.hash = 'estadisticas') },
        { group: 'Enlaces', label: 'Abrir la web pública', icon: 'ext', run: () => window.open('/', '_blank') },
        can('devzone.access') && { group: 'Enlaces', label: 'Ir a Dev Zone', icon: 'code', run: () => (location.href = '/devzone.html') },
      ].filter(Boolean),
    });
    topLive();
    document.addEventListener('keydown', (e) => S && S.onKey(e, () => app.rerender()));
    // insignias del menú (postulaciones y reportes por revisar) sin esperar a abrir la sección
    if (!location.hash || location.hash === '#resumen') return;
    api(`/api/admin/resumen?solo=pendientes`).then((d) => setPendientes(d.pendientes)).catch(() => {});
  });
})();
