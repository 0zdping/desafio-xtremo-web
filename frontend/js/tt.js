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
  // Panel y Dev Zone (solo staff): sus formularios usan nombres como name="title" o "body", que
  // DOMPurify quitaría por su protección contra el "clobbering" del DOM. Ahí el HTML lo genera
  // el propio panel y el contenido de usuarios ya llega escapado, así que se desactiva solo eso.
  if (document.documentElement.hasAttribute('data-panel')) CONF.SANITIZE_DOM = false;
  // DOMPurify analiza el HTML como si fuera el <body>: unas filas sueltas (<tr>, <td>...) o unas
  // piezas de SVG (<path>, <g>...) se perderían por el camino. Se envuelven en su contenedor
  // natural, se limpian y se devuelve solo lo de dentro.
  var ENVOLTURAS = [
    [/^<(tr)\b/i, '<table><tbody>', '</tbody></table>', 'tbody'],
    [/^<(td|th)\b/i, '<table><tbody><tr>', '</tr></tbody></table>', 'tr'],
    [/^<(thead|tbody|tfoot|caption|colgroup|col)\b/i, '<table>', '</table>', 'table'],
    [/^<(path|g|circle|rect|line|polyline|polygon|ellipse|text|tspan|defs|lineargradient|radialgradient|stop|use|clippath|mask)\b/i, '<svg xmlns="http://www.w3.org/2000/svg">', '</svg>', 'svg'],
  ];
  function limpiar(s) {
    s = String(s);
    var t = s.replace(/^\s+/, '');
    for (var i = 0; i < ENVOLTURAS.length; i++) {
      var e = ENVOLTURAS[i];
      if (!e[0].test(t)) continue;
      var conf = {};
      for (var k in CONF) conf[k] = CONF[k];
      conf.RETURN_DOM = true;
      var dom = DOMPurify.sanitize(e[1] + s + e[2], conf);
      var el = dom.querySelector(e[3]);
      return el ? el.innerHTML : '';
    }
    return DOMPurify.sanitize(s, CONF);
  }
  var SCRIPTS = ['https://player.twitch.tv/js/embed/v1.js'];
  try {
    trustedTypes.createPolicy('default', {
      createHTML: limpiar,
      createScriptURL: function (u) {
        var url = new URL(String(u), location.href);
        if (url.origin === location.origin && (url.pathname.indexOf('/js/') === 0 || url.pathname === '/sw.js')) return url.href;
        if (SCRIPTS.indexOf(url.href) !== -1) return url.href;
        throw new TypeError('Script no permitido: ' + url.href);
      },
      createScript: function () { throw new TypeError('No se permite código como texto.'); },
    });
  } catch (e) { /* ya existe (otra pestaña del mismo documento): no pasa nada */ }
})();
