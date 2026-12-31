// Bubu y Tofu en vivo. El mismo modelo de los vídeos, con huesos y movimiento propio, en WebGL2:
//  - DXNutrias.enMundo(...)       gigantes por los tejados del lobby 3D (lo llama mundo.js)
//  - DXNutrias.escena(canvas, …)  escenas pequeñas sueltas: 404, inscripción, descarga, sin conexión…
// Sin WebGL2 o si algo falla, no se pinta nada y la página sigue igual.
(function () {
  'use strict';
  const RAD = Math.PI / 180, { sin, cos, PI, max, min, abs, hypot, atan2, random } = Math;
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const entre = (a, b) => a + random() * (b - a);
  const uno = (l) => l[(random() * l.length) | 0];

  // ---------------------------------------------------------------- matrices (columna mayor)
  const mul = (a, b) => { const r = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3]; return r; };
  // Traslación · giro · escala. Los ángulos llevan el convenio de los vídeos: rx inclina, ry ladea, rz gira.
  function trs(x, y, z, rx, ry, rz, ex, ey, ez) {
    const a = sin(rx * RAD), b = cos(rx * RAD), c = sin(-ry * RAD), d = cos(-ry * RAD), e = sin(rz * RAD), f = cos(rz * RAD);
    return new Float32Array([f * d * ex, c * ex, -e * d * ex, 0, (e * a - f * c * b) * ey, d * b * ey, (f * a + e * c * b) * ey, 0, (e * b + f * c * a) * ez, -d * a * ez, (f * b - e * c * a) * ez, 0, x, y, z, 1]);
  }
  const punto = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];

  // ---------------------------------------------------------------- curvas
  const CURVA = {
    lin: (u) => u, io: (u) => u * u * u * (u * (u * 6 - 15) + 10), i: (u) => u * u * u, o: (u) => 1 - (1 - u) ** 3,
    back: (u) => 1 + 2.9 * (u - 1) ** 3 + 1.9 * (u - 1) ** 2,
    elas: (u) => (u >= 1 ? 1 : 1 - cos(u * PI * 4.5) * Math.exp(-5.2 * u)),
    bot: (u) => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) { u -= 1.5 / d; return n * u * u + 0.75; } if (u < 2.5 / d) { u -= 2.25 / d; return n * u * u + 0.9375; } u -= 2.625 / d; return n * u * u + 0.984375; },
  };

  /** Valores que se mueven en el tiempo: m(espera, dura, {canal: valor}, curva). Se pueden encadenar y cortar. */
  class Pista {
    constructor(valores) { this.v = { ...valores }; this.base = { ...valores }; this.cola = []; this.citas = []; this.t = 0; }
    m(espera, dura, vals, curva = 'io') { for (const k of Object.keys(vals)) this.cola.push({ k, t0: this.t + espera, d: max(0.001, dura), a: vals[k], de: null, c: CURVA[curva] }); return this; }
    luego(espera, fn) { this.citas.push({ t: this.t + espera, fn }); return this; }
    /** Vuelve a la postura normal lo que se diga (o todo menos el sitio). */
    suelta(espera = 0, dura = 0.35, claves) { const o = {}; for (const k of claves || Object.keys(this.base)) if (!'xyz'.includes(k) && k !== 'giro') o[k] = this.base[k]; return this.m(espera, dura, o); }
    para() { this.cola = []; this.citas = []; return this; }
    avanza(dt) {
      this.t += dt;
      for (const q of this.cola) {
        if (this.t < q.t0) continue;
        if (q.de === null) q.de = this.v[q.k];
        const u = min(1, (this.t - q.t0) / q.d);
        this.v[q.k] = q.de + (q.a - q.de) * q.c(u);
        if (u >= 1) q.fin = true;
      }
      if (this.cola.length) this.cola = this.cola.filter((q) => !q.fin);
      if (this.citas.length) { const ya = this.citas.filter((c) => c.t <= this.t); if (ya.length) { this.citas = this.citas.filter((c) => c.t > this.t); ya.forEach((c) => c.fn()); } }
    }
  }

  // ---------------------------------------------------------------- nutria
  const POSE = { x: 0, y: 0, z: 0, giro: 0, pitch: 0, roll: 0, sq: 1, esc: 1, tp: 0, tr: 0, ty: 0, hp: 0, hy: 0, hr: 0, dp: 0, dr: 0, dy: 0, ip: 0, ir: 0, iy: 0, pdp: 0, pip: 0, pdr: 0, pir: 0, cp: 0, cy: 0, cej: 0, cejr: 0, ojo: 1, px: 0, pz: 0, boca: 0, bocaw: 1, casz: 0, casp: 0, casr: 0, casv: 1, paso: 0, habla: 0 };
  class Nutria extends Pista {
    constructor(datos, cual) {
      super(POSE);
      this.datos = datos; this.cual = cual; this.fase = 0; this.vel = 1; this.destino = null; this.sem = cual === 'tofu' ? 2.1 : 0.4; this.parp = 1; this.ocupada = 0;
      this.mue = {}; this.ant = null; this.mats = new Float32Array(datos.huesos.length * 16); this.mundo = datos.huesos.map(() => null); this.mano = null;
    }
    /** Camina hasta (x, z) y llama a fn al llegar. */
    ir(x, z, vel = 1, fn) { this.destino = { x, z, vel, fn }; return this; }
    muelle(n, obj, k, c, lim, dt) { const s = this.mue[n] || (this.mue[n] = [0, 0]); const pasos = max(1, Math.ceil(dt / 0.008)), h = dt / pasos; for (let i = 0; i < pasos; i++) { s[1] += ((obj - s[0]) * k - s[1] * c) * h; s[0] += s[1] * h; } return max(-lim, min(lim, s[0])); }
    avanza(dt) {
      super.avanza(dt);
      const v = this.v;
      let andar = 0;
      if (this.destino) {
        const d = this.destino, dx = d.x - v.x, dz = d.z - v.z, r = hypot(dx, dz);
        const meta = atan2(dx, dz) / RAD; let g = ((meta - v.giro + 540) % 360) - 180;
        if (r < 0.03) { this.destino = null; if (d.fn) d.fn(); } else {
          v.giro += g * min(1, dt * 9);
          const paso = min(r, d.vel * dt * (abs(g) > 70 ? 0.15 : 1)); v.x += (dx / r) * paso; v.z += (dz / r) * paso; andar = min(1.15, 0.55 + d.vel * 0.22); this.vel = d.vel;
        }
      }
      v.paso += (andar - v.paso) * min(1, dt * 8);
      this.fase += dt * (1.4 + this.vel * 0.75) * 2 * PI * (v.paso > 0.02 ? 1 : 0);
      if ((this.parp -= dt) < -0.14) this.parp = entre(1.4, 4);
      this.monta(dt);
    }
    monta(dt) {
      const v = this.v, w = v.paso, p = this.fase, t = this.t + this.sem, B = this.datos.huesos;
      // carrera, respiración y parpadeo por encima de la postura
      const s1 = sin(p), s2 = sin(2 * p);
      let { tp, tr, ty, hp, hy, hr, dp, dr, ip, ir, pdp, pip, cy, cp, y, sq, ojo, boca } = v;
      pdp += w * 58 * s1; pip -= w * 58 * s1; y += w * 0.09 * abs(sin(p + 0.5)); tr += w * 7 * s1; ty += w * 9 * s1; hr -= w * 5 * sin(p + 0.4); hp += w * (4 * sin(2 * p + 0.6) - 6); tp += w * 11; sq *= 1 + w * 0.04 * sin(2 * p + 1.2);
      dp += w * (-44 + 9 * s2) * (this.mano ? 0 : 1); ip += w * (-44 - 9 * s2) * (this.mano ? 0 : 1); dr += w * 11; ir -= w * 11; cy += w * 22 * sin(p + 0.8); cp += w * 13 * s2;
      sq *= 1 + 0.010 * sin(2.83 * t); hp += 1.1 * sin(2.83 * t - 0.6); cy += 8 * sin(2.39 * t);
      if (this.parp < 0) ojo *= 1 - max(0, 1 - abs(this.parp + 0.07) / 0.07);
      if (v.habla > 0.02) boca = max(boca, v.habla * (0.35 + 0.35 * sin(t * 21) * sin(t * 13.7)));
      // cola, orejas y casco: van detrás del cuerpo
      const a = this.ant; let vy = 0, vg = 0, vf = 0;
      if (a && dt > 0) { vy = (y - a.y) / dt; vg = (((v.giro + hy * 0.4 - a.g + 540) % 360) - 180) / dt; vf = hypot(v.x - a.x, v.z - a.z) / dt; }
      const ay = a && dt > 0 ? max(-60, min(60, (vy - a.vy) / dt)) : 0;
      this.ant = { x: v.x, z: v.z, y, g: v.giro + hy * 0.4, vy };
      const h = min(dt, 0.05);
      cy += this.muelle('cy', max(-500, min(500, -vg)) * 0.10, 90, 7, 55, h); cp += this.muelle('cp', -ay * 0.5 - min(4, vf) * 2, 110, 8, 45, h);
      const cy2 = this.muelle('cy2', cy, 70, 5.5, 60, h), cp2 = this.muelle('cp2', cp, 70, 5.5, 50, h), or = this.muelle('or', -ay * 0.6, 260, 11, 34, h), cas = max(0, this.muelle('cas', -ay * 0.0022, 420, 13, 0.14, h));
      const iq = 1 / Math.sqrt(max(sq, 0.05)), E = v.esc, oj = max(ojo, 0.04), ex = max(oj - 1, 0), pv = 1 / max(oj, 1) ** 0.75, bo = max(boca, 0.01);
      const L = [
        [v.x, y, v.z, v.pitch, v.roll, v.giro, E * iq, E * sq, E * iq], [0, 0, 0, tp * 0.35, tr * 0.35, ty * 0.35], [0, 0, 0, tp * 0.65, tr * 0.65, ty * 0.65], [0, 0, 0, hp, hr, hy],
        [0, 0, 0, -dp, dr, v.dy], [0, 0, 0, -ip, ir, v.iy], [0, 0, 0, -pdp, v.pdr, 0], [0, 0, 0, -pip, v.pir, 0], [0, 0, 0, cp, 0, cy], [0, 0, 0, cp2 * 0.7, 0, cy2 * 0.8],
        [0, v.cej, 0, 0, v.cejr, 0], [0, v.cej, 0, 0, -v.cejr, 0], [0, 0, 0, 0, -or, 0], [0, 0, 0, 0, or, 0], [0, v.casz + cas, 0, v.casp, v.casr, 0, v.casv, v.casv, v.casv],
        [0, ex * 0.022, 0, 0, 0, 0, 1 + ex * 0.18, oj, 1], [0, ex * 0.022, 0, 0, 0, 0, 1 + ex * 0.18, oj, 1], [v.px * 0.04, v.pz * 0.018, 0, 0, 0, 0, 1, pv, 1], [v.px * 0.04, v.pz * 0.018, 0, 0, 0, 0, 1, pv, 1],
        [0, 0, boca > 0.03 ? 0 : -0.03, 0, 0, 0, v.bocaw, bo, 1],
      ];
      for (let i = 0; i < B.length; i++) {
        const [, pa, piv] = B[i], q = L[i], pp = pa >= 0 ? B[pa][2] : [0, 0, 0];
        const m = trs(piv[0] - pp[0] + q[0], piv[1] - pp[1] + q[1], piv[2] - pp[2] + q[2], q[3], q[4], q[5], q[6] ?? 1, q[7] ?? 1, q[8] ?? 1);
        const g = pa >= 0 ? mul(this.mundo[pa], m) : m;
        this.mundo[i] = g;
        for (let k = 0; k < 12; k++) this.mats[i * 16 + k] = g[k];
        for (let k = 0; k < 4; k++) this.mats[i * 16 + 12 + k] = g[12 + k] - g[k] * piv[0] - g[4 + k] * piv[1] - g[8 + k] * piv[2];
      }
    }
    /** Punto del mundo pegado a un hueso (para lo que lleva en la mano o los bocadillos). */
    en(hueso, d = [0, 0, 0]) { return punto(this.mundo[this.datos.huesos.findIndex((h) => h[0] === hueso)], d); }
    // --- gestos
    salta(alto = 0.5, dura = 0.55) { const y0 = this.v.y; return this.m(0, 0.12, { sq: 0.8 }, 'o').m(0.12, dura / 2, { y: y0 + alto, sq: 1.12 }, 'o').m(0.12 + dura / 2, dura / 2, { y: y0 }, 'i').m(0.12 + dura, 0.08, { sq: 0.82 }, 'o').m(0.2 + dura, 0.4, { sq: 1 }, 'elas'); }
    saluda() { this.m(0, 0.25, { dp: 165, dr: 22, hr: -8, boca: 0.5, cej: 0.02 }, 'back'); for (let i = 0; i < 5; i++) this.m(0.25 + i * 0.16, 0.16, { dr: i % 2 ? 24 : -8 }); return this.suelta(1.2, 0.35); }
    enfada(d = 1.4) { return this.m(0, 0.15, { cej: -0.028, cejr: 16, ojo: 0.72, tp: 10, dp: -28, ip: -28, dr: 30, ir: -30 }, 'back').suelta(d); }
    susto() { return this.m(0, 0.08, { ojo: 1.35, cej: 0.05, boca: 0.9, dp: 80, ip: 80, dr: 40, ir: -40, tp: -12 }, 'o').salta(0.35, 0.4).suelta(0.9); }
    sienta(d = 0.4) { return this.m(0, d, { y: this.v.y - 0.3 * this.v.esc, pdp: 84, pip: 84, pdr: 8, pir: -8, dp: 22, ip: 22, tp: -4 }, 'io'); }
    rie(d = 1.6) { this.m(0, 0.15, { boca: 0.8, bocaw: 1.2, ojo: 0.25, hp: -16, cej: 0.025 }); for (let i = 0; i < d / 0.13; i++) this.m(0.1 + i * 0.13, 0.13, { tp: i % 2 ? 9 : -3 }, 'lin'); return this.suelta(d); }
  }

  // ---------------------------------------------------------------- mallas
  // Vértice: posición (3 float) · uv en píxeles del atlas (2 float) · normal (3 float) · hueso (1 float).
  function malla(caras) {
    const n = caras.length, f = new Float32Array(n * 4 * 9), ix = new Uint16Array(n * 6);
    caras.forEach((c, k) => {
      const [a, b, , d] = c.p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0]; const l = hypot(nx, ny, nz) || 1; const s = c.s || 1; nx *= s / l; ny *= s / l; nz *= s / l;
      for (let i = 0; i < 4; i++) f.set([...c.p[i], c.uv[i][0], c.uv[i][1], nx, ny, nz, c.h || 0], (k * 4 + i) * 9);
      ix.set([0, 1, 2, 0, 2, 3].map((i) => k * 4 + i), k * 6);
    });
    return { f, ix, n: n * 6 };
  }
  function mallaNutria(datos, cual) {
    const v = datos.modelos[cual], caras = [], centro = {};
    for (let i = 0; i < v.length; i += 6) { const c = centro[v[i + 5]] || (centro[v[i + 5]] = [0, 0, 0, 0]); c[0] += v[i]; c[1] += v[i + 1]; c[2] += v[i + 2]; c[3]++; }
    for (let i = 0; i < v.length; i += 24) {
      const p = [], uv = []; for (let k = 0; k < 4; k++) { const o = i + k * 6; p.push([v[o], v[o + 1], v[o + 2]]); uv.push([v[o + 3], v[o + 4]]); }
      caras.push({ p, uv, h: v[i + 5], c: centro[v[i + 5]] });
    }
    // Las caras vienen con el orden de giro mezclado: la normal se pone hacia fuera de su caja (6 caras seguidas).
    const cajas = []; for (let i = 0; i < caras.length;) { const h = caras[i].h; let j = i; while (j < caras.length && caras[j].h === h && j - i < 6) j++; cajas.push([i, j]); i = j; }
    for (const [i, j] of cajas) {
      const c = [0, 0, 0]; let n = 0; for (let k = i; k < j; k++) for (const p of caras[k].p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; }
      for (let k = i; k < j; k++) { const q = caras[k], [a, b, m, d] = q.p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const o = [(a[0] + m[0]) / 2 - c[0] / n, (a[1] + m[1]) / 2 - c[1] / n, (a[2] + m[2]) / 2 - c[2] / n]; q.s = nn[0] * o[0] + nn[1] * o[1] + nn[2] * o[2] < 0 ? -1 : 1; }
    }
    return malla(caras);
  }
  /** Objeto hecho de cajas lisas: [[cx,cy,cz, ancho,alto,fondo, color], …] */
  function cajas(datos, lista) {
    const caras = [];
    for (const [x, y, z, w, h, d, col] of lista) {
      const uv = Array(4).fill(datos.color[col] || datos.color.gris), X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - d / 2, z + d / 2], P = (a, b, c) => [X[a], Y[b], Z[c]];
      for (const p of [[P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], [P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], [P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)], [P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], [P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), P(0, 1, 0)], [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)]]) caras.push({ p, uv });
    }
    return malla(caras);
  }
  /** Ítem del juego con grosor, píxel a píxel (como se ve en la mano). */
  function item(datos, nombre, tam = 0.6) {
    const s = datos.sprites[nombre], u = tam / 16, caras = [];
    const hay = (x, y) => s.filas[y] && s.filas[y][x] === '1';
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (hay(x, y)) {
      const a = (x - 8) * u, b = a + u, c = (7 - y) * u, d = c + u, z = u / 2, uv = Array(4).fill([s.x + x + 0.5, s.y + y + 0.5]);
      caras.push({ p: [[a, c, z], [b, c, z], [b, d, z], [a, d, z]], uv }, { p: [[b, c, -z], [a, c, -z], [a, d, -z], [b, d, -z]], uv });
      if (!hay(x - 1, y)) caras.push({ p: [[a, c, -z], [a, c, z], [a, d, z], [a, d, -z]], uv }); if (!hay(x + 1, y)) caras.push({ p: [[b, c, z], [b, c, -z], [b, d, -z], [b, d, z]], uv });
      if (!hay(x, y - 1)) caras.push({ p: [[a, d, z], [b, d, z], [b, d, -z], [a, d, -z]], uv }); if (!hay(x, y + 1)) caras.push({ p: [[a, c, -z], [b, c, -z], [b, c, z], [a, c, z]], uv });
    }
    return malla(caras);
  }

  // ---------------------------------------------------------------- GPU
  const NH = 20;
  const VS = (extra, cuerpo) => `#version 300 es
  layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec3 aNor; layout(location=3) in float aHue;
  uniform mat4 uH[${NH}]; uniform mat4 uM; uniform mat4 uVP; ${extra}
  void main(){ mat4 m = uM * uH[int(aHue + 0.5)]; vec3 p = (m * vec4(aPos, 1.0)).xyz; vec3 n = mat3(m) * aNor; n = length(n) > 0.0 ? normalize(n) : vec3(0.0, 1.0, 0.0); ${cuerpo} gl_Position = uVP * vec4(p, 1.0); }`;
  const FS_SUELTA = `#version 300 es
  precision highp float; in vec2 vUv; in vec3 vN; in vec3 vP; uniform sampler2D uTex; uniform float uSombra; uniform vec3 uLuz; uniform vec3 uBorde; uniform float uFlash; out vec4 o;
  void main(){
    if (uSombra > 0.0) { float r = length(vUv); o = vec4(0.0, 0.0, 0.0, uSombra * smoothstep(1.0, 0.25, r)); return; }
    vec4 t = texture(uTex, vUv); if (t.a < 0.5) discard;
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); vec3 c = pow(t.rgb, vec3(2.2)); // cara plana, siempre hacia quien mira
    float d = max(dot(n, normalize(uLuz)), 0.0), a = n.y * 0.5 + 0.5, b = pow(1.0 - max(n.z, 0.0), 3.0) * max(n.y * 0.6 + 0.4, 0.0);
    c = c * (mix(vec3(0.24, 0.30, 0.33), vec3(0.62, 0.68, 0.70), a) + vec3(1.0, 0.94, 0.84) * d * 0.72) + uBorde * b * 0.22;
    c = mix(c, vec3(1.0, 0.95, 0.6), uFlash);
    o = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
  }`;
  function programa(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const c = {}; p.u = (n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(p, n))); return p;
  }
  function subir(gl, m, atlas) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const f = m.f.slice(); for (let i = 0; i < f.length; i += 9) { f[i + 3] /= atlas[0]; f[i + 4] /= atlas[1]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
    for (const [l, n, o] of [[0, 3, 0], [1, 2, 12], [2, 3, 20], [3, 1, 32]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, n: m.n };
  }
  function textura(gl, img, srgb) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    for (const [k, v] of [[gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  const cargas = {};
  function cargar(base = '/assets/nutrias/') {
    return cargas[base] || (cargas[base] = Promise.all([
      fetch(base + 'nutrias.json').then((r) => { if (!r.ok) throw new Error('nutrias'); return r.json(); }),
      fetch(base + 'nutrias.png').then((r) => r.blob()).then((b) => createImageBitmap(b)),
    ]).then(([datos, img]) => ({ datos, img })));
  }

  /** Bocadillos con letra de píxel encima del lienzo. */
  function bocadillos(canvas) {
    const capa = document.createElement('div'); capa.className = 'nut-capa'; capa.setAttribute('aria-hidden', 'true');
    canvas.parentElement.appendChild(capa);
    const vivos = new Map();
    return {
      di(quien, texto, dura = 1.6, clase = '') {
        const ant = vivos.get(quien); if (ant) ant.el.remove();
        const el = document.createElement('span'); el.className = 'nut-voz ' + clase; el.textContent = texto; capa.appendChild(el);
        const v = { el, hasta: performance.now() + dura * 1000 }; vivos.set(quien, v);
        setTimeout(() => { if (vivos.get(quien) === v) { el.remove(); vivos.delete(quien); } }, dura * 1000 + 50); // aunque el dibujo esté en pausa
      },
      coloca(quien, x, y, w, h) { // en coordenadas de recorte (-1..1)
        const v = vivos.get(quien); if (!v) return;
        if (performance.now() > v.hasta) { v.el.remove(); vivos.delete(quien); return; }
        const m = (v.ancho || (v.ancho = v.el.offsetWidth)) / 2 + 6; // sin salirse por los lados
        const px = canvas.offsetLeft + Math.max(m, Math.min(w - m, (x * 0.5 + 0.5) * w)), py = canvas.offsetTop + (0.5 - y * 0.5) * h;
        v.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
      },
      hay: () => vivos.size > 0,
    };
  }

  // ================================================================ gigantes en el lobby
  const FRASES = {
    bubu: ['¡Eh!', '¡Sin tocar!', 'Estoy trabajando', '¿Tienes cita?', '¡El traje no!'], tofu: ['¡Jaja!', '¡Otra vez!', '¿Un salmón?', '¡Yo no he sido!', '¡Casco puesto!'],
  };
  async function enMundo({ gl, canvas, fsEscena, base, centro, techo, medio }) {
    const { datos, img } = await cargar(base);
    const prog = programa(gl, VS('uniform mat4 uLuzVP; out vec2 vUv; out vec3 vTin; out vec3 vN; out vec3 vP; out vec4 vSom; out float vAo; flat out int vTipo; out float vLuzB;',
      'vUv = aUv; vTin = vec3(1.0); vN = n; vP = p; vAo = 1.0; vTipo = 0; vLuzB = 0.42; vSom = uLuzVP * vec4(p + n * 0.6, 1.0);'), fsEscena);
    const tex = textura(gl, img, true);
    const TALLA = 14, calma = quieto();
    // El lomo de cada templo: 0 sur, 1 este, 2 norte, 3 oeste (la dirección en que mira la cámara cuando lo tiene delante).
    const sitio = (lado, u) => { const a = (lado * PI) / 2; return [sin(a) * medio + cos(a) * u, cos(a) * medio - sin(a) * u]; };
    const N = { bubu: new Nutria(datos, 'bubu'), tofu: new Nutria(datos, 'tofu') };
    const vao = { bubu: subir(gl, mallaNutria(datos, 'bubu'), datos.atlas), tofu: subir(gl, mallaNutria(datos, 'tofu'), datos.atlas) };
    const voz = bocadillos(canvas);
    let lado = -1, t = 0, prox = 3, dormida = false, ultimaVida = performance.now(), enSalto = 0, VPult = null, tam = [1, 1], camG = 0;
    const vida = () => { ultimaVida = performance.now(); };
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'wheel', 'touchstart']) addEventListener(e, vida, { passive: true });
    const lateral = (n) => { const a = (lado * PI) / 2; return n.v.x * TALLA * cos(a) - n.v.z * TALLA * sin(a); };
    const pasea = (n, u, vel, fn) => { const [x, z] = sitio(lado, u); return n.ir(x / TALLA, z / TALLA, vel, fn); };
    const mira = (n, dura = 0.35, extra = 0) => { const g = camG / RAD + extra; n.m(0, dura, { giro: n.v.giro + ((g - n.v.giro + 540) % 360) - 180 }); };
    const Y = techo / TALLA;
    function coloca(l) { lado = l; for (const [k, u] of [['bubu', -7], ['tofu', 8]]) { const [x, z] = sitio(l, u); Object.assign(N[k].v, { x: x / TALLA, z: z / TALLA, y: Y, giro: (l * 90) }); } }
    function salto(l) {
      lado = l; dormida = false; enSalto = t + 2.6;
      for (const [k, u, e] of [['tofu', 8, 0], ['bubu', -7, 0.45]]) {
        const n = N[k]; n.para().destino = null; n.suelta(0, 0.1); const [x, z] = sitio(l, u); const X = x / TALLA, Z = z / TALLA, g = atan2(X - n.v.x, Z - n.v.z) / RAD;
        n.m(e, 0.2, { giro: n.v.giro + ((g - n.v.giro + 540) % 360) - 180, sq: 0.72, dp: -50, ip: -50 }, 'o');
        n.m(e + 0.25, 1.15, { x: X, z: Z }, 'lin').m(e + 0.25, 0.575, { y: Y + 2.6, sq: 1.1, dp: 150, ip: 150, boca: 0.8, pdp: 40, pip: -30 }, 'o').m(e + 0.825, 0.575, { y: Y }, 'i');
        n.m(e + 1.4, 0.07, { sq: 0.68, dp: 30, ip: 30, pdp: 0, pip: 0 }, 'o').m(e + 1.47, 0.5, { sq: 1, dp: 0, ip: 0, boca: 0 }, 'elas').luego(e + 1.6, () => mira(n));
      }
      if (random() < 0.5) voz.di('tofu', '¡Yujuuu!', 1.4);
    }
    function pelea() {
      const b = N.bubu, f = N.tofu, ub = lateral(b), s = ub > lateral(f) ? -1 : 1; prox = t + 7;
      mira(b); f.enfada(0.8); voz.di('tofu', '¡A por ti!', 1.1);
      pasea(f, max(-17, min(17, ub + s * 6)), 2.6, () => {
        mira(f, 0.1, -s * 80); f.m(0, 0.1, { dp: 130, tp: -14 }, 'o').m(0.12, 0.09, { dp: 40, tp: 24 }, 'i').suelta(0.5);
        b.luego(0.18, () => { voz.di('bubu', '¡Bonk!', 0.9, 'grito'); b.m(0, 0.07, { sq: 0.6, ojo: 1.3, boca: 0.8 }, 'o').m(0.07, 0.6, { sq: 1 }, 'elas').suelta(0.7); });
        b.luego(1.1, () => { b.enfada(1.6); voz.di('bubu', '¡Tofu!', 1.2, 'grito'); });
        f.luego(1.3, () => { f.susto(); }); f.luego(1.9, () => pasea(f, -s * 0 + (ub > 0 ? -14 : 14), 3.2, () => { mira(f); f.rie(1.4); }));
        b.luego(2.1, () => pasea(b, ub > 0 ? -4 : 4, 2.4, () => { mira(b); b.enfada(1.2); }));
      });
    }
    function siesta() { dormida = true; const f = N.tofu; f.para().destino = null; f.suelta(0, 0.2); mira(f); f.luego(0.3, () => { f.sienta(0.5); f.m(0.4, 0.8, { ojo: 0, hp: 26, hr: 8, dp: 10, ip: 10 }); }); zeta(); }
    function zeta() { if (!dormida) return; voz.di('tofu', uno(['z', 'zZ', 'Zzz']), 1.5, 'zeta'); N.tofu.luego(1.9, zeta); }
    function despierta() { dormida = false; const f = N.tofu; f.para(); f.suelta(0, 0.15).m(0, 0.15, { y: Y }); f.luego(0.16, () => { f.susto(); voz.di('tofu', '¡¿Eh?!', 1.1, 'grito'); }); prox = t + 3; }
    function guion() {
      if (dormida || calma) return;
      const r = random();
      if (r < 0.34) { const k = uno(['bubu', 'tofu']), n = N[k], u = entre(-14, 14); pasea(n, u, k === 'tofu' ? entre(1, 2) : entre(0.7, 1.2), () => mira(n)); prox = t + entre(3, 6); }
      else if (r < 0.52) { const n = N[uno(['bubu', 'tofu'])]; mira(n); n.luego(0.3, () => n.saluda()); prox = t + entre(3, 5); }
      else if (r < 0.72) pelea();
      else if (r < 0.84) { const f = N.tofu; mira(f); f.salta(0.5).luego(0.75, () => f.salta(0.7)); f.m(0.3, 0.7, { casz: 0.5, casr: 180 }, 'o').m(1, 0.35, { casz: 0, casr: 360 }, 'i').m(1.36, 0.001, { casr: 0 }); prox = t + entre(3, 5); }
      else { const b = N.bubu; mira(b); b.m(0, 0.3, { hy: 34, px: 0.8 }).m(1, 0.5, { hy: -34, px: -0.8 }).suelta(2, 0.4); prox = t + entre(3, 5); }
    }
    function toca(k) {
      vida(); if (dormida && k === 'tofu') return despierta();
      if (enSalto > t) return; const n = N[k]; n.para().destino = null; n.suelta(0, 0.08).m(0, 0.08, { y: Y }); mira(n, 0.15); voz.di(k, uno(FRASES[k]), 1.4); prox = t + 3;
      n.luego(0.1, () => { if (k === 'bubu') { n.susto(); n.luego(1.3, () => n.enfada(1)); } else if (random() < 0.5) { n.rie(1.5); n.salta(0.4); } else { n.salta(0.9, 0.7).m(0.15, 0.65, { giro: n.v.giro + 360 }).suelta(1); } });
    }
    // Pulsarlas: solo cuenta un toque corto, para no estorbar al arrastre de la isla.
    const cerca = (e) => {
      if (!VPult) return null; const r = canvas.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * 2 - 1, my = 1 - ((e.clientY - r.top) / r.height) * 2; let mejor = null, d0 = 1;
      for (const k of ['bubu', 'tofu']) { const v = N[k].v, q = punto(VPult, [v.x * TALLA - 0, (v.y + 0.75) * TALLA, v.z * TALLA]); if (q[3] <= 0) continue; const alto = (0.95 * TALLA * 3.1) / q[3], dx = ((q[0] / q[3] - mx) * r.width) / r.height / alto, dy = (q[1] / q[3] - my) / alto, d = hypot(dx * 1.5, dy); if (d < d0) { d0 = d; mejor = k; } }
      return mejor;
    };
    let baja = null;
    canvas.addEventListener('pointerdown', (e) => { baja = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', (e) => { if (!baja || hypot(e.clientX - baja.x, e.clientY - baja.y) > 6 || performance.now() - baja.t > 350) return; const k = cerca(e); if (k) toca(k); });
    if (matchMedia('(hover: hover)').matches) canvas.addEventListener('pointermove', (e) => { if (!e.buttons) canvas.style.cursor = cerca(e) ? 'pointer' : ''; });

    return {
      nutrias: N,
      dibuja({ dt, VP, LVP, giro, comunes, uniformes }) {
        t += dt; camG = giro; VPult = VP; tam = [canvas.clientWidth, canvas.clientHeight];
        const l = ((Math.round(giro / (PI / 2)) % 4) + 4) % 4;
        if (lado < 0) coloca(l);
        else if (l !== lado && enSalto < t && abs(((giro / (PI / 2)) % 1 + 1.5) % 1 - 0.5) < 0.42) { if (calma) coloca(l); else salto(l); }
        if (!calma) {
          const parado = performance.now() - ultimaVida;
          if (!dormida && parado > 45000 && enSalto < t) siesta(); else if (dormida && parado < 500) despierta();
          if (t > prox && enSalto < t) { prox = t + 4; guion(); }
        }
        gl.useProgram(prog); comunes(prog); uniformes(prog);
        gl.uniformMatrix4fv(prog.u('uVP'), false, VP); gl.uniformMatrix4fv(prog.u('uLuzVP'), false, LVP);
        gl.uniformMatrix4fv(prog.u('uM'), false, [TALLA, 0, 0, 0, 0, TALLA, 0, 0, 0, 0, TALLA, 0, 0, 0, 0, 1]);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const k of ['bubu', 'tofu']) {
          const n = N[k]; n.avanza(dt); gl.uniformMatrix4fv(prog.u('uH'), false, n.mats); gl.bindVertexArray(vao[k].vao); gl.drawElements(gl.TRIANGLES, vao[k].n, gl.UNSIGNED_SHORT, 0);
          const q = punto(VP, [n.v.x * TALLA, (n.v.y + 1.75) * TALLA, n.v.z * TALLA]); voz.coloca(k, q[0] / q[3], q[1] / q[3], tam[0], tam[1]);
        }
      },
    };
  }

  // ================================================================ escenas sueltas
  /** Monta una escena en su propio lienzo transparente. acto: nombre en DXNutrias.actos. Devuelve el mando del acto. */
  async function escena(canvas, acto, opciones = {}) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('sin-webgl2');
    const { datos, img } = await cargar(opciones.base);
    const prog = programa(gl, VS('out vec2 vUv; out vec3 vN; out vec3 vP;', 'vUv = aUv; vN = n; vP = p;'), FS_SUELTA), tex = textura(gl, img, false);
    const voz = bocadillos(canvas), cosas = [], geos = {}, calma = quieto();
    const plano = subir(gl, malla([{ p: [[-1, 0, 1], [1, 0, 1], [1, 0, -1], [-1, 0, -1]], uv: [[-1, -1], [1, -1], [1, 1], [-1, 1]] }]), [1, 1]);
    const UNO = new Float32Array(NH * 16); for (let i = 0; i < NH; i++) UNO.set(IDENT, i * 16);
    const S = {
      datos, voz, cosas, calma, t: 0, opciones, cam: new Pista({ x: 0, y: 0.75, z: 0, d: 5, i: 7, g: 0 }), alPaso: null, canvas,
      nutria(cual, x = 0, z = 0, giro = 0) { const n = new Nutria(datos, cual); Object.assign(n.v, { x, z, giro }); n.geo = geos[cual] || (geos[cual] = subir(gl, mallaNutria(datos, cual), datos.atlas)); cosas.push(n); return n; },
      /** Objeto: lista de cajas o { item }. Canales x,y,z,rx,ry,rz,s,flash. `sigue` lo pega a la mano de alguien. */
      objeto(que, v = {}) { const o = new Pista({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, flash: 0, sombra: 0.3, ...v }); const k = JSON.stringify(que); o.geo = geos[k] || (geos[k] = subir(gl, Array.isArray(que) ? cajas(datos, que) : item(datos, que.item, que.tam), datos.atlas)); o.obj = true; cosas.push(o); return o; },
      quita(o) { const i = cosas.indexOf(o); if (i >= 0) cosas.splice(i, 1); },
    };
    const mando = (DXNutrias.actos[acto] || (() => ({})))(S) || {};
    let raf = 0, ant = 0, visible = true, parada = false, VP = null;
    function frame(ms) {
      raf = 0; if (parada || !visible || document.hidden) { ant = 0; return; }
      const dt = ant ? min(0.05, (ms - ant) / 1000) : 0.016; ant = ms; S.t += dt;
      const esc = min(devicePixelRatio || 1, 2), w = max(2, Math.round(canvas.clientWidth * esc)), h = max(2, Math.round(canvas.clientHeight * esc));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      S.cam.avanza(dt); if (S.alPaso) S.alPaso(dt); for (const c of [...cosas]) c.avanza(dt);
      const c = S.cam.v, asp = w / h, f = 1 / Math.tan(0.24), gi = c.g * RAD, inc = c.i * RAD, d = c.d * (asp < (opciones.aspecto || 1.6) ? (opciones.aspecto || 1.6) / asp : 1);
      const P = new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.02, -1, 0, 0, -0.4, 0]);
      const V = mul(mul(trs(0, 0, -d, 0, 0, 0, 1, 1, 1), trs(0, 0, 0, inc / RAD, 0, 0, 1, 1, 1)), mul(trs(0, 0, 0, 0, 0, -gi / RAD, 1, 1, 1), trs(-c.x, -c.y, -c.z, 0, 0, 0, 1, 1, 1)));
      VP = mul(P, V);
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog); gl.uniformMatrix4fv(prog.u('uVP'), false, VP); gl.uniform1i(prog.u('uTex'), 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform3f(prog.u('uLuz'), 0.45, 0.8, 0.65); gl.uniform3fv(prog.u('uBorde'), opciones.borde || [0.22, 0.84, 0.70]);
      // sombras de contacto en el suelo
      gl.uniformMatrix4fv(prog.u('uH'), false, UNO); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(plano.vao);
      for (const o of cosas) { const v = o.v, alto = max(0, v.y), r = (o.obj ? 0.32 * v.s : 0.42 * v.esc) * (o.radio || 1); const s = (o.obj ? v.sombra : 0.42) * max(0, 1 - alto * 0.7); if (s < 0.02) continue; gl.uniform1f(prog.u('uSombra'), s); gl.uniformMatrix4fv(prog.u('uM'), false, trs(v.x, 0.002, v.z, 0, 0, 0, r, 1, r)); gl.drawElements(gl.TRIANGLES, plano.n, gl.UNSIGNED_SHORT, 0); }
      gl.uniform1f(prog.u('uSombra'), 0); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      for (const o of cosas) {
        if (o.obj) { const v = o.v; let m = trs(v.x, v.y, v.z, v.rx, v.ry, v.rz, v.s, v.s, v.s); if (o.sigue) { const [n, h2] = o.sigue; m = mul(n.mundo[datos.huesos.findIndex((q) => q[0] === h2)], m); } gl.uniformMatrix4fv(prog.u('uM'), false, m); gl.uniformMatrix4fv(prog.u('uH'), false, UNO); gl.uniform1f(prog.u('uFlash'), v.flash); if (v.s < 0.01) continue; }
        else { gl.uniformMatrix4fv(prog.u('uM'), false, IDENT); gl.uniformMatrix4fv(prog.u('uH'), false, o.mats); gl.uniform1f(prog.u('uFlash'), o.flash || 0); const q = punto(VP, [o.v.x, o.v.y + 1.62 * o.v.esc, o.v.z]); voz.coloca(o.cual, q[0] / q[3], q[1] / q[3], canvas.clientWidth, canvas.clientHeight); }
        gl.bindVertexArray(o.geo.vao); gl.drawElements(gl.TRIANGLES, o.geo.n, gl.UNSIGNED_SHORT, 0);
      }
      if (!calma || S.t < 1.2) pedir();
    }
    const pedir = () => { if (!raf && !parada) raf = requestAnimationFrame(frame); };
    const ojo = new IntersectionObserver((l) => {
      visible = l[l.length - 1].isIntersecting;
      if (canvas.isConnected) return pedir();
      parada = true; ojo.disconnect(); const f = gl.getExtension('WEBGL_lose_context'); if (f) f.loseContext(); // quitado de la página
    });
    ojo.observe(canvas);
    document.addEventListener('visibilitychange', pedir); addEventListener('resize', pedir);
    canvas.addEventListener('click', (e) => {
      if (!VP) return; const r = canvas.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * 2 - 1, my = 1 - ((e.clientY - r.top) / r.height) * 2; let mejor = null, d0 = 0.75;
      for (const o of cosas) if (!o.obj) { const q = punto(VP, [o.v.x, o.v.y + 0.75, o.v.z]), d = hypot(((q[0] / q[3] - mx) * r.width) / r.height, q[1] / q[3] - my); if (d < d0) { d0 = d; mejor = o; } }
      if (mejor && mando.toca) mando.toca(mejor); pedir();
    });
    pedir();
    return Object.assign(mando, { escena: S, pausar(v) { parada = Boolean(v); ant = 0; pedir(); }, pedir });
  }

  const DXNutrias = (window.DXNutrias = { cargar, enMundo, escena, Nutria, actos: {}, util: { entre, uno, quieto } });
})();
