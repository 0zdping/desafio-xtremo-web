/* Trusted Types (Web 3.0): con la cabecera `require-trusted-types-for 'script'`, el navegador
   no deja meter HTML ni URLs de scripts como texto plano. Esta política por defecto pasa todo el
   HTML por DOMPurify (quita <script>, on*=, javascript:, etc.) antes de que llegue al DOM, así un
   fallo de escapado en cualquier plantilla ya no se convierte en una inyección de código.
   Los scripts solo pueden venir de este dominio (y el reproductor de Twitch en DX TV). */
(function () {
  'use strict';
  if (!window.trustedTypes || !trustedTypes.createPolicy || !window.DOMPurify) return;
  var CONF = {
    ADD_ATTR: ['target', 'fetchpriority', 'referrerpolicy', 'allow', 'allowfullscreen', 'frameborder'],
    ADD_TAGS: ['iframe'],
    RETURN_TRUSTED_TYPE: false,
  };
  var SCRIPTS = ['https://player.twitch.tv/js/embed/v1.js'];
  try {
    trustedTypes.createPolicy('default', {
      createHTML: function (s) { return DOMPurify.sanitize(String(s), CONF); },
      createScriptURL: function (u) {
        var url = new URL(String(u), location.href);
        if (url.origin === location.origin && url.pathname.indexOf('/js/') === 0) return url.href;
        if (SCRIPTS.indexOf(url.href) !== -1) return url.href;
        throw new TypeError('Script no permitido: ' + url.href);
      },
      createScript: function () { throw new TypeError('No se permite código como texto.'); },
    });
  } catch (e) { /* ya existe (otra pestaña del mismo documento): no pasa nada */ }
})();
