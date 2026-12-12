/* Cookieless page-view + link-click beacon for the public site. Never sets a
 * cookie; the only thing kept in localStorage is the invitation (?ref=/?origen=,
 * 30 days, see below), never anything that identifies the visitor. The server derives a daily-rotating,
 * non-reversible visitor hash from IP+UA (see backend/lib/analytics.js), so
 * this needs no consent banner. Events are queued and sent in one batched
 * request instead of one request per interaction, since every write against
 * D1 also costs a write against the site's shared KV quota bookkeeping. */
(function () {
  /* Campañas: ?origen=tiktok|youtube|instagram|creador... y ?ref=<código de invitación>.
   * Se guardan en este navegador (el ref 30 días) para que, si la persona se inscribe más tarde,
   * cuente para quien la invitó; y se quitan de la barra de direcciones para que, si comparte
   * el enlace, no reparta el código de otro. Esto no depende de Do Not Track: es la invitación. */
  var campana = {};
  try {
    var qs = new URLSearchParams(location.search);
    var origen = (qs.get('origen') || '').toLowerCase().slice(0, 20);
    var ref = (qs.get('ref') || '').toLowerCase().slice(0, 24);
    if (/^[a-z]{2,20}$/.test(origen)) {
      campana.origen = origen;
      try { localStorage.setItem('dx-origen', JSON.stringify({ v: origen, t: Date.now() })); } catch (e) {}
    }
    if (/^[a-z0-9-]{3,24}$/.test(ref)) {
      campana.ref = ref;
      try { localStorage.setItem('dx-ref', JSON.stringify({ v: ref, t: Date.now() })); } catch (e) {}
    }
    if (qs.has('origen') || qs.has('ref')) {
      qs.delete('origen');
      qs.delete('ref');
      var limpio = location.pathname + (qs.toString() ? '?' + qs.toString() : '') + location.hash;
      history.replaceState(history.state, '', limpio);
    }
  } catch (e) {}
  /** Lo que la página de inscripción manda con el formulario (si sigue vigente). */
  window.DXCampana = function () {
    var leer = function (k, dias) {
      try {
        var o = JSON.parse(localStorage.getItem(k) || 'null');
        return o && Date.now() - o.t < dias * 86400000 ? o.v : null;
      } catch (e) { return null; }
    };
    return { ref: leer('dx-ref', 30), origen: leer('dx-origen', 30) };
  };

  if (navigator.doNotTrack === '1' || navigator.doNotTrack === 'yes') return;

  var queue = [];
  var flushTimer = null;

  function push(evt) {
    queue.push(evt);
    if (!flushTimer) flushTimer = setTimeout(function () { flush(false); }, 2000);
  }

  function flush(useBeacon) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!queue.length) return;
    var payload = JSON.stringify({ events: queue, ref: document.referrer || '' });
    queue = [];
    try {
      if (useBeacon && navigator.sendBeacon) {
        navigator.sendBeacon('/api/track', new Blob([payload], { type: 'application/json' }));
      } else {
        fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(function () {});
      }
    } catch (err) {}
  }

  push({ type: 'pageview', path: location.pathname, origen: campana.origen, ref: campana.ref });
  // Tiempo de la página anterior de esta web: viaja con esta página vista, sin petición aparte.
  try {
    var previa = JSON.parse(sessionStorage.getItem('dx-leave') || 'null');
    sessionStorage.removeItem('dx-leave');
    if (previa && previa.path && Date.now() - previa.t < 60000) push({ type: 'leave', path: previa.path, dur: previa.dur, scroll: previa.scroll });
  } catch (e) {}

  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || href.indexOf('mailto:') === 0 || href.indexOf('tel:') === 0) return;
    var label;
    try {
      var u = new URL(href, location.href);
      label = u.hostname === location.hostname ? u.pathname : u.hostname;
      // a otra página de esta misma web, en esta pestaña: el tiempo se manda desde la siguiente
      if (u.hostname === location.hostname && u.pathname !== location.pathname && !a.target && !a.hasAttribute('download') && u.pathname.indexOf('/api/') !== 0) {
        navegaInterno = true;
        setTimeout(function () { navegaInterno = false; }, 3000); // abrió en otra pestaña o no navegó
      }
    } catch (err) {
      label = href.slice(0, 100);
    }
    push({ type: 'click', path: location.pathname, target: label });
  });

  /* Tiempo en página y profundidad: solo cuenta el tiempo con la pestaña visible. UNA vez por página
   * (la primera vez que se oculta o se sale), para no gastar escrituras ni peticiones de más: si se va a
   * otra página de esta web, el dato se guarda en sessionStorage y lo manda la siguiente junto con su
   * página vista; solo al salir de la web (o cambiar de pestaña) se envía aparte. */
  var visibleDesde = document.hidden ? 0 : Date.now();
  var acumulado = 0;
  var scrollMax = 0;
  var envios = 0;
  function medirScroll() {
    var doc = document.documentElement;
    var alto = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
    var vista = window.innerHeight || doc.clientHeight;
    var pct = alto <= vista ? 100 : Math.round(((window.scrollY || doc.scrollTop) + vista) / alto * 100);
    if (pct > scrollMax) scrollMax = Math.min(100, pct);
  }
  var scrollPendiente = false;
  window.addEventListener('scroll', function () {
    if (scrollPendiente) return;
    scrollPendiente = true;
    setTimeout(function () { scrollPendiente = false; medirScroll(); }, 250);
  }, { passive: true });
  window.addEventListener('load', medirScroll);
  var navegaInterno = false;
  function salir() {
    if (visibleDesde) {
      acumulado += Date.now() - visibleDesde;
      visibleDesde = 0;
    }
    var segundos = Math.round(acumulado / 1000);
    if (envios >= 1 || segundos < 2) return false;
    envios++;
    medirScroll();
    var dato = { path: location.pathname, dur: Math.min(3600, segundos), scroll: scrollMax };
    if (navegaInterno) {
      try {
        dato.t = Date.now();
        sessionStorage.setItem('dx-leave', JSON.stringify(dato));
        return false;
      } catch (e) {}
    }
    push({ type: 'leave', path: dato.path, dur: dato.dur, scroll: dato.scroll });
    return true;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      salir();
      flush(true);
    } else if (!visibleDesde) {
      visibleDesde = Date.now();
    }
  });
  window.addEventListener('pagehide', function () {
    if (!document.hidden) salir();
    flush(true);
  });
})();
