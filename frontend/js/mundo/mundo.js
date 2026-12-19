// Mundo vivo: el lobby real del servidor en 3D, con el cielo y el sol de Madrid en este momento.
// WebGL2 a mano, sin librerías. Si el navegador no puede (sin WebGL2, ahorro de datos), la página
// se queda con su imagen fija y no pasa nada.
(function () {
  'use strict';

  const MADRID = { lat: 40.4168, lon: -3.7038 };

  // Posición del sol (aproximación de la NOAA, de sobra para pintar un cielo).
  function sol(fecha) {
    const rad = Math.PI / 180;
    const dias = fecha.getTime() / 86400000 - 10957.5; // desde J2000
    const g = (357.529 + 0.98560028 * dias) * rad;
    const q = 280.459 + 0.98564736 * dias;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 0.00000036 * dias) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = (18.697374558 + 24.06570982441908 * dias) % 24;
    const lst = (gmst * 15 + MADRID.lon) * rad;
    const H = lst - ra;
    const lat = MADRID.lat * rad;
    const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    return { alt, az }; // radianes; az desde el norte, hacia el este
  }

  // Fase de la luna (0 nueva · 0.5 llena), para el dibujo de la luna en el cielo.
  function faseLuna(fecha) {
    const sinodico = 29.530588853;
    const ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
    return (((fecha.getTime() / 86400000 - ref) % sinodico) + sinodico) % sinodico / sinodico;
  }

  const VS = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aCol;
  uniform mat4 uVP; uniform vec3 uCentro; uniform float uT; uniform float uAtlas;
  out vec2 vUv; out vec3 vCol; flat out int vTipo; out float vAlto; out float vLuzB;
  void main(){
    vec3 p = aPos - uCentro;
    int a = int(aCol.a * 255.0 + 0.5); int tipo = a & 3; vLuzB = float(a >> 2) / 15.0;
    if (tipo == 1) { float w = sin(uT*1.6 + aPos.x*0.7 + aPos.z*0.5) * 0.035 * fract(aPos.y); p.x += w; p.z += w*0.6; }
    if (tipo == 2) { p.y += sin(uT*1.2 + aPos.x*0.9 + aPos.z*1.3) * 0.02 - 0.02; }
    vUv = aUv / uAtlas; vCol = aCol.rgb; vTipo = tipo; vAlto = aPos.y;
    gl_Position = uVP * vec4(p, 1.0);
  }`;

  const FS = `#version 300 es
  precision highp float;
  in vec2 vUv; in vec3 vCol; flat in int vTipo; in float vAlto; in float vLuzB;
  uniform sampler2D uTex; uniform vec3 uLuz; uniform float uT; uniform float uTrans;
  out vec4 o;
  void main(){
    vec4 t = texture(uTex, vUv);
    if (uTrans < 0.5 && t.a < 0.5) discard;
    // Luz del cielo o de los bloques, la que sea mayor (cálida, como la de las antorchas).
    vec3 bloque = vec3(1.0, 0.86, 0.62) * pow(vLuzB, 1.5) * 1.25;
    vec3 c = t.rgb * vCol * max(uLuz, bloque);
    float a = 1.0;
    if (vTipo == 2) { c *= 0.92 + 0.08*sin(uT*2.0 + vUv.x*400.0); a = 0.78; }
    else if (uTrans > 0.5) a = t.a;
    o = vec4(c, a);
  }`;

  // Cielo: degradado según la altura del sol, sol y luna cuadrados como en el juego, estrellas.
  const VS_CIELO = `#version 300 es
  out vec2 vP; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vP = p*2.0-1.0; gl_Position = vec4(vP,0.9999,1.0); }`;
  const FS_CIELO = `#version 300 es
  precision highp float; in vec2 vP; out vec4 o;
  uniform mat4 uInv; uniform vec3 uSol; uniform vec3 uArriba; uniform vec3 uHorizonte; uniform float uNoche; uniform float uLuna;
  float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
  void main(){
    vec4 w = uInv * vec4(vP, 1.0, 1.0); vec3 d = normalize(w.xyz / w.w);
    float y = clamp(d.y*1.4+0.45, 0.0, 1.0);
    vec3 c = mix(uHorizonte, uArriba, pow(y, 0.7));
    float halo = pow(max(dot(d, uSol), 0.0), 18.0);
    c += vec3(1.0,0.6,0.3) * halo * 0.35 * (1.0-uNoche);
    // sol cuadrado
    vec3 s = uSol; vec3 up = abs(s.y) > 0.99 ? vec3(1,0,0) : vec3(0,1,0);
    vec3 ex = normalize(cross(up, s)); vec3 ey = cross(s, ex);
    vec2 q = vec2(dot(d, ex), dot(d, ey)) / max(dot(d, s), 0.001);
    if (dot(d, s) > 0.0 && max(abs(q.x), abs(q.y)) < 0.028) c = mix(c, vec3(1.0,0.97,0.78), 1.0-uNoche*0.6);
    // luna cuadrada en el lado opuesto, con su fase
    vec3 m = -s; vec2 r = vec2(dot(d, -ex), dot(d, ey)) / max(dot(d, m), 0.001);
    if (dot(d, m) > 0.0 && max(abs(r.x), abs(r.y)) < 0.024) {
      float lado = (r.x/0.024)*0.5+0.5; float f = uLuna;
      float iluminada = f < 0.5 ? step(1.0-f*2.0, lado) : step(lado, 2.0-f*2.0);
      c = mix(c, vec3(0.86,0.88,0.95), uNoche * mix(0.15, 1.0, iluminada));
    }
    // estrellas: rejilla en la dirección, sólo de noche y sobre el horizonte
    vec3 g = floor(d*380.0); float e = h(g);
    if (e > 0.9985) c = mix(c, vec3(0.92,0.94,1.0), uNoche * (0.45+0.55*h(g+3.1)));
    o = vec4(c, 1.0);
  }`;

  function programa(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [tipo, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  // Matrices 4x4 en columnas (lo justo).
  const M = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; },
    mirar(o, c, u) {
      let z = [o[0] - c[0], o[1] - c[1], o[2] - c[2]]; let l = Math.hypot(...z); z = z.map((v) => v / l);
      let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; l = Math.hypot(...x); x = x.map((v) => v / l);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * o[0] + x[1] * o[1] + x[2] * o[2]), -(y[0] * o[0] + y[1] * o[1] + y[2] * o[2]), -(z[0] * o[0] + z[1] * o[1] + z[2] * o[2]), 1];
    },
    mul(a, b) { const r = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; },
    inv(m) {
      const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
      return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
        (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
        (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
        (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
    },
  };

  const mezcla = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const sat = (v) => Math.max(0, Math.min(1, v));

  /** Colores del cielo y de la luz para una altura del sol (radianes). */
  function ambiente(alt) {
    const grados = alt * 180 / Math.PI;
    const dia = sat((grados + 4) / 14);          // 0 de noche, 1 con el sol ya alto
    const dorada = sat(1 - Math.abs(grados - 2) / 9); // amanecer y atardecer
    const arriba = mezcla([0.02, 0.03, 0.08], [0.25, 0.5, 0.9], dia);
    let horizonte = mezcla([0.04, 0.06, 0.13], [0.62, 0.78, 0.95], dia);
    horizonte = mezcla(horizonte, [0.98, 0.55, 0.28], dorada * 0.75);
    let luz = mezcla([0.46, 0.52, 0.74], [1.0, 1.0, 0.98], dia);
    luz = mezcla(luz, [1.0, 0.78, 0.6], dorada * 0.5);
    return { arriba, horizonte, luz, noche: 1 - dia, dorada };
  }

  async function montar(canvas, opciones = {}) {
    const base = opciones.base || '/assets/mundo/';
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('sin-webgl2');

    const atlasImg = await fetch(base + 'atlas.png').then((r) => r.blob()).then((b) => createImageBitmap(b));
    const malla = await new Promise((ok, mal) => {
      const w = new Worker('/js/mundo/mallador.js');
      w.onmessage = (e) => { w.terminate(); e.data.error ? mal(new Error(e.data.error)) : ok(e.data); };
      w.onerror = (e) => { w.terminate(); mal(new Error(e.message || 'mallador')); };
      w.postMessage({ json: new URL(base + 'lobby.json', location.href).href, volumen: new URL(base + 'lobby.dxv', location.href).href });
    });

    const prog = programa(gl, VS, FS);
    const progCielo = programa(gl, VS_CIELO, FS_CIELO);
    const u = (p, n) => gl.getUniformLocation(p, n);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

    function subir(m) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, false, 20, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, n: m.n };
    }
    const solida = subir(malla.solida), trans = subir(malla.trans);
    const cielo = gl.createVertexArray();

    const [W, H, D] = malla.tam;
    const centro = [W / 2, H * 0.45, D / 2];
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

    let giro = opciones.giro ?? 0.6, inclina = 0.42, arrastre = null, visible = true, rafId = 0, t0 = performance.now();
    let distancia = Math.max(W, D) * 1.9;

    canvas.addEventListener('pointerdown', (e) => { arrastre = { x: e.clientX, y: e.clientY, g: giro, i: inclina }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('arrastrando'); });
    canvas.addEventListener('pointermove', (e) => {
      if (!arrastre) return;
      giro = arrastre.g - (e.clientX - arrastre.x) * 0.006;
      inclina = Math.max(0.12, Math.min(1.1, arrastre.i + (e.clientY - arrastre.y) * 0.004));
    });
    const soltar = () => { arrastre = null; canvas.classList.remove('arrastrando'); };
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);

    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) pedir(); }, { rootMargin: '100px' });
    io.observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir(); });

    function tam() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }

    let ultimoSol = 0, estadoSol = null;
    function frame(ahora) {
      rafId = 0;
      if (!visible || document.hidden) return;
      tam();
      const t = (ahora - t0) / 1000;
      if (!quieto && !arrastre) giro += 0.0009;
      if (!estadoSol || ahora - ultimoSol > 30000) {
        const fecha = opciones.fecha ? opciones.fecha() : new Date();
        estadoSol = { ...sol(fecha), luna: faseLuna(fecha) };
        ultimoSol = ahora;
        if (opciones.alCambiar) opciones.alCambiar({ ...estadoSol, ...ambiente(estadoSol.alt) });
      }
      const amb = ambiente(estadoSol.alt);
      // Dirección del sol en el mundo del juego: el norte de Minecraft es -Z y el este +X.
      const ca = Math.cos(estadoSol.alt);
      const dirSol = [Math.sin(estadoSol.az) * ca, Math.sin(estadoSol.alt), -Math.cos(estadoSol.az) * ca];

      const asp = canvas.width / canvas.height;
      const dist0 = distancia * (asp < 1.2 ? 1.2 / asp : 1);
      const ojo = [Math.sin(giro) * Math.cos(inclina) * dist0, Math.sin(inclina) * dist0, Math.cos(giro) * Math.cos(inclina) * dist0];
      const fov = 0.62;
      const dist = distancia * (asp < 1.2 ? 1.2 / asp : 1);
      const P = M.persp(fov, asp, 1, dist * 4);
      // Desplazamiento de la lente: deja sitio al texto de la portada sin mover la cámara.
      const lente = opciones.lente ? opciones.lente(asp) : [0, 0];
      P[8] -= lente[0]; P[9] -= lente[1];
      const V = M.mirar(ojo, [0, -H * 0.35, 0], [0, 1, 0]);
      const VP = M.mul(P, V);
      const Vsin = V.slice(); Vsin[12] = Vsin[13] = Vsin[14] = 0;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(progCielo);
      gl.uniformMatrix4fv(u(progCielo, 'uInv'), false, M.inv(M.mul(P, Vsin)));
      gl.uniform3fv(u(progCielo, 'uSol'), dirSol);
      gl.uniform3fv(u(progCielo, 'uArriba'), amb.arriba);
      gl.uniform3fv(u(progCielo, 'uHorizonte'), amb.horizonte);
      gl.uniform1f(u(progCielo, 'uNoche'), amb.noche);
      gl.uniform1f(u(progCielo, 'uLuna'), estadoSol.luna);
      gl.bindVertexArray(cielo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(u(prog, 'uVP'), false, VP);
      gl.uniform3fv(u(prog, 'uCentro'), centro);
      gl.uniform1f(u(prog, 'uT'), t);
      gl.uniform1f(u(prog, 'uAtlas'), malla.atlas);
      gl.uniform3fv(u(prog, 'uLuz'), amb.luz);
      gl.uniform1i(u(prog, 'uTex'), 0);
      gl.uniform1f(u(prog, 'uTrans'), 0);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE); // plantas en cruz y hojas se ven por las dos caras
      gl.bindVertexArray(solida.vao);
      gl.drawElements(gl.TRIANGLES, solida.n, gl.UNSIGNED_INT, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(u(prog, 'uTrans'), 1);
      gl.bindVertexArray(trans.vao);
      gl.drawElements(gl.TRIANGLES, trans.n, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
      gl.bindVertexArray(null);

      if (!quieto || arrastre) pedir();
    }
    function pedir() { if (!rafId) rafId = requestAnimationFrame(frame); }
    addEventListener('resize', pedir);
    pedir();
    return { origen: malla.origen, tam: malla.tam, caras: (solida.n + trans.n) / 6, pedir };
  }

  window.DXMundo = { montar, sol, ambiente, faseLuna };
})();
