/* ==========================================================================
   panel-ui.js · gráficos y piezas visuales del panel (/admin.html), sin
   librerías: SVG y HTML a mano para que pesen poco y sigan el estilo de la casa.

   DXCharts.area(el, opts)      líneas con área, periodo anterior y barras
   DXCharts.donut(el, items)    anillo por categorías con leyenda
   DXCharts.heatmap(el, cells)  día de la semana × hora
   DXCharts.funnel(el, steps)   embudo con % de paso a paso
   DXCharts.bars(rows, opts)    barras horizontales (devuelve HTML)
   DXCharts.columns(el, rows)   columnas verticales simples
   DXCharts.spark(values)       mini gráfico para las tarjetas (devuelve SVG)
   DXCharts.ring(pct, label)    anillo de progreso (devuelve SVG)
   DXCharts.countUp(root)       anima los [data-to] de 0 a su valor
   DXCharts.COLORS              paleta por categorías
   ========================================================================== */
(function () {
  const esc = window.DX.escapeHtml;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLORS = ['#37d6b4', '#7cc4ff', '#a4f5c9', '#f0b03d', '#b06bff', '#ff5c86', '#6d78f5', '#ff7a3d', '#74d98a', '#808d8a'];
  const nf = (n, d) => (Number(n) || 0).toLocaleString('es-ES', { maximumFractionDigits: d == null ? 0 : d });
  let uid = 0;

  /** Redondea el máximo del eje a un número "bonito" (1, 2, 2.5, 5 × 10^n). */
  function niceMax(v) {
    if (v <= 0) return 1;
    // con cifras pequeñas, máximos que dan rayas enteras (4 tramos)
    if (v > 1 && v <= 4) return 4;
    if (v > 4 && v <= 8) return 8;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / p;
    const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return n * p;
  }
  const compact = (n) => (n >= 10000 ? nf(n / 1000, 0) + 'k' : n >= 1000 ? nf(n / 1000, 1) + 'k' : nf(n, n < 10 && n % 1 ? 1 : 0));

  /* ---------- área / líneas ---------- */
  /**
   * opts = {
   *   labels: ['1 dic', ...]                       etiqueta corta por punto
   *   series: [{ name, values, color, dashed, fill, width }]
   *   bars:   { name, values, color }             (opcional) eje propio, a la derecha
   *   tip:    (i) => html                         contenido del tooltip
   *   height: 280
   * }
   */
  function area(el, opts) {
    const id = 'ch' + ++uid;
    const labels = opts.labels || [];
    const n = labels.length;
    if (!n) {
      el.innerHTML = '<div class="empty-state">Sin datos en este periodo.</div>';
      return;
    }
    const W = 1000;
    const H = opts.height || 280;
    const PT = 14, PB = 8;
    const series = opts.series || [];
    const maxL = niceMax(Math.max(1, ...series.flatMap((s) => s.values.map((v) => Number(v) || 0))));
    const bars = opts.bars && opts.bars.values && opts.bars.values.some((v) => v > 0) ? opts.bars : null;
    // las barras van en su propia escala, por debajo de la línea (el pico ocupa ~45% del alto)
    const maxB = bars ? Math.max(1, ...bars.values) / 0.45 : 1;
    const step = n > 1 ? W / (n - 1) : 0;
    const X = (i) => (n > 1 ? i * step : W / 2);
    const Y = (v, max) => PT + (1 - (Number(v) || 0) / max) * (H - PT - PB);
    const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v, maxL).toFixed(1)}`).join(' ');
    // curva suave (Catmull-Rom → Bézier) para la serie principal
    const smooth = (vals) => {
      if (vals.length < 3) return path(vals);
      const p = vals.map((v, i) => [X(i), Y(v, maxL)]);
      let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
      for (let i = 0; i < p.length - 1; i++) {
        const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        // sin pasarse por debajo del eje
        c1[1] = Math.min(c1[1], H - PB); c2[1] = Math.min(c2[1], H - PB);
        d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d;
    };
    const gridVals = [0, 0.25, 0.5, 0.75, 1];
    const grid = gridVals.map((f) => `<line class="ch-grid" x1="0" x2="${W}" y1="${Y(f * maxL, maxL).toFixed(1)}" y2="${Y(f * maxL, maxL).toFixed(1)}"/>`).join('');
    const yLabels = gridVals.map((f) => `<span style="top:${((Y(f * maxL, maxL) / H) * 100).toFixed(2)}%">${compact(f * maxL)}</span>`).join('');
    const bw = Math.max(2, Math.min(26, (W / Math.max(n, 1)) * 0.42));
    const barSvg = bars
      ? `<g class="ch-bars">${bars.values
          .map((v, i) => (v > 0 ? `<rect x="${Math.min(W - bw, Math.max(0, X(i) - bw / 2)).toFixed(1)}" y="${Y(v, maxB).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - PB - Y(v, maxB)).toFixed(1)}" rx="3" fill="${bars.color || '#f0b03d'}" style="--i:${i}"/>` : ''))
          .join('')}</g>`
      : '';
    const defs = series
      .map((s, k) => `<linearGradient id="${id}g${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity="${k === 0 ? 0.34 : 0.14}"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`)
      .join('');
    const lines = series
      .slice()
      .reverse()
      .map((s) => {
        const k = series.indexOf(s);
        const d = k === 0 ? smooth(s.values) : path(s.values);
        const fill = s.fill !== false && !s.dashed ? `<path class="ch-area" d="${d} L${X(n - 1).toFixed(1)},${H - PB} L${X(0).toFixed(1)},${H - PB} Z" fill="url(#${id}g${k})"/>` : '';
        return `${fill}<path class="ch-line${s.dashed ? ' dashed' : ''}${k === 0 ? ' main' : ''}" d="${d}" stroke="${s.color}" stroke-width="${s.width || (k === 0 ? 2.6 : 1.8)}"/>`;
      })
      .join('');
    // cuantas etiquetas quepan: unas 64 px por fecha
    const caben = Math.max(2, Math.floor((el.clientWidth || 600) / 64));
    const every = Math.max(1, Math.ceil(n / Math.min(opts.maxLabels || 8, caben)));
    const legend = series
      .map((s) => `<span><i class="${s.dashed ? 'dashed' : ''}" style="--c:${s.color}"></i>${esc(s.name)}</span>`)
      .concat(bars ? [`<span title="Las barras usan su propia escala: pasa el ratón por el gráfico para ver la cifra"><i class="bar" style="--c:${bars.color || '#f0b03d'}"></i>${esc(bars.name)} <small style="opacity:.6">(escala propia)</small></span>`] : [])
      .join('');
    el.innerHTML = `
      <div class="ch" style="--h:${H}px">
        <div class="ch-y">${yLabels}</div>
        <div class="ch-plot">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(opts.aria || 'Gráfico')}">
            <defs>${defs}</defs>
            ${grid}${barSvg}<g class="ch-lines">${lines}</g>
            <line class="ch-hover" x1="0" x2="0" y1="0" y2="${H}" visibility="hidden"/>
          </svg>
          <div class="ch-dots"></div>
          <div class="ch-tip" hidden></div>
        </div>
      </div>
      <div class="ch-x">${labels.map((l, i) => `<span style="left:${((X(i) / W) * 100).toFixed(2)}%">${(i % every === 0 && (i === n - 1 || n - 1 - i >= every * 0.6)) || i === n - 1 ? esc(l) : ''}</span>`).join('')}</div>
      ${opts.legend === false ? '' : `<div class="ch-legend">${legend}</div>`}`;
    if (!reduce) requestAnimationFrame(() => el.querySelector('.ch').classList.add('ch-in'));
    else el.querySelector('.ch').classList.add('ch-in', 'ch-static');
    const plot = el.querySelector('.ch-plot');
    const svg = plot.querySelector('svg');
    const tip = plot.querySelector('.ch-tip');
    const hl = svg.querySelector('.ch-hover');
    const dots = plot.querySelector('.ch-dots');
    function show(i) {
      const px = X(i);
      hl.setAttribute('x1', px);
      hl.setAttribute('x2', px);
      hl.setAttribute('visibility', 'visible');
      dots.innerHTML = series
        .map((s) => `<i style="left:${((px / W) * 100).toFixed(2)}%;top:${((Y(s.values[i], maxL) / H) * 100).toFixed(2)}%;--c:${s.color}"></i>`)
        .join('');
      tip.hidden = false;
      tip.innerHTML = opts.tip ? opts.tip(i) : `<b>${esc(labels[i])}</b>${series.map((s) => `${esc(s.name)}: ${nf(s.values[i])}`).join('<br>')}`;
      const left = (px / W) * 100;
      tip.style.left = left + '%';
      tip.classList.toggle('flip', left > 70);
      tip.classList.toggle('flip-l', left < 18);
    }
    plot.addEventListener('pointermove', (e) => {
      const r = plot.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W;
      show(Math.max(0, Math.min(n - 1, Math.round(step ? x / step : 0))));
    });
    plot.addEventListener('pointerleave', () => {
      tip.hidden = true;
      dots.innerHTML = '';
      hl.setAttribute('visibility', 'hidden');
    });
  }

  /* ---------- columnas verticales ---------- */
  function columns(el, rows, opts) {
    opts = opts || {};
    if (!rows.length || !rows.some((r) => r.value > 0)) {
      el.innerHTML = `<div class="empty-state">${esc(opts.empty || 'Sin datos todavía.')}</div>`;
      return;
    }
    const max = Math.max(1, ...rows.map((r) => r.value));
    const every = Math.max(1, Math.ceil(rows.length / (opts.maxLabels || 10)));
    el.innerHTML = `<div class="cols" style="--h:${opts.height || 140}px">${rows
      .map(
        (r, i) => `<div class="col" title="${esc(r.title || `${r.label}: ${nf(r.value)}`)}"><div class="col-bar${r.hot ? ' hot' : ''}" style="--v:${((r.value / max) * 100).toFixed(1)}%;--i:${i}"><b>${r.value ? compact(r.value) : ''}</b></div><span>${i % every === 0 || i === rows.length - 1 ? esc(r.label) : ''}</span></div>`
      )
      .join('')}</div>`;
  }

  /* ---------- anillo por categorías ---------- */
  function donut(el, items, opts) {
    opts = opts || {};
    const total = items.reduce((a, b) => a + (Number(b.value) || 0), 0);
    if (!total) {
      el.innerHTML = '<div class="empty-state">Sin datos en este periodo.</div>';
      return;
    }
    const R = 42, C = 2 * Math.PI * R;
    let off = 0;
    const segs = items
      .map((it, i) => {
        const frac = (Number(it.value) || 0) / total;
        const len = Math.max(0, frac * C - (items.length > 1 ? 1.6 : 0));
        const seg = `<circle r="${R}" cx="50" cy="50" fill="none" stroke="${it.color || COLORS[i % COLORS.length]}" stroke-width="11" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" style="--i:${i}"/>`;
        off += frac * C;
        return seg;
      })
      .join('');
    const top = items[0];
    el.innerHTML = `<div class="donut">
        <div class="donut-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle r="${R}" cx="50" cy="50" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="11"/><g transform="rotate(-90 50 50)">${segs}</g></svg>
          <div class="donut-c"><b>${opts.center != null ? esc(opts.center) : Math.round(((Number(top.value) || 0) / total) * 100) + '%'}</b><small>${esc(opts.centerLabel || top.label)}</small></div></div>
        <ul class="donut-legend">${items
          .map((it, i) => `<li><i style="--c:${it.color || COLORS[i % COLORS.length]}"></i><span>${esc(it.label)}</span><b>${nf(it.value)}</b><small>${Math.round(((Number(it.value) || 0) / total) * 100)}%</small></li>`)
          .join('')}</ul></div>`;
  }

  /* ---------- mapa de calor día × hora ---------- */
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const DIAS_LARGO = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  function heatmap(el, cells) {
    // w de SQLite: 0 = domingo → índice 6
    const m = Array.from({ length: 7 }, () => new Array(24).fill(0));
    for (const c of cells || []) m[(Number(c.w) + 6) % 7][Number(c.h)] += Number(c.n) || 0;
    const max = Math.max(0, ...m.flat());
    if (!max) {
      el.innerHTML = '<div class="empty-state">Sin datos suficientes.</div>';
      return null;
    }
    let best = { d: 0, h: 0, n: -1 };
    m.forEach((row, d) => row.forEach((n, h) => n > best.n && (best = { d, h, n })));
    el.innerHTML = `<div class="heat">
      <div class="heat-hours"><span></span>${Array.from({ length: 24 }, (_, h) => `<span>${h % 3 === 0 ? h : ''}</span>`).join('')}</div>
      ${m
        .map(
          (row, d) => `<div class="heat-row"><span>${DIAS[d]}</span>${row
            .map((n, h) => `<i style="--a:${n ? (0.12 + (n / max) * 0.88).toFixed(3) : 0}" title="${DIAS_LARGO[d]} ${h}:00 · ${nf(n)} visitas"${d === best.d && h === best.h ? ' class="best"' : ''}></i>`)
            .join('')}</div>`
        )
        .join('')}
      <div class="heat-scale"><span>Menos</span><i style="--a:.15"></i><i style="--a:.4"></i><i style="--a:.65"></i><i style="--a:1"></i><span>Más</span></div></div>`;
    return { dia: DIAS_LARGO[best.d], hora: best.h, n: best.n, porDia: m.map((r) => r.reduce((a, b) => a + b, 0)), porHora: Array.from({ length: 24 }, (_, h) => m.reduce((a, r) => a + r[h], 0)) };
  }

  /* ---------- embudo ---------- */
  function funnel(el, steps) {
    const top = Math.max(1, Number(steps[0] && steps[0].value) || 0);
    el.innerHTML = `<div class="funnel">${steps
      .map((s, i) => {
        const v = Number(s.value) || 0;
        const prev = i ? Number(steps[i - 1].value) || 0 : 0;
        const conv = i ? (prev ? (v / prev) * 100 : 0) : 100;
        // escala logarítmica: con escala lineal, todo lo que no es el primer paso sale como una raya
        const w = v ? Math.max(4, (Math.log1p(v) / Math.log1p(top)) * 100) : 0;
        return `${i ? `<div class="funnel-gap"><span>${prev ? conv.toFixed(conv < 10 ? 1 : 0) + '%' : '·'}</span> pasan al siguiente paso</div>` : ''}
          <div class="funnel-step" style="--w:${w.toFixed(1)}%;--i:${i}">
            <div class="funnel-bar"><i></i></div>
            <div class="funnel-txt"><b>${nf(v)}</b><span>${esc(s.label)}</span>${s.hint ? `<small>${esc(s.hint)}</small>` : ''}</div>
            ${s.delta || ''}
          </div>`;
      })
      .join('')}</div>`;
  }

  /* ---------- barras horizontales (HTML) ---------- */
  /** rows: [{ label (html), value, extra (html), color }] */
  function bars(rows, opts) {
    opts = opts || {};
    if (!rows || !rows.length) return `<p class="panel-sub">${esc(opts.empty || 'Sin datos en este periodo.')}</p>`;
    const max = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
    const total = opts.total || rows.reduce((a, r) => a + (Number(r.value) || 0), 0);
    return `<div class="hbars">${rows
      .map(
        (r, i) => `<div class="hbar" style="--w:${(((Number(r.value) || 0) / max) * 100).toFixed(1)}%;--c:${r.color || 'var(--accent)'};--i:${i}"${r.title ? ` title="${esc(r.title)}"` : ''}>
          <div class="hbar-top"><span class="hbar-l">${r.label}</span>${r.extra ? `<span class="hbar-x">${r.extra}</span>` : ''}<b>${opts.fmt ? opts.fmt(r.value) : nf(r.value)}</b>${opts.pct !== false && total ? `<small>${Math.round(((Number(r.value) || 0) / total) * 100)}%</small>` : ''}</div>
          <div class="hbar-track"><i></i></div></div>`
      )
      .join('')}</div>`;
  }

  /* ---------- mini gráfico ---------- */
  function spark(values, opts) {
    opts = opts || {};
    const v = (values || []).map((x) => Number(x) || 0);
    if (v.length < 2 || !v.some((x) => x)) return '<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="28" y2="28" stroke="rgba(255,255,255,.08)"/></svg>';
    const max = Math.max(...v), min = Math.min(0, ...v);
    const X = (i) => (i / (v.length - 1)) * 100;
    const Y = (x) => 28 - ((x - min) / (max - min || 1)) * 24;
    const d = v.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(2)},${Y(x).toFixed(2)}`).join(' ');
    const g = 'sp' + ++uid;
    const c = opts.color || '#37d6b4';
    return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="${d} L100,30 L0,30 Z" fill="url(#${g})"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }

  /* ---------- anillo de progreso ---------- */
  function ring(pct, opts) {
    opts = opts || {};
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const R = 44, C = 2 * Math.PI * R;
    const g = 'rg' + ++uid;
    return `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a4f5c9"/><stop offset="1" stop-color="#37d6b4"/></linearGradient></defs>
      <circle r="${R}" cx="50" cy="50" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="${opts.width || 8}"/>
      <circle class="ring-v" r="${R}" cx="50" cy="50" fill="none" stroke="url(#${g})" stroke-width="${opts.width || 8}" stroke-linecap="round" stroke-dasharray="${((p / 100) * C).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 50 50)"/></svg>`;
  }

  /* ---------- números que suben ---------- */
  function countUp(root) {
    const els = (root || document).querySelectorAll('[data-to]');
    els.forEach((el) => {
      const to = Number(el.dataset.to) || 0;
      const dec = Number(el.dataset.dec) || 0;
      const suf = el.dataset.suf || '';
      const fmt = (x) => nf(x, dec) + suf;
      if (reduce || to === 0) {
        el.textContent = fmt(to);
        return;
      }
      const t0 = performance.now();
      const dur = 900 + Math.min(600, Math.log10(Math.abs(to) + 1) * 150);
      const tick = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const e = 1 - Math.pow(1 - k, 4);
        el.textContent = fmt(dec ? to * e : Math.round(to * e));
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  window.DXCharts = { area, columns, donut, heatmap, funnel, bars, spark, ring, countUp, COLORS, niceMax, compact, nf };
})();
