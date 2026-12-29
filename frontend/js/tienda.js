/* tienda.js · /tienda: los dos pases, galería de beneficios, probador y compra (pago en la página de Tebex). */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const $ = (s, b) => (b || document).querySelector(s);
  const $$ = (s, b) => [...(b || document).querySelectorAll(s)];
  const A = '/assets/tienda/';
  const euros = (c) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
  const FLECHA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  // [id de la imagen, título corto de la lista, título, texto]
  const PASES = {
    xtremo: {
      nombre: 'Pase Xtremo', clase: 't-x', precio: 299, img: 'pase-xtremo', billete: 'billete-xtremo',
      alt: 'Isla flotante al anochecer con el saco de dormir violeta y un jugador con la Mochila Xtremo',
      ben: [
        ['discord', 'Rol en el Discord', 'Rol en el Discord', 'Tu nombre en violeta y en su propio grupo de la lista. Se pone solo al comprar.'],
        ['etiqueta', 'Etiqueta en el chat', 'Etiqueta en el chat', 'La etiqueta PASE delante de tu nombre en el chat, en la lista de jugadores y sobre tu cabeza.'],
        ['placa', 'Placa de nickname exclusiva', 'Placa de nickname exclusiva', 'La placa Xtremo enmarca tu nombre y la ve todo el que se cruce contigo.'],
        ['saco', 'Skin del saco de dormir', 'Skin del saco de dormir', 'Tus sacos pasan a llevar los colores Xtremo. Los que ya tengas puestos cambian solos.'],
        ['web', 'Nombre en la web', 'Nombre en la web', 'Sales en el muro de esta página con tu cara de Minecraft.'],
        ['mochila', 'Mochila Xtremo', 'Mochila Xtremo', 'Un cosmético para la espalda. Se equipa en el launcher, en Capas y cosméticos, y lo ve quien juegue con él.'],
      ],
    },
    plus: {
      nombre: 'Pase Xtremo+', clase: 't-p', precio: 699, img: 'pase-xtremo-mas', billete: 'billete-plus',
      alt: 'Isla flotante de día con un estandarte de clan, el saco real y un jugador con la mochila dorada',
      ben: [
        ['herramientas', 'Skins exclusivas para herramientas', 'Skins para herramientas', 'Cuatro acabados (dorada, amatista, glaciar y brasa) para los picos, hachas, martillos, la motosierra y el martillo neumático. Solo cambia el aspecto.'],
        ['discord', 'Rol en el Discord', 'Rol en el Discord', 'Rol dorado y grupo propio, por encima del Pase Xtremo.'],
        ['etiqueta', 'Etiquetas en el chat a elegir', 'Etiquetas a elegir', 'Nueve etiquetas distintas. Cámbiala cuando quieras.'],
        ['placa', 'Placas de nickname a elegir', 'Placas a elegir', 'Siete placas: real, glaciar, brasa, selva, nube, chatarra y la Xtremo.'],
        ['saco', 'Skins del saco de dormir a elegir', 'Sacos a elegir', 'Seis diseños para tus sacos de dormir.'],
        ['web', 'Nombre en la web, en dorado', 'Nombre en la web, en dorado', 'En el muro de esta página, arriba del todo y en dorado.'],
        ['lobby', 'Entrada anticipada al lobby', 'Entrada anticipada al lobby', 'Entras al lobby 3 días antes de la apertura. El Desafío abre a la vez para todos.'],
        ['estandarte', 'Estandarte para tu clan', 'Estandarte para tu clan', 'Un estandarte para plantar en tu base con el diseño de tu clan. Si el clan lo cambia, cambia también.'],
        ['mochila', 'Mochila personalizada', 'Mochila personalizada', 'Elige color y emblema: 36 combinaciones. Se monta en el launcher, en Capas y cosméticos.'],
      ],
    },
  };
  const COMPARA = [
    ['Rol en el Discord', 'Violeta', 'Dorado'],
    ['Etiquetas de chat', '1', '9 a elegir'],
    ['Placas de nickname', '1', '7 a elegir'],
    ['Skins del saco de dormir', '1', '6 a elegir'],
    ['Nombre en la web', 'Sí', 'Sí, en dorado'],
    ['Mochila en el launcher', 'Mochila Xtremo', '36 combinaciones y la Xtremo'],
    ['Skins de herramientas', '', '4 acabados, 8 herramientas'],
    ['Entrada anticipada al lobby', '', '3 días'],
    ['Estandarte de clan', '', 'Sí'],
  ];
  const ETIQUETAS = [['pase', '#b494ff'], ['xtremo_mas', '#ffe06a'], ['leyenda', '#f27a72'], ['nomada', '#f0bf6e'], ['minero', '#94c6e2'], ['cazador', '#9ccb6c'], ['forajido', '#a9a9b8'], ['chatarra', '#e09a5c'], ['ermitano', '#7ce0c9']];
  const PLACAS = ['xtremo', 'real', 'glaciar', 'brasa', 'selva', 'nube', 'chatarra'];
  const COLORES = [['oro', '#f2bd2c'], ['menta', '#4fd0b4'], ['rubi', '#d6404a'], ['hielo', '#93dcf0'], ['brasa', '#574240'], ['noche', '#454a66']];
  const EMBLEMAS = ['corona', 'rayo', 'estrella', 'calavera', 'hoja', 'llama'];

  let datos = { abierta: false, precios: {}, apoyos: [], productos: [] };
  let yo = { user: null, csrfToken: '' };
  let mi = null;
  const precio = (p) => (datos.precios && datos.precios[p]) || PASES[p].precio;
  // Quien ya tiene el Pase Xtremo paga la diferencia por el Pase Xtremo+.
  const mejora = (p) => p === 'plus' && datos.mejora && mi && mi.pase === 'xtremo' && datos.precios.mejora;

  /* ---------- los dos pases ---------- */
  function pintarPases() {
    $('#t-pases').innerHTML = Object.entries(PASES).map(([id, p]) => {
      const tengo = mi && (mi.pase === id || mi.pase === 'plus');
      const boton = tengo ? 'Ya lo tienes' : !datos.abierta ? 'Muy pronto' : mejora(id) ? `Mejorar por ${euros(datos.precios.mejora)}` : 'Conseguir';
      return `<article class="t-pase ${p.clase}">
        <div class="t-pase-img"><img src="${A}${p.img}.webp" alt="${esc(p.alt)}" width="1280" height="960"></div>
        <div class="t-pase-cuerpo">
          <div class="t-pase-cab"><h2>${p.nombre}</h2><span class="t-precio">${euros(precio(id))}</span></div>
          <ul class="t-lista">${p.ben.map((b) => `<li><button type="button" data-ver="${id}:${b[0]}">${b[1]}${FLECHA}</button></li>`).join('')}</ul>
          <button type="button" class="t-tecla" data-comprar="${id}" ${tengo || !datos.abierta ? 'disabled' : ''}>${boton}</button>
        </div></article>`;
    }).join('');
  }

  /* ---------- galería ---------- */
  let verPase = 'xtremo';
  function pintarGaleria() {
    const p = PASES[verPase];
    $$('#t-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pase === verPase)));
    const g = $('#t-galeria');
    g.className = `t-galeria ${p.clase}`;
    g.innerHTML = p.ben.map((b) => `<article class="t-ben" id="ben-${b[0]}"><img src="${A}${verPase}-${b[0]}.webp" alt="" width="960" height="600" loading="lazy"><div><h3>${b[2]}</h3><p>${b[3]}</p></div></article>`).join('');
  }

  /* ---------- probador ---------- */
  const elegido = { etiqueta: 'xtremo_mas', placa: 'real', mochila: 'plus', color: 'oro', emblema: 'corona' };
  const placaHtml = (id, txt) => `<span class="t-placa" style="border-image-source:url(${A}pl/${id}.png)">${esc(txt)}</span>`;
  const op = (grupo, valor, html, clase = '', extra = '') => `<button type="button" class="${clase}" data-g="${grupo}" data-v="${valor}" aria-pressed="${elegido[grupo] === valor}" aria-label="${valor.replace('_mas', '+')}" ${extra}>${html}</button>`;
  function pintarMandos() {
    $('#t-op-etiqueta').innerHTML = ETIQUETAS.map(([id]) => op('etiqueta', id, `<img src="${A}et/${id}.png" alt="">`)).join('');
    $('#t-op-placa').innerHTML = PLACAS.map((id) => op('placa', id, placaHtml(id, 'Tú'))).join('');
    $('#t-op-color').innerHTML = op('mochila', 'xtremo', '', 't-color', 'style="--k1:#7f58d6"') + COLORES.map(([id, c]) => `<button type="button" class="t-color" data-g="color" data-v="${id}" aria-label="${id}" aria-pressed="${elegido.mochila === 'plus' && elegido.color === id}" style="--k1:${c}"></button>`).join('');
    $('#t-op-emblema').innerHTML = EMBLEMAS.map((id) => op('emblema', id, id, 't-texto', elegido.mochila === 'plus' ? '' : 'disabled')).join('');
  }
  function pintarVista() {
    const nick = ($('#t-nick').value.trim() || 'TuNombre').slice(0, 16);
    const [id, color] = ETIQUETAS.find((e) => e[0] === elegido.etiqueta);
    const m = elegido.mochila === 'xtremo' ? 'mochila_xtremo' : `mochila_plus_${elegido.color}_${elegido.emblema}`;
    $('#t-v-placa').innerHTML = placaHtml(elegido.placa, nick);
    $('#t-v-mochila').src = `${A}mo/${m}.webp`;
    $('#t-v-chat').innerHTML = `<img src="${A}et/${id}.png" alt="${esc(id)}"><b style="color:${color}">${esc(nick)}</b><span>» Hola a todos</span>`;
  }

  /* ---------- tabla, muro y productos sueltos ---------- */
  function pintarResto() {
    $('#t-tabla').innerHTML = `<thead><tr><th scope="col"><span class="sr-only">Beneficio</span></th><th scope="col" class="t-x">Pase Xtremo</th><th scope="col" class="t-p">Pase Xtremo+</th></tr></thead><tbody>${COMPARA.map(([n, a, b]) => `<tr><th scope="row">${n}</th><td class="t-x${a ? '' : ' no'}" data-p="Xtremo">${a || 'No'}</td><td class="t-p" data-p="Xtremo+">${b}</td></tr>`).join('')}</tbody>`;
    const muro = [...(datos.apoyos || [])].sort((a, b) => (a.pase === 'plus' ? 0 : 1) - (b.pase === 'plus' ? 0 : 1));
    $('#apoyos').hidden = !muro.length;
    $('#t-muro').innerHTML = muro.map((a) => `<li class="${a.pase === 'plus' ? 'oro' : ''}"><a href="/jugador/${encodeURIComponent(a.nombre)}"><img src="https://vzge.me/face/56/${encodeURIComponent(a.nombre)}.png" alt="" width="28" height="28" loading="lazy">${esc(a.nombre)}</a></li>`).join('');
    const lista = datos.productos || [];
    $('#mas').hidden = !lista.length;
    $('#t-productos').innerHTML = lista.map((p) => `<article class="pg-card tienda-item">${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : ''}<span class="pg-kicker">${esc(p.tipo)}</span><h3>${esc(p.nombre)}</h3>${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}${p.precio_centimos != null ? `<b>${euros(p.precio_centimos)}</b>` : ''}</article>`).join('');
  }

  /* ---------- compra ---------- */
  const dlg = $('#t-compra');
  function abrirCompra(id) {
    const p = PASES[id];
    if (!yo.user) { location.href = DX.loginUrl(); return; }
    const pagar = mejora(id) ? datos.precios.mejora : precio(id);
    dlg.className = `t-compra ${p.clase}`;
    dlg.innerHTML = `<div class="t-compra-cab"><img src="${A}${p.billete}.webp" alt="${p.nombre}"><strong>${euros(pagar)}</strong></div>
      <form method="dialog" novalidate>
        <label class="t-campo">Nick de Minecraft<input type="text" name="nombre" maxlength="16" autocomplete="off" spellcheck="false" value="${esc((mi && mi.nombre) || '')}" placeholder="El nombre con el que juegas"></label>
        <label class="t-check"><input type="checkbox" name="regalo"><span>Es un regalo para otra persona</span></label>
        <label class="t-check"><input type="checkbox" name="oculto"><span>No quiero que el nombre salga en el muro de la web</span></label>
        <label class="t-check"><input type="checkbox" name="acepto"><span>He leído qué incluye, dura hasta el final de Desafío Xtremo 2 y si soy menor tengo permiso de mis padres o tutores.</span></label>
        <p class="pg-error" role="alert" hidden></p>
        <div class="t-compra-pie"><button type="button" class="btn btn-ghost" data-cerrar>Volver</button><button type="submit" class="t-tecla">Ir a pagar</button></div>
        <p class="pg-nota">Pagas en la página de Tebex, que es quien vende y emite el recibo.</p>
      </form>`;
    dlg.showModal();
    const f = $('form', dlg);
    const error = $('.pg-error', dlg);
    const mal = (t) => { error.textContent = t; error.hidden = !t; };
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = { pase: id, nombre: f.elements.nombre.value.trim(), regalo: f.elements.regalo.checked, oculto: f.elements.oculto.checked, acepto: f.elements.acepto.checked };
      if (!/^[A-Za-z0-9_]{3,16}$/.test(b.nombre)) { mal('Escribe el nick: de 3 a 16 letras, números o guion bajo.'); f.elements.nombre.focus(); return; }
      if (!b.acepto) { mal('Marca la última casilla para seguir.'); return; }
      mal('');
      const boton = $('.t-tecla', f);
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
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ver],[data-comprar],[data-pase],[data-g]');
    if (!t) return;
    if (t.dataset.comprar) return abrirCompra(t.dataset.comprar);
    if (t.dataset.pase) { verPase = t.dataset.pase; return pintarGaleria(); }
    if (t.dataset.ver) {
      const [p, b] = t.dataset.ver.split(':');
      verPase = p;
      pintarGaleria();
      const c = $(`#ben-${b}`);
      c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      c.classList.add('foco');
      return;
    }
    elegido[t.dataset.g] = t.dataset.v;
    if (t.dataset.g === 'color') elegido.mochila = 'plus';
    const { g, v } = t.dataset;
    pintarMandos();
    pintarVista();
    const otra = $(`[data-g="${g}"][data-v="${v}"]`);
    if (otra) otra.focus({ preventScroll: true });
  });
  $('#t-nick').addEventListener('input', pintarVista);
  // Un nick sin cuenta de Minecraft no tiene cara: se deja el hueco en vez del icono roto.
  $('#t-muro').addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);

  function pintar() {
    pintarPases();
    pintarResto();
    const e = $('#t-estado');
    const compra = new URLSearchParams(location.search).get('compra');
    if (compra === 'ok') { e.className = 't-estado bien'; e.textContent = '¡Gracias! El pase se activa en un minuto o dos. Si ya estás dentro del servidor, escribe /pase.'; e.hidden = false; }
    else if (!datos.abierta) { e.textContent = 'Los pases todavía no se pueden comprar por motivos internos. Está previsto que funcionen el 30 de diciembre.'; e.hidden = false; }
    else e.hidden = true;
  }
  pintarPases(); pintarGaleria(); pintarMandos(); pintarVista(); pintarResto();
  Promise.all([
    fetch('/api/tienda').then((r) => r.json()).catch(() => null),
    DX.me.catch(() => null),
  ]).then(async ([d, me]) => {
    if (d && d.precios) datos = d; else if (d) datos = { ...datos, productos: d.productos || [] };
    if (me) yo = me;
    if (yo.user) {
      mi = await fetch('/api/tienda/mi', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (mi && mi.nombre && !$('#t-nick').value) { $('#t-nick').value = mi.nombre; pintarVista(); }
    }
    pintar();
  });
})();
