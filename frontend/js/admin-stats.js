/* ==========================================================================
   admin-stats.js · Panel > Estadísticas. Pestañas: General, Adquisición,
   Contenido, Conversión y En directo. Datos de /api/admin/stats (agregados en
   SQL y cacheados unos minutos) y /api/admin/stats/live (cada minuto).
   Lo registra admin.js como sección: window.DXPanelStats.render(view, alive, ctx).
   ========================================================================== */
(function () {
  const C = window.DXCharts;
  const esc = window.DX.escapeHtml;
  const nf = C.nf;

  let range = '7d';
  let tab = 'general';
  let metric = 'uv';
  let cache = null; // { key, data }
  let liveTimer = null;

  const TZ = new Date().getTimezoneOffset();
  const RANGES = [['today', 'Hoy', 'D'], ['7d', '7 días', 'W'], ['30d', '30 días', 'M'], ['90d', '90 días', 'T']];
  const TABS = [['general', 'General', 'chart'], ['adquisicion', 'Adquisición', 'globe'], ['contenido', 'Contenido', 'file'], ['conversion', 'Conversión', 'funnel'], ['directo', 'En directo', 'pulse']];

  /* ---------- nombres bonitos ---------- */
  const PAGINAS = { '/': 'Inicio', '/index': 'Inicio', '/wiki': 'Wiki', '/inscripcion': 'Inscripción', '/comunidad': 'Comunidad', '/launcher': 'Launcher', '/tienda': 'Tienda', '/privacidad': 'Privacidad', '/jugador': 'Perfil de jugador', '/404': 'Página no encontrada' };
  // La ruta la manda el navegador de cualquiera: un «%» suelto no puede tumbar el panel entero.
  const legible = (t) => { try { return decodeURIComponent(t); } catch (err) { return t; } };
  function pagina(p) {
    const s = String(p || '/').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
    if (PAGINAS[s]) return { nombre: PAGINAS[s], ruta: p };
    let m = /^\/anuncios\/(.+)$/.exec(s);
    if (m) return { nombre: 'Anuncio · ' + legible(m[1]).replace(/-/g, ' '), ruta: p };
    m = /^\/jugador\/(.+)$/.exec(s);
    if (m) return { nombre: 'Jugador · ' + legible(m[1]), ruta: p };
    return { nombre: s, ruta: p };
  }
  const pagHtml = (p) => {
    const x = pagina(p);
    return `<span class="path-name"><b>${esc(x.nombre)}</b><small>${esc(x.ruta)}</small></span>`;
  };

  const CANALES = [
    [/(^|\.)tiktok\.com$/, 'tiktok', 'TikTok', '#ff5c86'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube', 'YouTube', '#ff5d5d'],
    [/(^|\.)instagram\.com$/, 'instagram', 'Instagram', '#ff7ad1'],
    [/^(t\.co|x\.com|twitter\.com|mobile\.twitter\.com)$/, 'x', 'X / Twitter', '#d9e2e0'],
    [/(^|\.)(discord\.com|discordapp\.com|discord\.gg)$/, 'discord', 'Discord', '#6d78f5'],
    [/(^|\.)reddit\.com$/, 'reddit', 'Reddit', '#ff7a3d'],
    [/(^|\.)twitch\.tv$/, 'twitch', 'Twitch', '#b06bff'],
    [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook', 'Facebook', '#4f8ff7'],
    [/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org|search\.brave\.com|yandex\.[a-z]+)$/, 'buscadores', 'Buscadores', '#7cc4ff'],
    [/(^|\.)(desafioxtremo\.site|pages\.dev)$/, 'interno', 'Subdominios propios', '#37d6b4'],
  ];
  function canal(host) {
    if (!host || host === 'direct') return { k: 'directo', n: 'Directo o app', c: '#808d8a' };
    for (const [re, k, n, c] of CANALES) if (re.test(host)) return { k, n, c };
    return { k: 'otras', n: 'Otras webs', c: '#a4f5c9' };
  }
  const ORIGEN = { tiktok: ['TikTok', '#ff5c86'], youtube: ['YouTube', '#ff5d5d'], instagram: ['Instagram', '#ff7ad1'], creador: ['Creadores', '#f0b03d'], discord: ['Discord', '#6d78f5'], twitch: ['Twitch', '#b06bff'], launcher: ['Launcher', '#37d6b4'], '': ['Sin ?origen=', '#808d8a'] };
  const origenN = (k) => (ORIGEN[k] || [k, '#a4f5c9'])[0];
  const origenC = (k) => (ORIGEN[k] || [k, '#a4f5c9'])[1];
  const PAIS = (() => {
    try {
      const dn = new Intl.DisplayNames(['es'], { type: 'region' });
      return (c) => (c ? dn.of(c) || c : 'Desconocido');
    } catch (e) {
      return (c) => c || 'Desconocido';
    }
  })();
  const flag = (c) => (c && c.length === 2 ? String.fromCodePoint(...[...c.toUpperCase()].map((x) => 127397 + x.charCodeAt(0))) : '🏳');
  const dur = (s) => {
    s = Math.round(Number(s) || 0);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
  };
  const pct = (a, b, d) => (b ? ((a / b) * 100).toFixed(d == null ? 0 : d) : '0') + '%';
  function clicTipo(t) {
    if (t === '/api/launcher/version') return ['Descarga del launcher', '#37d6b4'];
    if (/discord/.test(t)) return ['Discord', '#6d78f5'];
    if (/tiktok|youtube|instagram|twitch|twitter|x\.com|reddit/.test(t)) return ['Redes', '#ff5c86'];
    if (t && t[0] === '/') return ['Enlace interno', '#808d8a'];
    return ['Web externa', '#a4f5c9'];
  }

  /* ---------- claves de periodo (en la hora de quien mira) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  // Las claves de cada punto las da el servidor, en UTC (días "AAAA-MM-DD" u horas "HH" de hoy);
  // aquí solo se ponen las etiquetas en la hora de quien mira.
  function claves(d) {
    const fecha = (k) => new Date(k + 'T12:00:00Z');
    const lDia = (k) => fecha(k).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    const lHora = (h) => `${new Date(`${d.hoy}T${h}:00:00Z`).getHours()}:00`;
    const hor = d.bucket === 'hora';
    return {
      cur: (d.claves || []).map((c) => (hor ? { k: c.k, l: lHora(c.k) } : { k: c.k, l: lDia(c.k), d: fecha(c.k) })),
      prev: (d.claves || []).map((c) => (hor ? { k: c.p, l: 'ayer ' + lHora(c.p) } : { k: c.p, l: lDia(c.p) })),
    };
  }
  const porClave = (filas) => new Map((filas || []).map((f) => [f.k, f]));

  /* ---------- delta frente al periodo anterior ---------- */
  function delta(c, p, opts) {
    opts = opts || {};
    c = Number(c) || 0;
    p = Number(p) || 0;
    if (!p) return c ? '<span class="kpi-delta up">nuevo</span>' : '<span class="kpi-delta">sin datos previos</span>';
    const d = opts.puntos ? c - p : ((c - p) / p) * 100;
    const bueno = opts.inverso ? d < 0 : d > 0;
    const cls = Math.abs(d) < 0.5 ? '' : bueno ? 'up' : 'down';
    const arrow = Math.abs(d) < 0.5 ? '' : d > 0 ? 'up' : 'down';
    return `<span class="kpi-delta ${cls === 'up' ? 'up' : cls === 'down' ? 'down' : ''}" data-dir="${arrow}" title="Antes: ${opts.fmt ? opts.fmt(p) : nf(p)}">${d > 0 ? '+' : ''}${d.toFixed(Math.abs(d) < 10 ? 1 : 0)}${opts.puntos ? ' pts' : '%'}</span>`;
  }

  /* =====================================================================
     RENDER
     ===================================================================== */
  async function render(view, alive, ctx) {
    stopLive();
    const key = `${range}|${TZ}`;
    let data = cache && cache.key === key ? cache.data : null;
    if (!data) {
      data = await ctx.api(`/api/admin/stats?range=${range}&tz=${TZ}`);
      if (!alive()) return;
      // Primera vez: el histórico se resume por tandas (cada día una sola vez, para siempre).
      if (data.preparando) {
        view.innerHTML = `${ctx.head('Estadísticas', '', '', 'chart', 'Análisis')}<section class="panel"><div class="ph"><span class="ph-ico">${ctx.icon('clock')}</span><h2>Preparando el histórico</h2></div><p class="panel-sub">Resumiendo los días anteriores para que las próximas consultas gasten muy poco. Quedan ${data.preparando} días…</p></section>`;
        setTimeout(() => alive() && render(view, alive, ctx), 1500);
        return;
      }
      cache = { key, data };
    }
    const gen = new Date(data.generado);
    view.innerHTML = `
      ${ctx.head('Estadísticas', 'Analítica propia y sin cookies: de dónde llega la gente, qué mira, cuánto se queda y cuántos acaban inscritos y jugando. Los días van de medianoche a medianoche UTC (la 1:00 o las 2:00 en España).', `
        <span class="app-clock" title="Datos calculados a las ${gen.toLocaleTimeString('es-ES')}">${data.cache ? 'Caché · ' : ''}${gen.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-act="refresh" title="Recalcular ahora">${ctx.icon('refresh')}Actualizar</button>
        <button type="button" class="btn btn-ghost btn-sm" data-act="csv" title="Descargar lo de esta pestaña">${ctx.icon('download')}CSV</button>
        <div class="seg" id="st-range">${RANGES.map(([k, l, kb]) => `<button type="button" data-r="${k}" aria-pressed="${k === range}" title="Atajo: ${kb}">${l}</button>`).join('')}</div>`, 'chart', 'Análisis')}
      ${!data.medicionTiempo ? `<div class="banner banner-info">${ctx.icon('clock')}<div>El <b>tiempo en página</b> y el <b>scroll</b> empiezan a medirse cuando se aplique la migración <code>0024_panel.sql</code>. Todo lo demás ya funciona.</div></div>` : ''}
      <div class="tabs" role="tablist">${TABS.map(([k, l, ic]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}">${ctx.icon(ic)}${l}</button>`).join('')}</div>
      <div id="st-pane" class="tab-pane"></div>`;

    view.querySelector('#st-range').addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b || b.dataset.r === range) return;
      range = b.dataset.r;
      render(view, alive, ctx);
    });
    view.querySelector('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b || b.dataset.tab === tab) return;
      tab = b.dataset.tab;
      view.querySelectorAll('.tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', x === b));
      pane();
    });
    view.querySelector('[data-act="refresh"]').addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        const d = await ctx.api(`/api/admin/stats?range=${range}&tz=${TZ}&fresco=1`);
        cache = { key, data: d };
        if (alive()) render(view, alive, ctx);
      } catch (err) {
        window.DX.toast(err.message, 'error');
      }
    });
    view.querySelector('[data-act="csv"]').addEventListener('click', () => exportCsv(data));

    const el = view.querySelector('#st-pane');
    function pane() {
      stopLive();
      el.classList.remove('tab-pane');
      void el.offsetWidth;
      el.classList.add('tab-pane');
      ({ general, adquisicion, contenido, conversion, directo })[tab](el, data, ctx, alive);
      C.countUp(el);
    }
    pane();
  }

  /* ---------- General ---------- */
  function general(el, d, ctx) {
    const t = d.totales, a = d.anteriores;
    const { cur, prev } = claves(d);
    const S = porClave(d.serie), P = porClave(d.serieAnterior), I = porClave(d.inscripciones), IP = porClave(d.inscripcionesAnterior);
    const val = (m, f) => (f ? Number(f[m]) || 0 : 0);
    const serie = (m) => cur.map((c) => (m === 'ins' ? val('validas', I.get(c.k)) : val(m, S.get(c.k))));
    const serieP = (m) => prev.map((c) => (m === 'ins' ? val('validas', IP.get(c.k)) : val(m, P.get(c.k))));
    const ppv = t.visitas ? t.paginas / t.visitas : 0, ppvA = a.visitas ? a.paginas / a.visitas : 0;
    const reb = t.visitas ? (t.rebotes / t.visitas) * 100 : 0, rebA = a.visitas ? (a.rebotes / a.visitas) * 100 : 0;
    const tmv = t.visitas ? t.tiempo / t.visitas : 0, tmvA = a.visitas ? a.tiempo / a.visitas : 0;
    const conv = t.uv ? (t.inscritos / t.uv) * 100 : 0, convA = a.uv ? (a.inscritos / a.uv) * 100 : 0;
    const kpi = (m, label, ico, value, dl, sparkVals, opts) => `
      <button type="button" class="kpi" data-m="${m}" aria-pressed="${metric === m}">
        <span class="kpi-top"><span class="kpi-ico">${ctx.icon(ico)}</span><span class="kpi-label">${label}</span></span>
        <span class="kpi-value">${value}</span>${dl}
        ${C.spark(sparkVals, opts)}
      </button>`;
    const durSerie = cur.map((c) => { const f = S.get(c.k); return f && f.pv ? (Number(f.dur) || 0) / f.pv : 0; });
    el.innerHTML = `
      <div class="kpis">
        ${kpi('uv', 'Visitantes', 'users', `<span data-to="${t.uv}"></span>`, delta(t.uv, a.uv), serie('uv'))}
        ${kpi('pv', 'Páginas vistas', 'eye', `<span data-to="${t.pv}"></span>`, delta(t.pv, a.pv), serie('pv'), { color: '#7cc4ff' })}
        ${kpi('ins', 'Inscripciones', 'target', `<span data-to="${t.inscritos}"></span>`, delta(t.inscritos, a.inscritos), serie('ins'), { color: '#f0b03d' })}
        ${kpi('clics', 'Clics en enlaces', 'mouse', `<span data-to="${t.clics}"></span>`, delta(t.clics, a.clics), serie('clics'), { color: '#b06bff' })}
      </div>
      <div class="kpis">
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('funnel')}</span><span class="kpi-label">Conversión</span></span><span class="kpi-value"><span data-to="${conv.toFixed(2)}" data-dec="${conv < 10 ? 2 : 1}" data-suf="%"></span></span>${delta(conv, convA, { puntos: true })}<span class="kpi-sub">de visitante a inscrito</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('file')}</span><span class="kpi-label">Páginas por visita</span></span><span class="kpi-value"><span data-to="${ppv.toFixed(2)}" data-dec="1"></span></span>${delta(ppv, ppvA)}<span class="kpi-sub">${nf(t.visitas)} visitas</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('back')}</span><span class="kpi-label">Rebote</span></span><span class="kpi-value"><span data-to="${reb.toFixed(1)}" data-dec="0" data-suf="%"></span></span>${delta(reb, rebA, { puntos: true, inverso: true })}<span class="kpi-sub">se van tras ver 1 página</span></div>
        <div class="kpi no-spark"><span class="kpi-top"><span class="kpi-ico">${ctx.icon('clock')}</span><span class="kpi-label">Tiempo por visita</span></span><span class="kpi-value">${d.medicionTiempo ? esc(dur(tmv)) : '<small>sin medir</small>'}</span>${d.medicionTiempo ? delta(tmv, tmvA) : ''}<span class="kpi-sub">${t.scroll != null ? `bajan de media hasta el ${t.scroll}%` : 'con la pestaña visible'}</span></div>
      </div>

      <section class="panel">
        <div class="ph"><span class="ph-ico">${ctx.icon('pulse')}</span><h2 id="st-ch-t"></h2>
          <div class="ph-r chips" id="st-metric">${[['uv', 'Visitantes'], ['pv', 'Páginas vistas'], ['clics', 'Clics'], ['ins', 'Inscripciones'], ['dur', 'Tiempo medio']].map(([k, l]) => `<button type="button" class="chip" data-m="${k}" aria-pressed="${metric === k}">${l}</button>`).join('')}</div></div>
        <div id="st-chart"></div>
      </section>

      <div class="insights" id="st-ins"></div>

      <div class="grid-12 mt">
        <section class="panel c-8"><div class="ph"><span class="ph-ico">${ctx.icon('clock')}</span><h2>Cuándo entra la gente</h2><small class="ph-r" id="st-best"></small></div><div id="st-heat"></div></section>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${ctx.icon('cube')}</span><h2>Dispositivo</h2></div><div id="st-dev"></div></section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('globe')}</span><h2>Países</h2><small class="ph-r">visitas</small></div>${C.bars(d.visitas.pais.slice().sort((x, y) => y.n - x.n).slice(0, 8).map((r) => ({ label: `<span>${flag(r.k)}</span>${esc(PAIS(r.k))}`, value: r.n, extra: `${pct(r.reb, r.n)} rebote` })))}</section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('ext')}</span><h2>Canales</h2><small class="ph-r"><a href="#" data-goto="adquisicion" class="muted">ver todo</a></small></div>${C.bars(agruparCanales(d.visitas.ref).slice(0, 6).map((r) => ({ label: `<span class="tag-net" style="--c:${r.c}">${esc(r.n[0])}</span>${esc(r.n)}`, value: r.vis, color: r.c })))}</section>
      </div>`;

    // gráfico principal
    function draw() {
      const nombres = { uv: 'Visitantes', pv: 'Páginas vistas', clics: 'Clics', ins: 'Inscripciones', dur: 'Tiempo medio por página' };
      el.querySelector('#st-ch-t').textContent = `${nombres[metric]} ${d.bucket === 'hora' ? 'por hora' : 'por día'}`;
      let cv, pv;
      if (metric === 'dur') {
        cv = durSerie;
        pv = prev.map((c) => { const f = P.get(c.k); return f && f.pv ? (Number(f.dur) || 0) / f.pv : 0; });
      } else {
        cv = serie(metric);
        pv = serieP(metric);
      }
      const insBars = metric !== 'ins' ? serie('ins') : null;
      const color = { uv: '#37d6b4', pv: '#7cc4ff', clics: '#b06bff', ins: '#f0b03d', dur: '#a4f5c9' }[metric];
      const fmt = metric === 'dur' ? dur : nf;
      C.area(el.querySelector('#st-chart'), {
        labels: cur.map((c) => c.l),
        series: [
          { name: d.range === 'today' ? 'Hoy' : 'Este periodo', values: cv, color },
          { name: d.range === 'today' ? 'Ayer' : 'Periodo anterior', values: pv, color: '#8fa09c', dashed: true },
        ],
        bars: insBars ? { name: 'Inscripciones', values: insBars, color: 'rgba(240,176,61,.55)' } : null,
        aria: nombres[metric],
        tip: (i) => {
          const f = S.get(cur[i].k) || {};
          return `<b>${esc(cur[i].l)}${d.range === 'today' ? '' : ' · ' + esc(cur[i].d.toLocaleDateString('es-ES', { weekday: 'long' }))}</b>
            <div class="tr"><i style="--c:${color}"></i>${nombres[metric]}<span>${fmt(cv[i])}</span></div>
            <div class="tr"><i style="--c:#8fa09c"></i>Antes (${esc(prev[i].l || '')})<span>${fmt(pv[i])}</span></div>
            ${metric !== 'pv' ? `<div class="tr"><i style="--c:#7cc4ff"></i>Páginas vistas<span>${nf(f.pv)}</span></div>` : ''}
            ${insBars ? `<div class="tr"><i style="--c:#f0b03d"></i>Inscripciones<span>${nf(insBars[i])}</span></div>` : ''}`;
        },
      });
    }
    draw();
    const setMetric = (m) => {
      metric = m;
      el.querySelectorAll('[data-m]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.m === m));
      draw();
    };
    el.querySelectorAll('.kpis [data-m], #st-metric [data-m]').forEach((b) => b.addEventListener('click', () => setMetric(b.dataset.m)));
    el.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const b = document.querySelector(`.tabs [data-tab="${a.dataset.goto}"]`);
      if (b) b.click();
    }));

    const best = d.range === 'today' ? null : C.heatmap(el.querySelector('#st-heat'), d.calor);
    if (d.range === 'today') {
      el.querySelector('#st-heat').innerHTML = '<p class="panel-sub">El mapa de días y horas sale con 7 días o más. Hoy, mira el gráfico por horas de arriba.</p>';
    } else if (best) {
      el.querySelector('#st-best').innerHTML = `Pico: <b>${esc(best.dia)} ${best.hora}:00</b>`;
    }
    const devs = d.visitas.dev.slice().sort((x, y) => y.n - x.n);
    C.donut(el.querySelector('#st-dev'), devs.map((r) => ({ label: r.k === 'mobile' ? 'Móvil' : 'Ordenador', value: r.n, color: r.k === 'mobile' ? '#37d6b4' : '#7cc4ff' })), { centerLabel: devs[0] ? (devs[0].k === 'mobile' ? 'en móvil' : 'en ordenador') : '' });

    // ideas automáticas
    el.querySelector('#st-ins').innerHTML = insights(d, { best, cur, S, serie: serie('uv') }, ctx)
      .map((x) => `<div class="insight ${x.tipo || ''}"><span>${ctx.icon(x.ico)}</span><div>${x.txt}</div></div>`)
      .join('');
  }

  function agruparCanales(refs) {
    const m = new Map();
    for (const r of refs || []) {
      const c = canal(r.k);
      const x = m.get(c.k) || { ...c, vis: 0, reb: 0, pags: 0, t: 0, hosts: [] };
      x.vis += Number(r.n) || 0;
      x.reb += Number(r.reb) || 0;
      x.pags += Number(r.pags) || 0;
      x.t += Number(r.t) || 0;
      if (r.k !== 'direct') x.hosts.push(r);
      m.set(c.k, x);
    }
    return [...m.values()].sort((a, b) => b.vis - a.vis);
  }

  function insights(d, x, ctx) {
    const out = [];
    const t = d.totales, a = d.anteriores;
    const per = d.range === 'today' ? 'que ayer a esta hora' : 'que en el periodo anterior';
    if (a.uv || t.uv) {
      const ch = a.uv ? ((t.uv - a.uv) / a.uv) * 100 : 100;
      if (Math.abs(ch) >= 5) out.push({ ico: ch > 0 ? 'bolt' : 'pulse', tipo: ch > 0 ? '' : 'down', txt: `<b>${ch > 0 ? '+' : ''}${ch.toFixed(0)}% visitantes</b> ${per} (${nf(t.uv)} frente a ${nf(a.uv)}).` });
      else out.push({ ico: 'pulse', txt: `Visitantes <b>estables</b> ${per}: ${nf(t.uv)} frente a ${nf(a.uv)}.` });
    }
    // pico de un día (posible efecto de un vídeo o publicación)
    if (d.range !== 'today' && x.serie.length >= 5) {
      const vals = x.serie.slice();
      const ord = vals.slice().sort((p, q) => p - q);
      const med = ord[Math.floor(ord.length / 2)] || 0;
      const max = Math.max(...vals);
      const i = vals.indexOf(max);
      if (max >= 8 && max >= Math.max(2, med) * 2) {
        out.push({ ico: 'star', tipo: 'warn', txt: `<b>Pico el ${esc(x.cur[i].d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}</b>: ${nf(max)} visitantes, ${med ? (max / med).toFixed(1) + '× lo normal' : 'muy por encima de lo normal'}. ¿Qué se publicó ese día?` });
      }
    }
    const canales = agruparCanales(d.visitas.ref).filter((c) => c.k !== 'directo' && c.k !== 'interno');
    if (canales.length) {
      const c = canales[0];
      out.push({ ico: 'globe', txt: `El canal que más trae es <b>${esc(c.n)}</b>: ${nf(c.vis)} visitas, ${pct(c.reb, c.vis)} de rebote y ${(c.pags / (c.vis || 1)).toFixed(1)} páginas por visita.` });
    }
    const dir = agruparCanales(d.visitas.ref).find((c) => c.k === 'directo');
    if (dir && t.visitas && dir.vis / t.visitas > 0.6) {
      out.push({ ico: 'link', tipo: 'warn', txt: `<b>${pct(dir.vis, t.visitas)} de las visitas llegan sin origen</b> (apps como TikTok o Discord no lo dicen). Pon <code>?origen=tiktok</code> y similares en los enlaces de cada red para saber de cuál vienen.` });
    }
    // conversión por campaña
    const ins = new Map((d.inscritosOrigen || []).map((r) => [r.k, Number(r.n) || 0]));
    const camp = (d.visitas.origen || []).filter((r) => r.k && r.n >= 5).map((r) => ({ k: r.k, v: r.n, i: ins.get(r.k) || 0 })).sort((p, q) => q.i / q.v - p.i / p.v);
    if (camp.length) out.push({ ico: 'target', txt: `La campaña que mejor convierte es <b>${esc(origenN(camp[0].k))}</b>: ${pct(camp[0].i, camp[0].v, 1)} de sus visitas se inscriben (${nf(camp[0].i)} de ${nf(camp[0].v)}).` });
    if (x.best) out.push({ ico: 'clock', txt: `La hora con más tráfico es el <b>${esc(x.best.dia)} a las ${x.best.hora}:00</b>. Buen momento para publicar o anunciar algo.` });
    const entradas = (d.visitas.entrada || []).filter((r) => r.n >= 10).map((r) => ({ ...r, tasa: r.reb / r.n })).sort((p, q) => q.tasa - p.tasa);
    if (entradas.length && entradas[0].tasa > 0.7) out.push({ ico: 'back', tipo: 'down', txt: `<b>${esc(pagina(entradas[0].k).nombre)}</b> tiene un ${pct(entradas[0].reb, entradas[0].n)} de rebote cuando es la primera página que ven. Revisa que deje claro qué hacer después.` });
    const movil = (d.visitas.dev || []).find((r) => r.k === 'mobile');
    if (movil && t.visitas && movil.n / t.visitas > 0.55) out.push({ ico: 'cube', txt: `<b>${pct(movil.n, t.visitas)} de las visitas son desde el móvil</b>: cualquier cambio en la web hay que mirarlo primero ahí.` });
    return out.slice(0, 6);
  }

  /* ---------- Adquisición ---------- */
  function adquisicion(el, d, ctx) {
    const t = d.totales;
    const canales = agruparCanales(d.visitas.ref);
    const ins = new Map((d.inscritosOrigen || []).map((r) => [r.k, Number(r.n) || 0]));
    const visO = new Map((d.visitas.origen || []).map((r) => [r.k, r]));
    const origenes = [...new Set([...visO.keys(), ...ins.keys()])]
      .map((k) => ({ k, vis: visO.get(k) ? visO.get(k).n : 0, reb: visO.get(k) ? visO.get(k).reb : 0, ins: ins.get(k) || 0 }))
      .sort((a, b) => (b.k ? 1 : 0) - (a.k ? 1 : 0) || b.vis - a.vis);
    const nombres = new Map((d.creadores || []).map((c) => [c.codigo, c.nombre]));
    const insC = new Map((d.inscritosCodigo || []).map((r) => [r.k, Number(r.n) || 0]));
    const codigos = [...new Set([...(d.visitas.codigo || []).map((r) => r.k), ...insC.keys()])].map((k) => {
      const v = (d.visitas.codigo || []).find((r) => r.k === k);
      return { k, nombre: nombres.get(k), vis: v ? v.n : 0, ins: insC.get(k) || 0 };
    });
    const creadores = codigos.filter((c) => c.nombre).sort((a, b) => b.ins - a.ins || b.vis - a.vis);
    const jugadores = codigos.filter((c) => !c.nombre);
    const jVis = jugadores.reduce((a, b) => a + b.vis, 0), jIns = jugadores.reduce((a, b) => a + b.ins, 0);
    const hosts = (d.visitas.ref || []).filter((r) => r.k !== 'direct').sort((a, b) => b.n - a.n);

    el.innerHTML = `
      <div class="grid-12">
        <section class="panel c-5"><div class="ph"><span class="ph-ico">${ctx.icon('globe')}</span><h2>Visitas por canal</h2></div><div id="aq-donut"></div>
          <p class="note">${ctx.icon('ext')}<span>"Directo o app" son visitas sin web de origen: enlaces escritos a mano, favoritos o apps (TikTok, Discord, WhatsApp) que no lo dicen.</span></p></section>
        <section class="panel c-7"><div class="ph"><span class="ph-ico">${ctx.icon('poll')}</span><h2>Calidad de cada canal</h2><small class="ph-r">¿la gente que llega se queda?</small></div>
          <div class="table-wrap" style="box-shadow:none"><table class="table"><thead><tr><th>Canal</th><th class="num">Visitas</th><th class="num">Rebote</th><th class="num">Págs./visita</th><th class="num hide-sm">Tiempo</th></tr></thead><tbody>
          ${canales.map((c) => `<tr><td><div class="cell-title" style="min-width:150px"><span class="tag-net" style="--c:${c.c}">${esc(c.n[0])}</span><b>${esc(c.n)}</b></div></td><td class="num">${nf(c.vis)}</td><td class="num"><span class="mini-bar" style="--w:${pct(c.reb, c.vis)};--c:${c.reb / (c.vis || 1) > 0.65 ? 'var(--danger)' : 'var(--accent)'}"><i></i></span>${pct(c.reb, c.vis)}</td><td class="num">${(c.pags / (c.vis || 1)).toFixed(1)}</td><td class="num hide-sm">${d.medicionTiempo ? dur(c.t / (c.vis || 1)) : '·'}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty-state">Sin visitas en este periodo.</div></td></tr>`}
          </tbody></table></div></section>

        <section class="panel c-12"><div class="ph"><span class="ph-ico">${ctx.icon('target')}</span><h2>Campañas <code style="font-size:12px">?origen=</code>: visitas e inscripciones</h2><small class="ph-r">${nf(t.inscritos)} inscripciones en el periodo</small></div>
          <div class="table-wrap" style="box-shadow:none"><table class="table"><thead><tr><th>Campaña</th><th class="num">Visitas</th><th class="num hide-sm">Rebote</th><th class="num">Inscripciones</th><th>Conversión</th></tr></thead><tbody>
          ${origenes.map((o) => {
            const cv = o.vis ? (o.ins / o.vis) * 100 : 0;
            return `<tr><td><div class="cell-title" style="min-width:150px"><span class="tag-net" style="--c:${origenC(o.k)}">${esc(origenN(o.k)[0])}</span><div><b>${esc(origenN(o.k))}</b>${o.k ? `<small>?origen=${esc(o.k)}</small>` : '<small>visitas sin campaña</small>'}</div></div></td><td class="num">${nf(o.vis)}</td><td class="num hide-sm">${o.vis ? pct(o.reb, o.vis) : '·'}</td><td class="num"><b>${nf(o.ins)}</b></td><td><span class="mini-bar" style="--w:${Math.min(100, cv * 5).toFixed(1)}%;--c:#f0b03d"><i></i></span><span class="mono" style="font-size:12px">${o.vis ? cv.toFixed(1) + '%' : '·'}</span></td></tr>`;
          }).join('') || `<tr><td colspan="5"><div class="empty-state">Nadie ha llegado todavía con un enlace de campaña en este periodo.</div></td></tr>`}
          </tbody></table></div>
          <p class="note">${ctx.icon('link')}<span>Los enlaces de campaña son <code>desafioxtremo.site/?origen=tiktok</code> (también youtube, instagram, discord, twitch, launcher y creador). La inscripción recuerda el origen 30 días, aunque se inscriban otro día.</span></p></section>

        <section class="panel c-7"><div class="ph"><span class="ph-ico">${ctx.icon('star')}</span><h2>Creadores</h2><small class="ph-r">en este periodo</small></div>
          ${creadores.length ? `<div class="table-wrap" style="box-shadow:none"><table class="table"><thead><tr><th>Creador</th><th class="num">Visitas</th><th class="num">Inscritos</th><th class="num">Conversión</th></tr></thead><tbody>${creadores
            .map((c, i) => `<tr class="rank-${i + 1}"><td><div class="cell-title" style="min-width:160px"><span class="rank-n">${i + 1}</span><div><b>${esc(c.nombre)}</b><small>?ref=${esc(c.k)}</small></div></div></td><td class="num">${nf(c.vis)}</td><td class="num"><b>${nf(c.ins)}</b></td><td class="num">${c.vis ? pct(c.ins, c.vis, 1) : '·'}</td></tr>`)
            .join('')}</tbody></table></div>` : '<p class="panel-sub">Ningún creador ha traído visitas en este periodo.</p>'}
        </section>
        <section class="panel c-5"><div class="ph"><span class="ph-ico">${ctx.icon('users')}</span><h2>Invitaciones de jugadores</h2></div>
          <div class="facts"><div><small>Visitas con invitación</small><b>${nf(jVis)}</b></div><div><small>Se inscribieron</small><b>${nf(jIns)}</b></div><div><small>Códigos distintos</small><b>${nf(jugadores.length)}</b></div></div>
          <p class="panel-sub">Cada inscrito tiene su enlace de invitación (?ref=). Aquí cuentan los que no son de creadores.</p></section>

        <section class="panel c-12"><div class="ph"><span class="ph-ico">${ctx.icon('ext')}</span><h2>Webs que enlazan</h2><small class="ph-r">${nf(hosts.length)} dominios</small></div>
          ${C.bars(hosts.slice(0, 14).map((r) => { const c = canal(r.k); return { label: `<span class="tag-net" style="--c:${c.c}">${esc(c.n[0])}</span>${esc(r.k)}`, value: r.n, extra: `${pct(r.reb, r.n)} rebote`, color: c.c }; }), { empty: 'Nadie ha llegado desde otra web en este periodo.' })}</section>
      </div>`;
    C.donut(el.querySelector('#aq-donut'), canales.map((c) => ({ label: c.n, value: c.vis, color: c.c })), { center: nf(t.visitas), centerLabel: 'visitas' });
  }

  /* ---------- Contenido ---------- */
  function contenido(el, d, ctx) {
    const ent = new Map((d.visitas.entrada || []).map((r) => [r.k, r]));
    const sal = new Map((d.visitas.salida || []).map((r) => [r.k, r]));
    const maxPv = Math.max(1, ...d.paginas.map((p) => p.pv));
    const prof = new Map((d.visitas.prof || []).map((r) => [Number(r.k), Number(r.n) || 0]));
    const clicsAgr = new Map();
    for (const c of d.clics || []) {
      const x = clicsAgr.get(c.target) || { target: c.target, n: 0, uv: 0, desde: [] };
      x.n += c.n;
      x.uv += c.uv;
      x.desde.push(c);
      clicsAgr.set(c.target, x);
    }
    const clics = [...clicsAgr.values()].sort((a, b) => b.n - a.n);
    const descargas = clics.find((c) => c.target === '/api/launcher/version');
    el.innerHTML = `
      <section class="panel"><div class="ph"><span class="ph-ico">${ctx.icon('file')}</span><h2>Páginas</h2><small class="ph-r">${d.medicionTiempo ? 'tiempo y scroll medidos con la pestaña visible' : ''}</small></div>
        <div class="table-wrap" style="box-shadow:none"><table class="table"><thead><tr><th>Página</th><th class="num">Vistas</th><th class="num hide-sm">Únicos</th><th class="num">Tiempo medio</th><th>Scroll</th><th class="num hide-sm">Entradas</th><th class="num hide-sm">Rebote</th><th class="num hide-sm">Salidas</th></tr></thead><tbody>
        ${d.paginas.map((p) => {
          const e = ent.get(p.path), s = sal.get(p.path);
          return `<tr><td>${pagHtml(p.path)}</td>
            <td class="num"><span class="mini-bar" style="--w:${((p.pv / maxPv) * 100).toFixed(1)}%"><i></i></span>${nf(p.pv)}</td>
            <td class="num hide-sm">${nf(p.uv)}</td>
            <td class="num">${d.medicionTiempo && p.dur ? dur(p.dur / p.pv) : '·'}</td>
            <td>${p.scroll != null ? `<span class="mini-bar" style="--w:${Math.round(p.scroll)}%;--c:${p.scroll < 40 ? 'var(--warn)' : 'var(--accent)'}"><i></i></span><span class="mono" style="font-size:12px">${Math.round(p.scroll)}%</span>` : '<span class="muted">·</span>'}</td>
            <td class="num hide-sm">${e ? nf(e.n) : '0'}</td>
            <td class="num hide-sm">${e ? pct(e.reb, e.n) : '·'}</td>
            <td class="num hide-sm">${s ? pct(s.n, p.pv) : '0%'}</td></tr>`;
        }).join('') || `<tr><td colspan="8"><div class="empty-state">Sin visitas en este periodo.</div></td></tr>`}
        </tbody></table></div>
        <p class="note">${ctx.icon('eye')}<span><b>Entradas</b>: visitas que empiezan en esa página. <b>Rebote</b>: de esas, las que se van sin ver otra. <b>Salidas</b>: de todas las vistas de la página, cuántas fueron la última de la visita.</span></p></section>

      <div class="grid-12">
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('download')}</span><h2>Clics en enlaces</h2>${descargas ? `<small class="ph-r"><b style="color:var(--accent-strong)">${nf(descargas.n)}</b> descargas del launcher</small>` : ''}</div>
          ${C.bars(clics.slice(0, 12).map((c) => { const [tipo, col] = clicTipo(c.target); return { label: `${esc(c.target === '/api/launcher/version' ? 'Descargar launcher' : pagina(c.target).nombre === c.target ? c.target : pagina(c.target).nombre)}`, value: c.n, extra: `${esc(tipo)} · ${nf(c.uv)} personas`, color: col, title: c.desde.map((x) => `${pagina(x.path).nombre}: ${x.n}`).join('\n') }; }), { empty: 'Nadie ha pulsado enlaces en este periodo.' })}</section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('poll')}</span><h2>Páginas por visita</h2><small class="ph-r">cuántas ve cada persona</small></div><div id="ct-prof"></div></section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('flag')}</span><h2>Por dónde entran</h2></div>
          ${C.bars((d.visitas.entrada || []).slice().sort((a, b) => b.n - a.n).slice(0, 8).map((r) => ({ label: esc(pagina(r.k).nombre), value: r.n, extra: `${pct(r.reb, r.n)} rebote` })))}</section>
        <section class="panel c-6"><div class="ph"><span class="ph-ico">${ctx.icon('logout')}</span><h2>Por dónde se van</h2></div>
          ${C.bars((d.visitas.salida || []).slice().sort((a, b) => b.n - a.n).slice(0, 8).map((r) => ({ label: esc(pagina(r.k).nombre), value: r.n, color: '#ff9d9d' })))}</section>
      </div>`;
    C.columns(el.querySelector('#ct-prof'), Array.from({ length: 8 }, (_, i) => ({ label: i === 7 ? '8+' : String(i + 1), value: prof.get(i + 1) || 0, hot: i === 0, title: `${i === 7 ? '8 o más' : i + 1} página(s): ${nf(prof.get(i + 1) || 0)} visitas` })), { height: 150 });
  }

  /* ---------- Conversión ---------- */
  function conversion(el, d, ctx) {
    const t = d.totales, a = d.anteriores;
    const { cur, prev } = claves(d);
    const I = porClave(d.inscripciones), IP = porClave(d.inscripcionesAnterior);
    el.innerHTML = `
      <section class="panel"><div class="ph"><span class="ph-ico">${ctx.icon('funnel')}</span><h2>Del primer clic a jugar</h2><small class="ph-r">en este periodo, frente al anterior</small></div>
        <div id="cv-funnel"></div>
        <p class="note">${ctx.icon('eye')}<span>Las barras van en escala logarítmica para que se vean todos los pasos. Cada paso cuenta lo que pasó <b>dentro del periodo</b>: alguien que visitó la semana pasada y se inscribe hoy suma a las inscripciones de hoy. Por eso un paso puede ser mayor que el anterior.</span></p></section>
      <div class="grid-12">
        <section class="panel c-8"><div class="ph"><span class="ph-ico">${ctx.icon('target')}</span><h2>Inscripciones ${d.bucket === 'hora' ? 'por hora' : 'por día'}</h2></div><div id="cv-chart"></div></section>
        <section class="panel c-4"><div class="ph"><span class="ph-ico">${ctx.icon('globe')}</span><h2>Inscripciones por origen</h2></div>
          ${C.bars((d.inscritosOrigen || []).slice().sort((x, y) => y.n - x.n).map((r) => ({ label: `<span class="tag-net" style="--c:${origenC(r.k)}">${esc(origenN(r.k)[0])}</span>${esc(r.k ? origenN(r.k) : 'Sin origen')}`, value: r.n, color: origenC(r.k) })), { empty: 'Sin inscripciones en este periodo.' })}</section>
      </div>`;
    const stepDelta = (c, p) => `<div>${delta(c, p)}</div>`;
    C.funnel(el.querySelector('#cv-funnel'), [
      { label: 'Visitantes en la web', value: t.uv, hint: `${nf(t.visitas)} visitas`, delta: stepDelta(t.uv, a.uv) },
      { label: 'Inician sesión con Discord por primera vez', value: t.cuentas, hint: 'cuentas nuevas en la web', delta: stepDelta(t.cuentas, a.cuentas) },
      { label: 'Se inscriben al Desafío', value: t.inscritos, hint: 'inscripciones válidas', delta: stepDelta(t.inscritos, a.inscritos) },
      { label: 'Vinculan su Minecraft en el launcher', value: t.vinculados, hint: 'cuentas de Minecraft nuevas', delta: stepDelta(t.vinculados, a.vinculados) },
      { label: 'Entran al servidor por primera vez', value: t.jugadores, hint: 'jugadores nuevos', delta: stepDelta(t.jugadores, a.jugadores) },
    ]);
    C.area(el.querySelector('#cv-chart'), {
      labels: cur.map((c) => c.l),
      series: [
        { name: 'Este periodo', values: cur.map((c) => Number((I.get(c.k) || {}).validas) || 0), color: '#f0b03d' },
        { name: 'Periodo anterior', values: prev.map((c) => Number((IP.get(c.k) || {}).validas) || 0), color: '#8fa09c', dashed: true },
      ],
      height: 240,
      aria: 'Inscripciones',
    });
  }

  /* ---------- En directo ---------- */
  function directo(el, d, ctx, alive) {
    el.innerHTML = `
      <div class="grid-12">
        <section class="panel c-7"><div class="ph"><span class="ph-ico">${ctx.icon('pulse')}</span><h2>En la web ahora mismo</h2><small class="ph-r" id="lv-t"></small></div>
          <div class="live-big"><span class="num" id="lv-n">·</span><div><p id="lv-sub">personas en los últimos 5 minutos</p><p class="panel-sub" id="lv-mov"></p></div></div>
          <div style="margin-top:22px" id="lv-cols"></div></section>
        <section class="panel c-5"><div class="ph"><span class="ph-ico">${ctx.icon('file')}</span><h2>Qué están viendo</h2></div><div id="lv-pags"></div></section>
        <section class="panel c-12"><div class="ph"><span class="ph-ico">${ctx.icon('game')}</span><h2>En el servidor</h2></div><div id="lv-srv"></div></section>
      </div>`;
    async function tick() {
      if (!alive() || !el.isConnected) return stopLive();
      if (document.hidden) return;
      try {
        const l = await ctx.api('/api/admin/stats/live');
        if (!el.isConnected) return;
        el.querySelector('#lv-n').textContent = nf(l.ahora);
        el.querySelector('#lv-t').textContent = 'actualizado ' + new Date(l.generado).toLocaleTimeString('es-ES');
        el.querySelector('#lv-mov').textContent = l.ahora ? `${nf(l.movil)} desde el móvil · ${nf(l.ahora - l.movil)} desde ordenador` : 'Nadie navegando ahora.';
        const mins = new Map((l.minutos || []).map((m) => [m.m, m.n]));
        const rows = [];
        for (let i = 29; i >= 0; i--) {
          const t = new Date(Date.now() - i * 60000);
          t.setSeconds(0, 0);
          const k = t.toISOString().slice(0, 17) + '00Z';
          rows.push({ label: i % 5 === 0 ? (i ? `-${i}m` : 'ahora') : '', value: mins.get(k) || 0, title: `${t.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}: ${mins.get(k) || 0} páginas vistas` });
        }
        C.columns(el.querySelector('#lv-cols'), rows, { height: 90, maxLabels: 30, empty: 'Sin páginas vistas en la última media hora.' });
        el.querySelector('#lv-pags').innerHTML = C.bars((l.paginas || []).map((p) => ({ label: esc(pagina(p.path).nombre), value: p.n })), { empty: 'Nadie ahora mismo.', pct: false });
        const j = l.jugadores;
        el.querySelector('#lv-srv').innerHTML = j
          ? `<div class="srv">${Object.entries(j.servidores).map(([k, n]) => `<div class="srv-row"><span class="live-dot${n ? '' : ' off'}"></span><div><b>${esc(k)}</b><small> · servidor</small></div><span class="n">${nf(n)}</span></div>`).join('') || '<p class="panel-sub">La red está encendida pero no hay nadie.</p>'}</div>`
          : '<p class="panel-sub">La red no ha dado señales en los últimos 12 minutos (apagada o sin conexión).</p>';
      } catch (err) {
        el.querySelector('#lv-t').textContent = err.message;
      }
    }
    tick();
    liveTimer = setInterval(tick, 60000);
  }
  function stopLive() {
    if (liveTimer) clearInterval(liveTimer);
    liveTimer = null;
  }

  /* ---------- CSV ---------- */
  function exportCsv(d) {
    const filas = [];
    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    if (tab === 'contenido') {
      filas.push(['pagina', 'ruta', 'vistas', 'unicos', 'segundos_medios', 'scroll_medio']);
      d.paginas.forEach((p) => filas.push([pagina(p.path).nombre, p.path, p.pv, p.uv, p.pv ? Math.round((p.dur || 0) / p.pv) : '', p.scroll == null ? '' : Math.round(p.scroll)]));
    } else if (tab === 'adquisicion') {
      filas.push(['dimension', 'valor', 'visitas', 'rebotes', 'paginas', 'segundos']);
      ['ref', 'origen', 'codigo', 'pais', 'dev'].forEach((k) => (d.visitas[k] || []).forEach((r) => filas.push([k, r.k, r.n, r.reb, r.pags, r.t])));
    } else {
      const { cur } = claves(d);
      const S = porClave(d.serie), I = porClave(d.inscripciones);
      filas.push(['periodo', 'visitantes', 'paginas_vistas', 'clics', 'segundos', 'inscripciones']);
      cur.forEach((c) => { const f = S.get(c.k) || {}; filas.push([c.k, f.uv || 0, f.pv || 0, f.clics || 0, f.dur || 0, (I.get(c.k) || {}).validas || 0]); });
    }
    const blob = new Blob(['﻿' + filas.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `estadisticas-${tab}-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- atajos D / W / M / T ---------- */
  function onKey(e, rerender) {
    if (e.ctrlKey || e.metaKey || e.altKey || !location.hash.startsWith('#estadisticas')) return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') || document.querySelector('.drawer, .cmdk-overlay')) return;
    const r = { d: 'today', w: '7d', m: '30d', t: '90d' }[e.key.toLowerCase()];
    if (!r || r === range) return;
    range = r;
    rerender();
  }

  window.DXPanelStats = { render, stopLive, onKey, reset: () => (cache = null), pagina, canal, origenN };
})();
