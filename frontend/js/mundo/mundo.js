// Mundo vivo: el lobby real del servidor en 3D, con el cielo y el sol de Madrid en este momento.
// Motor propio en WebGL2, sin librerías:
//  - luz física en HDR: sol (o luna) con sombras reales, cielo que ilumina, luz de los faroles
//  - cielo con dispersión, mar de nubes bajo la isla, estrellas, sol y luna cuadrados del juego
//  - agua que refleja el cielo, follaje que se mece, luciérnagas y polvo dorado
//  - posproceso: resplandor (bloom), rayos de luz entre las hojas, tono de cine (ACES), viñeta
// Si el navegador no puede (sin WebGL2, ahorro de datos), la página se queda con su imagen fija.
(function () {
  'use strict';

  const MADRID = { lat: 40.4168, lon: -3.7038 };
  const RAD = Math.PI / 180;

  function sol(fecha) {
    const dias = fecha.getTime() / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * dias) * RAD;
    const q = 280.459 + 0.98564736 * dias;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = (23.439 - 0.00000036 * dias) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = (18.697374558 + 24.06570982441908 * dias) % 24;
    const H = (gmst * 15 + MADRID.lon) * RAD - ra;
    const lat = MADRID.lat * RAD;
    const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
    return { alt, az };
  }
  function faseLuna(fecha) {
    const s = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
    return ((((fecha.getTime() / 86400000 - ref) % s) + s) % s) / s;
  }
  /** Hora de la puesta de sol de hoy en Madrid (cuando el sol cruza el horizonte por la tarde). */
  function puestaDeSol(fecha) {
    const d = new Date(fecha);
    const base = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) + 'T12:00:00Z');
    let ant = sol(base).alt;
    for (let m = 5; m <= 12 * 60; m += 5) {
      const t = new Date(base.getTime() + m * 60000);
      const a = sol(t).alt;
      if (ant > 0 && a <= 0) return t;
      ant = a;
    }
    return new Date(base.getTime() + 6 * 3600000);
  }

  // ---------------------------------------------------------------------------------------------
  // Colores de la atmósfera según la altura del sol (grados). Valores lineales en HDR.
  const CLAVES = [
    { a: -18, zen: [0.004, 0.006, 0.018], hor: [0.010, 0.016, 0.040], baj: [0.006, 0.010, 0.026], luz: [0.10, 0.14, 0.26], amb: [0.020, 0.028, 0.060], sue: [0.008, 0.010, 0.018] },
    { a: -8, zen: [0.012, 0.018, 0.060], hor: [0.090, 0.060, 0.110], baj: [0.020, 0.020, 0.050], luz: [0.10, 0.14, 0.26], amb: [0.030, 0.034, 0.075], sue: [0.012, 0.012, 0.022] },
    { a: -2, zen: [0.040, 0.040, 0.160], hor: [0.950, 0.220, 0.080], baj: [0.140, 0.050, 0.090], luz: [1.60, 0.55, 0.18], amb: [0.120, 0.090, 0.140], sue: [0.050, 0.030, 0.030] },
    { a: 3, zen: [0.080, 0.110, 0.330], hor: [1.700, 0.520, 0.140], baj: [0.360, 0.130, 0.150], luz: [3.20, 1.40, 0.50], amb: [0.240, 0.200, 0.260], sue: [0.110, 0.070, 0.050] },
    { a: 10, zen: [0.070, 0.170, 0.560], hor: [1.150, 0.700, 0.420], baj: [0.420, 0.320, 0.300], luz: [3.40, 2.30, 1.30], amb: [0.300, 0.330, 0.450], sue: [0.140, 0.110, 0.080] },
    { a: 25, zen: [0.045, 0.140, 0.600], hor: [0.420, 0.600, 0.950], baj: [0.220, 0.360, 0.640], luz: [3.40, 3.10, 2.70], amb: [0.330, 0.430, 0.640], sue: [0.150, 0.130, 0.100] },
    { a: 60, zen: [0.035, 0.120, 0.580], hor: [0.380, 0.570, 0.950], baj: [0.210, 0.350, 0.640], luz: [3.60, 3.40, 3.10], amb: [0.340, 0.450, 0.680], sue: [0.160, 0.140, 0.110] },
  ];
  function atmosfera(altRad) {
    const g = altRad / RAD;
    let i = 0;
    while (i < CLAVES.length - 2 && g > CLAVES[i + 1].a) i++;
    const A = CLAVES[i], B = CLAVES[i + 1];
    const t = Math.max(0, Math.min(1, (g - A.a) / (B.a - A.a)));
    const m = (k) => A[k].map((v, j) => v + (B[k][j] - v) * t);
    const noche = Math.max(0, Math.min(1, (-g - 2) / 10));
    const dorada = Math.max(0, 1 - Math.abs(g - 3) / 9);
    return { zen: m('zen'), hor: m('hor'), baj: m('baj'), luz: m('luz'), amb: m('amb'), sue: m('sue'), noche, dorada, grados: g };
  }

  // ---------------------------------------------------------------------------------------------
  // GLSL

  const RUIDO = `
  float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s; }`;

  // Cielo común (fondo, reflejos del agua, niebla).
  const CIELO = `
  uniform vec3 uSol, uZen, uHor, uBaj, uLuzCol, uAmb; uniform float uNoche, uDorada, uLuna, uT;
  vec3 cieloBase(vec3 d){
    float y = d.y;
    vec3 c = mix(uHor, uZen, pow(clamp(y, 0.0, 1.0), 0.45));
    c = mix(c, uBaj, smoothstep(0.0, -0.4, y));
    float mu = max(dot(d, uSol), 0.0);
    vec3 solc = uLuzCol * (1.0 - uNoche);
    c += solc * (pow(mu, 8.0) * 0.05 + pow(mu, 64.0) * 0.18 + pow(mu, 900.0) * 0.9) * (0.6 + 0.4 * uDorada);
    return c;
  }`;

  const VS_ESC = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aTin; layout(location=3) in vec4 aNor;
  uniform mat4 uVP; uniform mat4 uLuzVP; uniform vec3 uCentro; uniform float uT; uniform float uAtlas;
  out vec2 vUv; out vec3 vTin; out vec3 vN; out vec3 vP; out vec4 vSom; out float vAo; flat out int vTipo; out float vLuzB;
  void main(){
    vec3 p = aPos - uCentro;
    int d = int(aTin.a * 255.0 + 0.5); int tipo = d & 3;
    if (tipo == 1) { float w = sin(uT*1.3 + aPos.x*0.6 + aPos.z*0.45) * 0.045 + sin(uT*2.7 + aPos.z) * 0.015; p.x += w; p.z += w*0.7; }
    vUv = aUv / uAtlas; vTin = aTin.rgb; vN = aNor.xyz; vAo = aNor.w; vTipo = tipo; vLuzB = float(d >> 2) / 15.0; vP = p;
    vSom = uLuzVP * vec4(p + aNor.xyz * 0.08, 1.0);
    gl_Position = uVP * vec4(p, 1.0);
  }`;

  const FS_ESC = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec2 vUv; in vec3 vTin; in vec3 vN; in vec3 vP; in vec4 vSom; in float vAo; flat in int vTipo; in float vLuzB;
  uniform sampler2D uTex; uniform sampler2DShadow uSombra; uniform vec3 uCam; uniform vec3 uLuzDir; uniform float uTrans; uniform float uDens; uniform float uTexel;
  ${CIELO}
  ${RUIDO}
  out vec4 o;
  float sombra(){
    vec3 s = vSom.xyz / vSom.w * 0.5 + 0.5;
    if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;
    float k = 0.0; float t = uTexel * 1.2;
    k += texture(uSombra, vec3(s.xy + vec2(-t, -t), s.z - 0.0012));
    k += texture(uSombra, vec3(s.xy + vec2( t, -t), s.z - 0.0012));
    k += texture(uSombra, vec3(s.xy + vec2(-t,  t), s.z - 0.0012));
    k += texture(uSombra, vec3(s.xy + vec2( t,  t), s.z - 0.0012));
    return k * 0.25;
  }
  void main(){
    vec4 t = texture(uTex, vUv);
    if (vTipo != 2 && t.a < 0.5) discard;
    vec3 alb = t.rgb * pow(vTin, vec3(2.2));
    vec3 n = normalize(vN);
    vec3 V = normalize(uCam - vP);
    float ndl = dot(n, uLuzDir);
    float sh = sombra();
    vec3 directa;
    if (vTipo == 1) directa = uLuzCol * (max(ndl, 0.0) * 0.65 + 0.35) * sh;           // follaje: luz que lo atraviesa
    else directa = uLuzCol * max(ndl, 0.0) * sh;
    vec3 amb = mix(uAmb * 0.45 + uBaj * 0.08, uAmb, n.y * 0.5 + 0.5) * vAo;
    vec3 bloque = vec3(1.0, 0.58, 0.26) * pow(vLuzB, 2.6) * 2.4;
    vec3 c = alb * (directa + amb + bloque * vAo);
    float a = 1.0;
    if (vTipo == 3) c = alb * 4.0;                                                    // glowstone, faroles
    if (vTipo == 2) {
      // Agua: refleja el cielo, deja ver el fondo y brilla con el sol.
      vec2 q = vP.xz * 0.35 + uT * vec2(0.08, 0.05);
      vec3 nw = normalize(vec3((fbm(q) - 0.5) * 0.35, 1.0, (fbm(q + 9.3) - 0.5) * 0.35));
      if (n.y < 0.5) nw = n;
      vec3 r = reflect(-V, nw);
      float fres = 0.04 + 0.96 * pow(1.0 - max(dot(nw, V), 0.0), 5.0);
      vec3 refl = cieloBase(r);
      float spec = pow(max(dot(r, uLuzDir), 0.0), 220.0) * 6.0 * sh;
      c = mix(alb * (amb * 1.4 + directa * 0.25 + bloque), refl, fres) + uLuzCol * spec;
      a = mix(0.72, 0.95, fres);
    } else if (uTrans > 0.5) a = t.a;
    // Perspectiva aérea: lo lejano se funde con el aire del horizonte.
    float dist = length(vP - uCam);
    c = mix(c, uHor * 0.55 + uAmb * 0.3, 1.0 - exp(-dist * uDens));
    o = vec4(c, vTipo == 2 ? a : (uTrans > 0.5 ? a : 0.0));
  }`;

  const VS_SOMBRA = `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aTin;
  uniform mat4 uLuzVP; uniform vec3 uCentro; uniform float uAtlas; out vec2 vUv;
  void main(){ vUv = aUv / uAtlas; gl_Position = uLuzVP * vec4(aPos - uCentro, 1.0); }`;
  const FS_SOMBRA = `#version 300 es
  precision mediump float; in vec2 vUv; uniform sampler2D uTex; out vec4 o;
  void main(){ if (texture(uTex, vUv).a < 0.5) discard; o = vec4(1.0); }`;

  const VS_PANTALLA = `#version 300 es
  out vec2 vP; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vP = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

  const FS_CIELO = `#version 300 es
  precision highp float; in vec2 vP; out vec4 o;
  uniform mat4 uInv; uniform vec3 uCamW; uniform vec3 uLunaDir;
  ${CIELO}
  ${RUIDO}
  float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
  void main(){
    vec4 w = uInv * vec4(vP*2.0-1.0, 1.0, 1.0); vec3 d = normalize(w.xyz / w.w);
    vec3 c = cieloBase(d);
    // Sol cuadrado, como en el juego.
    vec3 s = uSol; vec3 up = abs(s.y) > 0.99 ? vec3(1,0,0) : vec3(0,1,0);
    vec3 ex = normalize(cross(up, s)); vec3 ey = cross(s, ex);
    float ds = dot(d, s);
    vec2 q = vec2(dot(d, ex), dot(d, ey)) / max(ds, 0.001);
    if (ds > 0.0 && max(abs(q.x), abs(q.y)) < 0.02) c += mix(vec3(12.0, 10.0, 7.0), vec3(12.0, 5.5, 2.0), uDorada) * (1.0 - uNoche);
    // Estrellas y luna cuadrada con su fase.
    if (uNoche > 0.01) {
      vec3 g = floor(d * 420.0); float e = h3(g);
      if (e > 0.9975 && d.y > -0.25) c += vec3(0.9, 0.95, 1.2) * uNoche * (0.5 + 0.5 * sin(uT * (1.0 + 3.0*h3(g+1.0)) + e*50.0)) * 0.9;
      vec3 m = uLunaDir; vec3 mx = normalize(cross(vec3(0,1,0), m)); vec3 my = cross(m, mx);
      float dm = dot(d, m); vec2 r = vec2(dot(d, mx), dot(d, my)) / max(dm, 0.001);
      if (dm > 0.0 && max(abs(r.x), abs(r.y)) < 0.022) {
        float lado = (r.x / 0.022) * 0.5 + 0.5; float f = uLuna;
        float il = f < 0.5 ? step(1.0 - f*2.0, lado) : step(lado, 2.0 - f*2.0);
        c += vec3(1.6, 1.7, 2.0) * uNoche * mix(0.06, 1.0, il);
      }
      c += vec3(0.3, 0.35, 0.5) * pow(max(dot(d, m), 0.0), 60.0) * uNoche * 0.25;
    }
    // Mar de nubes bajo la isla y velos altos por encima.
    float alpha = 1.0;
    if (d.y < -0.02) {
      float t = (-70.0 - uCamW.y) / d.y;
      vec2 p = (uCamW.xz + d.xz * t) * 0.0065 + vec2(uT * 0.004, uT * 0.0025);
      float den = smoothstep(0.42, 0.78, fbm(p));
      float luz2 = smoothstep(0.3, 0.9, fbm(p + uSol.xz * 0.06));
      vec3 iluminada = uLuzCol * (0.55 + 0.45 * (den - luz2 * 0.5)) * 0.42 + uAmb * 1.3;
      vec3 sombreada = uAmb * 0.7 + uBaj * 0.25;
      vec3 nube = mix(sombreada, iluminada, clamp(0.35 + den * 0.65, 0.0, 1.0));
      float lejos = exp(-t * 0.0011);
      c = mix(c, nube, den * lejos);
    } else if (d.y > 0.02) {
      float t = (420.0 - uCamW.y) / d.y;
      vec2 p = (uCamW.xz + d.xz * t) * 0.0016 + vec2(uT * 0.002, 0.0);
      float den = smoothstep(0.5, 0.85, fbm(p * vec2(1.0, 3.5))) * exp(-t * 0.0004);
      c = mix(c, uLuzCol * 0.35 * (1.0 - uNoche) + uHor * 0.9 + uAmb * 0.3, den * 0.6);
    }
    o = vec4(c, alpha);
  }`;

  // Partículas: luciérnagas de noche, polvo dorado de día. Aditivas en HDR (dan resplandor).
  const VS_PART = `#version 300 es
  layout(location=0) in vec4 aP;
  uniform mat4 uVP; uniform vec3 uCentro; uniform float uT; uniform float uNoche; uniform float uDorada; uniform float uEscala;
  out vec3 vC; out float vA;
  void main(){
    float s = aP.w; bool luciernaga = s < 1.0;
    vec3 p = aP.xyz - uCentro;
    float k = fract(s * 7.31) * 6.283;
    p += vec3(sin(uT*0.35 + k)*1.6, sin(uT*0.5 + k*1.7)*0.9, cos(uT*0.3 + k*1.3)*1.6);
    if (!luciernaga) p.y += mod(uT * 0.25 + s * 40.0, 14.0) - 7.0;
    gl_Position = uVP * vec4(p, 1.0);
    float parpadeo = 0.5 + 0.5 * sin(uT * (1.5 + fract(s*3.1)*2.0) + k);
    if (luciernaga) { vC = vec3(1.1, 1.6, 0.35) * 2.2; vA = uNoche * pow(parpadeo, 3.0); }
    else { vC = vec3(1.6, 1.15, 0.6); vA = (0.18 + uDorada * 0.7) * (1.0 - uNoche) * parpadeo; }
    gl_PointSize = clamp(uEscala / gl_Position.w, 1.0, 9.0) * (luciernaga ? 1.0 : 0.7);
  }`;
  const FS_PART = `#version 300 es
  precision mediump float; in vec3 vC; in float vA; out vec4 o;
  void main(){ vec2 q = gl_PointCoord*2.0-1.0; float r = dot(q,q); if (r > 1.0) discard; float f = exp(-r*3.0); o = vec4(vC * f * vA, 0.0); }`;

  // Posproceso.
  const FS_BRILLO = `#version 300 es
  precision highp float; in vec2 vP; uniform sampler2D uEsc; uniform float uUmbral; out vec4 o;
  void main(){ vec3 c = texture(uEsc, vP).rgb; float l = dot(c, vec3(0.2126,0.7152,0.0722)); o = vec4(c * max(l - uUmbral, 0.0) / max(l, 1e-4), 1.0); }`;
  const FS_DESENFOQUE = `#version 300 es
  precision highp float; in vec2 vP; uniform sampler2D uImg; uniform vec2 uDir; out vec4 o;
  void main(){ vec3 c = texture(uImg, vP).rgb * 0.227027;
    c += (texture(uImg, vP + uDir*1.3846).rgb + texture(uImg, vP - uDir*1.3846).rgb) * 0.3162162;
    c += (texture(uImg, vP + uDir*3.2308).rgb + texture(uImg, vP - uDir*3.2308).rgb) * 0.0702703;
    o = vec4(c, 1.0); }`;
  const FS_RAYOS = `#version 300 es
  precision highp float; in vec2 vP; uniform sampler2D uEsc; uniform vec2 uSolPant; uniform float uFuerza; uniform float uUmbral; out vec4 o;
  void main(){
    vec2 dt = (vP - uSolPant) / 56.0; vec2 p = vP; float dec = 1.0; vec3 acc = vec3(0.0);
    for (int i = 0; i < 56; i++){ p -= dt; vec4 s = texture(uEsc, p); float dentro = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0); acc += min(max(s.rgb - vec3(uUmbral), 0.0), vec3(4.0)) * s.a * dentro * dec; dec *= 0.965; }
    o = vec4(acc / 56.0 * uFuerza, 1.0);
  }`;
  const FS_FINAL = `#version 300 es
  precision highp float; in vec2 vP; uniform sampler2D uEsc, uB1, uB2, uRay; uniform float uExp; uniform float uT; uniform vec3 uTinte; out vec4 o;
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
  void main(){
    vec3 c = texture(uEsc, vP).rgb;
    c += texture(uB1, vP).rgb * 0.06 + texture(uB2, vP).rgb * 0.10;
    c += texture(uRay, vP).rgb;
    c *= uExp * uTinte;
    c = aces(c);
    c = pow(c, vec3(1.0/2.2));
    vec2 q = vP - 0.5; c *= 1.0 - dot(q, q) * 0.55;
    c += (fract(sin(dot(vP * 913.1 + uT, vec2(12.9898,78.233))) * 43758.5453) - 0.5) / 255.0;
    o = vec4(c, 1.0);
  }`;

  // ---------------------------------------------------------------------------------------------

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
    const cache = {};
    p.u = (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n)));
    return p;
  }

  const M = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; },
    orto(r, n, f) { return [1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]; },
    mirar(o, c, u) {
      let z = [o[0] - c[0], o[1] - c[1], o[2] - c[2]]; let l = Math.hypot(...z); z = z.map((v) => v / l);
      let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]]; l = Math.hypot(...x) || 1; x = x.map((v) => v / l);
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
    xf(m, v) { const x = v[0], y = v[1], z = v[2]; const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w]; },
  };

  function direccion(alt, az) {
    const ca = Math.cos(alt);
    // Minecraft: el norte es -Z y el este +X.
    return [Math.sin(az) * ca, Math.sin(alt), -Math.cos(az) * ca];
  }

  async function montar(canvas, opciones = {}) {
    const base = opciones.base || '/assets/mundo/';
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('sin-webgl2');
    const hdr = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    const movil = matchMedia('(pointer: coarse)').matches;

    const [atlasImg, malla] = await Promise.all([
      fetch(base + 'atlas.png').then((r) => r.blob()).then((b) => createImageBitmap(b)),
      new Promise((ok, mal) => {
        const w = new Worker('/js/mundo/mallador.js');
        w.onmessage = (e) => { w.terminate(); e.data.error ? mal(new Error(e.data.error)) : ok(e.data); };
        w.onerror = (e) => { w.terminate(); mal(new Error(e.message || 'mallador')); };
        w.postMessage({ json: new URL(base + 'lobby.json', location.href).href, volumen: new URL(base + 'lobby.dxv', location.href).href });
      }),
    ]);

    const P = {
      esc: programa(gl, VS_ESC, FS_ESC), som: programa(gl, VS_SOMBRA, FS_SOMBRA), cielo: programa(gl, VS_PANTALLA, FS_CIELO),
      part: programa(gl, VS_PART, FS_PART), brillo: programa(gl, VS_PANTALLA, FS_BRILLO), blur: programa(gl, VS_PANTALLA, FS_DESENFOQUE),
      rayos: programa(gl, VS_PANTALLA, FS_RAYOS), final: programa(gl, VS_PANTALLA, FS_FINAL),
    };

    // Texturas del juego en sRGB (se leen ya en lineal), sin suavizar: píxeles nítidos.
    const atlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, atlasImg);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);

    function subir(m) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, false, 24, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 16);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.BYTE, true, 24, 20);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, n: m.n };
    }
    const solida = subir(malla.solida), trans = subir(malla.trans);
    const partVao = gl.createVertexArray();
    gl.bindVertexArray(partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, malla.particulas, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
    const nPart = malla.particulas.length / 4;
    const vacio = gl.createVertexArray();

    // Mapa de sombras.
    const TS = movil ? 2048 : 4096;
    const somTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, somTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, TS, TS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const somFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, somFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, somTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Búferes de la escena (HDR con antialias) y del posproceso.
    const FMT = hdr ? gl.RGBA16F : gl.RGBA8;
    let muestras = Math.min(movil ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES));
    const T = {};
    function textura(w, h) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, FMT, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    }
    function borrarBuferes() {
      for (const k of Object.keys(T)) {
        const b = T[k];
        if (b.t) gl.deleteTexture(b.t);
        if (b.f) gl.deleteFramebuffer(b.f);
        if (b.rb) b.rb.forEach((r) => gl.deleteRenderbuffer(r));
        delete T[k];
      }
    }
    function buferes(w, h) {
      borrarBuferes();
      const ms = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
      const rc = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rc);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, muestras, FMT, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc);
      const rd = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rd);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, muestras, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd);
      T.ms = { f: ms, rb: [rc, rd] };
      T.esc = textura(w, h);
      const w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1), w4 = Math.max(1, w >> 2), h4 = Math.max(1, h >> 2);
      T.a2 = textura(w2, h2); T.b2 = textura(w2, h2); T.a4 = textura(w4, h4); T.b4 = textura(w4, h4); T.ray = textura(w2, h2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    const [W, H, D] = malla.tam;
    const suelo = malla.suelo;
    const centro = [W / 2, suelo + (H - suelo) * 0.25, D / 2];
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const radioEscena = Math.hypot(W, H, D) / 2 + 4;

    let giro = opciones.giro ?? 0.6, inclina = 0.36, arrastre = null, visible = true, perdido = false, rafId = 0;
    const t0 = performance.now();
    const distancia = Math.max(W, D) * 1.9;
    let escala = Math.min(window.devicePixelRatio || 1, movil ? 1.25 : 1.5);

    canvas.addEventListener('pointerdown', (e) => { arrastre = { x: e.clientX, y: e.clientY, g: giro, i: inclina }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('arrastrando'); pedir(); });
    canvas.addEventListener('pointermove', (e) => {
      if (!arrastre) return;
      giro = arrastre.g - (e.clientX - arrastre.x) * 0.006;
      inclina = Math.max(0.08, Math.min(1.1, arrastre.i + (e.clientY - arrastre.y) * 0.004));
      pedir();
    });
    const soltar = () => { arrastre = null; canvas.classList.remove('arrastrando'); };
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) pedir(); }, { rootMargin: '100px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pedir(); });

    // La gráfica se ha reiniciado (controlador, suspensión...): el lienzo quedaría en negro, así que
    // se para y quien lo montó vuelve a enseñar la imagen fija.
    canvas.addEventListener('webglcontextlost', () => { perdido = true; if (opciones.alPerder) opciones.alPerder(); });

    // Tiempo simulado: la hora real, o la transición hacia el atardecer de hoy.
    let desfase = 0, anim = null, camara = null;
    const ahora = () => new Date(Date.now() + desfase);
    function irA(fecha, ms = 4500) {
      anim = { de: desfase, a: fecha.getTime() - Date.now(), t0: performance.now(), ms };
      pedir();
    }

    let tamPrevio = '';
    function tam() {
      const w = Math.max(2, Math.round(canvas.clientWidth * escala)), h = Math.max(2, Math.round(canvas.clientHeight * escala));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const k = w + 'x' + h + 'x' + muestras;
      if (k !== tamPrevio) { tamPrevio = k; buferes(w, h); }
    }

    // Bubu y Tofu, gigantes por los tejados de los templos. Llegan después, sin retrasar la isla.
    let nutrias = null, tAnt = 0;
    if (opciones.nutrias && window.DXNutrias) {
      window.DXNutrias.enMundo({ gl, canvas, fsEscena: FS_ESC, base: opciones.nutrias, centro, techo: suelo + 42 - centro[1], medio: 67 })
        .then((n) => { nutrias = n; pedir(); }).catch(() => {});
    }

    let estado = null, ultimoEstado = 0, somClave = '';
    let tiempos = [], ajustes = 0, tMedida = 0;

    function pasada(prog, destino, w, h) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, destino);
      gl.viewport(0, 0, w, h);
      gl.useProgram(prog);
      gl.bindVertexArray(vacio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function tex(unidad, t) { gl.activeTexture(gl.TEXTURE0 + unidad); gl.bindTexture(gl.TEXTURE_2D, t); }

    function frame(t) {
      rafId = 0;
      if (!visible || document.hidden || perdido) { tMedida = 0; return; }
      const paso = tMedida ? t - tMedida : 0; // tiempo real entre fotogramas
      tMedida = t;
      tam();
      const seg = (t - t0) / 1000;
      if (!quieto && !arrastre && !anim && Math.abs(desfase) < 60000) giro += Math.min(paso, 50) * 0.000042; // igual de rápido a 60 que a 144 Hz
      let animando = false;
      if (anim) {
        const k = Math.min(1, (t - anim.t0) / anim.ms);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        desfase = anim.de + (anim.a - anim.de) * e;
        if (camara && !arrastre) { giro = camara.g0 + (camara.g1 - camara.g0) * e; inclina = camara.i0 + (camara.i1 - camara.i0) * e; }
        animando = true;
        if (k >= 1) { anim = null; camara = null; }
      }
      if (!estado || animando || t - ultimoEstado > 30000) {
        const f = ahora();
        const s = sol(f);
        estado = { ...s, luna: faseLuna(f), fecha: f, atm: atmosfera(s.alt), simulado: Math.abs(desfase) > 60000 };
        ultimoEstado = t;
        if (opciones.alCambiar) opciones.alCambiar(estado);
      }
      const atm = estado.atm;
      const dirSol = direccion(estado.alt, estado.az);
      // De noche ilumina la luna (en el lado contrario del cielo, siempre por encima del horizonte).
      const dirLuna = direccion(Math.max(0.35, -estado.alt * 0.8 + 0.25), estado.az + Math.PI);
      const deNoche = estado.alt < -0.07;
      const dirLuz = deNoche ? dirLuna : direccion(Math.max(estado.alt, 0.04), estado.az);
      const factorSol = deNoche ? 1 : Math.min(1, Math.max(0, (estado.alt + 0.07) / 0.1));
      const luzCol = deNoche ? atm.luz : atm.luz.map((v) => v * factorSol);

      const asp = canvas.width / canvas.height;
      const dist0 = distancia * (asp < 1.2 ? 1.2 / asp : 1) * (opciones.zoom || 1);
      const ojo = [Math.sin(giro) * Math.cos(inclina) * dist0, Math.sin(inclina) * dist0, Math.cos(giro) * Math.cos(inclina) * dist0];
      const Pm = M.persp(0.62, asp, 2, dist0 * 4);
      const lente = opciones.lente ? opciones.lente(asp) : [0, 0];
      Pm[8] -= lente[0]; Pm[9] -= lente[1];
      const V = M.mirar(ojo, [0, -H * 0.12, 0], [0, 1, 0]);
      const VP = M.mul(Pm, V);
      const Vsin = V.slice(); Vsin[12] = Vsin[13] = Vsin[14] = 0;

      // Sombras: solo se recalculan cuando la luz se mueve de verdad.
      const LV = M.mirar(dirLuz.map((v) => v * radioEscena * 2), [0, 0, 0], Math.abs(dirLuz[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]);
      const LVP = M.mul(M.orto(radioEscena, 1, radioEscena * 4), LV);
      const clave = dirLuz.map((v) => v.toFixed(3)).join(',');
      if (clave !== somClave) {
        somClave = clave;
        gl.bindFramebuffer(gl.FRAMEBUFFER, somFbo);
        gl.viewport(0, 0, TS, TS);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.5, 3);
        gl.useProgram(P.som);
        gl.uniformMatrix4fv(P.som.u('uLuzVP'), false, LVP);
        gl.uniform3fv(P.som.u('uCentro'), centro);
        gl.uniform1f(P.som.u('uAtlas'), malla.atlas);
        tex(0, atlas); gl.uniform1i(P.som.u('uTex'), 0);
        gl.bindVertexArray(solida.vao);
        gl.drawElements(gl.TRIANGLES, solida.n, gl.UNSIGNED_INT, 0);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }

      const comunes = (p) => {
        gl.uniform3fv(p.u('uSol'), dirSol);
        gl.uniform3fv(p.u('uZen'), atm.zen);
        gl.uniform3fv(p.u('uHor'), atm.hor);
        gl.uniform3fv(p.u('uBaj'), atm.baj);
        gl.uniform3fv(p.u('uLuzCol'), luzCol);
        gl.uniform3fv(p.u('uAmb'), atm.amb);
        gl.uniform1f(p.u('uNoche'), atm.noche);
        gl.uniform1f(p.u('uDorada'), atm.dorada);
        gl.uniform1f(p.u('uLuna'), estado.luna);
        gl.uniform1f(p.u('uT'), seg);
      };

      // 1. Escena en HDR.
      const cw = canvas.width, ch = canvas.height;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms.f);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(P.cielo);
      comunes(P.cielo);
      gl.uniformMatrix4fv(P.cielo.u('uInv'), false, M.inv(M.mul(Pm, Vsin)));
      gl.uniform3fv(P.cielo.u('uCamW'), ojo);
      gl.uniform3fv(P.cielo.u('uLunaDir'), dirLuna);
      gl.bindVertexArray(vacio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(P.esc);
      comunes(P.esc);
      gl.uniformMatrix4fv(P.esc.u('uVP'), false, VP);
      gl.uniformMatrix4fv(P.esc.u('uLuzVP'), false, LVP);
      gl.uniform3fv(P.esc.u('uCentro'), centro);
      gl.uniform1f(P.esc.u('uAtlas'), malla.atlas);
      gl.uniform3fv(P.esc.u('uCam'), ojo);
      gl.uniform3fv(P.esc.u('uLuzDir'), dirLuz);
      gl.uniform1f(P.esc.u('uDens'), 0.00028);
      gl.uniform1f(P.esc.u('uTexel'), 1 / TS);
      tex(0, atlas); gl.uniform1i(P.esc.u('uTex'), 0);
      tex(1, somTex); gl.uniform1i(P.esc.u('uSombra'), 1);
      gl.uniform1f(P.esc.u('uTrans'), 0);
      gl.bindVertexArray(solida.vao);
      gl.drawElements(gl.TRIANGLES, solida.n, gl.UNSIGNED_INT, 0);
      if (nutrias) {
        nutrias.dibuja({ dt: Math.min(0.05, tAnt ? (t - tAnt) / 1000 : 0.016), VP, LVP, giro, comunes, uniformes(p) {
          gl.uniform3fv(p.u('uCam'), ojo); gl.uniform3fv(p.u('uLuzDir'), dirLuz); gl.uniform1f(p.u('uDens'), 0.00028); gl.uniform1f(p.u('uTexel'), 1 / TS);
          gl.uniform1i(p.u('uTex'), 0); gl.uniform1i(p.u('uSombra'), 1); gl.uniform1f(p.u('uTrans'), 0);
        } });
        gl.useProgram(P.esc);
        tex(0, atlas);
      }
      tAnt = t;

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(P.esc.u('uTrans'), 1);
      gl.bindVertexArray(trans.vao);
      gl.drawElements(gl.TRIANGLES, trans.n, gl.UNSIGNED_INT, 0);

      if (!quieto) {
        gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
        gl.useProgram(P.part);
        gl.uniformMatrix4fv(P.part.u('uVP'), false, VP);
        gl.uniform3fv(P.part.u('uCentro'), centro);
        gl.uniform1f(P.part.u('uT'), seg);
        gl.uniform1f(P.part.u('uNoche'), atm.noche);
        gl.uniform1f(P.part.u('uDorada'), atm.dorada);
        gl.uniform1f(P.part.u('uEscala'), ch * 1.2);
        gl.bindVertexArray(partVao);
        gl.drawArrays(gl.POINTS, 0, nPart);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);

      // 2. Resolver el antialias.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.esc.f);
      gl.blitFramebuffer(0, 0, cw, ch, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.NEAREST);

      // 3. Resplandor: lo muy brillante, desenfocado a dos escalas.
      tex(0, T.esc.t);
      gl.useProgram(P.brillo); gl.uniform1i(P.brillo.u('uEsc'), 0); gl.uniform1f(P.brillo.u('uUmbral'), hdr ? 1.1 : 0.75);
      pasada(P.brillo, T.a2.f, T.a2.w, T.a2.h);
      const blur = (a, b) => {
        gl.useProgram(P.blur); gl.uniform1i(P.blur.u('uImg'), 0);
        tex(0, a.t); gl.uniform2f(P.blur.u('uDir'), 1 / a.w, 0); pasada(P.blur, b.f, b.w, b.h);
        tex(0, b.t); gl.uniform2f(P.blur.u('uDir'), 0, 1 / b.h); pasada(P.blur, a.f, a.w, a.h);
      };
      blur(T.a2, T.b2);
      tex(0, T.a2.t); gl.useProgram(P.blur); gl.uniform2f(P.blur.u('uDir'), 0, 0); pasada(P.blur, T.a4.f, T.a4.w, T.a4.h);
      blur(T.a4, T.b4); blur(T.a4, T.b4);

      // 4. Rayos de luz desde el sol (o la luna), tapados por el árbol y los templos.
      const sp = M.xf(VP, dirLuz.map((v) => v * 5000));
      const delante = sp[2] > 0;
      const solPant = [sp[0] * 0.5 + 0.5, sp[1] * 0.5 + 0.5];
      const fueraPant = Math.max(0, Math.hypot(solPant[0] - 0.5, solPant[1] - 0.5) - 0.6);
      const fuerzaRayos = delante ? (deNoche ? 0.3 : 0.35 + atm.dorada * 0.45) * Math.max(0, 1 - fueraPant * 1.6) : 0;
      if (fuerzaRayos > 0.01) {
        tex(0, T.esc.t);
        gl.useProgram(P.rayos); gl.uniform1i(P.rayos.u('uEsc'), 0);
        gl.uniform2fv(P.rayos.u('uSolPant'), solPant); gl.uniform1f(P.rayos.u('uFuerza'), fuerzaRayos); gl.uniform1f(P.rayos.u('uUmbral'), hdr ? 1.6 : 0.85);
        pasada(P.rayos, T.ray.f, T.ray.w, T.ray.h);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.ray.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      }

      // 5. Composición final: tono de cine.
      gl.useProgram(P.final);
      tex(0, T.esc.t); tex(1, T.a2.t); tex(2, T.a4.t); tex(3, T.ray.t);
      gl.uniform1i(P.final.u('uEsc'), 0); gl.uniform1i(P.final.u('uB1'), 1); gl.uniform1i(P.final.u('uB2'), 2); gl.uniform1i(P.final.u('uRay'), 3);
      gl.uniform1f(P.final.u('uExp'), deNoche ? 2.4 : 0.95 - atm.dorada * 0.05);
      gl.uniform3fv(P.final.u('uTinte'), [1.0 + atm.dorada * 0.04, 1.0, 1.0 - atm.dorada * 0.05]);
      gl.uniform1f(P.final.u('uT'), seg % 10);
      pasada(P.final, null, cw, ch);

      // Calidad automática: si el equipo no llega, menos resolución y menos antialias.
      // Se mide lo que tarda en llegar cada fotograma: la gráfica trabaja aparte y el tiempo de
      // este código no la cuenta. La mediana ignora los tirones sueltos del arranque.
      if (ajustes < 3 && paso && !quieto) {
        tiempos.push(paso);
        if (tiempos.length === 60) {
          const medio = tiempos.slice(10).sort((a, b) => a - b)[25];
          tiempos = [];
          if (medio > 26 && escala > 0.6) { escala = Math.max(0.6, escala * 0.75); muestras = Math.min(2, muestras); ajustes++; } else ajustes = 3;
        }
      }

      if (!quieto || arrastre || anim) pedir();
    }
    function pedir() { if (!rafId) rafId = requestAnimationFrame(frame); }
    addEventListener('resize', pedir);
    pedir();
    return {
      origen: malla.origen, tam: malla.tam, caras: (solida.n + trans.n) / 6, pedir,
      verAtardecer() {
        const f = new Date(puestaDeSol(new Date()).getTime() - 6 * 60000);
        const s = sol(f), d = direccion(s.alt, s.az);
        // La cámara se pone de cara al sol, que asoma por un lado de la isla.
        const meta = Math.atan2(-d[0], -d[2]) + 0.2;
        let dg = ((meta - giro) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
        camara = { g0: giro, g1: giro + dg, i0: inclina, i1: 0.1 };
        irA(f);
      },
      volverAhora() { camara = { g0: giro, g1: giro, i0: inclina, i1: 0.36 }; irA(new Date(), 3000); },
      simulando: () => Math.abs(desfase) > 60000,
    };
  }

  window.DXMundo = { montar, sol, faseLuna, puestaDeSol };
})();
