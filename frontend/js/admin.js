/* ==========================================================================
   admin.js · staff panel (/admin.html), built on app-ui.js.
   Sections: Resumen, Anuncios, Wiki, Equipo, Sanciones, Estadísticas,
   Capas del launcher (solo owners), Postulaciones, Promoción (campaña, sorteo, creadores, tienda), Uso de recursos, Rangos y permisos. Every mutation is also enforced
   server-side; the permission checks here only decide what to show.
   ========================================================================== */
(function () {
  const DX = window.DX;
  const { api, drawer, shell, icon, mdEditor, MD_TOOLBAR, lineChart, denied } = window.DXApp;
  const esc = DX.escapeHtml;
  const root = document.getElementById('app-root');
  let me = null;
  let app = null;
  const can = (k) => DX.hasPerm(me, k);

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
  // Mirrors backend/lib/permissions.js so the UI only offers what the
  // server will accept (the server still enforces it on every request).
  const myRank = () => {
    const roles = (me && me.roles) || [];
    if (!roles.length) return -Infinity;
    if (roles.some((r) => r.is_locked)) return Infinity;
    return Math.max(...roles.map((r) => Number(r.position) || 0));
  };
  const canTouchRole = (r) => myRank() === Infinity || (!r.is_locked && (Number(r.position) || 0) < myRank());
  // Locked roles (Owner/Co-Owner) can be assigned by their holders but never edited or deleted.
  const canEditRole = (r) => !r.is_locked && canTouchRole(r);
  // Whether I may change someone's roles at all (never peers or superiors).
  const canTouchUser = (u) => {
    if (myRank() === Infinity || String(u.id) === String(me.id)) return true;
    const ranks = (u.roles || []).map((ur) => rolesCache.find((r) => r.id === ur.id)).filter(Boolean);
    const theirs = ranks.some((r) => r.is_locked) ? Infinity : ranks.length ? Math.max(...ranks.map((r) => Number(r.position) || 0)) : -Infinity;
    return theirs < myRank();
  };
  // Skin renders by nick can fail (renamed account, renderer hiccup): fall
  // back to a neutral block instead of a broken-image icon.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img && img.classList && img.classList.contains('face') && !img.dataset.fallback) {
      img.dataset.fallback = '1';
      img.src = DX.defaultAvatar;
    }
  }, true);
  const hex6 = (c, fb) => {
    const v = DX.safeColor(c, fb || '#37d6b4');
    return /^#[0-9a-f]{3}$/i.test(v) ? '#' + v.slice(1).split('').map((x) => x + x).join('') : v.slice(0, 7);
  };
  const face = (m, size) => `https://vzge.me/face/${size || 64}/${encodeURIComponent(m.mc_uuid || m.mc_nick || 'steve')}`;

  function head(title, sub, actions) {
    return `<div class="view-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="view-actions">${actions || ''}</div></div>`;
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

  /* =====================================================================
     RESUMEN
     ===================================================================== */
  async function renderOverview(view, alive) {
    const tasks = [
      api('/api/admin/announcements').catch(() => null),
      api('/api/admin/wiki').catch(() => null),
      api('/api/admin/team').catch(() => null),
      can('panel.view_stats') ? api('/api/admin/stats?range=7d').catch(() => null) : null,
      can('sanctions.access') ? api('/api/staff/sanctions').catch(() => null) : null,
    ];
    const [ann, wiki, team, stats, sanc] = await Promise.all(tasks);
    if (!alive()) return;
    const hour = new Date().getHours();
    const hello = hour < 7 ? 'Buenas noches' : hour < 14 ? 'Buenos días' : hour < 21 ? 'Buenas tardes' : 'Buenas noches';
    const anns = (ann && ann.announcements) || [];
    const kpis = [];
    if (stats) kpis.push(['Visitas · 7 días', num(stats.totals.pageviews), '#estadisticas']);
    if (stats) kpis.push(['Visitantes únicos', num(stats.totals.uniques), '#estadisticas']);
    kpis.push(['Anuncios', num(anns.length), '#anuncios']);
    kpis.push(['Páginas de wiki', num(((wiki && wiki.pages) || []).length), '#wiki']);
    kpis.push(['Miembros del equipo', num(((team && team.members) || []).length), '#equipo']);
    if (sanc) kpis.push(['Sanciones', num((sanc.sanctions || []).length), '#sanciones']);

    const quick = [
      can('announcements.manage') ? `<a class="btn btn-accent btn-sm" href="#anuncios/new">${icon('plus')}Nuevo anuncio</a>` : '',
      can('wiki.manage') ? `<a class="btn btn-ghost btn-sm" href="#wiki/new">${icon('book')}Nueva página</a>` : '',
      can('sanctions.access') ? `<a class="btn btn-ghost btn-sm" href="#sanciones/new">${icon('gavel')}Registrar sanción</a>` : '',
    ].join('');

    view.innerHTML = `
      ${head(`${hello}, ${me.username || 'staff'}`, 'Esto es lo que está pasando en la web del evento.', quick)}
      <div class="kpis">${kpis.map(([l, v, h]) => `<a class="kpi" href="${h}"><span class="kpi-label">${esc(l)}</span><span class="kpi-value">${v}</span></a>`).join('')}</div>
      <div class="grid-2">
        <section class="panel">
          <h2>Últimos anuncios <a class="btn btn-ghost btn-sm" href="#anuncios">Ver todos</a></h2>
          ${
            anns.length
              ? `<div class="barlist">${anns
                  .slice(0, 5)
                  .map((a) => `<a class="bar-row" style="--w:0;text-decoration:none" href="/anuncios/${encodeURIComponent(a.slug || '')}" target="_blank" rel="noopener"><span>${a.pinned ? '★ ' : ''}${esc(a.title)}</span><b>${esc(DX.relTime(a.created_at))}</b></a>`)
                  .join('')}</div>`
              : '<p class="panel-sub">Todavía no hay anuncios.</p>'
          }
        </section>
        <section class="panel">
          <h2>Tus rangos</h2>
          <div>${(me.roles || []).map((r) => `<span class="role-pill"><span class="swatch" style="background:${DX.safeColor(r.color)}"></span>${esc(r.name)}</span>`).join('') || '<p class="panel-sub">Sin rangos asignados.</p>'}</div>
          <h2 style="margin-top:18px">Permisos activos</h2>
          <div>${(me.permissions || []).map((p) => `<span class="badge" style="margin:0 4px 4px 0">${esc(p)}</span>`).join('')}</div>
        </section>
      </div>`;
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
    view.innerHTML = `
      ${head('Anuncios', 'Posts del diario público. Los fijados aparecen primero en la web.', manage ? `<button class="btn btn-ghost btn-sm" data-act="cleanup">${icon('broom')}Limpiar imágenes</button><button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Nuevo anuncio</button>` : '')}
      <div class="toolbar">${searchBox('ann-q', 'Buscar anuncios…')}
        <select class="input" id="ann-cat" style="max-width:200px"><option value="">Todas las categorías</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Anuncio</th><th class="hide-sm">Categoría</th><th class="hide-sm">Publicado</th><th class="num">Visitas</th><th class="actions"></th></tr></thead><tbody id="ann-rows"></tbody></table></div>`;
    const rows = view.querySelector('#ann-rows');
    const q = view.querySelector('#ann-q');
    const cat = view.querySelector('#ann-cat');
    function draw() {
      const needle = norm(q.value.trim());
      const list = annCache.filter((a) => (!cat.value || (a.category || 'Anuncio') === cat.value) && (!needle || norm(a.title + ' ' + a.slug).includes(needle)));
      rows.innerHTML = list.length
        ? list
            .map(
              (a) => `<tr class="${manage ? 'clickable' : ''}" data-id="${a.id}">
            <td><div class="cell-title">${a.hero_image_url ? `<img class="thumb" src="${esc(a.hero_image_url)}" alt="" loading="lazy">` : '<span class="thumb thumb-ph">DX</span>'}<div><b>${esc(a.title)}</b><small>/anuncios/${esc(a.slug || '')}</small></div></div></td>
            <td class="hide-sm"><span class="badge badge-accent">${esc(a.category || 'Anuncio')}</span></td>
            <td class="hide-sm muted" title="${esc(DX.formatDate(a.created_at))}">${esc(DX.relTime(a.created_at))}</td>
            <td class="num">${num(a.views)}</td>
            <td class="actions">
              ${manage ? `<button class="icon-btn" data-edit="${a.id}" title="Editar" aria-label="Editar ${esc(a.title)}">${icon('edit')}</button>` : ''}
              ${manage ? `<button class="icon-btn" data-pin="${a.id}" aria-pressed="${a.pinned ? 'true' : 'false'}" title="${a.pinned ? 'Quitar de fijados' : 'Fijar'}">${icon('pin')}</button>` : ''}
              ${a.slug ? `<a class="icon-btn" href="/anuncios/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener" title="Ver en la web">${icon('ext')}</a>` : ''}
              ${manage ? `<button class="icon-btn danger" data-del="${a.id}" title="Eliminar">${icon('trash')}</button>` : ''}
            </td></tr>`
            )
            .join('')
        : emptyRow(5, annCache.length ? 'Ningún anuncio coincide con el filtro.' : 'Todavía no hay anuncios.');
    }
    q.addEventListener('input', draw);
    cat.addEventListener('change', draw);
    draw();
    rows.addEventListener('click', async (e) => {
      const pin = e.target.closest('[data-pin]');
      const del = e.target.closest('[data-del]');
      if (e.target.closest('a')) return;
      if (pin) {
        const a = annCache.find((x) => x.id === Number(pin.dataset.pin));
        try {
          await api(`/api/admin/announcements/${a.id}`, { method: 'PATCH', body: annPayload(a, { pinned: !a.pinned }) });
          a.pinned = a.pinned ? 0 : 1;
          DX.toast(a.pinned ? 'Anuncio fijado.' : 'Anuncio desfijado.');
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
      const tr = e.target.closest('[data-edit]') || e.target.closest('tr[data-id]');
      if (tr && manage) openAnnouncement(annCache.find((x) => x.id === Number(tr.dataset.edit || tr.dataset.id)));
    });
    const act = view.querySelector('.view-actions');
    act.addEventListener('click', (e) => {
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
    let quill = null;
    const d = drawer({
      title: isEdit ? 'Editar anuncio' : 'Nuevo anuncio',
      subtitle: isEdit ? (a.slug ? `/anuncios/${a.slug}` : 'Sin URL todavía') : 'Se publica en cuanto guardes.',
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
            <div><input type="file" class="file-input" accept="image/png,image/jpeg,image/webp,image/gif">
            ${heroUrl ? `<button type="button" class="btn btn-ghost btn-sm" data-rm style="margin-top:8px">Quitar portada</button>` : ''}</div>
            <span class="field-hint">${esc(status || 'PNG, JPG, WEBP o GIF, hasta 5 MB. Recomendado 1600×900.')}</span>`;
          box.querySelector('input').addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            drawHero('Subiendo…');
            try {
              heroUrl = await uploadMedia(file);
              dr.markDirty();
              drawHero('Portada subida.');
            } catch (err) {
              drawHero('');
              dr.setError(err.message);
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
          try {
            const url = await uploadMedia(file);
            quill.insertEmbed(range.index, 'image', url, 'user');
            quill.setSelection(range.index + 1);
          } catch (err) {
            DX.toast(err.message, 'error');
          }
        }
        // Pasted/dropped images would otherwise be embedded as huge base64
        // strings; route them through the R2 upload instead.
        const intercept = (e) => {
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
        // getSemanticHTML() turns Quill 2's internal <ol><li data-list="bullet">
        // into real <ul>/<ol>; the server strips data-* attributes, so the raw
        // editor HTML would publish every bullet list as a numbered one.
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
    return d;
  }

  /* =====================================================================
     WIKI
     ===================================================================== */
  let wikiCache = [];
  async function renderWiki(view, alive) {
    const data = await api('/api/admin/wiki');
    if (!alive()) return;
    wikiCache = data.pages || [];
    app.setCount('wiki', wikiCache.length);
    const manage = can('wiki.manage');
    view.innerHTML = `
      ${head('Wiki', 'Páginas en Markdown agrupadas por categoría. Admite callouts: <code>&gt; [!TIP]</code>, <code>[!WARNING]</code>, <code>[!NOTE]</code>, <code>[!DANGER]</code>.', manage ? `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Nueva página</button>` : '')}
      <div class="toolbar">${searchBox('wiki-q', 'Buscar páginas…')}</div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Página</th><th>Categoría</th><th class="num hide-sm">Orden</th><th class="hide-sm">Actualizada</th><th class="actions"></th></tr></thead><tbody id="wiki-rows"></tbody></table></div>`;
    const rows = view.querySelector('#wiki-rows');
    const q = view.querySelector('#wiki-q');
    function draw() {
      const needle = norm(q.value.trim());
      const list = wikiCache.filter((p) => !needle || norm(p.title + ' ' + p.slug + ' ' + p.category).includes(needle));
      rows.innerHTML = list.length
        ? list
            .map(
              (p) => `<tr class="${manage ? 'clickable' : ''}" data-id="${p.id}">
          <td><div class="cell-title"><div><b>${esc(p.title)}</b><small>?p=${esc(p.slug)}</small></div></div></td>
          <td><span class="badge">${esc(p.category || 'General')}</span></td>
          <td class="num hide-sm">${Number(p.position) || 0}</td>
          <td class="muted hide-sm" title="${esc(DX.formatDate(p.updated_at))}">${esc(DX.relTime(p.updated_at))}</td>
          <td class="actions"><a class="icon-btn" href="/wiki.html?p=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener" title="Ver en la web">${icon('ext')}</a>
          ${manage ? `<button class="icon-btn" data-edit="${p.id}" title="Editar" aria-label="Editar ${esc(p.title)}">${icon('edit')}</button><button class="icon-btn danger" data-del="${p.id}" title="Eliminar">${icon('trash')}</button>` : ''}</td></tr>`
            )
            .join('')
        : emptyRow(5, wikiCache.length ? 'Ninguna página coincide.' : 'Todavía no hay páginas.');
    }
    q.addEventListener('input', draw);
    draw();
    rows.addEventListener('click', async (e) => {
      if (e.target.closest('a')) return;
      const del = e.target.closest('[data-del]');
      if (del) {
        const p = wikiCache.find((x) => x.id === Number(del.dataset.del));
        if (!(await DX.confirm(`Se eliminará "${p.title}" de la wiki pública.`, { title: '¿Eliminar página?' }))) return;
        try {
          await api(`/api/admin/wiki/${p.id}`, { method: 'DELETE' });
          DX.toast('Página eliminada.');
          renderWiki(view, alive);
        } catch (err) {
          DX.toast(err.message, 'error');
        }
        return;
      }
      const tr = e.target.closest('[data-edit]') || e.target.closest('tr[data-id]');
      if (tr && manage) openWikiPage(wikiCache.find((x) => x.id === Number(tr.dataset.edit || tr.dataset.id)));
    });
    const newBtn = view.querySelector('[data-act="new"]');
    if (newBtn) newBtn.addEventListener('click', () => openWikiPage(null));
  }

  function openWikiPage(p) {
    const isEdit = !!p;
    const cats = [...new Set(wikiCache.map((x) => x.category || 'General'))];
    let slugTouched = isEdit;
    drawer({
      title: isEdit ? 'Editar página' : 'Nueva página',
      subtitle: isEdit ? `wiki.html?p=${p.slug}` : '',
      wide: true,
      body: `
        <div class="field-row-2">
          <div class="field"><label for="w-title">Título</label><input id="w-title" name="title" type="text" maxlength="120" value="${esc(p ? p.title : '')}"></div>
          <div class="field"><label for="w-slug">Slug</label><input id="w-slug" name="slug" type="text" maxlength="60" value="${esc(p ? p.slug : '')}" placeholder="reglas-generales"></div>
        </div>
        <div class="field-row-2">
          <div class="field"><label for="w-cat">Categoría</label><input id="w-cat" name="category" type="text" maxlength="60" list="wcat" value="${esc(p ? p.category || '' : '')}" placeholder="General"><datalist id="wcat">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div class="field"><label for="w-pos">Orden dentro de la categoría</label><input id="w-pos" name="position" type="number" value="${p ? Number(p.position) || 0 : 0}"></div>
        </div>
        <div class="field"><span class="field-label">Contenido (Markdown)</span>
          <div class="md-editor"><div>${MD_TOOLBAR}<textarea name="content" spellcheck="true">${esc(p ? p.content || '' : '')}</textarea></div><div class="md-preview md-content" aria-label="Vista previa"></div></div>
        </div>`,
      onOpen(dr) {
        const f = dr.form;
        f.elements.title.addEventListener('input', () => {
          if (!slugTouched) f.elements.slug.value = slugify(f.elements.title.value);
        });
        f.elements.slug.addEventListener('input', () => (slugTouched = true));
        mdEditor(f.elements.content, f.querySelector('.md-preview'));
      },
      async onSave(dr) {
        const f = dr.form;
        const payload = {
          title: f.elements.title.value.trim(),
          slug: f.elements.slug.value.trim(),
          category: f.elements.category.value.trim(),
          position: Number(f.elements.position.value) || 0,
          content: f.elements.content.value,
        };
        if (!payload.title) throw new Error('Falta el título.');
        if (!/^[a-z0-9-]+$/.test(payload.slug)) throw new Error('Slug inválido: solo minúsculas, números y guiones.');
        if (isEdit) await api(`/api/admin/wiki/${p.id}`, { method: 'PATCH', body: payload });
        else await api('/api/admin/wiki', { method: 'POST', body: payload });
        DX.toast(isEdit ? 'Página actualizada.' : 'Página creada.');
        app.rerender();
      },
      onDelete: isEdit
        ? async () => {
            await api(`/api/admin/wiki/${p.id}`, { method: 'DELETE' });
            DX.toast('Página eliminada.');
            app.rerender();
          }
        : null,
      deleteTitle: '¿Eliminar página?',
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
    view.innerHTML = `
      ${head('Equipo', 'Tarjetas de la sección "El equipo" de la home. Dentro de cada equipo, el orden va de mayor a menor posición.', manage ? `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Añadir miembro</button>` : '')}
      <div class="table-wrap"><table class="table"><thead><tr><th>Miembro</th><th>Rango</th><th class="hide-sm">Función</th><th>Equipo</th><th class="num hide-sm">Posición</th><th class="actions"></th></tr></thead><tbody>
      ${
        teamCache.length
          ? teamCache
              .map((m) => {
                const c = DX.safeColor(m.rank_color);
                return `<tr class="${manage ? 'clickable' : ''}" data-id="${m.id}">
            <td><div class="cell-title"><img class="face" src="${esc(face(m, 64))}" alt="" loading="lazy"><div><b>${esc(m.mc_nick)}</b><small>${m.mc_uuid ? 'UUID resuelto' : 'sin UUID (skin por nick)'}</small></div></div></td>
            <td><span class="role-pill" style="color:${c}"><span class="swatch" style="background:${c}"></span>${esc(m.rank_label)}</span></td>
            <td class="muted hide-sm">${esc(m.function_text || '')}</td>
            <td><span class="badge">${esc(TEAM_LABEL[m.team] || m.team)}</span></td>
            <td class="num hide-sm">${Number(m.position) || 0}</td>
            <td class="actions">${manage ? `<button class="icon-btn" data-edit="${m.id}" title="Editar" aria-label="Editar ${esc(m.mc_nick)}">${icon('edit')}</button><button class="icon-btn danger" data-del="${m.id}" title="Eliminar">${icon('trash')}</button>` : ''}</td></tr>`;
              })
              .join('')
          : emptyRow(6, 'Todavía no hay miembros.')
      }</tbody></table></div>`;
    view.querySelector('tbody').addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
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
      const tr = e.target.closest('[data-edit]') || e.target.closest('tr[data-id]');
      if (tr && manage) openMember(teamCache.find((x) => x.id === Number(tr.dataset.edit || tr.dataset.id)));
    });
    const nb = view.querySelector('[data-act="new"]');
    if (nb) nb.addEventListener('click', () => openMember(null));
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
  const CAPA_INFO = {
    dev: { nombre: 'Capa del Equipo', desc: 'Para el equipo de desarrollo, el staff y quien elijáis.' },
  };
  async function renderCapas(view, alive) {
    const data = await api('/api/admin/capas');
    if (!alive()) return;
    const filas = data.capas || [];
    app.setCount('capas', filas.length);
    view.innerHTML = `
      ${head('Capas del launcher', 'Capas exclusivas que se ven en el juego con el launcher. Se dan por nombre de Minecraft; solo los owners pueden darlas o quitarlas.', `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Dar capa</button>`)}
      <div class="grid-2">
        <section class="panel">
          <h2>${esc(CAPA_INFO.dev.nombre)}</h2>
          <p class="panel-sub">${esc(CAPA_INFO.dev.desc)} Quien la tenga la verá en la sección Capas del launcher (puede tardar unos 2 minutos).</p>
        </section>
      </div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Jugador</th><th>Capa</th><th class="hide-sm">Dada por</th><th class="hide-sm">Fecha</th><th class="actions"></th></tr></thead><tbody>
      ${
        filas.length
          ? filas
              .map((f) => `<tr>
            <td><div class="cell-title"><img class="face" src="${esc(face({ mc_nick: f.nombre }, 64))}" alt="" loading="lazy"><div><b>${esc(f.nombre)}</b></div></div></td>
            <td><span class="badge">${esc((CAPA_INFO[f.capa] || {}).nombre || f.capa)}</span></td>
            <td class="muted hide-sm">${esc(f.dado_por || '')}</td>
            <td class="muted hide-sm">${esc(DX.relTime(f.created_at))}</td>
            <td class="actions"><button class="icon-btn danger" data-del="${esc(f.nombre)}" data-capa="${esc(f.capa)}" title="Quitar">${icon('trash')}</button></td></tr>`)
              .join('')
          : emptyRow(5, 'Nadie tiene todavía una capa exclusiva.')
      }</tbody></table></div>`;
    view.querySelector('tbody').addEventListener('click', async (e) => {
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
    });
    view.querySelector('[data-act="new"]').addEventListener('click', () => openCapa());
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
     POSTULACIONES (Staff / Desarrollo)
     ===================================================================== */
  const POST_ESTADOS = { pendiente: 'Pendiente', en_revision: 'En revisión', aceptada: 'Aceptada', rechazada: 'Rechazada' };
  const POST_BADGE = { pendiente: 'badge-accent', en_revision: 'badge-warn', aceptada: '', rechazada: 'badge-danger' };
  let postFiltro = 'activas';
  async function renderPostulaciones(view, alive) {
    const [data, pz] = await Promise.all([api(`/api/admin/postulaciones?estado=${encodeURIComponent(postFiltro)}`), api('/api/admin/postulaciones/puestos')]);
    if (!alive()) return;
    const lista = data.postulaciones || [];
    const c = data.cuentas || {};
    const porRevisar = (c.pendiente || 0) + (c.en_revision || 0);
    app.setCount('postulaciones', porRevisar);
    const nombres = Object.fromEntries((pz.puestos || []).map((p) => [p.slug, p.nombre]));
    const filtros = [['activas', `Por revisar (${porRevisar})`], ['aceptada', `Aceptadas (${c.aceptada || 0})`], ['rechazada', `Rechazadas (${c.rechazada || 0})`], ['todas', 'Todas']];
    view.innerHTML = `
      ${head('Postulaciones', 'Postulaciones al Staff y al Equipo de Desarrollo desde la web. Aceptar una postulación no da ningún rango: dáselo tú en Rangos y permisos.', '<a class="btn btn-ghost btn-sm" href="/comunidad#postular" target="_blank" rel="noopener">' + icon('ext') + 'Ver la página pública</a>')}
      <div class="grid-2" style="margin-bottom:22px">${(pz.puestos || [])
        .map((p) => `<section class="panel">
          <h2>${esc(p.nombre)} <span class="badge ${p.abierta ? '' : 'badge-danger'}">${p.abierta ? 'Abierta' : 'Cerrada'}</span></h2>
          <p class="panel-sub">${esc(p.descripcion)} · ${p.preguntas.length} preguntas · espera tras un rechazo: ${Number(p.espera_dias) || 0} días</p>
          ${pz.puedeGestionar ? `<button class="btn btn-ghost btn-sm" data-puesto="${esc(p.slug)}">${icon('edit')}Editar puesto y preguntas</button>` : ''}
        </section>`)
        .join('')}</div>
      <div class="toolbar"><div class="seg" id="pz-f" role="group" aria-label="Estado">${filtros
        .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${k === postFiltro}">${esc(l)}</button>`)
        .join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Persona</th><th>Puesto</th><th>Estado</th><th class="hide-sm">Enviada</th></tr></thead><tbody>
      ${
        lista.length
          ? lista
              .map((x) => `<tr class="clickable" data-id="${x.id}">
            <td><div class="cell-title"><img class="face" src="${esc(x.mc_nombre ? face({ mc_nick: x.mc_nombre }, 64) : DX.defaultAvatar)}" alt="" loading="lazy"><div><b>${esc(x.username || x.user_id)}</b>${x.mc_nombre ? `<small class="muted"> · ${esc(x.mc_nombre)}</small>` : ''}</div></div></td>
            <td>${esc(nombres[x.puesto] || x.puesto)}</td>
            <td><span class="badge ${POST_BADGE[x.estado] || ''}">${esc(POST_ESTADOS[x.estado] || x.estado)}</span></td>
            <td class="muted hide-sm">${esc(DX.relTime(x.created_at))}</td></tr>`)
              .join('')
          : emptyRow(4, postFiltro === 'activas' ? 'No hay postulaciones por revisar.' : 'No hay postulaciones aquí.')
      }</tbody></table></div>`;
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
        ${(x.respuestas || []).map((r) => `<div class="field"><span class="field-label">${esc(r.texto)}</span><div class="panel" style="white-space:pre-wrap;margin:0">${r.respuesta ? esc(r.respuesta) : '<span class="muted">(sin respuesta)</span>'}</div></div>`).join('')}
        <div class="field"><label for="pz-estado">Estado</label><select id="pz-estado" name="estado">${Object.entries(POST_ESTADOS)
          .map(([k, v]) => `<option value="${k}" ${k === x.estado ? 'selected' : ''}>${v}</option>`)
          .join('')}</select></div>
        <div class="field"><label for="pz-resp">Respuesta para la persona</label><textarea id="pz-resp" name="respuesta" maxlength="1000" placeholder="La verá en la página de postulaciones.">${esc(x.respuesta || '')}</textarea></div>
        <div class="field"><label for="pz-nota">Nota interna</label><textarea id="pz-nota" name="nota_interna" maxlength="2000" placeholder="Solo la ve quien revisa postulaciones.">${esc(x.nota_interna || '')}</textarea>${x.revisado_por_nombre ? `<span class="field-hint">Último cambio: ${esc(x.revisado_por_nombre)} · ${esc(DX.relTime(x.updated_at))}</span>` : ''}</div>`,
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
    const fila = (q) => `<div class="pz-q panel" style="margin:0 0 10px;display:grid;gap:8px">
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
        <label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="abierta" ${p.abierta ? 'checked' : ''}>Postulaciones abiertas</label>
        <div class="field"><label for="pp-desc">Descripción del puesto</label><textarea id="pp-desc" name="descripcion" maxlength="500">${esc(p.descripcion)}</textarea></div>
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
     PROMOCIÓN (campaña de apertura: interruptor, fecha, meta y bases)
     ===================================================================== */
  // datetime-local <-> ISO en UTC, en la hora de quien edita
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
  const ORIGEN_NOMBRE = { directo: 'Directo', tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', creador: 'Creadores', discord: 'Discord', twitch: 'Twitch', launcher: 'Launcher' };

  async function renderPromo(view, alive) {
    const data = await api('/api/admin/promo');
    if (!alive()) return;
    const a = data.ajustes;
    const r = data.resumen || {};
    const puede = data.puedeGestionar;
    const fechaEs = new Date(a.apertura).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' });
    const pendiente = /\[POR DECIDIR/i.test(a.basesSorteo);
    const barras = (rows, fmt) => {
      if (!rows || !rows.length) return '<p class="panel-sub">Todavía sin inscritos.</p>';
      const max = Math.max(1, ...rows.map((x) => x.n));
      return `<div class="barlist">${rows.map((x) => `<div class="bar-row" style="--w:${((x.n / max) * 100).toFixed(1)}%"><span>${esc(fmt(x.k))}</span><b>${num(x.n)}</b></div>`).join('')}</div>`;
    };
    view.innerHTML = `
      ${head('Promoción', 'Campaña de apertura de Desafío Xtremo 2: inscripción, referidos, sorteo y cuenta atrás. Mientras sea privada no sale nada en la web ni en el launcher (solo tú la ves como vista previa).', `<a class="btn btn-ghost btn-sm" href="/inscripcion" target="_blank" rel="noopener">${icon('ext')}Inscripción</a><a class="btn btn-ghost btn-sm" href="/inscripcion#sorteo" target="_blank" rel="noopener">${icon('ext')}Sorteo</a>`)}
      <section class="panel" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;border-color:${a.publica ? 'rgba(63,217,138,.45)' : 'rgba(240,176,61,.45)'}">
        <div>
          <h2 style="margin:0 0 6px">Campaña ${a.publica ? '<span class="badge badge-ok">Pública</span>' : '<span class="badge badge-warn">Privada</span>'}</h2>
          <p class="panel-sub" style="margin:0">Apertura: <b>${esc(fechaEs)}</b> (hora de España) · meta ${num(a.meta)} inscritos · hasta ${num(a.maxReferidos)} invitados con papeleta.</p>
          ${pendiente ? '<p class="panel-sub" style="margin:6px 0 0;color:var(--warn)">Las bases del sorteo tienen partes [POR DECIDIR] (el premio): complétalas para poder hacerla pública.</p>' : ''}
        </div>
        ${puede ? `<button type="button" class="btn ${a.publica ? 'btn-danger' : 'btn-accent'}" id="pr-toggle">${a.publica ? 'Volver a privada' : 'Hacer pública'}</button>` : ''}
      </section>
      <div class="kpis">
        <div class="kpi"><span class="kpi-label">Inscritos</span><span class="kpi-value">${num(r.validas)}</span></div>
        <div class="kpi"><span class="kpi-label">En el Discord</span><span class="kpi-value">${num(r.en_discord)}</span></div>
        <div class="kpi"><span class="kpi-label">Con invitación</span><span class="kpi-value">${num(r.invitados)}</span></div>
        <div class="kpi"><span class="kpi-label">Premium</span><span class="kpi-value">${num(r.premium)}</span></div>
      </div>
      <div class="grid-2">
        <section class="panel"><h2>De dónde llegan (?origen=)</h2>${barras(r.origenes, (k) => ORIGEN_NOMBRE[k] || k)}</section>
        <section class="panel"><h2>Países</h2>${barras(r.paises, (k) => PAIS(k))}</section>
      </div>
      ${puede ? `
      <form class="panel" id="pr-form" novalidate style="margin-top:22px">
        <h2>Ajustes</h2>
        <div class="grid-3">
          <div class="field"><label for="pr-fecha">Apertura (tu hora)</label><input id="pr-fecha" type="datetime-local" class="input" value="${esc(isoALocal(a.apertura))}"></div>
          <div class="field"><label for="pr-meta">Meta de inscritos</label><input id="pr-meta" type="number" min="1" class="input" value="${Number(a.meta)}"></div>
          <div class="field"><label for="pr-max">Máx. invitados con papeleta</label><input id="pr-max" type="number" min="0" max="100" class="input" value="${Number(a.maxReferidos)}"></div>
        </div>
        <div class="view-actions"><button class="btn btn-accent btn-sm" type="submit">Guardar ajustes</button></div>
      </form>
      <div class="grid-2" style="margin-top:22px">
        <section class="panel"><h2>Bases del sorteo</h2><p class="panel-sub">Las ve todo el mundo en /inscripcion. Markdown.</p><button class="btn btn-ghost btn-sm" data-bases="bases_sorteo">${icon('edit')}Editar</button></section>
        <section class="panel"><h2>Bases de Creador Xtremo</h2><p class="panel-sub">Las ve todo el mundo en /comunidad. Markdown.</p><button class="btn btn-ghost btn-sm" data-bases="bases_creador">${icon('edit')}Editar</button></section>
      </div>` : ''}`;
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
     SORTEO (inscritos, papeletas, descalificar, exportar)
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
      ['descalificados', `Descalificados (${todos.length - validos.length})`],
    ];
    view.innerHTML = `
      ${head('Sorteo', 'Inscritos en la apertura y sus papeletas: 1 por estar en el Discord y +1 por cada invitado válido.', `
        <a class="btn btn-accent btn-sm" href="/api/admin/sorteo/exportar?modo=papeletas" download>${icon('file')}Exportar papeletas</a>
        <a class="btn btn-ghost btn-sm" href="/api/admin/sorteo/exportar" download>Exportar inscritos</a>
        <a class="btn btn-ghost btn-sm" href="/api/admin/sorteo/exportar?modo=todos" download>Exportar todo</a>`)}
      <div class="kpis">
        <div class="kpi"><span class="kpi-label">Inscritos válidos</span><span class="kpi-value">${num(validos.length)}</span></div>
        <div class="kpi"><span class="kpi-label">Papeletas en juego</span><span class="kpi-value">${num(data.totalPapeletas)}</span></div>
        <div class="kpi"><span class="kpi-label">Máx. invitados</span><span class="kpi-value">${num(data.maxReferidos)}</span></div>
      </div>
      <div class="toolbar">${searchBox('so-q', 'Buscar por Discord, nick o código')}<div class="seg" id="so-f" role="group">${filtros
        .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${k === sorteoFiltro}">${esc(l)}</button>`)
        .join('')}</div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Persona</th><th class="hide-sm">País</th><th>Discord</th><th class="hide-sm">Invitados</th><th>Papeletas</th><th class="hide-sm">Inscrito</th></tr></thead><tbody id="so-body"></tbody></table></div>
      ${can('promo.manage') ? `<section class="panel" style="margin-top:28px;border-color:rgba(255,93,93,.35)"><h2>Después del sorteo</h2><p class="panel-sub">El aviso de privacidad promete borrar las inscripciones como mucho 30 días después del sorteo. Exporta antes lo que necesites del ganador.</p><button class="btn btn-danger btn-sm" id="so-borrar">${icon('trash')}Borrar todas las inscripciones</button></section>` : ''}`;
    const body = view.querySelector('#so-body');
    const pintar = () => {
      const q = norm(view.querySelector('#so-q').value);
      const lista = todos.filter((x) => {
        if (sorteoFiltro === 'papeletas' && !x.papeletas) return false;
        if (sorteoFiltro === 'sindiscord' && (x.descalificada || x.en_discord)) return false;
        if (sorteoFiltro === 'descalificados' && !x.descalificada) return false;
        return !q || norm(`${x.username} ${x.mc_nombre} ${x.codigo} ${x.user_id}`).includes(q);
      });
      body.innerHTML = lista.length
        ? lista
            .slice(0, 500)
            .map((x) => `<tr class="clickable" data-id="${esc(x.user_id)}">
            <td><div class="cell-title"><img class="face" src="${esc(face({ mc_nick: x.mc_nombre }, 64))}" alt="" loading="lazy"><div><b>${esc(x.mc_nombre)}</b><small class="muted"> · ${esc(x.username || x.user_id)}${x.premium ? ' · premium' : ''}</small>${x.descalificada ? ' <span class="badge badge-danger">Descalificado</span>' : ''}</div></div></td>
            <td class="hide-sm">${esc(PAIS(x.pais))}</td>
            <td>${x.en_discord ? '<span class="badge badge-ok">Sí</span>' : x.en_discord === false ? '<span class="badge badge-warn">No</span>' : '<span class="muted">?</span>'}</td>
            <td class="hide-sm">${num(x.invitados_validos)}${x.invitados > x.invitados_validos ? `<small class="muted"> / ${num(x.invitados)}</small>` : ''}</td>
            <td><b>${num(x.papeletas)}</b></td>
            <td class="muted hide-sm">${esc(DX.relTime(x.created_at))}</td></tr>`)
            .join('')
        : emptyRow(6, 'No hay inscritos aquí.');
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
      drawer({
        title: `${x.mc_nombre} · ${x.username || x.user_id}`,
        subtitle: `Discord ID ${x.user_id} · código ${x.codigo}${x.invitado_por ? ` · invitado por ${x.invitado_por}` : ''}${x.origen ? ` · llegó por ${x.origen}` : ''}`,
        body: `
          <p class="panel-sub">${num(x.papeletas)} papeletas · ${num(x.invitados_validos)} invitados válidos de ${num(x.invitados)} · ${esc(PAIS(x.pais))}${x.premium ? ' · premium' : ''}</p>
          <label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="desc" ${x.descalificada ? 'checked' : ''}>Descalificado del sorteo</label>
          <div class="field"><label for="so-motivo">Motivo (lo ve el staff)</label><textarea id="so-motivo" name="motivo" maxlength="300" placeholder="Cuentas falsas, varias inscripciones...">${esc(x.motivo || '')}</textarea></div>`,
        async onSave(dr) {
          await api(`/api/admin/sorteo/${encodeURIComponent(x.user_id)}`, { method: 'PATCH', body: { descalificada: dr.form.elements.desc.checked, motivo: dr.form.elements.motivo.value } });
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
     CREADORES (Creador Xtremo)
     ===================================================================== */
  async function renderCreadores(view, alive) {
    const data = await api('/api/admin/creadores');
    if (!alive()) return;
    const lista = data.creadores || [];
    const cand = data.candidatos || [];
    view.innerHTML = `
      ${head('Creadores', 'Creador Xtremo: cada creador tiene su enlace de invitación, el rango Creador (no es staff) y la capa Creador en el launcher. Los fundadores llevan además una capa con su nombre.', `<button class="btn btn-accent btn-sm" id="cr-nuevo">${icon('plus')}Añadir creador</button><a class="btn btn-ghost btn-sm" href="/comunidad#creador" target="_blank" rel="noopener">${icon('ext')}Página pública</a>`)}
      ${cand.length ? `<section class="panel" style="margin-bottom:22px"><h2>Postulaciones aceptadas sin dar de alta</h2><div class="barlist">${cand
        .map((c, i) => `<div class="bar-row" style="--w:0"><span>${esc(c.username || c.user_id)}${c.mc_nombre ? ` · ${esc(c.mc_nombre)}` : ''}</span><button class="btn btn-ghost btn-sm" data-cand="${i}">Dar de alta</button></div>`)
        .join('')}</div></section>` : ''}
      <div class="table-wrap"><table class="table"><thead><tr><th>Creador</th><th>Código</th><th>Visitas</th><th>Inscritos</th><th class="hide-sm">Estado</th></tr></thead><tbody>
      ${lista.length
        ? lista
            .map((c) => `<tr class="clickable" data-id="${esc(c.user_id)}">
          <td><div class="cell-title"><img class="face" src="${esc(c.mc_nombre || c.mc_vinculado ? face({ mc_nick: c.mc_nombre || c.mc_vinculado }, 64) : DX.defaultAvatar)}" alt="" loading="lazy"><div><b>${esc(c.nombre)}</b><small class="muted"> · ${esc(c.username || c.user_id)}</small>${c.fundador ? ' <span class="badge badge-accent">Fundador</span>' : ''}</div></div></td>
          <td><code>${esc(c.codigo)}</code> <button class="icon-btn" data-copiar="${esc(c.enlace)}" title="Copiar enlace" aria-label="Copiar enlace">${icon('link')}</button></td>
          <td>${num(c.visitas)}</td><td><b>${num(c.inscritos_validos)}</b></td>
          <td class="hide-sm">${c.activo ? '<span class="badge badge-ok">Activo</span>' : '<span class="badge badge-warn">Inactivo</span>'}</td></tr>`)
            .join('')
        : emptyRow(5, 'Todavía no hay creadores.')}
      </tbody></table></div>`;
    view.querySelector('#cr-nuevo').addEventListener('click', () => openCreador(null));
    view.querySelectorAll('[data-cand]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = cand[Number(b.dataset.cand)];
        const canal = ((c.respuestas || '').match(/https:\/\/[^\s"\\]+/) || [''])[0];
        openCreador(null, { user_id: c.user_id, nombre: c.username || '', mc_nombre: c.mc_nombre || '', canal, codigo: slugify(c.username || c.mc_nombre || '').slice(0, 24) });
      })
    );
    view.querySelector('tbody').addEventListener('click', async (e) => {
      const cp = e.target.closest('[data-copiar]');
      if (cp) {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(cp.dataset.copiar); DX.toast('Enlace copiado.'); } catch (err) { DX.toast(cp.dataset.copiar, 'info'); }
        return;
      }
      const tr = e.target.closest('tr[data-id]');
      if (tr) openCreador(lista.find((c) => c.user_id === tr.dataset.id));
    });
  }

  /* ---------- Juego limpio (launcher) ---------- */
  const LIMPIO_TIPO = { modrinth: 'Modrinth', mod: 'Id de mod', palabra: 'Palabra', permitido: 'Aprobado a mano' };
  async function renderJuegoLimpio(view, alive) {
    const data = await api('/api/admin/juego-limpio');
    if (!alive()) return;
    const lista = data.lista || [];
    view.innerHTML = `
      ${head('Juego limpio', 'Los jugadores pueden poner sus propios mods, paquetes de texturas y shaders en el launcher. Al pulsar JUGAR, el launcher los mira por dentro (no por el nombre) y aparta lo que da ventaja. Aquí se prohíbe algo más, al momento y sin sacar otra versión.', `<button class="btn btn-accent btn-sm" id="jl-nuevo">${icon('plus')}Prohibir algo</button>`)}
      <section class="panel" style="margin-bottom:22px"><h2>Lo que el launcher ya aparta siempre</h2>
        <p class="muted" style="margin:0;line-height:1.6">Paquetes de texturas con <b>piedra o tierra transparente</b>, bloques macizos sin modelo o de cristal, <b>menas visibles a través de la piedra</b> y cualquier paquete con <b>shaders</b> (brillo total, contornos o niebla), salvo los que solo cambian el color del texto. Mods y shaders que <b>no están en Modrinth</b> (no se pueden comprobar), copias de los que ya trae el launcher y los que no son para Fabric 1.21.11. Y una lista fija: rayos X, cámara libre, brillo total, ESP y contornos, radares y minimapas con radar (Xaero's Minimap Fair-Play sí vale), autoclickers, impresoras de Litematica, Tweakeroo, indicadores de vida de otros jugadores y clientes de trampas. Esa lista va dentro del launcher: desde aquí solo se puede añadir.</p>
      </section>
      <div class="table-wrap"><table class="table"><thead><tr><th>Prohibido</th><th>Tipo</th><th class="hide-sm">Motivo</th><th class="hide-sm">Por</th><th></th></tr></thead><tbody>
      ${lista.length
        ? lista
            .map((j) => `<tr data-id="${j.id}">
          <td><b>${esc(j.nombre || j.valor)}</b>${j.tipo === 'permitido' ? ' <span class="badge badge-ok">Permitido</span>' : ''}<br><small class="muted"><code>${esc(j.tipo === 'permitido' ? j.valor.slice(0, 16) + '…' : j.valor)}</code></small></td>
          <td>${esc(LIMPIO_TIPO[j.tipo] || j.tipo)}</td>
          <td class="hide-sm">${esc(j.motivo || '')}</td>
          <td class="hide-sm">${esc(j.autor || '')}</td>
          <td class="actions"><button class="icon-btn danger" data-quitar="${j.id}" title="Quitar de la lista" aria-label="Quitar de la lista">${icon('trash')}</button></td></tr>`)
            .join('')
        : emptyRow(5, 'Nada añadido todavía: solo se aplica lo de arriba.')}
      </tbody></table></div>`;
    view.querySelector('#jl-nuevo').addEventListener('click', () => openJuegoLimpio());
    view.querySelector('tbody').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-quitar]');
      if (!b) return;
      const j = lista.find((x) => String(x.id) === b.dataset.quitar);
      if (!j || !confirm(`¿Quitar «${j.nombre || j.valor}» de la lista? Se podrá volver a usar en cuanto el launcher lo vea (unos minutos).`)) return;
      await api(`/api/admin/juego-limpio/${j.id}`, { method: 'DELETE' });
      DX.toast('Quitado de la lista.');
      app.rerender();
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
        <label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="fundador" ${v.fundador ? 'checked' : ''}>Creador fundador (capa con su nombre)</label>
        ${c ? `<label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" name="activo" ${c.activo ? 'checked' : ''}>Activo (enlace, rango y capa)</label>` : ''}
        <div class="field"><label for="cr-nota">Nota interna</label><textarea id="cr-nota" name="nota" maxlength="500">${esc(v.nota || '')}</textarea></div>`,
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
     TIENDA (estructura preparada, sin pagos)
     ===================================================================== */
  async function renderTienda(view, alive) {
    const data = await api('/api/admin/tienda');
    if (!alive()) return;
    const lista = data.productos || [];
    view.innerHTML = `
      ${head('Tienda', 'Estructura lista para cuando se decidan los cosméticos. Todavía no hay pagos: los productos visibles solo se enseñan en /tienda (página sin enlazar desde el menú).', `<button class="btn btn-accent btn-sm" id="ti-nuevo">${icon('plus')}Nuevo producto</button><a class="btn btn-ghost btn-sm" href="/tienda" target="_blank" rel="noopener">${icon('ext')}Ver /tienda</a>`)}
      <div class="table-wrap"><table class="table"><thead><tr><th>Producto</th><th>Tipo</th><th class="hide-sm">Cosmético</th><th>Precio</th><th>Visible</th></tr></thead><tbody>
      ${lista.length
        ? lista
            .map((p) => `<tr class="clickable" data-id="${p.id}"><td><b>${esc(p.nombre)}</b><small class="muted"> · ${esc(p.slug)}</small></td><td>${esc(p.tipo)}</td><td class="hide-sm"><code>${esc(p.cosmetico || '')}</code></td>
            <td>${p.precio_centimos == null ? '<span class="muted">sin precio</span>' : esc((p.precio_centimos / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }))}</td>
            <td>${p.visible ? '<span class="badge badge-ok">Sí</span>' : '<span class="badge badge-warn">No</span>'}</td></tr>`)
            .join('')
        : emptyRow(5, 'Todavía no hay productos.')}
      </tbody></table></div>`;
    view.querySelector('#ti-nuevo').addEventListener('click', () => openProducto(null, data.tipos));
    view.querySelector('tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (tr) openProducto(lista.find((p) => String(p.id) === tr.dataset.id), data.tipos);
    });
  }

  function openProducto(p, tipos) {
    const v = p || { tipo: 'capa' };
    drawer({
      title: p ? `Producto: ${p.nombre}` : 'Nuevo producto',
      body: `
        <div class="field"><label for="ti-nombre">Nombre</label><input id="ti-nombre" name="nombre" type="text" maxlength="60" value="${esc(v.nombre || '')}"></div>
        <div class="field"><label for="ti-slug">Identificador</label><input id="ti-slug" name="slug" type="text" maxlength="40" value="${esc(v.slug || '')}" placeholder="capa-aurora"></div>
        <div class="field"><label for="ti-tipo">Tipo</label><select id="ti-tipo" name="tipo">${(tipos || []).map((t) => `<option ${t === v.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        <div class="field"><label for="ti-cos">Id del cosmético en el launcher</label><input id="ti-cos" name="cosmetico" type="text" maxlength="40" value="${esc(v.cosmetico || '')}" placeholder="capa_camuflaje"></div>
        <div class="field"><label for="ti-img">Imagen</label><input id="ti-img" name="imagen" type="text" value="${esc(v.imagen || '')}" placeholder="https://media.desafioxtremo.site/... o /assets/..."></div>
        <div class="field"><label for="ti-precio">Precio en céntimos (vacío = sin decidir)</label><input id="ti-precio" name="precio" type="number" min="0" value="${v.precio_centimos == null ? '' : Number(v.precio_centimos)}"></div>
        <div class="field"><label for="ti-desc">Descripción</label><textarea id="ti-desc" name="descripcion" maxlength="500">${esc(v.descripcion || '')}</textarea></div>
        <div class="field"><label for="ti-orden">Orden</label><input id="ti-orden" name="orden" type="number" min="0" max="999" value="${Number(v.orden) || 0}"></div>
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
  async function renderSanctions(view, alive) {
    const data = await api('/api/staff/sanctions');
    if (!alive()) return;
    const list = data.sanctions || [];
    app.setCount('sanciones', list.length);
    const manage = can('sanctions.manage');
    view.innerHTML = `
      ${head('Sanciones', 'Registro interno de sanciones con pruebas. Las pruebas solo son visibles para el staff.', `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Registrar sanción</button>`)}
      <div class="toolbar">${searchBox('s-q', 'Buscar por jugador o motivo…')}
        <div class="seg" id="s-type" role="group" aria-label="Tipo"><button type="button" data-t="" aria-pressed="true">Todas</button>${Object.entries(SANCTION_TYPES)
          .map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="false">${v}</button>`)
          .join('')}</div>
      </div>
      <div id="s-list"></div>`;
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
              (s) => `<article class="sanction">
          <div class="sanction-head"><b>${esc(s.target_nick)}</b><span class="badge ${SANCTION_BADGE[s.type] || ''}">${esc(SANCTION_TYPES[s.type] || s.type)}</span>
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
        // Checked before sending: the sanction row is created first and a
        // rejected file afterwards would leave it without its evidence.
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
     ESTADÍSTICAS
     ===================================================================== */
  let statsRange = '7d';
  let statsMetric = 'views';
  let statsSeq = 0;
  let statsData = null; // { range, data } of the last response
  async function renderStats(view, alive) {
    const my = ++statsSeq;
    const data = statsData && statsData.range === statsRange ? statsData.data : await api(`/api/admin/stats?range=${encodeURIComponent(statsRange)}`);
    // a slower, older request must never overwrite a newer range
    if (!alive() || my !== statsSeq) return;
    statsData = { range: statsRange, data };
    const t = data.totals || {};
    const p = data.previous || {};
    const delta = (c, prev) => {
      c = Number(c) || 0;
      prev = Number(prev) || 0;
      if (!prev) return c ? '<span class="kpi-delta up">Nuevo</span>' : '<span class="kpi-delta">Sin datos previos</span>';
      const d = ((c - prev) / prev) * 100;
      return `<span class="kpi-delta ${d > 0.5 ? 'up' : d < -0.5 ? 'down' : ''}">${d > 0 ? '+' : ''}${d.toFixed(1)}% vs. periodo anterior</span>`;
    };
    const ranges = [['today', 'Hoy', 'D'], ['7d', '7 días', 'W'], ['30d', '30 días', 'M'], ['90d', '90 días', 'T']];
    view.innerHTML = `
      ${head('Estadísticas', 'Analítica propia sin cookies: visitantes contados con una huella anónima que rota cada día.', `<div class="seg" id="st-range">${ranges.map(([k, l, key]) => `<button type="button" data-r="${k}" aria-pressed="${k === statsRange}" title="Atajo: ${key}">${l}</button>`).join('')}</div>`)}
      <div class="kpis">
        <button type="button" class="kpi" data-m="views" aria-pressed="${statsMetric === 'views'}"><span class="kpi-label">Visitas</span><span class="kpi-value">${num(t.pageviews)}</span>${delta(t.pageviews, p.pageviews)}</button>
        <button type="button" class="kpi" data-m="uniques" aria-pressed="${statsMetric === 'uniques'}"><span class="kpi-label">Visitantes únicos</span><span class="kpi-value">${num(t.uniques)}</span>${delta(t.uniques, p.uniques)}</button>
        <div class="kpi"><span class="kpi-label">Clics registrados</span><span class="kpi-value">${num(t.clicks)}</span>${delta(t.clicks, p.clicks)}</div>
      </div>
      <section class="panel"><h2>${statsMetric === 'views' ? 'Visitas' : 'Visitantes únicos'} por día</h2><div id="st-chart"></div></section>
      <div class="grid-3">
        <section class="panel"><h2>Páginas más vistas</h2><div class="barlist" id="st-pages"></div></section>
        <section class="panel"><h2>Clics más frecuentes</h2><div class="barlist" id="st-clicks"></div></section>
        <section class="panel"><h2>Origen del tráfico</h2><div class="barlist" id="st-refs"></div></section>
        <section class="panel"><h2>Campañas (?origen=)</h2><div class="barlist" id="st-origen"></div></section>
        <section class="panel"><h2>Dispositivos</h2><div class="barlist" id="st-dev"></div></section>
        <section class="panel"><h2>Países</h2><div class="barlist" id="st-country"></div></section>
      </div>`;
    const dayLabel = (r) => {
      const d = DX.parseDate(r.day + ' 00:00:00');
      return d ? d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : r.day;
    };
    // The API only returns days that had traffic: fill the gaps with zeros
    // so a quiet week still reads as a week instead of two joined points.
    const span = { today: 1, '7d': 8, '30d': 31, '90d': 91 }[statsRange] || 8;
    const byDay = new Map((data.daily || []).map((r) => [r.day, r]));
    const daily = [];
    for (let i = span - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      daily.push(byDay.get(d) || { day: d, views: 0, uniques: 0 });
    }
    lineChart(view.querySelector('#st-chart'), daily, {
      key: statsMetric,
      key2: statsMetric === 'views' ? 'uniques' : null,
      label: dayLabel,
      aria: 'Visitas por día',
      tip: (r) => `<b>${esc(dayLabel(r))}</b>${num(r.views)} visitas · ${num(r.uniques)} únicos`,
      legend: statsMetric === 'views' ? '<span><i></i>Visitas</span><span><i class="l2"></i>Únicos</span>' : '',
    });
    const flag = (c) => (c && c.length === 2 ? String.fromCodePoint(...[...c.toUpperCase()].map((x) => 127397 + x.charCodeAt(0))) + ' ' : '');
    const bars = (id, rows, vk, lk, fmt) => {
      const el = view.querySelector(id);
      if (!rows || !rows.length) {
        el.innerHTML = '<p class="panel-sub">Sin datos en este periodo.</p>';
        return;
      }
      const max = Math.max(1, ...rows.map((r) => Number(r[vk]) || 0));
      el.innerHTML = rows
        .map((r) => `<div class="bar-row" style="--w:${(((Number(r[vk]) || 0) / max) * 100).toFixed(1)}%" title="${esc(r[lk] || '')}"><span>${fmt ? fmt(r[lk]) : esc(r[lk] || 'Desconocido')}</span><b>${num(r[vk])}</b></div>`)
        .join('');
    };
    bars('#st-pages', data.topPages, 'views', 'path');
    bars('#st-clicks', data.topClicks, 'clicks', 'target');
    bars('#st-refs', data.referrers, 'views', 'referrer', (v) => esc(v === 'direct' ? 'Directo / interno' : v));
    const ORIGEN = { tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram', creador: 'Creadores', discord: 'Discord', twitch: 'Twitch', launcher: 'Launcher' };
    bars('#st-origen', data.origenes, 'visitas', 'origen', (v) => esc(ORIGEN[v] || v));
    bars('#st-dev', data.devices, 'views', 'device', (v) => (v === 'mobile' ? 'Móvil' : 'Escritorio'));
    bars('#st-country', data.countries, 'views', 'country', (v) => esc(flag(v) + (v || 'Desconocido')));
    view.querySelector('#st-range').addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b || b.dataset.r === statsRange) return;
      statsRange = b.dataset.r;
      statsData = null;
      renderStats(view, alive);
    });
    view.querySelectorAll('[data-m]').forEach((b) =>
      b.addEventListener('click', () => {
        statsMetric = b.dataset.m;
        renderStats(view, alive);
      })
    );
  }
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !location.hash.startsWith('#estadisticas')) return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') || document.querySelector('.drawer, .cmdk-overlay')) return;
    const map = { d: 'today', w: '7d', m: '30d', t: '90d' };
    const r = map[e.key.toLowerCase()];
    if (!r || r === statsRange) return;
    statsRange = r;
    statsData = null;
    app.rerender();
  });

  /* =====================================================================
     USO DE RECURSOS
     ===================================================================== */
  const RESOURCE_LABELS = {
    d1_reads: ['D1 · filas leídas', 'hoy'],
    d1_writes: ['D1 · filas escritas', 'hoy'],
    kv_reads: ['KV · lecturas', 'hoy'],
    kv_writes: ['KV · escrituras', 'hoy'],
    kv_deletes: ['KV · borrados', 'hoy'],
    r2_class_a: ['R2 · operaciones clase A', 'este mes'],
    r2_class_b: ['R2 · operaciones clase B', 'este mes'],
    analytics_writes: ['Escrituras de analítica y visitas', 'hoy'],
    fn_requests: ['Functions · peticiones a la API', 'hoy'],
  };
  async function renderUsage(view, alive) {
    const data = await api('/api/admin/usage');
    if (!alive()) return;
    const usage = data.usage || {};
    const entries = Object.entries(usage);
    const hot = entries.filter(([, u]) => u.limit && u.current / u.limit >= 0.8);
    view.innerHTML = `
      ${head('Uso de recursos', 'Contadores propios frente a los límites gratuitos de Cloudflare. Al llegar al límite, las peticiones que lo necesiten se bloquean en vez de empezar a cobrarse.', `<button class="btn btn-ghost btn-sm" data-act="refresh">Actualizar</button>`)}
      ${hot.length ? `<div class="banner banner-warn">${icon('gauge')}<div><b>Atención:</b> ${hot.map(([k]) => esc((RESOURCE_LABELS[k] || [k])[0])).join(', ')} por encima del 80%.</div></div>` : ''}
      ${data.note ? `<div class="banner banner-info">${icon('gauge')}<div>${esc(data.note)}</div></div>` : ''}
      <div class="grid-2">${entries
        .map(([k, u]) => {
          const pct = u.limit ? Math.min(100, (u.current / u.limit) * 100) : 0;
          const cls = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : '';
          const [label, period] = RESOURCE_LABELS[k] || [k, ''];
          return `<section class="panel meter"><div class="meter-head"><span>${esc(label)} <small class="muted">(${esc(period)})</small></span><b>${num(u.current)} / ${num(u.limit)}</b></div>
            <div class="meter-bar"><i class="${cls}" style="--w:${pct.toFixed(2)}%"></i></div>
            <span class="panel-sub">${pct.toFixed(1)}% usado${u.current >= u.limit - 1 ? ' · <b style="color:var(--danger)">BLOQUEADO</b>' : ''}</span></section>`;
        })
        .join('')}</div>`;
    view.querySelector('[data-act="refresh"]').addEventListener('click', () => app.rerender());
  }

  /* =====================================================================
     RANGOS Y PERMISOS
     ===================================================================== */
  let rolesCache = [];
  let permsCache = [];
  const PERM_GROUPS = { panel: 'Panel', wiki: 'Wiki', announcements: 'Anuncios', team: 'Equipo', sanctions: 'Sanciones', devzone: 'Dev Zone', postulaciones: 'Postulaciones' };
  async function renderRoles(view, alive) {
    const [r, p] = await Promise.all([api('/api/admin/roles'), permsCache.length ? { permissions: permsCache } : api('/api/admin/permissions')]);
    if (!alive()) return;
    rolesCache = r.roles || [];
    permsCache = p.permissions || [];
    const manage = can('panel.manage_roles');
    view.innerHTML = `
      ${head('Rangos y permisos', 'Owner y Co-Owner tienen todos los permisos y no se pueden editar. Solo puedes gestionar rangos por debajo del tuyo y conceder permisos que tú tengas.', manage ? `<button class="btn btn-accent btn-sm" data-act="new">${icon('plus')}Crear rango</button>` : '')}
      <div class="table-wrap" style="margin-bottom:22px"><table class="table"><thead><tr><th>Rango</th><th class="num">Posición</th><th>Permisos</th><th class="actions"></th></tr></thead><tbody>
      ${rolesCache
        .map(
          (x) => `<tr class="${manage && canEditRole(x) ? 'clickable' : ''}" data-id="${x.id}">
          <td><div class="cell-title"><span class="swatch" style="background:${DX.safeColor(x.color)};width:12px;height:12px"></span><b>${esc(x.name)}</b>${x.is_locked ? '<span class="badge">Fijo</span>' : ''}</div></td>
          <td class="num">${Number(x.position) || 0}</td>
          <td class="muted">${x.is_locked ? 'Todos' : x.permissions.length ? x.permissions.map(esc).join(', ') : 'Ninguno'}</td>
          <td class="actions">${manage && canEditRole(x) ? `<button class="icon-btn" data-edit="${x.id}" title="Editar" aria-label="Editar ${esc(x.name)}">${icon('edit')}</button><button class="icon-btn danger" data-del="${x.id}" title="Eliminar">${icon('trash')}</button>` : ''}</td></tr>`
        )
        .join('')}</tbody></table></div>
      <section class="panel">
        <h2>Asignar rangos a usuarios</h2>
        <div class="toolbar">${searchBox('u-q', 'Nombre de usuario o ID de Discord…')}<button class="btn btn-ghost btn-sm" data-act="search">Buscar</button></div>
        <div id="u-results"><p class="panel-sub">Busca a alguien para ver y cambiar sus rangos. Puedes pegar el ID de Discord de alguien que aún no ha iniciado sesión.</p></div>
      </section>`;
    view.querySelector('tbody').addEventListener('click', async (e) => {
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
      const tr = e.target.closest('[data-edit]') || e.target.closest('tr[data-id]');
      if (!tr || !manage) return;
      const role = rolesCache.find((x) => x.id === Number(tr.dataset.edit || tr.dataset.id));
      if (role && canEditRole(role)) openRole(role);
    });
    const nb = view.querySelector('[data-act="new"]');
    if (nb) nb.addEventListener('click', () => openRole(null));
    const input = view.querySelector('#u-q');
    const go = () => searchUsers(view, input.value.trim());
    view.querySelector('[data-act="search"]').addEventListener('click', go);
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  }

  async function searchUsers(view, q) {
    const out = view.querySelector('#u-results');
    out.innerHTML = '<div class="skeleton" style="height:48px"></div>';
    try {
      let { users } = await api(`/api/admin/users?q=${encodeURIComponent(q)}`);
      if (!users.length && /^\d{15,25}$/.test(q)) users = [{ id: q, username: null, avatar: null, roles: [] }];
      const manage = can('panel.manage_roles');
      out.innerHTML = users.length
        ? `<div class="table-wrap"><table class="table"><tbody>${users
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
      out.innerHTML = `<div class="banner banner-danger">${esc(err.message)}</div>`;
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
     BOOT
     ===================================================================== */
  DX.me.then((session) => {
    if (!session || !session.user) return denied(root, 'Panel de Desafio Xtremo', 'Inicia sesión con Discord para entrar.', true, '/admin.html');
    me = session.user;
    if (!can('panel.access')) return denied(root, 'Sin acceso', 'Tu cuenta no tiene acceso al panel de administración.', false);
    app = shell({
      root,
      user: me,
      name: 'Panel',
      brand: `<a class="app-brand" href="/"><img src="/assets/wordmark.png" alt="Desafio Xtremo"><span class="app-brand-tag pixel">Panel</span></a>`,
      groups: [
        { items: [{ id: 'resumen', label: 'Resumen', icon: 'home', render: renderOverview }] },
        {
          title: 'Contenido',
          items: [
            { id: 'anuncios', label: 'Anuncios', icon: 'news', render: renderAnnouncements, onSub: (s) => s === 'new' && can('announcements.manage') && openAnnouncement(null) },
            { id: 'wiki', label: 'Wiki', icon: 'book', render: renderWiki, onSub: (s) => s === 'new' && can('wiki.manage') && openWikiPage(null) },
            { id: 'equipo', label: 'Equipo', icon: 'users', render: renderTeam, onSub: (s) => s === 'new' && can('team.manage') && openMember(null) },
            { id: 'capas', label: 'Capas del launcher', icon: 'shield', visible: myRank() === Infinity, render: renderCapas },
          ],
        },
        {
          title: 'Moderación',
          items: [
            { id: 'sanciones', label: 'Sanciones', icon: 'gavel', visible: can('sanctions.access'), render: renderSanctions, onSub: (s) => s === 'new' && openSanction() },
            { id: 'postulaciones', label: 'Postulaciones', icon: 'file', visible: can('postulaciones.review'), render: renderPostulaciones },
            { id: 'juego-limpio', label: 'Juego limpio', icon: 'shield', visible: can('juegolimpio.manage'), render: renderJuegoLimpio },
          ],
        },
        {
          title: 'Promoción',
          items: [
            { id: 'promocion', label: 'Campaña de apertura', icon: 'pin', visible: can('promo.manage') || can('sorteo.manage'), render: renderPromo },
            { id: 'sorteo', label: 'Sorteo', icon: 'board', visible: can('sorteo.manage'), render: renderSorteo },
            { id: 'creadores', label: 'Creadores', icon: 'users', visible: can('creadores.manage'), render: renderCreadores },
            { id: 'tienda', label: 'Tienda', icon: 'scroll', visible: can('tienda.manage'), render: renderTienda },
          ],
        },
        {
          title: 'Sistema',
          items: [
            { id: 'estadisticas', label: 'Estadísticas', icon: 'chart', visible: can('panel.view_stats'), render: (v, alive) => ((statsData = null), renderStats(v, alive)) },
            { id: 'uso', label: 'Uso de recursos', icon: 'gauge', visible: can('panel.view_usage'), render: renderUsage },
            { id: 'rangos', label: 'Rangos y permisos', icon: 'shield', render: renderRoles },
          ],
        },
      ],
      footLinks: [{ href: '/', label: 'Ver la web', icon: 'ext' }].concat(can('devzone.access') ? [{ href: '/devzone.html', label: 'Dev Zone', icon: 'code' }] : []),
      commands: [
        can('announcements.manage') && { group: 'Acciones', label: 'Nuevo anuncio', icon: 'plus', run: () => (location.hash = 'anuncios/new') },
        can('wiki.manage') && { group: 'Acciones', label: 'Nueva página de wiki', icon: 'plus', run: () => (location.hash = 'wiki/new') },
        can('team.manage') && { group: 'Acciones', label: 'Añadir miembro del equipo', icon: 'plus', run: () => (location.hash = 'equipo/new') },
        can('sanctions.access') && { group: 'Acciones', label: 'Registrar sanción', icon: 'gavel', run: () => (location.hash = 'sanciones/new') },
        { group: 'Enlaces', label: 'Abrir la web pública', icon: 'ext', run: () => window.open('/', '_blank') },
        can('devzone.access') && { group: 'Enlaces', label: 'Ir a Dev Zone', icon: 'code', run: () => (location.href = '/devzone.html') },
      ].filter(Boolean),
    });
  });
})();
