/* ==========================================================================
   equipo.js · roster del equipo (portada y /equipo) + puestos abiertos (/equipo).
   ========================================================================== */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const refrescar = () => window.DXMotion && window.DXMotion.refresh && window.DXMotion.refresh();

  function tarjeta(m, i) {
    const nick = String(m.mc_nick || '');
    const color = DX.safeColor(m.rank_color, '#37d6b4');
    const subject = encodeURIComponent(m.mc_uuid || nick);
    return `
      <article class="team-card" style="--rank:${color}" data-reveal="up" data-delay="${((i % 4) * 0.06).toFixed(2)}">
        <div class="team-card-img"><img src="https://vzge.me/full/300/${esc(subject)}" alt="Skin de ${esc(nick)}" loading="lazy" decoding="async"></div>
        <div class="team-card-body">
          <h4 class="team-card-name"><a href="/jugador/${encodeURIComponent(nick)}" style="color:inherit;text-decoration:none">${esc(nick)}</a></h4>
          ${m.rank_label ? `<span class="rank-pill"><span class="rank-swatch"></span>${esc(m.rank_label)}</span>` : ''}
          ${m.function_text ? `<p class="team-card-fn">${esc(m.function_text)}</p>` : ''}
        </div>
      </article>`;
  }

  /* ---------- roster ---------- */
  const wrap = document.getElementById('team-groups');
  const seccion = document.getElementById('equipo'); // la de la portada nace oculta
  if (wrap) {
    fetch('/api/team')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        const members = Array.isArray(data && data.members) ? data.members : [];
        if (!members.length) {
          wrap.innerHTML = '';
          return;
        }
        const grupos = [
          { title: 'Staff', list: members.filter((m) => m.team === 'staff') },
          { title: 'Desarrollo', list: members.filter((m) => m.team === 'dev') },
          { title: 'Equipo', list: members.filter((m) => m.team !== 'staff' && m.team !== 'dev') },
        ].filter((g) => g.list.length);
        wrap.innerHTML = grupos
          .map((g) => `<div class="team-group"><h3 class="team-group-title" data-reveal="up">${esc(g.title)}</h3><div class="team-grid">${g.list.map(tarjeta).join('')}</div></div>`)
          .join('');
        wrap.querySelectorAll('.team-card-img img').forEach((img) =>
          img.addEventListener(
            'error',
            () => {
              const box = img.parentElement;
              img.remove();
              box.insertAdjacentHTML('beforeend', '<svg class="team-card-fallback" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-7 8-7s8 3 8 7"/></svg>');
            },
            { once: true }
          )
        );
        if (seccion) seccion.hidden = false;
        refrescar();
        if (seccion && location.hash === '#equipo') seccion.scrollIntoView();
      })
      .catch(() => {
        if (!seccion) wrap.innerHTML = '<p class="pg-nota">No se pudo cargar el equipo. Vuelve a intentarlo en un rato.</p>';
      });
  }

  /* ---------- puestos (solo /equipo) ---------- */
  const puestos = document.getElementById('eq-puestos');
  if (!puestos) return;
  const TEXTO = {
    staff: 'Ayuda a los jugadores, haz cumplir las normas y cuida el buen ambiente del servidor y del Discord.',
    desarrollo: 'Crea el Desafío por dentro: plugins, servidor, web, texturas y modelos.',
    creador: 'Crea contenido del Desafío en TikTok, YouTube, Twitch o Instagram con tu propio enlace de invitación.',
  };
  fetch('/api/postulaciones', { credentials: 'include' })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((data) => {
      const lista = (data.puestos || []).slice().sort((a, b) => ['staff', 'desarrollo', 'creador'].indexOf(a.slug) - ['staff', 'desarrollo', 'creador'].indexOf(b.slug));
      puestos.innerHTML = lista
        .map((p, i) => {
          const esCreador = p.slug === 'creador';
          const destino = esCreador ? '#creador' : `/comunidad?puesto=${encodeURIComponent(p.slug)}#postular`;
          const boton = esCreador ? 'Ver el programa' : p.abierta ? 'Postularme' : 'Ver postulaciones';
          return `<article class="pg-card pg-puesto${p.abierta ? ' destacada' : ''}" data-reveal="up" data-delay="${(i * 0.06).toFixed(2)}">
            <span class="estado${p.abierta ? ' abierta' : ''}">${p.abierta ? 'Abierta' : 'Cerrada por ahora'}</span>
            <h2>${esc(p.nombre)}</h2>
            <p>${esc(p.descripcion || TEXTO[p.slug] || '')}</p>
            <a class="btn ${p.abierta ? 'btn-primary' : 'btn-ghost'} btn-sm" href="${destino}">${boton}</a>
          </article>`;
        })
        .join('');
      refrescar();
      if (location.hash === '#unete') document.getElementById('unete').scrollIntoView();
    })
    .catch(() => {
      puestos.innerHTML = '<p class="pg-nota">No se pudieron cargar los puestos.</p>';
    });
})();
