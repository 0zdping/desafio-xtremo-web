// Mallador del Mundo vivo (Web Worker). Recibe el trozo real del lobby (volumen de bloques +
// paleta con las caras de cada modelo de Minecraft) y devuelve las mallas listas para la GPU:
// sólida/recortada y translúcida (agua, cristal). Además:
//  - recorta el lobby en redondo y le genera debajo una roca colgante (isla flotante),
//  - propaga la luz de los faroles y antorchas por el aire, como en el juego,
//  - calcula la oclusión ambiental de cada vértice.
// Corre fuera del hilo principal para que la página no se trabe con ~300.000 caras.
'use strict';

const VEC = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const PROF = 34; // bloques de roca colgante bajo la isla

self.onmessage = async (e) => {
  try {
    const { json, volumen } = e.data;
    const datos = await fetch(json).then((r) => r.json());
    const crudo = await fetch(volumen).then((r) => r.body.pipeThrough(new DecompressionStream('gzip'))).then((s) => new Response(s).arrayBuffer());
    mallar(datos, crudo);
  } catch (err) {
    self.postMessage({ error: String((err && err.message) || err) });
  }
};

// Ruido de valor 2D barato y determinista (para la forma de la roca).
function hash2(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function ruido(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * s(fx) + (c - a) * s(fz) + (a - b - c + d) * s(fx) * s(fz);
}

function mallar(datos, crudo) {
  const dv = new DataView(crudo);
  const magia = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magia !== 'DXV1') throw new Error('Formato de mundo desconocido');
  const W = dv.getInt32(4, true), H0 = dv.getInt32(8, true), D = dv.getInt32(12, true);
  const orig = new Uint16Array(crudo, 28, W * H0 * D);
  const est = datos.estados;
  const tintes = {};
  for (const [k, v] of Object.entries(datos.tintes)) tintes[k] = v;
  const porNombre = {};
  est.forEach((s, i) => { if (!(s.n in porNombre) && s.q.length) porNombre[s.n] = i; });
  const id = (...nombres) => { for (const n of nombres) if (porNombre[n] != null) return porNombre[n]; return 0; };
  const ROCA = { tierra: id('dirt', 'coarse_dirt', 'grass_block'), piedra: id('stone', 'andesite', 'cobblestone'), andesita: id('andesite', 'stone'),
    grava: id('gravel', 'stone'), cobble: id('cobblestone', 'mossy_cobblestone', 'stone'), musgo: id('mossy_cobblestone', 'cobblestone', 'stone') };
  const bedrock = porNombre.bedrock;

  // Recorte redondo con borde irregular.
  const R = Math.min(W, D) / 2 - 3;
  const radioBorde = new Float32Array(W * D);
  const dentro = new Uint8Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - W / 2, dz = z + 0.5 - D / 2, ang = Math.atan2(dz, dx);
    const borde = R - 4 + 2.2 * Math.sin(ang * 5 + 1.3) + 1.6 * Math.sin(ang * 11 + 0.4) + 1.1 * Math.sin(ang * 23);
    const r = Math.hypot(dx, dz);
    radioBorde[z * W + x] = r / borde;
    dentro[z * W + x] = r < borde ? 1 : 0;
  }

  // Volumen nuevo: la roca colgante debajo y el lobby encima.
  const H = H0 + PROF;
  const vol = new Uint16Array(W * H * D);
  for (let y = 0; y < H0; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    if (!dentro[z * W + x]) continue;
    let s = orig[y * D * W + z * W + x];
    if (s === bedrock) s = ROCA.piedra;
    vol[(y + PROF) * D * W + z * W + x] = s;
  }
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    if (!dentro[z * W + x]) continue;
    const t = radioBorde[z * W + x];
    const n = ruido(x * 0.09, z * 0.09) * 0.6 + ruido(x * 0.23 + 7, z * 0.23) * 0.4;
    let prof = Math.round(PROF * Math.pow(Math.max(0, 1 - t), 0.75) * (0.55 + 0.6 * n));
    if (hash2(x, z) > 0.985) prof += 4; // alguna punta suelta
    prof = Math.min(PROF, Math.max(1, prof));
    for (let k = 0; k < prof; k++) {
      const y = PROF - 1 - k;
      const h = hash2(x * 31 + y, z * 17 - y);
      let s;
      if (k < 3) s = ROCA.tierra;
      else if (k > prof - 3 && h < 0.5) s = ROCA.musgo;
      else if (h < 0.1) s = ROCA.grava;
      else if (h < 0.3) s = ROCA.andesita;
      else if (h < 0.38) s = ROCA.cobble;
      else s = ROCA.piedra;
      vol[y * D * W + z * W + x] = s;
    }
  }

  const opaco = est.map((s) => !!s.o);
  const agua = est.map((s) => !!s.w);
  const hoja = est.map((s) => /_leaves$/.test(s.n));
  const planta = est.map((s) => s.q.length > 0 && !s.o && s.q.every((q) => !q.c));
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D ? 0 : vol[y * D * W + z * W + x]);
  const op = (x, y, z) => opaco[at(x, y, z)];

  // Luz de bloques: se propaga por lo que no es opaco perdiendo 1 por bloque, como en el juego.
  const EMITE = { glowstone: 15, sea_lantern: 15, lantern: 15, jack_o_lantern: 15, shroomlight: 15, beacon: 15, campfire: 15,
    torch: 14, wall_torch: 14, soul_torch: 10, soul_wall_torch: 10, soul_lantern: 10, end_rod: 14, ochre_froglight: 15,
    verdant_froglight: 15, pearlescent_froglight: 15, candle: 3, magma_block: 3, lava: 15, sea_pickle: 6, glow_lichen: 7 };
  const emite = est.map((e) => EMITE[e.n] || 0);
  const luz = new Uint8Array(W * H * D);
  const fuentes = [];
  {
    const cola = [];
    for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const e = emite[at(x, y, z)];
      if (e) { const i = y * D * W + z * W + x; luz[i] = e; cola.push(i); if (e >= 10) fuentes.push(x + 0.5, y + 0.5, z + 0.5); }
    }
    for (let k = 0; k < cola.length; k++) {
      const i = cola[k], l = luz[i];
      if (l <= 1) continue;
      const x = i % W, z = ((i / W) | 0) % D, y = (i / (W * D)) | 0;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= H || nz >= D) continue;
        if (opaco[at(nx, ny, nz)]) continue;
        const j = ny * D * W + nz * W + nx;
        if (luz[j] < l - 1) { luz[j] = l - 1; cola.push(j); }
      }
    }
  }
  const luzEn = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D ? 0 : luz[y * D * W + z * W + x]);

  // Oclusión ambiental por vértice en caras pegadas al borde del bloque.
  function ao(x, y, z, dir, px, py, pz) {
    const n = VEC[dir];
    const ox = x + n[0], oy = y + n[1], oz = z + n[2];
    const sx = n[0] ? 0 : px < 8 ? -1 : 1, sy = n[1] ? 0 : py < 8 ? -1 : 1, sz = n[2] ? 0 : pz < 8 ? -1 : 1;
    let a, b, c;
    if (n[0]) { a = op(ox, oy + sy, oz); b = op(ox, oy, oz + sz); c = op(ox, oy + sy, oz + sz); }
    else if (n[1]) { a = op(ox + sx, oy, oz); b = op(ox, oy, oz + sz); c = op(ox + sx, oy, oz + sz); }
    else { a = op(ox + sx, oy, oz); b = op(ox, oy + sy, oz); c = op(ox + sx, oy + sy, oz); }
    const k = a && b ? 3 : (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);
    return [1, 0.72, 0.52, 0.36][k];
  }

  const solida = new Constructor(), trans = new Constructor();
  const BLANCO = [255, 255, 255];

  for (let y = 0; y < H; y++) {
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const s = vol[y * D * W + z * W + x];
        if (!s) continue;
        const e = est[s];
        for (const q of e.q) {
          if (q.c) {
            const v = VEC[q.c];
            const vecino = at(x + v[0], y + v[1], z + v[2]);
            if (opaco[vecino]) continue;
            if (hoja[s] && hoja[vecino]) continue;
            if (vecino === s && e.tr) continue;
          }
          // Normal: la de la cara; las plantas en cruz usan "arriba" para iluminarse como el follaje.
          let nx, ny, nz;
          if (planta[s]) { nx = 0; ny = 1; nz = 0; }
          else if (q.n) [nx, ny, nz] = VEC[q.n];
          else {
            const [a, b, c] = q.p;
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l; ny /= l; nz /= l;
          }
          const tinte = q.tint ? tintes[q.tint] : BLANCO;
          const nq = q.c ? VEC[q.c] : null;
          const lb = emite[s] ? 15 : nq ? luzEn(x + nq[0], y + nq[1], z + nq[2]) : luzEn(x, y, z);
          const tipo = hoja[s] || planta[s] ? 1 : emite[s] ? 3 : 0;
          const borde = q.n && q.c;
          const destino = e.tr ? trans : solida;
          const base = destino.nv;
          for (let i = 0; i < 4; i++) {
            const p = q.p[i];
            const k = borde ? ao(x, y, z, q.n, p[0], p[1], p[2]) : planta[s] ? 0.85 : 1;
            destino.vertice(x + p[0] / 16, y + p[1] / 16, z + p[2] / 16, q.uv[i][0], q.uv[i][1], tinte, tipo | (lb << 2), nx, ny, nz, k);
          }
          destino.quad(base);
        }
        if (agua[s]) caraAgua(x, y, z);
      }
    }
  }

  function caraAgua(x, y, z) {
    const arriba = agua[at(x, y + 1, z)];
    const h = arriba ? 1 : 14 / 16;
    const [u, v] = datos.agua;
    const t = tintes.water;
    const caras = [
      ['up', [[0, h, 0], [0, h, 1], [1, h, 1], [1, h, 0]]],
      ['north', [[1, h, 0], [1, 0, 0], [0, 0, 0], [0, h, 0]]],
      ['south', [[0, h, 1], [0, 0, 1], [1, 0, 1], [1, h, 1]]],
      ['west', [[0, h, 0], [0, 0, 0], [0, 0, 1], [0, h, 1]]],
      ['east', [[1, h, 1], [1, 0, 1], [1, 0, 0], [1, h, 0]]],
    ];
    const uvs = [[u, v], [u, v + 16], [u + 16, v + 16], [u + 16, v]];
    for (const [dir, pts] of caras) {
      const n = VEC[dir];
      const vec = at(x + n[0], y + n[1], z + n[2]);
      if (agua[vec] || opaco[vec]) continue;
      const lb = luzEn(x + n[0], y + n[1], z + n[2]);
      const base = trans.nv;
      for (let i = 0; i < 4; i++) trans.vertice(x + pts[i][0], y + pts[i][1], z + pts[i][2], uvs[i][0], uvs[i][1], t, 2 | (lb << 2), n[0], n[1], n[2], 1);
      trans.quad(base);
    }
  }

  // Partículas: luciérnagas alrededor de los faroles y polvo flotando sobre la plaza.
  const part = [];
  for (let i = 0; i < fuentes.length && part.length < 900; i += 3 * Math.max(1, Math.floor(fuentes.length / 3 / 120))) {
    for (let k = 0; k < 4; k++) part.push(fuentes[i] + (Math.random() - 0.5) * 9, fuentes[i + 1] + Math.random() * 5 - 1, fuentes[i + 2] + (Math.random() - 0.5) * 9, Math.random());
  }
  for (let k = 0; k < 500; k++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R * 0.85;
    part.push(W / 2 + Math.cos(a) * r, PROF + 4 + Math.random() * (H0 + 6), D / 2 + Math.sin(a) * r, 1 + Math.random());
  }
  const particulas = new Float32Array(part);

  const a = solida.cerrar(), b = trans.cerrar();
  const res = { tam: [W, H, D], suelo: PROF, atlas: datos.atlas, origen: datos.origen, solida: a, trans: b, particulas };
  self.postMessage(res, [a.vertices, a.indices, b.vertices, b.indices, particulas.buffer]);
}

