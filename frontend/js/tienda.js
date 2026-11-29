/* tienda.js · /tienda: estructura preparada. Enseña los productos visibles; sin pagos todavía. */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const root = document.getElementById('tienda-root');
  if (!root) return;
  const precio = (c) => (c == null ? '' : (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
  fetch('/api/tienda')
    .then((r) => r.json())
    .then((d) => {
      const lista = (d && d.productos) || [];
      const aviso = '<div class="pg-vacio" style="margin-bottom:26px"><h2>Muy pronto</h2><p>Estamos preparando los cosméticos del launcher. Cuando estén listos, aparecerán aquí.</p><a class="btn btn-ghost" href="/launcher">Descargar el launcher</a></div>';
      if (!lista.length) {
        root.innerHTML = aviso;
        return;
      }
      root.innerHTML = aviso + `<div class="tienda-grid">${lista
        .map((p) => `<article class="pg-card tienda-item">${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : ''}
          <span class="pg-kicker">${esc(p.tipo)}</span><h3>${esc(p.nombre)}</h3>${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}
          ${p.precio_centimos != null ? `<b>${precio(p.precio_centimos)}</b>` : ''}</article>`)
        .join('')}</div>`;
    })
    .catch(() => {
      root.innerHTML = '<p class="pg-nota">No se pudo cargar la tienda.</p>';
    });
})();
