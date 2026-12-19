/* ==========================================================================
   passkey.js · passkeys del staff (Seguridad 3.0). Requiere site.js (window.DX).

   DXPasskey.asegurar(info)   ventana que pide confirmar (o crear) la passkey. Devuelve una
                              promesa que se resuelve al conseguirlo y se rechaza si se cancela.
                              Varias peticiones a la vez comparten la misma ventana.
   DXPasskey.confirmar()      confirma con una passkey ya creada (sin ventana).
   DXPasskey.crear(nombre, codigo)  crea una passkey nueva.
   ========================================================================== */
(function () {
  const DX = window.DX;

  /* ---------- base64url <-> ArrayBuffer ---------- */
  const aBuf = (s) => {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer;
  };
  const aB64 = (buf) => {
    let s = '';
    for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  function opcionesCrear(o) {
    if (window.PublicKeyCredential && PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o);
    return { ...o, challenge: aBuf(o.challenge), user: { ...o.user, id: aBuf(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: aBuf(c.id) })) };
  }
  function opcionesUsar(o) {
    if (window.PublicKeyCredential && PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o);
    return { ...o, challenge: aBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: aBuf(c.id) })) };
  }
  function aJson(cred) {
    const r = cred.response;
    const out = { id: cred.id, rawId: aB64(cred.rawId), type: cred.type, response: { clientDataJSON: aB64(r.clientDataJSON) } };
    if (r.attestationObject) {
      out.response.attestationObject = aB64(r.attestationObject);
      if (r.getTransports) out.response.transports = r.getTransports();
    }
    if (r.authenticatorData) {
      out.response.authenticatorData = aB64(r.authenticatorData);
      out.response.signature = aB64(r.signature);
    }
    return out;
  }

  async function post(path, body) {
    const s = await DX.me;
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': (s && s.csrfToken) || '' },
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(data.error || `Error ${res.status}`);
      e.data = data;
      throw e;
    }
    return data;
  }

  function soportado() {
    return Boolean(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  }

  function errorNavegador(err) {
    if (err && err.name === 'NotAllowedError') return new Error('Cancelado o sin respuesta del dispositivo.');
    if (err && err.name === 'InvalidStateError') return new Error('Esa passkey ya está registrada en esta cuenta.');
    if (err && err.name === 'SecurityError') return new Error('Las passkeys solo funcionan en desafioxtremo.site.');
    return err instanceof Error ? err : new Error('No se pudo usar la passkey.');
  }

  async function confirmar() {
    if (!soportado()) throw new Error('Este navegador no admite passkeys.');
    const { publicKey } = await post('/api/auth/passkey/opciones', { tipo: 'entrar' });
    let cred;
    try {
      cred = await navigator.credentials.get({ publicKey: opcionesUsar(publicKey) });
    } catch (err) {
      throw errorNavegador(err);
    }
    return post('/api/auth/passkey/entrar', { respuesta: aJson(cred) });
  }

  async function crear(nombre, codigo) {
    if (!soportado()) throw new Error('Este navegador no admite passkeys.');
    const { publicKey } = await post('/api/auth/passkey/opciones', { tipo: 'alta', codigo: codigo || undefined });
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: opcionesCrear(publicKey) });
    } catch (err) {
      throw errorNavegador(err);
    }
    return post('/api/auth/passkey/alta', { respuesta: aJson(cred), nombre, codigo: codigo || undefined });
  }

  function nombrePorDefecto() {
    const ua = navigator.userAgent;
    if (/Windows/.test(ua)) return 'Windows Hello';
    if (/iPhone|iPad/.test(ua)) return 'iPhone';
    if (/Mac OS X/.test(ua)) return 'Mac';
    if (/Android/.test(ua)) return 'Android';
    return 'Mi passkey';
  }

  const ESCUDO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></svg>';

  /* ---------- ventana ---------- */
  let pendiente = null;
  function asegurar(info) {
    if (pendiente) return pendiente;
    info = info || {};
    pendiente = new Promise((resolve, reject) => {
      const alta = info.mfa === 'alta';
      const overlay = document.createElement('div');
      overlay.className = 'dialog-overlay pk-overlay';
      overlay.innerHTML = `
        <div class="dialog pk-dialog" role="dialog" aria-modal="true" aria-labelledby="pk-t">
          <div class="pk-ico">${ESCUDO}</div>
          <h2 id="pk-t">${alta ? 'Crea tu passkey' : 'Confirma que eres tú'}</h2>
          <p class="pk-txt"></p>
          ${alta ? `
            <label class="pk-campo">Nombre del dispositivo<input type="text" maxlength="40" data-k="nombre"></label>
            ${info.owner ? '' : '<label class="pk-campo">Código de alta (te lo da un owner)<input type="text" maxlength="14" autocomplete="one-time-code" spellcheck="false" placeholder="XXXX-XXXX-XXXX" data-k="codigo"></label>'}` : ''}
          <p class="pk-err" role="alert" hidden></p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-act="cancel">Ahora no</button>
            <button type="button" class="btn btn-accent btn-sm" data-act="ok">${alta ? 'Crear passkey' : 'Usar passkey'}</button>
          </div>
        </div>`;
      overlay.querySelector('.pk-txt').textContent = alta
        ? 'Para entrar al panel, el staff necesita una passkey además de Discord: tu huella, tu PIN o Windows Hello. Así nadie puede entrar aunque le roben la cuenta de Discord o la cookie.'
        : info.error || 'Usa tu passkey (huella, PIN o Windows Hello) para seguir. Vale 12 horas en este navegador.';
      const nombre = overlay.querySelector('[data-k="nombre"]');
      if (nombre) nombre.value = nombrePorDefecto();
      const codigo = overlay.querySelector('[data-k="codigo"]');
      if (codigo) codigo.addEventListener('input', () => {
        const v = codigo.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        codigo.value = v.replace(/(.{4})(?=.)/g, '$1-');
      });
      const err = overlay.querySelector('.pk-err');
      const ok = overlay.querySelector('[data-act="ok"]');
      const cerrar = () => {
        overlay.remove();
        pendiente = null;
      };
      overlay.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'cancel') {
          cerrar();
          reject(new Error('Hace falta confirmar la passkey.'));
          return;
        }
        ok.disabled = true;
        err.hidden = true;
        try {
          if (alta) await crear(nombre.value.trim(), codigo ? codigo.value.trim() : '');
          else await confirmar();
          cerrar();
          DX.toast(alta ? 'Passkey creada. Ya puedes usar el panel.' : 'Confirmado.');
          resolve(true);
        } catch (x) {
          err.textContent = x.message;
          err.hidden = false;
          ok.disabled = false;
        }
      });
      overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !ok.disabled) ok.click();
      });
      document.body.appendChild(overlay);
      (codigo || ok).focus();
    });
    return pendiente;
  }

  window.DXPasskey = { asegurar, confirmar, crear, soportado, nombrePorDefecto };
})();
