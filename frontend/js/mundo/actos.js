// Escenas de Bubu y Tofu para DXNutrias.escena(lienzo, acto). Cada una recibe la escena S y devuelve
// su mando (lo que la página puede pedirle: progreso, fiesta, paso…). `toca` es cuando las pulsan.
(function () {
  'use strict';
  if (!window.DXNutrias) return;
  const { actos: A, util: { entre, uno } } = DXNutrias;
  const PI = Math.PI;

  const CAJA = [[0, 0.21, 0, 0.46, 0.42, 0.42, 'carton'], [0, 0.422, 0, 0.10, 0.006, 0.424, 'cinta'], [0, 0.3, 0.2115, 0.10, 0.24, 0.004, 'cinta'], [0, 0.42, 0, 0.462, 0.008, 0.422, 'carton2']];
  const MARTILLO = [[0, 0.1, 0, 0.055, 0.62, 0.055, 'madera'], [0, 0.42, 0, 0.17, 0.17, 0.32, 'gris'], [0, 0.42, 0.17, 0.19, 0.19, 0.03, 'gris2'], [0, 0.42, -0.17, 0.19, 0.19, 0.03, 'gris2']];
  const CARPETA = [[0, 0, 0, 0.30, 0.38, 0.025, 'madera2'], [0, -0.01, 0.016, 0.25, 0.32, 0.008, 'papel'], [0, 0.17, 0.022, 0.11, 0.05, 0.02, 'gris'], [-0.02, 0.08, 0.022, 0.16, 0.018, 0.004, 'tinta'], [-0.02, 0.03, 0.022, 0.16, 0.018, 0.004, 'tinta'], [-0.04, -0.02, 0.022, 0.12, 0.018, 0.004, 'tinta'], [0.05, -0.1, 0.022, 0.08, 0.05, 0.004, 'verde']];
  const MICRO = [[0, 0, 0, 0.05, 0.24, 0.05, 'negro'], [0, 0.17, 0, 0.11, 0.12, 0.11, 'gris'], [0, 0.11, 0, 0.12, 0.025, 0.12, 'gris2']];
  const MONITOR = [[0, 0.03, 0, 0.36, 0.06, 0.2, 'gris2'], [0, 0.12, 0, 0.07, 0.16, 0.06, 'gris2'], [0, 0.42, 0, 0.74, 0.46, 0.07, 'negro'], [0, 0.42, 0.037, 0.66, 0.38, 0.006, 'verde2'], [-0.12, 0.44, 0.041, 0.3, 0.05, 0.004, 'verde'], [-0.12, 0.36, 0.041, 0.2, 0.04, 0.004, 'blanco2'], [0.2, 0.42, 0.041, 0.12, 0.18, 0.004, 'verde']];
  const DIG = { 4: ['1001', '1001', '1111', '0001', '0001'], 0: ['1111', '1001', '1001', '1001', '1111'], U: ['1001', '1001', '1001', '1001', '1111'], P: ['1111', '1001', '1111', '1000', '1000'], S: ['1111', '1000', '1111', '0001', '1111'] };
  const cifra = (c, col = 'verde', col2 = 'verde2') => DIG[c].flatMap((f, y) => [...f].flatMap((v, x) => (v === '1' ? [[(x - 1.5) * 0.27, (4 - y) * 0.27 + 0.135, 0, 0.27, 0.27, 0.27, col], [(x - 1.5) * 0.27, (4 - y) * 0.27 + 0.135, -0.14, 0.27, 0.27, 0.02, col2]] : [])));
  const PAPELES = ['verde', 'dorado', 'rojo', 'azul', 'blanco2', 'salmon3'];

  /** Confeti o salmones que caen por la escena. */
  function lluvia(S, n, hacer, ancho = 2.6) {
    if (S.calma) return;
    for (let i = 0; i < n; i++) {
      const o = hacer(i), x = entre(-ancho, ancho), z = entre(-0.8, 0.9), t = entre(0, 1.1), d = entre(0.9, 1.5);
      Object.assign(o.v, { x, z, y: 4, s: 0.001, sombra: 0.1 });
      o.m(t, 0.05, { s: o.talla || 1 }).m(t, d, { y: 0.06, rx: entre(-500, 500), rz: entre(-400, 400) }, 'lin').m(t + d, 0.35, { y: 0.12 }, 'o').m(t + d + 2.2, 0.4, { s: 0.001 }).luego(t + d + 2.8, () => S.quita(o));
    }
  }
  const confeti = (S, n = 60) => lluvia(S, n, (i) => S.objeto([[0, 0, 0, 0.09, 0.012, 0.09, PAPELES[i % PAPELES.length]]]));
  const salmones = (S, n = 7) => lluvia(S, n, () => S.objeto({ item: 'salmon', tam: 0.62 }), 2);
  function chispas(S, x, y, z, n = 10) {
    if (S.calma) return;
    for (let i = 0; i < n; i++) { const o = S.objeto([[0, 0, 0, 0.045, 0.045, 0.045, uno(['chispa', 'dorado', 'blanco2'])]], { x, y, z, sombra: 0 }), a = entre(0, 2 * PI), r = entre(0.2, 0.7); o.m(0, 0.35, { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r * 0.6 }, 'o').m(0, 0.14, { y: y + entre(0.1, 0.5) }, 'o').m(0.14, 0.24, { y: 0.02 }, 'i').m(0.34, 0.1, { s: 0.001 }).luego(0.5, () => S.quita(o)); }
  }
  const coge = (S, n, que, hueso, v) => { const o = S.objeto(que, { sombra: 0, ...v }); o.sigue = [n, hueso]; n.mano = o; return o; };
  const EN_MANO = { x: -0.02, y: -0.52, z: 0.02, rx: 78 };
  // golpe de martillo con el brazo derecho; llama a fn en el impacto
  const golpe = (n, fn) => { n.m(0, 0.28, { dp: 205, tp: -14, tr: -6, hp: -6, sq: 1.05 }, 'o').m(0.3, 0.1, { dp: 52, tp: 26, sq: 0.9, boca: 0.5 }, 'i').m(0.44, 0.35, { dp: 70, tp: 8, sq: 1, boca: 0 }, 'elas'); n.luego(0.39, fn); };

  // ------------------------------------------------ 404: Tofu ha roto la página
  A.romper = (S) => {
    const letras = S.opciones.letras || '404', L = [...letras].map((c, i) => { const o = S.objeto(cifra(c), { x: (i - (letras.length - 1) / 2) * 1.42 - 0.3, z: -0.35, sombra: 0.45 }); o.radio = 2; return o; });
    const mala = L[L.length - 1], X = mala.v.x, b = S.nutria('bubu', -2.75, 0.25, 28), f = S.nutria('tofu', X + 1.2, 0.05, -90);
    coge(S, f, MARTILLO, 'bD', EN_MANO); f.m(0, 0.01, { dp: 70 });
    Object.assign(S.cam.v, { y: 0.85, d: 9.8, i: 9, x: 0.24 });
    let golpes = 0, rota = false;
    const sacude = (k) => mala.m(0, 0.05, { rz: 0 }).m(0, 0.06, { ry: k }, 'o').m(0.06, 0.5, { ry: 0 }, 'elas');
    function pega() {
      golpe(f, () => { golpes++; chispas(S, X + 0.55, 0.95, 0, 8); if (golpes % 3) { sacude(7 * golpes); b.susto(); } else cae(); });
      f.luego(golpes % 3 === 2 ? 9.2 : entre(1.1, 1.7), pega);
    }
    function cae() {
      rota = true; mala.m(0, 0.55, { ry: 78, x: X + 0.62, y: 0.5, z: 0.1 }, 'bot'); f.m(0, 0.25, { x: X + 2.05 }, 'o'); S.cam.m(0.18, 0.05, { y: 0.78 }).m(0.23, 0.5, { y: 0.85 }, 'elas'); f.suelta(0.3, 0.2).m(0.3, 0.2, { dp: 8 });
      f.m(0.8, 0.25, { giro: 0 }); f.m(1.1, 0.12, { ojo: 1.3, cej: 0.045, hr: 8 }); f.luego(1.2, () => S.voz.di('tofu', '¡Yo no he sido!', 1.9));
      b.luego(1.7, () => { b.enfada(2.2); S.voz.di('bubu', '¡TOFU!', 1.5, 'grito'); });
      f.luego(3.3, () => { f.suelta(0, 0.2).m(0, 0.2, { dp: 70, giro: -90 }); }); f.luego(4.0, () => { golpe(f, () => {}); }); // de un martillazo la vuelve a poner, del revés
      mala.luego(4.4, () => { rota = false; mala.m(0, 0.5, { y: 1.9, x: X, z: -0.35 }, 'o').m(0.1, 0.7, { ry: 180 }).m(0.5, 0.45, { y: 1.35 }, 'bot'); chispas(S, X + 0.5, 0.4, 0, 6); });
      f.luego(5.6, () => { f.m(0, 0.25, { giro: 0, dp: 20 }); S.voz.di('tofu', '¡Arreglado!', 1.7); f.rie(1.5); }); b.luego(6.2, () => { b.m(0, 0.35, { dp: 142, dr: -34, hp: 18, ojo: 0.05 }).suelta(1.9); });
      mala.luego(8.3, () => mala.m(0, 0.4, { ry: 0, y: 0 }, 'bot')); f.m(8.6, 0.3, { giro: -90, dp: 70, x: X + 1.2 });
    }
    f.luego(1.2, pega);
    return { toca(n) { if (n === b) { b.enfada(1.2); S.voz.di('bubu', uno(['¡Yo solo miro!', '¡Díselo al del casco!', 'Estoy en ello']), 1.4); } else if (!rota) { f.m(0, 0.5, { casz: 0.4 }, 'o').m(0.5, 0.25, { casz: 0 }, 'i'); S.voz.di('tofu', '¡Ya casi está!', 1.2); } } };
  };

  // ------------------------------------------------ sin conexión: Tofu muerde el cable
  A.cable = (S) => {
    const f = S.nutria('tofu', 0.45, 0, -18), b = S.nutria('bubu', -1.35, -0.15, 26);
    const tramos = [[1.15, 0.03, 0.1, 0.7, 0.05, 0.05], [1.9, 0.03, 0.1, 0.9, 0.05, 0.05], [2.35, 0.2, 0.1, 0.05, 0.36, 0.05]].map((c) => [...c, 'cable']);
    S.objeto([...tramos, [2.35, 0.46, 0.02, 0.34, 0.34, 0.06, 'blanco2'], [2.35, 0.46, 0.07, 0.16, 0.16, 0.06, 'gris2']], { sombra: 0 });
    const punta = S.objeto([[0, 0, 0, 0.62, 0.05, 0.05, 'cable'], [-0.33, 0, 0, 0.05, 0.03, 0.03, 'cobre']], { sombra: 0, x: 0.03, y: -0.06, z: 0.36, rz: 0 }); punta.sigue = [f, 'cab']; punta.v.y = 0.0;
    f.sienta(0.01); f.m(0, 0.01, { dp: 78, ip: 78, dr: -12, ir: 12, hp: 8 }); Object.assign(S.cam.v, { y: 0.66, d: 6.3, i: 8, x: 0.42 });
    let bien = false;
    const muerde = () => { if (bien) return; for (let i = 0; i < 6; i++) f.m(i * 0.2, 0.1, { boca: i % 2 ? 0.05 : 0.42, hp: i % 2 ? 12 : 6 }); f.luego(entre(1.4, 2.2), Math.random() < 0.55 ? calambre : muerde); };
    function calambre() {
      if (bien) return; S.voz.di('tofu', '¡Bzzzt!', 1, 'grito'); chispas(S, 0.35, 0.8, 0.45, 14);
      for (let i = 0; i < 9; i++) f.luego(i * 0.09, () => { f.flash = i % 2 ? 0 : 0.75; f.m(0, 0.05, { roll: i % 2 ? 6 : -6, ojo: 1.35, casz: 0.12, dr: 30, ir: -30 }, 'lin'); });
      f.luego(0.9, () => { f.flash = 0; f.m(0, 0.2, { roll: 0, casz: 0, ojo: 0.55, dr: -12, ir: 12 }); chispas(S, 0.35, 1.4, 0.1, 4); }); f.m(1.9, 0.2, { ojo: 1 });
      b.luego(0.5, () => { b.susto(); }); b.luego(1.7, () => { b.enfada(1.8); S.voz.di('bubu', uno(['¡Suelta el cable!', 'Por eso no hay internet', '¡Eso no se come!']), 1.8); }); f.luego(4, muerde);
    }
    f.luego(1, calambre);
    return {
      toca(n) { if (n === f) { if (!bien) calambre(); } else { b.saluda(); } },
      arreglado() { if (bien) return; bien = true; f.para(); f.flash = 0; S.quita(punta); f.m(0, 0.2, { y: 0 }).suelta(0.05, 0.25); f.luego(0.3, () => { f.salta(0.6); S.voz.di('tofu', '¡Hay internet!', 1.8); }); b.luego(0.4, () => b.salta(0.5)); confeti(S, 40); },
    };
  };

  // ------------------------------------------------ inscripción: Bubu lleva el papeleo
  A.tramite = (S) => {
    const b = S.nutria('bubu', -0.7, 0, 14), f = S.nutria('tofu', 1.0, -0.1, -20); let hecho = false;
    coge(S, b, CARPETA, 'bI', { x: 0.02, y: -0.5, z: 0.12, rx: 62, ry: 0, rz: -12 }); b.m(0, 0.01, { ip: 62, ir: 14, hp: 10 }); Object.assign(S.cam.v, { y: 0.98, d: 5.7, i: 7, x: 0.1 });
    const lee = () => { if (hecho) return; b.m(0, 0.3, { hp: 20, hy: 14, dp: 62, dr: -26 }); for (let i = 0; i < 6; i++) b.m(0.35 + i * 0.13, 0.13, { dy: i % 2 ? 9 : -9 }); b.m(1.3, 0.35, { hp: 2, hy: 0, dp: 0, dr: 0, dy: 0 }).luego(entre(3, 5), lee); };
    const enreda = () => { if (hecho) return; const r = Math.random(); if (r < 0.4) { f.m(0, 0.3, { hy: 32, tp: 18, tr: 6 }).m(1.4, 0.3, { hy: 0, tp: 0, tr: 0 }); } else if (r < 0.7) f.salta(0.35); else { f.m(0, 0.4, { casz: 0.35, dp: 160 }, 'o').m(0.7, 0.25, { casz: 0, dp: 0 }, 'i'); } f.luego(entre(2.4, 4), enreda); };
    b.luego(0.8, lee); f.luego(1.6, enreda);
    const DICHO = { 1: ['¡Hola! ¿Te apuntas?'], 2: ['Falta el Discord'], 3: ['Nombre y país, por favor'], 4: ['Todo en orden'] };
    return {
      paso(n) { if (DICHO[n]) S.voz.di('bubu', uno(DICHO[n]), 3); b.m(0, 0.15, { cej: 0.03 }).m(0.8, 0.2, { cej: 0 }); if (n === 1) f.luego(0.4, () => f.saluda()); },
      error() { S.voz.di('bubu', 'Mmm, revisa eso', 2); b.m(0, 0.15, { hy: -16, cejr: 12 }).m(0.18, 0.15, { hy: 16 }).m(0.36, 0.15, { hy: -16 }).m(0.54, 0.2, { hy: 0 }).m(1.6, 0.2, { cejr: 0 }); f.susto(); },
      fiesta() {
        if (hecho) return; hecho = true; b.para(); f.para(); S.quita(b.mano); b.mano = null; b.suelta(0, 0.15); f.suelta(0, 0.15); S.voz.di('bubu', '¡Dentro!', 2.4); S.voz.di('tofu', '¡SALMÓN!', 2.4, 'grito'); confeti(S, 80); salmones(S, 8);
        for (const [n, d] of [[b, 0], [f, 0.2]]) for (let i = 0; i < 4; i++) n.luego(0.2 + d + i * 0.95, () => { n.salta(entre(0.35, 0.65)); n.m(0.1, 0.25, { dp: 165, ip: 165, boca: 0.8 }, 'back').m(0.65, 0.2, { dp: 20, ip: 20, boca: 0.2 }); if (i === 2) n.m(0.1, 0.6, { giro: n.v.giro + 360 }); });
        f.luego(4.6, () => { const s = coge(S, f, { item: 'salmon', tam: 0.7 }, 'bD', { x: 0, y: -0.5, z: 0.12, rx: 70, ry: 40 }); s.v.sombra = 0; f.m(0, 0.3, { dp: 105, dy: 24 }); for (let i = 0; i < 8; i++) f.m(0.4 + i * 0.22, 0.11, { boca: i % 2 ? 0.05 : 0.6 }); f.m(2.4, 0.3, { dp: 40, boca: 0 }); }); b.luego(4.7, () => b.saluda());
      },
      toca(n) { if (n === b) { S.voz.di('bubu', uno(['Con letra clara', '¿Y la firma?', '¡Siguiente!']), 1.5); b.enfada(0.8); } else { f.rie(1); f.salta(0.4); } },
    };
  };

  // ------------------------------------------------ descarga: Tofu carga cajas según avanza la barra
  A.cajas = (S) => {
    const N = 6, f = S.nutria('tofu', -2.6, 0.15, 90), b = S.nutria('bubu', 3.05, -0.2, -30), puestas = []; let meta = 0, fin = false, lleva = null, vivo = true;
    Object.assign(S.cam.v, { y: 0.8, d: 8.4, i: 8, x: 0 }); coge(S, b, CARPETA, 'bD', { x: -0.02, y: -0.5, z: 0.12, rx: 62, rz: 12 }); b.m(0, 0.01, { dp: 62, dr: 14, hp: 10 });
    const hueco = (i) => { const c = [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]][i]; return { x: 1.05 + c[0] * 0.52, y: c[1] * 0.43, z: -0.15 }; };
    for (const [x, y, z] of [[-3.3, 0, -0.3], [-3.0, 0, 0.35], [-3.25, 0.43, -0.1]]) S.objeto(CAJA, { x, y, z, ry: entre(-14, 14), sombra: y ? 0 : 0.35 });
    const prisa = () => 1.5 + Math.min(2.6, Math.max(0, meta * N - puestas.length) * 0.8);
    function viaje() {
      if (!vivo || fin) return; if (puestas.length >= N || meta * N < puestas.length + 0.35) { f.luego(0.4, viaje); return; }
      f.ir(-2.5, 0.12, prisa(), () => {
        f.m(0, 0.18, { giro: -90, tp: 30, dp: 60, ip: 60 }); f.luego(0.25, () => { lleva = coge(S, f, CAJA, 'pecho', { x: 0, y: -0.12, z: 0.46 }); f.m(0, 0.2, { dp: 78, ip: 78, dr: -8, ir: 8, tp: -8, giro: 90 }, 'back'); });
        f.luego(0.5, () => { const h = hueco(puestas.length); f.ir(h.x - 0.62, 0.12, prisa(), () => {
          f.m(0, 0.16, { giro: 90, tp: 16, dp: 100, ip: 100 }); f.luego(0.16, () => { S.quita(lleva); f.mano = null; const o = S.objeto(CAJA, { ...h, y: h.y + 0.28, ry: entre(-9, 9), sombra: h.y ? 0 : 0.35 }); o.m(0, 0.3, { y: h.y }, 'bot'); puestas.push(o); lleva = null; f.suelta(0.1, 0.2); f.luego(0.35, viaje); if (Math.random() < 0.3) b.m(0, 0.2, { hp: -8, cej: 0.03 }).m(0.7, 0.2, { hp: 10, cej: 0 }); });
        }); });
      });
    }
    viaje();
    return {
      progreso(p) { meta = Math.max(0, Math.min(1, p)); },
      fin() { if (fin) return; fin = true; f.para().destino = null; if (lleva) { S.quita(lleva); f.mano = null; } f.suelta(0, 0.2); S.voz.di('tofu', '¡Hecho!', 1.8); confeti(S, 40); f.m(0, 0.2, { giro: 0 }); f.luego(0.2, () => { f.salta(0.6); f.saluda(); }); b.luego(0.3, () => b.salta(0.45)); },
      reinicia() { fin = false; meta = 0; puestas.splice(0).forEach((o) => S.quita(o)); f.para().destino = null; f.suelta(0, 0.1); if (lleva) { S.quita(lleva); lleva = null; f.mano = null; } f.luego(0.3, viaje); },
      error() { S.voz.di('tofu', '¡Uy!', 1.6, 'grito'); f.susto(); puestas.forEach((o) => o.m(entre(0, 0.2), 0.6, { x: o.v.x + entre(-0.5, 0.5), y: 0, z: entre(-0.2, 0.6), ry: entre(-180, 180) }, 'bot')); },
      toca(n) { if (n === f && !lleva) f.rie(1); else if (n === b) S.voz.di('bubu', uno(['¡Con cuidado!', 'Pone «frágil»', '¡Más ritmo!']), 1.4); },
    };
  };

  // ------------------------------------------------ nada que enseñar: Tofu se ha dormido esperando
  A.vacio = (S) => {
    const f = S.nutria('tofu', 0.45, 0, -14); S.objeto(CAJA, { x: -0.75, z: 0.05, ry: 16 }); let duerme = true; Object.assign(S.cam.v, { y: 0.58, d: 3.9, i: 9 });
    const acuesta = () => { duerme = true; f.sienta(0.5); f.m(0.5, 0.9, { ojo: 0, hp: 26, hr: 9, dp: 10, ip: 10 }); f.luego(1.4, ronca); };
    const ronca = () => { if (!duerme) return; S.voz.di('tofu', uno(['z', 'zZ', 'Zzz']), 1.5, 'zeta'); f.luego(2, ronca); };
    acuesta();
    return { toca() { if (!duerme) return; duerme = false; f.para(); f.suelta(0, 0.12).m(0, 0.12, { y: 0 }); f.luego(0.13, () => { f.susto(); S.voz.di('tofu', '¿Ya hay algo?', 1.6); }); f.luego(2.6, acuesta); } };
  };

  // ------------------------------------------------ primera vez en el launcher: Bubu explica, Tofu la lía
  A.guia = (S) => {
    const b = S.nutria('bubu', -0.75, 0.1, 16), f = S.nutria('tofu', 1.05, -0.35, -18); let cosas = []; Object.assign(S.cam.v, { y: 0.95, d: 5.6, i: 6, x: 0.12 });
    const limpia = () => { cosas.forEach((o) => S.quita(o)); cosas = []; for (const n of [b, f]) { n.para().destino = null; n.mano = null; n.suelta(0, 0.18); n.v.y = 0; } f.m(0, 0.2, { giro: -18 }); };
    const explica = (d) => { b.m(0, 0.2, { habla: 0.8 }).m(d, 0.2, { habla: 0 }); for (let i = 0; i < d / 0.7; i++) b.m(i * 0.7, 0.35, i % 2 ? { dp: 48, dr: 18, hy: -8 } : { dp: 78, dr: 4, hy: 10 }); b.m(d, 0.3, { dp: 0, dr: 0, hy: 0 }); };
    const G = {
      hola() { b.saluda(); b.luego(1.6, () => explica(2)); f.luego(0.7, () => { f.salta(0.5); f.luego(0.6, () => f.saluda()); }); },
      cuenta() { cosas.push(coge(S, b, CARPETA, 'bI', { x: 0.02, y: -0.5, z: 0.12, rx: 62, rz: -12 })); b.m(0, 0.2, { ip: 62, ir: 14 }); explica(2.4); f.luego(0.8, () => { f.m(0, 0.3, { tp: 20, tr: 8, hy: -26 }); S.voz.di('tofu', '¡Yo soy Tofu!', 1.6); f.suelta(1.6); }); },
      pc() { const m = S.objeto(MONITOR, { x: 1.0, y: 0, z: 0.28, ry: -14 }); cosas.push(m); f.v.z = -0.45; explica(2.6); const bucle = () => { f.m(0, 0.25, { dp: 150, tp: -8 }, 'o').m(0.27, 0.1, { dp: 60, tp: 20 }, 'i').suelta(0.5); f.luego(0.36, () => { m.m(0, 0.05, { rz: 6 }).m(0.05, 0.5, { rz: 0 }, 'elas'); chispas(S, 1, 0.75, 0.35, 7); S.voz.di('tofu', uno(['¡Más rápido!', '¡Clonc!', '¡A tope!']), 1.1); }); f.luego(entre(3, 4.5), bucle); }; f.luego(1.2, bucle); },
      micro() { cosas.push(coge(S, f, MICRO, 'bD', { x: 0, y: -0.5, z: 0.1, rx: 40 })); f.m(0, 0.25, { dp: 112, dy: 26 }); explica(1.8); const grita = () => { f.m(0, 0.2, { tp: -16, boca: 0.3 }).m(0.25, 0.1, { tp: 14, boca: 1, bocaw: 1.3, ojo: 0.2 }, 'o').m(1.1, 0.25, { tp: 0, boca: 0, bocaw: 1, ojo: 1 }); f.luego(0.3, () => S.voz.di('tofu', '¡¡HOLAAA!!', 1.1, 'grito')); b.m(0.35, 0.1, { roll: 14, dp: 150, ip: 150, dr: -30, ir: 30, ojo: 0.05 }, 'o').suelta(1.4).m(1.4, 0.2, { roll: 0 }); f.luego(entre(4.5, 6), grita); }; f.luego(2, grita); },
      listo() { confeti(S, 70); S.voz.di('bubu', '¡A jugar!', 2); for (const [n, d] of [[b, 0], [f, 0.25]]) for (let i = 0; i < 3; i++) n.luego(d + i * 0.95, () => { n.salta(0.5); n.m(0.1, 0.25, { dp: 165, ip: 165, boca: 0.8 }, 'back').m(0.65, 0.2, { dp: 10, ip: 10, boca: 0.1 }); }); },
    };
    return { gesto(g) { limpia(); if (G[g]) G[g](); }, toca(n) { if (n === f) { f.rie(1); } else { b.enfada(0.9); S.voz.di('bubu', '¡Concéntrate!', 1.2); } } };
  };
})();
