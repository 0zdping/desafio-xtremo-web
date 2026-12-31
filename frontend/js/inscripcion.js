/* ==========================================================================
   inscripcion.js · /inscripcion: inscripción para la apertura (una por cuenta
   de Discord), comprobación del Discord, enlace de invitación y papeletas.
   ========================================================================== */
(function () {
  const DX = window.DX;
  const esc = DX.escapeHtml;
  const root = document.getElementById('ins-root');
  if (!root) return;

  const ICO = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6L9 17l-5-5"/></svg>',
    mal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/></svg>',
    discord: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.8 19.8 0 0015.6 3l-.3.6a14 14 0 014.1 1.6 17 17 0 00-14.8 0A14 14 0 018.7 3.6L8.4 3a19.7 19.7 0 00-4.7 1.4C1 9 .3 13.5.6 18a20 20 0 006 3l1-1.4a12.8 12.8 0 01-1.9-.9l.5-.4a14.3 14.3 0 0011.6 0l.5.4c-.6.4-1.2.6-1.9.9l1 1.4a20 20 0 006-3c.4-5.2-.9-9.7-3.1-13.6zM8.5 15c-1 0-1.8-1-1.8-2s.8-2 1.8-2 1.9 1 1.8 2c0 1-.8 2-1.8 2zm7 0c-1 0-1.8-1-1.8-2s.8-2 1.8-2 1.9 1 1.8 2c0 1-.8 2-1.8 2z"/></svg>',
  };

  // Mismos códigos que backend/lib/promo.js (PAISES). Primero los de habla hispana.
  const PRIMERO = ['ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'UY', 'PY', 'BO', 'CR', 'PA', 'DO', 'GT', 'HN', 'SV', 'NI', 'PR', 'CU', 'US', 'GQ'];
  const TODOS = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
    'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
    'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO ' +
    'JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR ' +
    'MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
    'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV ' +
    'TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
  let nombrePais = (c) => c;
  try {
    const dn = new Intl.DisplayNames(['es'], { type: 'region' });
    nombrePais = (c) => dn.of(c) || c;
  } catch (e) {}
  const bandera = (c) => String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt(0)));
  function opcionesPais(elegido) {
    const resto = TODOS.filter((c) => !PRIMERO.includes(c)).sort((a, b) => nombrePais(a).localeCompare(nombrePais(b), 'es'));
    const op = (c) => `<option value="${c}"${c === elegido ? ' selected' : ''}>${bandera(c)} ${esc(nombrePais(c))}</option>`;
    return `<option value="">Elige tu país…</option><optgroup label="Más habituales">${PRIMERO.map(op).join('')}</optgroup><optgroup label="Todos">${resto.map(op).join('')}</optgroup>`;
  }
  function paisDelNavegador() {
    const m = String(navigator.language || '').match(/-([A-Z]{2})$/i);
    return m && TODOS.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : '';
  }

  let csrf = '';
  let datos = null;
  let editando = false;
  let paraCuenta = () => {};
  /** Bubu y Tofu siguen el trámite (js/nutrias-web.js). Sin WebGL2 no hay a quién avisar. */
  const nutrias = (fn) => { if (window.DXNutriasWeb) DXNutriasWeb.acto('tramite').then((m) => m && fn(m)); };

  async function cargar() {
    const [me, r] = await Promise.all([DX.me, fetch('/api/inscripcion', { credentials: 'include' }).then((x) => x.json()).catch(() => null)]);
    csrf = (me && me.csrfToken) || '';
    datos = r;
    pintar();
    if (window.DXRacha && !cargar.racha) {
      cargar.racha = true;
      DX.promo.then((p) => {
        if (!p || !p.publica) return;
        DXRacha.montar(document.getElementById('racha-root'));
        if (location.hash === '#racha') document.getElementById('racha').scrollIntoView({ block: 'start' });
      });
    }
  }

  function cabecera(p) {
    const pct = Math.min(100, Math.round(((p.inscritos || 0) / (p.meta || 1)) * 100));
    // El contador solo llega cuando hay bastante gente (backend/lib/promo.js, inscritosPublicos).
    if (p.inscritos == null) {
      return `
      <div class="pg-card destacada" style="margin-bottom:22px">
        <span class="pg-kicker">Abrimos en</span>
        <div id="ins-cuenta"></div>
        <p class="pg-nota">${esc(DX.fechaLocal(p.apertura))}</p>
      </div>`;
    }
    return `
      <div class="pg-wrap" style="margin-bottom:22px">
        <div class="pg-card destacada">
          <span class="pg-kicker">Abrimos en</span>
          <div id="ins-cuenta"></div>
          <p class="pg-nota">${esc(DX.fechaLocal(p.apertura))}</p>
        </div>
        <div class="pg-card">
          <span class="pg-kicker">Inscritos</span>
          <div class="meta">
            <div class="meta-cifras"><b>${(p.inscritos || 0).toLocaleString('es-ES')}</b><span>de ${(p.meta || 0).toLocaleString('es-ES')}</span></div>
            <div class="meta-barra"><i style="--p:${pct}%"></i></div>
          </div>
          <p class="pg-nota">Cuando lleguemos a ${(p.meta || 0).toLocaleString('es-ES')} se hace el <a href="#sorteo" style="color:var(--accent)">sorteo</a>.</p>
        </div>
      </div>`;
  }

  function estadoDiscord(d) {
    const volver = esc(DX.loginUrl());
    if (d.en_discord === true) {
      return `<div class="pg-estado ok"><span class="pg-estado-ico">${ICO.ok}</span><div><b>Estás en el Discord del Desafío</b><p>Cumples el requisito del sorteo.</p></div></div>`;
    }
    const titulo = d.en_discord === false ? 'Todavía no estás en el Discord del Desafío' : 'No hemos podido comprobar si estás en el Discord';
    const texto = d.en_discord === false
      ? 'Para tener papeletas tienes que estar en el servidor de Discord. Únete y luego pulsa «Ya me he unido».'
      : 'Vuelve a iniciar sesión con Discord y acepta el permiso para comprobarlo.';
    return `<div class="pg-estado mal"><span class="pg-estado-ico">${ICO.mal}</span><div><b>${titulo}</b><p>${texto}</p>
      <div class="pg-acc">${d.en_discord === false ? `<a class="btn btn-discord btn-sm" href="/invite" target="_blank" rel="noopener">${ICO.discord}Unirme al Discord</a>` : ''}
      <a class="btn btn-ghost btn-sm" href="${volver}">${d.en_discord === false ? 'Ya me he unido, comprobar' : 'Comprobar'}</a></div></div></div>`;
  }

  function formulario(d) {
    const ins = d.inscripcion;
    const nick = ins ? ins.mc_nombre : d.vinculo ? d.vinculo.nombre : '';
    const premium = ins ? ins.premium : d.vinculo ? d.vinculo.premium : null;
    const pais = ins ? ins.pais : paisDelNavegador();
    const camp = (window.DXCampana && window.DXCampana()) || {};
    return `
      <form class="pg-card pg-form" id="ins-form" novalidate>
        <h2>${ins ? 'Cambiar mis datos' : 'Tus datos'}</h2>
        ${!ins && camp.ref ? '<p class="pg-nota">Vienes con un enlace de invitación: tu inscripción contará para quien te invitó.</p>' : ''}
        <div class="field">
          <label for="ins-nick">Nick de Minecraft</label>
          <input id="ins-nick" name="nick" type="text" maxlength="16" autocomplete="off" spellcheck="false" required value="${esc(nick)}" placeholder="Tu nombre en el juego">
          <small class="hint">El nombre con el que vas a jugar: 3 a 16 letras, números o guion bajo.</small>
        </div>
        <fieldset>
          <legend>¿Tu cuenta de Minecraft es original (premium)?</legend>
          <div class="pg-opciones">
            <label class="pg-opcion"><input type="radio" name="premium" value="si"${premium === true ? ' checked' : ''} required><b>Sí, es premium</b><span>Compraste Minecraft: Java Edition.</span></label>
            <label class="pg-opcion"><input type="radio" name="premium" value="no"${premium === false ? ' checked' : ''}><b>No</b><span>También puedes jugar.</span></label>
          </div>
        </fieldset>
        <div class="field">
          <label for="ins-pais">País</label>
          <select id="ins-pais" name="pais" required>${opcionesPais(pais)}</select>
        </div>
        <div class="pg-privacidad">
          <b>Qué guardamos:</b> tu cuenta de Discord (ID y nombre), si estás en el Discord del Desafío, tu nick, si es premium, tu país y quién te invitó. Solo para organizar la apertura y el sorteo; no lo vendemos ni lo compartimos.
          <ul><li>Puedes borrar tu inscripción cuando quieras desde esta misma página.</li><li>Se borra todo como mucho 30 días después del sorteo.</li><li>Si tienes menos de 14 años, necesitas el permiso de tu madre, padre o tutor.</li></ul>
        </div>
        <label class="pg-check"><input type="checkbox" name="acepto"${ins ? ' checked' : ''} required><span>He leído el <a href="/privacidad" target="_blank" rel="noopener">aviso de privacidad</a> y, si soy menor de 14 años, tengo el permiso de mi madre, padre o tutor.</span></label>
        <p class="pg-error" id="ins-error" hidden></p>
        <div class="pg-acc">
          <button class="btn btn-primary" type="submit">${ins ? 'Guardar cambios' : 'Inscribirme'}</button>
          ${ins ? '<button class="btn btn-ghost" type="button" data-cancelar>Cancelar</button>' : ''}
        </div>
      </form>`;
  }

  function resumen(d) {
    const ins = d.inscripcion;
    const max = d.promo.maxReferidos;
    const enlace = `${location.origin}/?ref=${encodeURIComponent(ins.codigo)}`;
    const invitados = ins.invitados || [];
    return `
      <div class="pg-card destacada">
        <span class="pg-kicker">Inscripción</span>
        <h2>Estás dentro, ${esc(ins.mc_nombre)}</h2>
        ${ins.descalificada ? '<p class="pg-aviso"><b>Inscripción descalificada del sorteo.</b> Si crees que es un error, escríbenos por Discord.</p>' : ''}
        <div class="pg-nums">
          <div class="pg-num acento"><b>${ins.papeletas}</b><small>papeleta${ins.papeletas === 1 ? '' : 's'}</small></div>
          <div class="pg-num"><b>${Math.min(ins.invitados_validos, max)}/${max}</b><small>invitados válidos</small></div>
          <div class="pg-num"><b>${bandera(ins.pais)}</b><small>${esc(nombrePais(ins.pais))}${ins.premium ? ' · premium' : ''}</small></div>
        </div>
        ${!d.en_discord && !ins.descalificada ? '<p class="pg-nota">Sin estar en el Discord no tienes papeletas: mira el aviso de arriba.</p>' : ''}
        <div class="pg-acc"><a class="btn btn-ghost btn-sm" href="#sorteo">Ver el sorteo</a><button class="btn btn-ghost btn-sm" type="button" data-editar>Cambiar mis datos</button></div>
      </div>
      <div class="pg-card">
        <h3>Tu enlace para invitar</h3>
        <p>Cada amigo que se inscriba con él y esté en el Discord te da <b>una papeleta más</b>, hasta ${max}.</p>
        <div class="pg-enlace"><code id="ins-enlace">${esc(enlace)}</code><button class="btn btn-accent btn-sm" type="button" data-copiar>Copiar</button>${navigator.share ? '<button class="btn btn-ghost btn-sm" type="button" data-compartir>Compartir</button>' : ''}</div>
        ${invitados.length
          ? `<ul class="pg-lista">${invitados.map((x) => `<li class="${x.valido ? 'ok' : ''}"><b>${esc(x.nombre)}</b><span>${x.valido ? 'cuenta' : 'falta que entre al Discord'}</span></li>`).join('')}</ul>`
          : '<p class="pg-nota">Todavía no se ha inscrito nadie con tu enlace.</p>'}
      </div>
      <p class="pg-nota">¿Ya no quieres participar? <button type="button" class="btn-link" data-borrar style="background:none;border:0;padding:0;color:var(--danger);cursor:pointer;font:inherit;text-decoration:underline">Borrar mi inscripción</button> (se borran tus datos de la campaña).</p>`;
  }

  /* Pasos visibles de la página (1 Discord · 2 servidor de Discord · 3 datos):
     se marcan según lo que ya tiene hecho quien visita. */
  function pasos(d) {
    const el = document.getElementById('ins-pasos');
    if (!el) return;
    const hecho = [!!(d && d.sesion), !!(d && d.en_discord === true), !!(d && d.inscripcion)];
    const actual = hecho.indexOf(false);
    el.querySelectorAll('[data-paso]').forEach((li) => {
      const i = Number(li.dataset.paso);
      li.classList.toggle('hecho', hecho[i]);
      li.classList.toggle('actual', i === actual);
    });
    el.classList.toggle('completo', actual === -1);
    nutrias((m) => (actual === -1 ? m.paso(4) : m.paso(actual + 1)));
  }

  function pintar() {
    paraCuenta();
    const d = datos;
    pasos(d);
    if (!d || d.publica === false || !d.promo) {
      root.innerHTML = `<div class="pg-vacio"><h2>La inscripción todavía no está abierta</h2><p>Únete al Discord para enterarte antes que nadie de cuándo abrimos.</p><a class="btn btn-discord" href="/invite" target="_blank" rel="noopener">${ICO.discord}Unirme al Discord</a></div>`;
      return;
    }
    const p = d.promo;
    let html = cabecera(p);
    if (!d.sesion) {
      html += `<div class="pg-vacio"><h2>Inicia sesión con Discord para inscribirte</h2><p>Te inscribes con tu cuenta de Discord: así sabemos que eres tú y si estás en el servidor del Desafío.</p><a class="btn btn-discord" href="${esc(DX.loginUrl())}">${ICO.discord}Iniciar sesión con Discord</a></div>`;
    } else {
      const derecha = `<div class="pg-card">${estadoDiscord(d)}</div>`;
      const izquierda = d.inscripcion && !editando ? resumen(d) : formulario(d);
      html += `<div class="pg-wrap"><div class="pg-col">${izquierda}</div><div class="pg-col">${derecha}</div></div>`;
    }
    root.innerHTML = html;
    paraCuenta = DX.cuentaAtras(document.getElementById('ins-cuenta'), p.apertura);
    if (p.vistaPrevia && !document.querySelector('.preview-ribbon')) {
      document.body.insertAdjacentHTML('beforeend', '<div class="preview-ribbon">Vista previa privada: la campaña todavía no es pública</div>');
    }
    enlazar();
  }

  function enlazar() {
    const form = document.getElementById('ins-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = document.getElementById('ins-error');
        const mostrar = (m) => { err.textContent = m; err.hidden = !m; if (m) nutrias((n) => n.error()); };
        const nick = form.nick.value.trim();
        const prem = form.querySelector('input[name="premium"]:checked');
        if (!/^[A-Za-z0-9_]{3,16}$/.test(nick)) return mostrar('El nick tiene que tener entre 3 y 16 letras, números o guiones bajos.');
        if (!prem) return mostrar('Dinos si tu cuenta es premium.');
        if (!form.pais.value) return mostrar('Elige tu país.');
        if (!form.acepto.checked) return mostrar('Tienes que aceptar el aviso de privacidad.');
        mostrar('');
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        const camp = (window.DXCampana && window.DXCampana()) || {};
        try {
          const r = await fetch('/api/inscripcion', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
            body: JSON.stringify({ mc_nombre: nick, premium: prem.value === 'si', pais: form.pais.value, acepto: true, ref: camp.ref, origen: camp.origen }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'No se pudo guardar.');
          const nueva = !datos.inscripcion;
          datos.inscripcion = j.inscripcion;
          if (nueva && datos.promo.inscritos != null) datos.promo.inscritos += 1;
          editando = false;
          try { sessionStorage.removeItem('dx-promo'); } catch (e2) {}
          DX.toast(nueva ? '¡Inscrito! Ya tienes tu enlace para invitar.' : 'Datos guardados.', 'ok');
          pintar();
          if (nueva) {
            document.getElementById('ins-nutrias').scrollIntoView({ behavior: 'smooth', block: 'center' });
            nutrias((n) => n.fiesta());
          } else root.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e2) {
          mostrar(e2.message);
          btn.disabled = false;
        }
      });
      const cancelar = form.querySelector('[data-cancelar]');
      if (cancelar) cancelar.addEventListener('click', () => { editando = false; pintar(); });
    }
    root.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => { editando = true; pintar(); }));
    const copiar = root.querySelector('[data-copiar]');
    if (copiar) {
      copiar.addEventListener('click', async () => {
        const t = document.getElementById('ins-enlace').textContent;
        try { await navigator.clipboard.writeText(t); DX.toast('Enlace copiado.', 'ok'); } catch (e) { DX.toast(t, 'info'); }
      });
    }
    const compartir = root.querySelector('[data-compartir]');
    if (compartir) {
      compartir.addEventListener('click', () => {
        const url = document.getElementById('ins-enlace').textContent;
        navigator.share({ title: 'Desafío Xtremo 2', text: 'Me he inscrito en la apertura de Desafío Xtremo 2. Inscríbete con mi enlace:', url }).catch(() => {});
      });
    }
    const borrar = root.querySelector('[data-borrar]');
    if (borrar) {
      borrar.addEventListener('click', async () => {
        const ok = await DX.confirm('Se borra tu inscripción, tu enlace y tus papeletas. Quien se inscribió con tu enlace seguirá inscrito.', { title: '¿Borrar tu inscripción?', okLabel: 'Borrar' });
        if (!ok) return;
        const r = await fetch('/api/inscripcion', { method: 'DELETE', credentials: 'include', headers: { 'X-CSRF-Token': csrf } });
        if (!r.ok) return DX.toast('No se pudo borrar. Vuelve a intentarlo.', 'error');
        datos.inscripcion = null;
        if (datos.promo.inscritos != null) datos.promo.inscritos = Math.max(0, datos.promo.inscritos - 1);
        try { sessionStorage.removeItem('dx-promo'); } catch (e) {}
        DX.toast('Inscripción borrada.', 'ok');
        pintar();
      });
    }
  }

  cargar();
})();
