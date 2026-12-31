/* ==========================================================================
   home.js · portada. Depende de site.js (DX), motion.js (DXMotion) y
   posts.js (DXPosts). Cada bloque se salta solo si su sección no existe.
   ========================================================================== */
(function () {
  const DX = window.DX;
  const M = window.DXMotion;
  const clamp = M.clamp;
  const $ = (id) => document.getElementById(id);

  /* ---------------- hero: escenas reales del Desafío en rotación lenta ---------------- */
  (function () {
    const hero = $('inicio');
    if (!hero) return;
    const scenes = Array.from(hero.querySelectorAll('.hero-scene'));
    if (scenes.length < 2) return;
    let cur = 0, timer = null, loaded = false, visible = true;
    const loadRest = () => {
      if (loaded) return;
      loaded = true;
      scenes.forEach((img) => {
        if (img.dataset.srcset) img.srcset = img.dataset.srcset;
        if (img.dataset.src) img.src = img.dataset.src;
      });
    };
    const show = (i) => {
      const next = scenes[i];
      if (!next || !next.complete || !next.naturalWidth) return;
      scenes[cur].classList.remove('is-on');
      cur = i;
      next.classList.add('is-on');
    };
    const sync = () => {
      const run = visible && !document.hidden && !M.reduced;
      if (run && !timer) timer = setInterval(() => show((cur + 1) % scenes.length), 8000);
      if (!run && timer) { clearInterval(timer); timer = null; }
    };
    if (document.readyState === 'complete') setTimeout(loadRest, 1200);
    else window.addEventListener('load', () => setTimeout(loadRest, 1200), { once: true });
    if ('IntersectionObserver' in window) new IntersectionObserver((e) => { visible = e[0].isIntersecting; sync(); }).observe(hero.querySelector('.hero-sticky'));
    document.addEventListener('visibilitychange', sync);
    sync();
  })();

  /* ---------------- ticker (acelera con el scroll) ---------------- */
  (function () {
    const rows = Array.from(document.querySelectorAll('.ticker-row'));
    if (!rows.length) return;
    const tracks = rows.map((row) => {
      const track = row.querySelector('.ticker-track');
      track.innerHTML = track.innerHTML + track.innerHTML + track.innerHTML;
      return { track, dir: Number(row.dataset.dir) || 1, x: 0, width: 0 };
    });
    const measure = () => tracks.forEach((t) => (t.width = t.track.scrollWidth / 3));
    measure();
    window.addEventListener('resize', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    if (M.reduced) return;
    let boost = 0, lastY = window.scrollY, last = performance.now(), raf = null;
    M.onScroll(({ y }) => { boost = Math.min(18, boost + Math.abs(y - lastY) * 0.06); lastY = y; });
    function loop(t) {
      const dt = Math.min(50, t - last);
      last = t;
      boost *= 0.92;
      tracks.forEach((tr) => {
        if (!tr.width) return;
        tr.x -= tr.dir * (0.045 + boost * 0.02) * dt;
        if (tr.x <= -tr.width) tr.x += tr.width;
        if (tr.x > 0) tr.x -= tr.width;
        tr.track.style.transform = `translate3d(${tr.x.toFixed(2)}px,0,0)`;
      });
      raf = requestAnimationFrame(loop);
    }
    const start = () => { if (raf == null) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    const stop = () => { if (raf != null) cancelAnimationFrame(raf); raf = null; };
    if ('IntersectionObserver' in window) new IntersectionObserver((e) => (e[0].isIntersecting && !document.hidden ? start() : stop())).observe(document.querySelector('.ticker'));
    else start();
    document.addEventListener('visibilitychange', () => document.hidden && stop());
  })();

  /* ---------------- 00 · una partida en cinco pasos ----------------
     Fijada: cada quinto del recorrido es un paso. La hotbar se va llenando
     con lo que consigues y, en el último paso, se vacía (al morir lo pierdes). */
  (function () {
    const sec = $('en-30-segundos');
    if (!sec) return;
    const steps = Array.from(sec.querySelectorAll('.loop-step'));
    const figs = Array.from(sec.querySelectorAll('.loop-fig'));
    const dots = Array.from(sec.querySelectorAll('.loop-dots span'));
    const slots = Array.from(sec.querySelectorAll('.loop-hotbar .slot'));
    const screen = sec.querySelector('.loop-screen');
    const timer = sec.querySelector('.loop-death-timer b');
    slots.forEach((s, i) => s.style.setProperty('--r', (i % 2 ? -1 : 1) * (18 + i * 7) + 'deg'));
    const N = steps.length;
    let cur = -1;
    function set(i) {
      if (i === cur) return;
      cur = i;
      steps.forEach((s, j) => s.classList.toggle('on', j === i));
      figs.forEach((f, j) => f.classList.toggle('on', j === i));
      dots.forEach((d, j) => d.classList.toggle('on', j <= i));
      const dead = i === N - 1;
      screen.classList.toggle('dead', dead);
      slots.forEach((s, k) => {
        const from = Number(s.dataset.from);
        if (dead) {
          s.classList.add('drop');
          setTimeout(() => cur === N - 1 && s.classList.remove('on'), 900);
        } else {
          s.classList.remove('drop');
          s.classList.toggle('on', from <= i);
        }
        s.style.transitionDelay = dead ? k * 40 + 'ms' : '';
      });
    }
    set(0);
    M.onScene(sec, (p) => {
      set(Math.min(N - 1, Math.floor(clamp(p * 1.02) * N)));
      if (timer && cur === N - 1) {
        // la cuenta atrás avanza con el scroll dentro del último paso
        const k = clamp(p * N - (N - 1));
        const s = Math.max(0, Math.round(900 - k * 240));
        timer.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      }
    });
  })();

  /* ---------------- 02 · selector de herramientas ---------------- */
  (function () {
    const tabs = Array.from(document.querySelectorAll('.tools-tab'));
    if (!tabs.length) return;
    const T = [
      { rar: 'Común', cls: 'r-comun', name: 'Roca', desc: 'La que te dan al entrar. Tala y pica, aunque despacio, y si un día no la tienes te dan otra.', time: '15 s', dur: 'No se rompe', how: 'Te la dan al entrar', y: [10, 10, 7] },
      { rar: 'Común', cls: 'r-comun', name: 'Hacha y pico de piedra', desc: 'Lo primero que te fabricas. Sacan cuatro veces más que la roca.', time: '10 s', dur: '100 (unos 10 nodos)', how: '30 madera y 20 piedra', y: [40, 40, 30] },
      { rar: 'Raro', cls: 'r-raro', name: 'Hacha y picahielos', desc: 'Más rápidos y el doble de botín. Necesitas una mesa de trabajo de nivel 2.', time: '6 s', dur: '200 (unos 25 nodos)', how: 'Mesa de nivel 2 y 200 metal', y: [80, 80, 60] },
      { rar: 'Épico', cls: 'r-epico', name: 'Sierra eléctrica y motopico', desc: 'Lo máximo. No se desgastan, pero gastan combustible: sin él no funcionan.', time: '6 s', dur: 'Usa combustible', how: 'Mesa de nivel 3 y 1000 metal', y: [120, 120, 90] },
    ];
    const ids = ['y-madera', 'y-piedra', 'y-mena'];
    const bars = Array.from(document.querySelectorAll('.tools .yield'));
    const rar = $('tool-rar');
    let anim = null;
    function count(el, to) {
      const from = Number(el.textContent) || 0;
      if (M.reduced) return (el.textContent = to);
      const t0 = performance.now();
      const step = (t) => {
        const k = clamp((t - t0) / 600);
        el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    }
    function pick(i) {
      const t = T[i];
      tabs.forEach((b, j) => b.setAttribute('aria-selected', String(j === i)));
      rar.textContent = t.rar;
      rar.className = 'tools-rar ' + t.cls;
      $('tool-name').textContent = t.name;
      $('tool-desc').textContent = t.desc;
      $('tool-time').textContent = t.time;
      $('tool-dur').textContent = t.dur;
      $('tool-how').textContent = t.how;
      if (anim) cancelAnimationFrame(anim);
      ids.forEach((id, k) => { count($(id), t.y[k]); bars[k].style.setProperty('--v', (t.y[k] / 120).toFixed(3)); });
    }
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => pick(i));
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        tabs[n].focus();
        pick(n);
      });
    });
    // la primera vez que se ve, las barras crecen desde cero
    const card = document.querySelector('.tools');
    card.addEventListener('dx:reveal', () => pick(0), { once: true });
    if (M.reduced || !('IntersectionObserver' in window)) pick(0);
  })();

  /* ---------------- 03 · la línea de las mesas se enciende con el scroll ---------------- */
  (function () {
    const sec = $('fabricacion');
    const wrap = sec && sec.querySelector('.benches');
    if (!wrap) return;
    const benches = Array.from(wrap.querySelectorAll('.bench'));
    M.onScroll(({ vh }) => {
      const r = wrap.getBoundingClientRect();
      const k = clamp((vh * 0.75 - r.top) / (r.height * 0.9));
      wrap.style.setProperty('--lp', k.toFixed(3));
      benches.forEach((b, i) => b.classList.toggle('lit', k >= i / 2 - 0.001 && k > 0));
    });
  })();

  /* ---------------- 04 · mejora de pieza: madera → piedra → metal ---------------- */
  (function () {
    const box = document.querySelector('.build-upgrade');
    if (!box) return;
    const ups = Array.from(box.querySelectorAll('.upg'));
    const hp = $('upg-hp');
    const VIDA = [250, 500, 1000];
    M.onScroll(({ vh }) => {
      const r = box.getBoundingClientRect();
      const k = clamp((vh * 0.85 - r.top) / (vh * 0.7));
      const lvl = k < 0.34 ? 0 : k < 0.67 ? 1 : 2;
      ups.forEach((u, i) => u.classList.toggle('on', i <= lvl));
      const v = VIDA[lvl];
      box.style.setProperty('--u', ((v - 250) / 750).toFixed(3));
      if (hp.textContent !== String(v)) hp.textContent = v;
    });
  })();

  /* ---------------- 05 · la línea de tiempo se dibuja al bajar ---------------- */
  (function () {
    const tl = document.querySelector('.timeline');
    if (!tl) return;
    const items = Array.from(tl.querySelectorAll('.tl'));
    M.onScroll(({ vh }) => {
      const r = tl.getBoundingClientRect();
      const k = clamp((vh * 0.55 - r.top) / r.height);
      tl.style.setProperty('--tp', k.toFixed(3));
      items.forEach((it) => it.classList.toggle('lit', it.getBoundingClientRect().top < vh * 0.55));
    });
  })();

  /* ---------------- 06 · el clan se llena ---------------- */
  (function () {
    const sec = $('clanes');
    const slots = sec ? Array.from(sec.querySelectorAll('#clan-slots i')) : [];
    const count = $('clan-count');
    if (!slots.length) return;
    let last = -1;
    M.onScene(sec, (p) => {
      const n = Math.max(1, Math.min(6, Math.round(clamp((p - 0.18) / 0.4) * 6)));
      if (n === last) return;
      last = n;
      slots.forEach((s, i) => s.classList.toggle('on', i < n));
      count.textContent = n;
    });
  })();

  /* ---------------- hotbar: capítulo actual + barra de experiencia ---------------- */
  (function () {
    const bar = $('hotbar');
    if (!bar) return;
    const links = Array.from(bar.querySelectorAll('a[data-target]'));
    const label = $('hotbar-label');
    const chapters = Array.from(document.querySelectorAll('[data-chapter]'));
    // se esconde al acabar los capítulos, para no tapar los botones del final
    const footer = document.querySelector('.made') || document.querySelector('.site-footer');
    const heroEl = $('inicio');
    const xp = bar.querySelector('.xp-bar span');
    let activeIdx = -1, labelTimer = null;
    M.onScroll(({ vh: h, progress }) => {
      if (xp) xp.style.transform = `scaleX(${clamp(progress).toFixed(4)})`;
      const heroBottom = heroEl ? heroEl.getBoundingClientRect().bottom : 0;
      const footTop = footer ? footer.getBoundingClientRect().top : Infinity;
      bar.classList.toggle('is-visible', heroBottom < h * 0.6 && footTop > h - 40);
      const mid = h * 0.45;
      let idx = -1;
      chapters.forEach((c) => {
        const r = c.getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) idx = Number(c.dataset.chapter);
      });
      if (idx === activeIdx) return;
      activeIdx = idx;
      links.forEach((a) => {
        const on = Number(a.dataset.target) === idx;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      const cur = links.find((a) => Number(a.dataset.target) === idx);
      if (label && cur) {
        label.textContent = cur.title;
        label.classList.add('show');
        clearTimeout(labelTimer);
        labelTimer = setTimeout(() => label.classList.remove('show'), 1600);
      }
    });
  })();

  /* ---------------- logros (avisos al estilo del juego) ---------------- */
  (function () {
    if (!('IntersectionObserver' in window)) return;
    const seen = new Set();
    try { JSON.parse(sessionStorage.getItem('dx-adv2') || '[]').forEach((k) => seen.add(k)); } catch (e) {}
    let queue = Promise.resolve();
    const icon = (ch) => {
      const a = document.querySelector(`#hotbar a[data-target="${ch}"] img`);
      return a ? a.outerHTML : '';
    };
    function show(name, ch) {
      if (seen.has(name)) return;
      seen.add(name);
      try { sessionStorage.setItem('dx-adv2', JSON.stringify(Array.from(seen))); } catch (e) {}
      queue = queue.then(() => new Promise((resolve) => {
        const el = document.createElement('div');
        el.className = 'adv-toast';
        el.setAttribute('role', 'status');
        el.innerHTML = `<span class="adv-icon">${icon(ch)}</span><div><b>¡Logro conseguido!</b><span class="adv-name"></span></div>`;
        el.querySelector('.adv-name').textContent = name;
        document.body.appendChild(el);
        setTimeout(() => { el.remove(); resolve(); }, M.reduced ? 3000 : 4700);
      }));
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        show(e.target.dataset.achievement, e.target.dataset.chapter);
      });
    }, { threshold: 0, rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('[data-achievement]').forEach((el) => io.observe(el));
  })();

  /* ---------------- últimos anuncios ---------------- */
  (function () {
    const section = $('anuncios');
    const grid = $('news-grid');
    if (!section || !grid || !window.DXPosts) return;
    fetch('/api/announcements')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        const items = Array.isArray(data && data.announcements) ? data.announcements.slice(0, 3) : [];
        if (!items.length) return;
        grid.innerHTML = items.map((a, i) => DXPosts.card(a, { featured: i === 0 })).join('');
        section.hidden = false;
        M.refresh();
      })
      .catch(() => {});
  })();

  /* ---------------- Mundo vivo: el lobby real en 3D con el cielo de Madrid ---------------- */
  (function () {
    const lienzo = $('mundo');
    const hero = $('inicio');
    if (!lienzo || !hero || !window.DXMundo) { document.documentElement.classList.remove('mundo-previsto'); return; }
    const ahorro = navigator.connection && navigator.connection.saveData;
    if (ahorro) return; // con ahorro de datos se queda la imagen fija
    let motor = null;
    const boton = $('mundo-atardecer');
    const momentoReal = () => (window.DXCielo ? DXCielo.momento(new Date()) : 'dia');
    if (boton) boton.addEventListener('click', () => {
      if (!motor) return;
      if (motor.simulando() || boton.getAttribute('aria-pressed') === 'true') {
        motor.volverAhora();
        boton.setAttribute('aria-pressed', 'false');
        boton.lastChild.textContent = 'Puesta de sol';
        document.documentElement.dataset.momento = momentoReal();
      } else {
        motor.verAtardecer();
        boton.setAttribute('aria-pressed', 'true');
        boton.lastChild.textContent = 'Volver';
        document.documentElement.dataset.momento = 'ocaso';
      }
    });
    const arrancar = () => DXMundo.montar(lienzo, {
      // En pantallas anchas la isla va a la derecha del texto; en móvil, debajo.
      nutrias: '/assets/nutrias/',
      alPerder: () => { motor = null; if (boton) boton.hidden = true; hero.classList.remove('mundo-listo'); document.documentElement.classList.remove('mundo-previsto'); },
      lente: (asp) => (asp > 1.25 ? [0.36, -0.02] : asp < 0.8 ? [0, -0.62] : [0, -0.42]),
    }).then((m) => {
      motor = m;
      if (boton) boton.hidden = false;
      hero.classList.add('mundo-listo');
    }).catch(() => { document.documentElement.classList.remove('mundo-previsto'); /* sin WebGL2: vuelve la imagen fija */ });
    // Se carga cuando el navegador está libre, para no competir con el primer pintado.
    if ('requestIdleCallback' in window) requestIdleCallback(arrancar, { timeout: 1500 });
    else setTimeout(arrancar, 400);
  })();

  /* ---------------- racha diaria ---------------- */
  DX.promo.then((p) => {
    const sec = $('racha');
    if (!p || !p.publica || !sec || !window.DXRacha) return;
    sec.hidden = false;
    DXRacha.montar($('racha-root'));
  });

  /* ---------------- campaña de apertura (si el panel la hizo pública) y último vídeo ---------------- */
  (function () {
    const esc = DX.escapeHtml;
    DX.promo.then((p) => {
      if (!p || !p.publica) return;
      DX.cuentaAtras($('hero-cuenta'), p.apertura);
      const fecha = $('hero-fecha');
      if (fecha) fecha.textContent = DX.fechaLocal(p.apertura);
      const d = new Date(p.apertura);
      const eyebrow = $('cta-eyebrow');
      if (eyebrow && !isNaN(d)) eyebrow.textContent = 'Abrimos el ' + d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    });
    const caja = $('home-video');
    if (!caja) return;
    fetch('/api/video')
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        const vid = v && (v.devlog || v.ultimo);
        if (!vid) return;
        caja.innerHTML = `<a class="video-card" href="${esc(vid.url)}" target="_blank" rel="noopener">
          <span class="video-card-img"><img src="${esc(vid.miniatura)}" alt="" loading="lazy" decoding="async"></span>
          <span class="video-card-body"><span class="pg-kicker">${v.devlog ? 'Último devlog' : 'Último vídeo'} · YouTube</span><h3>${esc(vid.titulo)}</h3>
          <span class="pg-nota">${vid.fecha ? esc(DX.formatDate(vid.fecha)) : ''}</span></span></a>`;
        caja.hidden = false;
        $('anuncios').hidden = false;
      })
      .catch(() => {});
  })();
})();
