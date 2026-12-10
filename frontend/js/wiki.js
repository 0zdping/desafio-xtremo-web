/* ==========================================================================
   wiki.js · guía estática: arma el menú lateral a partir de las secciones,
   marca la sección que estás leyendo y filtra al buscar (atajo «/»).
   ========================================================================== */
(function () {
  const content = document.getElementById('wk-content');
  const list = document.getElementById('wk-side-list');
  const side = document.getElementById('wk-side');
  if (!content || !list) return;
  const toggle = document.getElementById('wk-side-toggle');
  const current = document.getElementById('wk-side-current');
  const input = document.getElementById('wk-q');
  const noresult = document.getElementById('wk-noresult');
  const groups = Array.from(content.querySelectorAll('.wk-group'));
  const secs = Array.from(content.querySelectorAll('.wk-sec'));
  const links = new Map();

  /* ---------- menú lateral ---------- */
  groups.forEach((g) => {
    const box = document.createElement('div');
    box.className = 'wk-side-group';
    box.innerHTML = '<p></p>';
    box.firstChild.textContent = g.dataset.group;
    g.querySelectorAll('.wk-sec').forEach((s) => {
      const a = document.createElement('a');
      a.href = '#' + s.id;
      a.textContent = s.querySelector('h2').textContent;
      box.appendChild(a);
      links.set(s, a);
    });
    list.appendChild(box);
  });
  const close = () => { side.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); };
  toggle.addEventListener('click', () => {
    const open = !side.classList.contains('open');
    side.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
  list.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });

  /* ---------- sección actual ---------- */
  let active = null;
  function spy() {
    const line = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 68) + 90;
    let cur = null;
    for (const s of secs) {
      if (s.classList.contains('hidden')) continue;
      if (s.getBoundingClientRect().top <= line) cur = s;
      else break;
    }
    cur = cur || secs.find((s) => !s.classList.contains('hidden'));
    if (cur === active) return;
    if (active && links.get(active)) links.get(active).classList.remove('on');
    active = cur;
    if (!cur) return;
    const a = links.get(cur);
    a.classList.add('on');
    current.textContent = a.textContent;
    // mantiene visible el enlace activo dentro del menú lateral (escritorio)
    if (window.innerWidth > 900) {
      const r = a.getBoundingClientRect(), b = side.getBoundingClientRect();
      if (r.top < b.top + 40 || r.bottom > b.bottom - 40) side.scrollTop += r.top - b.top - b.height / 2;
    }
  }
  let tick = false;
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(() => { tick = false; spy(); }); } }, { passive: true });
  spy();

  /* ---------- buscador ---------- */
  const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const index = secs.map((s) => ({ s, text: norm((s.dataset.k || '') + ' ' + s.textContent) }));
  function filter(q) {
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    let shown = 0;
    index.forEach(({ s, text }) => {
      const ok = !words.length || words.every((w) => text.includes(w));
      s.classList.toggle('hidden', !ok);
      links.get(s).classList.toggle('hidden', !ok);
      if (ok) shown++;
    });
    groups.forEach((g) => g.classList.toggle('hidden', !g.querySelector('.wk-sec:not(.hidden)')));
    list.querySelectorAll('.wk-side-group').forEach((box) => { box.hidden = !box.querySelector('a:not(.hidden)'); });
    noresult.hidden = shown > 0;
    active = null;
    spy();
  }
  let t = null;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      filter(input.value);
      if (input.value.trim()) {
        const first = content.querySelector('.wk-sec:not(.hidden)');
        if (first && first.getBoundingClientRect().top > window.innerHeight) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      input.focus();
    }
    if (e.key === 'Escape' && document.activeElement === input) { input.value = ''; filter(''); }
  });
  const q = new URLSearchParams(location.search).get('q');
  if (q) { input.value = q; filter(q); }
})();
