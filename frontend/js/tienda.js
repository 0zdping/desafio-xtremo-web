/* tienda.js · /tienda: el puesto. Escena, las dos máquinas con sus productos y la compra (se paga en la página de Tebex). */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const $ = (s, b) => (b || document).querySelector(s);
  const $$ = (s, b) => [...(b || document).querySelectorAll(s)];
  const A = '/assets/tienda/';
  const P = `${A}puesto/`;
  const quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const euros = (c) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

  // hueco: [izquierda, arriba, ancho, alto] en % del frontal de la máquina
  const PASES = {
    xtremo: {
      nombre: 'Pase Xtremo', clase: 'vio', precio: 299, tam: [249, 286], hueco: [8.41, 18.85, 22.57, 23.65],
      ben: [
        ['discord', 'Rol en el Discord', 'Tu nombre en violeta y en su propio grupo de la lista. Se pone solo al comprar.'],
        ['etiqueta', 'Etiqueta en el chat', 'La etiqueta PASE delante de tu nombre en el chat, en la lista de jugadores y sobre tu cabeza.'],
        ['placa', 'Placa de nickname exclusiva', 'La placa Xtremo enmarca tu nombre y la ve todo el que se cruce contigo.'],
        ['saco', 'Skin del saco de dormir', 'Tus sacos pasan a llevar los colores Xtremo. Los que ya tengas puestos cambian solos.'],
        ['web', 'Nombre en la web', 'Sales en el muro de esta página con tu cara de Minecraft.'],
        ['mochila', 'Mochila Xtremo', 'Un cosmético para la espalda. Se equipa en el launcher, en Capas y cosméticos, y lo ve quien juegue con él.'],
      ],
    },
    plus: {
      nombre: 'Pase Xtremo+', clase: 'oro', precio: 699, tam: [275, 352], hueco: [7.6, 18.44, 23.6, 18.02],
      ben: [
        ['herramientas', 'Skins para herramientas', 'Cuatro acabados para los picos, hachas, martillos, la motosierra y el martillo neumático. Solo cambia el aspecto.'],
        ['discord', 'Rol en el Discord', 'Rol dorado y grupo propio, por encima del Pase Xtremo.'],
        ['etiqueta', 'Etiquetas en el chat', 'Nueve etiquetas distintas. Cámbiala cuando quieras.'],
        ['placa', 'Placas de nickname', 'Siete placas para enmarcar tu nombre.'],
        ['saco', 'Skins del saco de dormir', 'Seis diseños para tus sacos de dormir.'],
        ['web', 'Nombre en la web, en dorado', 'En el muro de esta página, arriba del todo y en dorado.'],
        ['lobby', 'Entrada anticipada al lobby', 'Entras al lobby 3 días antes de la apertura. El Desafío abre a la vez para todos.'],
        ['estandarte', 'Estandarte para tu clan', 'Un estandarte para plantar en tu base con el diseño de tu clan. Si el clan lo cambia, cambia también.'],
        ['mochila', 'Mochila personalizada', 'Elige color y emblema: 36 combinaciones, además de la Mochila Xtremo. Se monta en el launcher, en Capas y cosméticos.'],
      ],
    },
  };
  const ETIQUETAS = { pase: ['#b494ff', 'Pase'], xtremo_mas: ['#ffe06a', 'Xtremo+'], leyenda: ['#f27a72', 'Leyenda'], nomada: ['#f0bf6e', 'Nómada'], minero: ['#94c6e2', 'Minero'], cazador: ['#9ccb6c', 'Cazador'], forajido: ['#a9a9b8', 'Forajido'], chatarra: ['#e09a5c', 'Chatarra'], ermitano: ['#7ce0c9', 'Ermitaño'] };
  const PLACAS = { real: 'Real', xtremo: 'Xtremo', glaciar: 'Glaciar', brasa: 'Brasa', selva: 'Selva', nube: 'Nube', chatarra: 'Chatarra' };
  const SACOS = { real: 'Real', xtremo: 'Xtremo', glaciar: 'Glaciar', brasa: 'Brasa', cielo: 'Cielo', selva: 'Selva' };
  const ACABADOS = { dorada: 'Dorada', amatista: 'Amatista', glaciar: 'Glaciar', brasa: 'Brasa' };
  const COLORES = { oro: ['#f2bd2c', 'Oro'], menta: ['#4fd0b4', 'Menta'], rubi: ['#d6404a', 'Rubí'], hielo: ['#93dcf0', 'Hielo'], brasa: ['#574240', 'Brasa'], noche: ['#454a66', 'Noche'] };
  const EMBLEMAS = { corona: 'Corona', rayo: 'Rayo', estrella: 'Estrella', calavera: 'Calavera', hoja: 'Hoja', llama: 'Llama' };

  let datos = { abierta: false, precios: {}, apoyos: [], productos: [] };
  let yo = { user: null, csrfToken: '' };
  let mi = null;
  let nick = '';
  let listo = false;
  let pase = 'plus';
  const abierto = { xtremo: 'mochila', plus: 'herramientas' };
  const elegido = { acabado: 'dorada', etiqueta: 'xtremo_mas', placa: 'real', saco: 'real', color: 'oro', emblema: 'corona' };
  const precio = (p) => (datos.precios && datos.precios[p]) || PASES[p].precio;
  // Quien ya tiene el Pase Xtremo paga la diferencia por el Pase Xtremo+.
  const mejora = (p) => p === 'plus' && datos.mejora && mi && mi.pase === 'xtremo' && datos.precios.mejora;
  const tengo = (p) => !!mi && (mi.pase === p || mi.pase === 'plus');

  /* ---------- la máquina ---------- */
  function pintarMaquina(enciende) {
    const m = PASES[pase];
    const [x, y, w, h] = m.hueco;
    $('#maquina').dataset.pase = pase;
    $$('.pu-cambio button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.maquina === pase)));
    const c = $('#pu-maq');
    c.innerHTML = `<img src="${P}maquina-${pase}.webp" alt="" width="${m.tam[0]}" height="${m.tam[1]}">${m.ben.map((b, i) => `<button type="button" class="pu-hueco" data-ben="${b[0]}" aria-label="${esc(b[1])}" aria-pressed="${abierto[pase] === b[0]}" style="left:${x + (i % 3) * w}%;top:${y + Math.floor(i / 3) * h}%;width:${w}%;height:${h}%"></button>`).join('')}`;
    c.classList.remove('entra');
    if (enciende) { void c.offsetWidth; c.classList.add('entra'); }
  }

  /* ---------- la ficha del producto ---------- */
  const placaHtml = (id, txt) => `<span class="pu-placa" style="border-image-source:url(${A}pl/${id}.png)"><span>${esc(txt)}</span></span>`;
  const ops = (g, lista, html, clase) => `<div class="pu-ops" role="group" aria-label="${g}">${Object.keys(lista).map((id) => `<button type="button" data-g="${g}" data-v="${id}" class="${clase || ''}" aria-pressed="${elegido[g] === id}" aria-label="${esc([].concat(lista[id]).pop())}" ${clase === 'pu-color' ? `style="--k:${lista[id][0]}"` : ''}>${html(id)}</button>`).join('')}</div>`;
  const campoNick = () => `<label class="pu-nick">Tu nick <input type="text" id="t-nick" maxlength="16" autocomplete="off" spellcheck="false" placeholder="TuNombre" value="${esc(nick)}"></label>`;
  function vista(id) {
    const plus = pase === 'plus';
    const n = nick || 'TuNombre';
    const et = plus ? elegido.etiqueta : 'pase';
    const pl = plus ? elegido.placa : 'xtremo';
    switch (id) {
      case 'herramientas': return { img: `herr-${elegido.acabado}`, mandos: ops('acabado', ACABADOS, (v) => ACABADOS[v]) };
      case 'discord': return { img: `${pase}-discord` };
      case 'etiqueta': return { img: `et-${et}`, encima: `<div class="pu-chat"><img src="${A}et/${et}.png" alt=""><b style="color:${ETIQUETAS[et][0]}">${esc(n)}</b><span>» Hola a todos</span></div>`, mandos: (plus ? ops('etiqueta', ETIQUETAS, (v) => `<img src="${A}et/${v}.png" alt="">`) : '') + campoNick() };
      case 'placa': return { img: `${pase}-persona`, encima: placaHtml(pl, n), mandos: (plus ? ops('placa', PLACAS, (v) => placaHtml(v, 'Tú')) : '') + campoNick() };
      case 'saco': return { img: `saco-${plus ? elegido.saco : 'pase'}`, mandos: plus ? ops('saco', SACOS, (v) => SACOS[v]) : '' };
      case 'mochila': return { img: plus ? `mo-${elegido.color}_${elegido.emblema}` : 'mo-pase', mandos: plus ? ops('color', COLORES, () => '', 'pu-color') + ops('emblema', EMBLEMAS, (v) => EMBLEMAS[v]) : '' };
      case 'web': return { img: `${pase}-web` };
      default: return { img: id };
    }
  }
  function pintarPantalla() {
    const v = vista(abierto[pase]);
    $('#pu-pantalla').innerHTML = `<img src="${P}${v.img}.webp" alt="" width="320" height="214">${v.encima || ''}`;
  }
  function pintarFicha() {
    const m = PASES[pase];
    const i = m.ben.findIndex((b) => b[0] === abierto[pase]);
    const b = m.ben[i];
    const v = vista(b[0]);
    const tuyo = tengo(pase);
    const boton = tuyo ? 'Ya lo tienes' : !datos.abierta ? 'Muy pronto' : mejora(pase) ? 'Mejorar' : 'Comprar';
    const nota = pase === 'plus' ? 'Todo es estético. Si ya tienes el Pase Xtremo, solo pagas la diferencia: ' + euros(datos.precios.mejora || 400) + '.' : 'Todo es estético. Si luego quieres el Pase Xtremo+, solo pagas la diferencia.';
    $('#pu-ficha').innerHTML = `<div class="pu-ficha-cab"><span class="pu-codigo" aria-hidden="true">${'ABC'[Math.floor(i / 3)]}${(i % 3) + 1}</span><h2>${b[1]}</h2></div>
      <div class="pu-pantalla" id="pu-pantalla"></div>
      <p class="pu-texto">${b[2]}</p>
      ${v.mandos ? `<div class="pu-mandos">${v.mandos}</div>` : ''}
      <div class="pu-pagar"><span class="pu-precio">${euros(mejora(pase) ? datos.precios.mejora : precio(pase))}</span><button type="button" class="pu-tecla ${m.clase}" data-comprar="${pase}" ${tuyo || !datos.abierta ? 'disabled' : ''}>${boton}</button><p>${nota}</p></div>`;
    pintarPantalla();
  }

  /* ---------- muro y productos sueltos ---------- */
  function pintarResto() {
    $$('[data-precio]').forEach((e) => { e.textContent = euros(precio(e.dataset.precio)); });
    const muro = [...(datos.apoyos || [])].sort((a, b) => (a.pase === 'plus' ? 0 : 1) - (b.pase === 'plus' ? 0 : 1));
    $('#apoyos').hidden = !muro.length;
    $('#t-muro').innerHTML = muro.map((a) => `<li class="${a.pase === 'plus' ? 'oro' : 'vio'}"><a href="/jugador/${encodeURIComponent(a.nombre)}"><img src="https://vzge.me/face/56/${encodeURIComponent(a.nombre)}.png" alt="" width="32" height="32" loading="lazy">${esc(a.nombre)}</a></li>`).join('');
    const lista = datos.productos || [];
    $('#mas').hidden = !lista.length;
    $('#t-productos').innerHTML = lista.map((p) => `<article>${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : ''}<h3>${esc(p.nombre)}</h3>${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}${p.precio_centimos != null ? `<b>${euros(p.precio_centimos)}</b>` : ''}</article>`).join('');
  }

  /* ---------- compra ---------- */
  const dlg = $('#t-compra');
  function abrirCompra(id) {
    const p = PASES[id];
    if (!yo.user) { location.href = DX.loginUrl(); return; }
    const pagar = mejora(id) ? datos.precios.mejora : precio(id);
    dlg.className = `pu-compra ${p.clase}`;
    dlg.innerHTML = `<div class="pu-ranura"></div><div class="pu-ticket">
      <div class="pu-ticket-cab"><h2>${p.nombre}</h2><strong>${euros(pagar)}</strong></div>
      <form method="dialog" novalidate>
        <label class="pu-campo">Nick de Minecraft<input type="text" name="nombre" maxlength="16" autocomplete="off" spellcheck="false" value="${esc((mi && mi.nombre) || '')}" placeholder="El nombre con el que juegas"></label>
        <label class="pu-check"><input type="checkbox" name="regalo"><span>Es un regalo para otra persona</span></label>
        <label class="pu-check"><input type="checkbox" name="oculto"><span>No quiero que el nombre salga en el muro de la web</span></label>
        <label class="pu-check"><input type="checkbox" name="acepto"><span>He leído qué incluye, dura hasta el final de Desafío Xtremo 2 y si soy menor tengo permiso de mis padres o tutores.</span></label>
        <p class="pu-error" role="alert" hidden></p>
        <div class="pu-ticket-pie"><button type="button" class="pu-soltar" data-cerrar>Volver</button><button type="submit" class="pu-tecla ${p.clase}">Ir a pagar</button></div>
        <p class="pu-nota">Pagas en la página de Tebex, que es quien vende y emite el recibo.</p>
      </form></div>`;
    dlg.showModal();
    const f = $('form', dlg);
    const error = $('.pu-error', dlg);
    const mal = (t) => { error.textContent = t; error.hidden = !t; };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = { pase: id, nombre: f.elements.nombre.value.trim(), regalo: f.elements.regalo.checked, oculto: f.elements.oculto.checked, acepto: f.elements.acepto.checked };
      if (!/^[A-Za-z0-9_]{3,16}$/.test(b.nombre)) { mal('Escribe el nick: de 3 a 16 letras, números o guion bajo.'); f.elements.nombre.focus(); return; }
      if (!b.acepto) { mal('Marca la última casilla para seguir.'); return; }
      mal('');
      const boton = $('.pu-tecla', f);
      boton.disabled = true;
      boton.textContent = 'Preparando…';
      try {
        const r = await fetch('/api/tienda/cesta', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': yo.csrfToken || '' }, body: JSON.stringify(b) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo preparar el pago.');
        if (!/^https:\/\/([a-z0-9-]+\.)*tebex\.io\//.test(d.url || '')) throw new Error('No se pudo preparar el pago.');
        location.href = d.url;
      } catch (err) {
        mal(err.message);
        boton.disabled = false;
        boton.textContent = 'Ir a pagar';
      }
    });
  }
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-cerrar]')) dlg.close(); });

  /* ---------- eventos ---------- */
  function abrirMaquina(id, baja) {
    const cambia = id !== pase;
    pase = id;
    pintarMaquina(cambia);
    pintarFicha();
    if (baja) $('#maquina').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-comprar],[data-maquina],[data-ben],[data-g]');
    if (!t) return;
    if (t.dataset.comprar) return abrirCompra(t.dataset.comprar);
    if (t.dataset.maquina) return abrirMaquina(t.dataset.maquina, t.classList.contains('pu-zona'));
    if (t.dataset.ben) {
      abierto[pase] = t.dataset.ben;
      $$('.pu-hueco').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      pintarFicha();
      if (innerWidth <= 980) $('#pu-ficha').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    elegido[t.dataset.g] = t.dataset.v;
    $$(`[data-g="${t.dataset.g}"]`).forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
    pintarPantalla();
  });
  $('#pu-ficha').addEventListener('input', (e) => { if (e.target.id === 't-nick') { nick = e.target.value.trim().slice(0, 16); pintarPantalla(); } });
  // Un nick sin cuenta de Minecraft no tiene cara: se deja el hueco en vez del icono roto.
  $('#t-muro').addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);

  /* ---------- la escena: al apuntar a una máquina, la otra se apaga; y llovizna ---------- */
  const escena = $('.pu-escena');
  if (matchMedia('(hover:hover) and (min-width:761px)').matches) {
    $$('.pu-luz').forEach((i) => { i.src = i.dataset.src; });
    $$('.pu-zona').forEach((z) => {
      const luz = (si) => () => { escena.dataset.luz = si ? z.dataset.maquina : ''; };
      z.addEventListener('pointerenter', luz(true)); z.addEventListener('pointerleave', luz(false));
      z.addEventListener('focus', luz(true)); z.addEventListener('blur', luz(false));
    });
  }
  (function llovizna() {
    if (quieto) return;
    const c = $('#pu-lluvia');
    const movil = matchMedia('(max-width:760px)').matches;
    const [w, h, suelo] = movil ? [430, 560, 470] : [840, 472, 388];
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const gota = (g) => { g.x = Math.random() * w * 1.1; g.y = -Math.random() * h; g.v = 7 + Math.random() * 5; g.f = suelo + Math.random() * (h - suelo); g.s = 0; return g; };
    const G = Array.from({ length: movil ? 40 : 90 }, () => gota({}));
    let dentro = true; let antes = 0;
    new IntersectionObserver((e) => { dentro = e[0].isIntersecting; if (dentro) requestAnimationFrame(paso); }).observe(c);
    function paso(t) {
      if (!dentro) return;
      requestAnimationFrame(paso);
      if (t - antes < 40) return;
      antes = t;
      x.clearRect(0, 0, w, h);
      for (const g of G) {
        if (g.s) { x.fillStyle = '#9db4e0'; const r = g.s; x.fillRect(Math.round(g.x) - r, Math.round(g.f), 1, 1); x.fillRect(Math.round(g.x) + r, Math.round(g.f), 1, 1); if (++g.s > 4) gota(g); continue; }
        g.y += g.v; g.x -= g.v * 0.12;
        if (g.y > g.f) { g.s = 1; continue; }
        x.fillStyle = '#5b6f9c'; x.fillRect(Math.round(g.x), Math.round(g.y), 1, 5);
      }
    }
  })();

  function pintar() {
    pintarMaquina(false);
    pintarFicha();
    pintarResto();
    const e = $('#t-estado');
    const compra = new URLSearchParams(location.search).get('compra');
    $('#pu-cartel').hidden = !listo || datos.abierta;
    if (compra === 'ok') { e.className = 'pu-aviso bien'; e.textContent = '¡Gracias! El pase se activa en un minuto o dos. Si ya estás dentro del servidor, escribe /pase.'; e.hidden = false; }
    else if (listo && !datos.abierta) { e.textContent = 'Los pases todavía no se pueden comprar por motivos internos. Está previsto que funcionen el 30 de diciembre.'; e.hidden = false; }
    else e.hidden = true;
  }
  if (location.hash === '#xtremo') pase = 'xtremo';
  pintar();
  if (location.hash === '#xtremo' || location.hash === '#plus') abrirMaquina(pase, true);
  Promise.all([
    fetch('/api/tienda').then((r) => r.json()).catch(() => null),
    DX.me.catch(() => null),
  ]).then(async ([d, me]) => {
    if (d && d.precios) datos = d; else if (d) datos = { ...datos, productos: d.productos || [] };
    if (me) yo = me;
    if (yo.user) {
      mi = await fetch('/api/tienda/mi', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (mi && mi.nombre && !nick) nick = mi.nombre;
    }
    listo = true;
    pintar();
  });
})();
