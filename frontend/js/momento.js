/* Mundo vivo: la web cambia con el sol real de Madrid. Se carga en el <head> (pequeño y sin
   esperar a nada) para que la página pinte ya con los colores de la hora: noche, alba, día u
   ocaso. También lo usa la escena 3D y el reloj del lobby. */
(function () {
  'use strict';
  var rad = Math.PI / 180, LAT = 40.4168, LON = -3.7038;
  function sol(fecha) {
    var dias = fecha.getTime() / 86400000 - 10957.5;
    var g = (357.529 + 0.98560028 * dias) * rad;
    var q = 280.459 + 0.98564736 * dias;
    var L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    var e = (23.439 - 0.00000036 * dias) * rad;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    var dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * dias) % 24;
    var H = (gmst * 15 + LON) * rad - ra;
    var lat = LAT * rad;
    var alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    return { alt: alt, az: az };
  }
  function momento(fecha) {
    var s = sol(fecha), g = s.alt / rad;
    var tarde = Math.sin(s.az) < 0; // el sol está al oeste: va cayendo
    if (g < -6) return 'noche';
    if (g < 8) return tarde ? 'ocaso' : 'alba';
    return 'dia';
  }
  function aplicar() {
    var ahora = new Date();
    var m = momento(ahora);
    var html = document.documentElement;
    if (html.getAttribute('data-momento') !== m) html.setAttribute('data-momento', m);
  }
  aplicar();
  setInterval(aplicar, 60000);
  // La portada sabe desde el principio si va a haber mundo 3D (mismas condiciones que home.js),
  // para no enseñar primero la portada vieja y saltar después a la nueva.
  var ahorro = navigator.connection && navigator.connection.saveData;
  if (!ahorro && typeof WebGL2RenderingContext !== 'undefined') document.documentElement.classList.add('mundo-previsto');
  window.DXCielo = { sol: sol, momento: momento };
})();
