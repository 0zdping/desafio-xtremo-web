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

  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || href.indexOf('mailto:') === 0 || href.indexOf('tel:') === 0) return;
    var label;
    try {
      var u = new URL(href, location.href);
      label = u.hostname === location.hostname ? u.pathname : u.hostname;
    } catch (err) {
      label = href.slice(0, 100);
    }
    push({ type: 'click', path: location.pathname, target: label });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) flush(true);
  });
  window.addEventListener('pagehide', function () {
    flush(true);
  });
})();