// Vértice de 24 bytes: posición float32 x3 · uv uint16 x2 · tinte unorm8 x3 + datos (tipo en 2 bits:
// 0 normal, 1 se mece, 2 agua, 3 emite luz; luz de bloque en 4 bits) · normal snorm8 x3 + oclusión (0..127).
class Constructor {
  constructor() {
    this.buf = new ArrayBuffer(1 << 21);
    this.vistas();
    this.nv = 0;
    this.idx = new Uint32Array(1 << 16);
    this.ni = 0;
  }
  vistas() { this.f = new Float32Array(this.buf); this.u16 = new Uint16Array(this.buf); this.u8 = new Uint8Array(this.buf); this.i8 = new Int8Array(this.buf); }
  crecer() {
    const n = new ArrayBuffer(this.buf.byteLength * 2);
    new Uint8Array(n).set(this.u8);
    this.buf = n;
    this.vistas();
  }
  vertice(x, y, z, u, v, tinte, datos, nx, ny, nz, ao) {
    if ((this.nv + 1) * 24 > this.buf.byteLength) this.crecer();
    const o = this.nv * 24;
    this.f[o / 4] = x; this.f[o / 4 + 1] = y; this.f[o / 4 + 2] = z;
    this.u16[o / 2 + 6] = u; this.u16[o / 2 + 7] = v;
    this.u8[o + 16] = tinte[0]; this.u8[o + 17] = tinte[1]; this.u8[o + 18] = tinte[2]; this.u8[o + 19] = datos;
    this.i8[o + 20] = Math.round(nx * 127); this.i8[o + 21] = Math.round(ny * 127); this.i8[o + 22] = Math.round(nz * 127);
    this.i8[o + 23] = Math.round(ao * 127);
    this.nv++;
  }
  quad(b) {
    if (this.ni + 6 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx.set([b, b + 1, b + 2, b, b + 2, b + 3], this.ni);
    this.ni += 6;
  }
  cerrar() {
    return { vertices: this.buf.slice(0, this.nv * 24), indices: this.idx.slice(0, this.ni).buffer, n: this.ni };
  }
}
