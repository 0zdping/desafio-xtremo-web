// Mallador del Mundo vivo (Web Worker). Recibe el trozo real del lobby (volumen de bloques +
// paleta con las caras de cada modelo de Minecraft) y devuelve dos mallas listas para la GPU:
// sólida/recortada y translúcida (agua, cristal). Se ejecuta fuera del hilo principal para que
// la página no se trabe mientras se construyen unas 100.000 caras.
'use strict';

const SOMBRA = { up: 1, down: 0.5, north: 0.8, south: 0.8, west: 0.6, east: 0.6 };
const VEC = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };

self.onmessage = async (e) => {
  try {
    const { json, volumen } = e.data;
    const datos = await fetch(json).then((r) => r.json());
    const crudo = await fetch(volumen).then((r) => r.body.pipeThrough(new DecompressionStream('gzip'))).then((s) => new Response(s).arrayBuffer());
    mallar(datos, crudo);
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};

function mallar(datos, crudo) {
  const dv = new DataView(crudo);
  const magia = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magia !== 'DXV1') throw new Error('Formato de mundo desconocido');
  const W = dv.getInt32(4, true), H = dv.getInt32(8, true), D = dv.getInt32(12, true);
  const vol = new Uint16Array(crudo, 28, W * H * D);
  const est = datos.estados;
  const tintes = {};
  for (const [k, v] of Object.entries(datos.tintes)) tintes[k] = v.map((c) => c / 255);
  const opaco = est.map((s) => !!s.o);
  const agua = est.map((s) => !!s.w);
  const nombre = est.map((s) => s.n);
  const hoja = est.map((s) => /_leaves$/.test(s.n));
  const planta = est.map((s) => s.q.length > 0 && !s.o && s.q.every((q) => !q.c));

  // Recorte redondo con borde irregular: el trozo del lobby se ve como una isla flotante.
  const dentro = new Uint8Array(W * D);
  const R = Math.min(W, D) / 2 - 3;
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - W / 2, dz = z + 0.5 - D / 2, ang = Math.atan2(dz, dx);
    const borde = R - 4 + 2.2 * Math.sin(ang * 5 + 1.3) + 1.6 * Math.sin(ang * 11 + 0.4) + 1.1 * Math.sin(ang * 23);
    dentro[z * W + x] = Math.hypot(dx, dz) < borde ? 1 : 0;
  }
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D || !dentro[z * W + x] ? 0 : vol[y * D * W + z * W + x]);
  const op = (x, y, z) => opaco[at(x, y, z)];

  // Luz de bloques (glowstone, antorchas, faroles...): se propaga por el aire y lo que no es opaco
  // perdiendo 1 por bloque, como en el juego. De noche es lo que ilumina el lobby.
  const EMITE = { glowstone: 15, sea_lantern: 15, lantern: 15, jack_o_lantern: 15, shroomlight: 15, beacon: 15, campfire: 15,
    torch: 14, wall_torch: 14, soul_torch: 10, soul_wall_torch: 10, soul_lantern: 10, end_rod: 14, redstone_lamp: 0, ochre_froglight: 15,
    verdant_froglight: 15, pearlescent_froglight: 15, candle: 3, magma_block: 3, lava: 15, sea_pickle: 6, glow_lichen: 7 };
  const emite = est.map((e) => EMITE[e.n] || 0);
  const luz = new Uint8Array(W * H * D);
  {
    const cola = [];
    for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
      const e = emite[at(x, y, z)];
      if (e) { const i = y * D * W + z * W + x; luz[i] = e; cola.push(i); }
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

  const solida = new Constructor(), trans = new Constructor();

  // Oclusión ambiental por vértice para caras pegadas al borde del bloque (como el "smooth
  // lighting" del juego, en barato): cuenta bloques opacos alrededor de cada esquina.
  function ao(x, y, z, dir, px, py, pz) {
    const n = VEC[dir];
    const ox = x + n[0], oy = y + n[1], oz = z + n[2];
    const sx = n[0] ? 0 : px < 8 ? -1 : 1, sy = n[1] ? 0 : py < 8 ? -1 : 1, sz = n[2] ? 0 : pz < 8 ? -1 : 1;
    let a, b, c;
    if (n[0]) { a = op(ox, oy + sy, oz); b = op(ox, oy, oz + sz); c = op(ox, oy + sy, oz + sz); }
    else if (n[1]) { a = op(ox + sx, oy, oz); b = op(ox, oy, oz + sz); c = op(ox + sx, oy, oz + sz); }
    else { a = op(ox + sx, oy, oz); b = op(ox, oy + sy, oz); c = op(ox + sx, oy + sy, oz); }
    const k = a && b ? 3 : (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);
    return [1, 0.8, 0.65, 0.5][k];
  }

  for (let y = 0; y < H; y++) {
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const s = at(x, y, z);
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
          const tinte = q.tint ? tintes[q.tint] : null;
          let somb = 1;
          if (q.sombra !== false) {
            if (q.n) somb = SOMBRA[q.n];
            else {
              // Cara girada (plantas en cruz, etc.): sombra según su normal real.
              const [a, b, c] = q.p;
              const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
              const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
              const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
              const l = Math.hypot(nx, ny, nz) || 1;
              somb = 0.75 + 0.25 * Math.abs(ny / l);
            }
          }
          const borde = q.n && q.c;
          const nq = q.c ? VEC[q.c] : null;
          const lb = emite[s] ? 15 : nq ? luzEn(x + nq[0], y + nq[1], z + nq[2]) : luzEn(x, y, z);
          const flag = (hoja[s] || planta[s] ? 1 : 0) | (lb << 2);
          const destino = e.tr ? trans : solida;
          const base = destino.nv;
          for (let i = 0; i < 4; i++) {
            const p = q.p[i];
            let k = somb;
            if (borde) k *= ao(x, y, z, q.n, p[0], p[1], p[2]);
            const r = (tinte ? tinte[0] : 1) * k, g = (tinte ? tinte[1] : 1) * k, b = (tinte ? tinte[2] : 1) * k;
            destino.vertice(x + p[0] / 16, y + p[1] / 16, z + p[2] / 16, q.uv[i][0], q.uv[i][1], r, g, b, flag);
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
      if (agua[vec] || (dir !== 'up' && opaco[vec])) continue;
      if (dir === 'up' && opaco[vec]) continue;
      const k = SOMBRA[dir];
      const base = trans.nv;
      for (let i = 0; i < 4; i++) trans.vertice(x + pts[i][0], y + pts[i][1], z + pts[i][2], uvs[i][0], uvs[i][1], t[0] * k, t[1] * k, t[2] * k, 2 | (luzEn(x + n[0], y + n[1], z + n[2]) << 2));
      trans.quad(base);
    }
  }

  const a = solida.cerrar(), b = trans.cerrar();
  const res = { tam: [W, H, D], atlas: datos.atlas, origen: datos.origen, solida: a, trans: b };
  self.postMessage(res, [a.vertices, a.indices, b.vertices, b.indices]);
  return { hecho: true };
}

// Vértice de 20 bytes: posición float32 x3, uv uint16 x2, color unorm8 x4 (rgb con tinte,
// sombra y oclusión ya horneados; alfa = tipo: 0 normal, 1 se mece con el viento, 2 agua).
class Constructor {
  constructor() {
    this.buf = new ArrayBuffer(1 << 20);
    this.f = new Float32Array(this.buf);
    this.u16 = new Uint16Array(this.buf);
    this.u8 = new Uint8Array(this.buf);
    this.nv = 0;
    this.idx = new Uint32Array(1 << 16);
    this.ni = 0;
  }
  crecer() {
    const n = new ArrayBuffer(this.buf.byteLength * 2);
    new Uint8Array(n).set(this.u8);
    this.buf = n; this.f = new Float32Array(n); this.u16 = new Uint16Array(n); this.u8 = new Uint8Array(n);
  }
  vertice(x, y, z, u, v, r, g, b, tipo) {
    if ((this.nv + 1) * 20 > this.buf.byteLength) this.crecer();
    const o = this.nv * 20;
    this.f[o / 4] = x; this.f[o / 4 + 1] = y; this.f[o / 4 + 2] = z;
    this.u16[o / 2 + 6] = u; this.u16[o / 2 + 7] = v;
    this.u8[o + 16] = Math.min(255, r * 255); this.u8[o + 17] = Math.min(255, g * 255); this.u8[o + 18] = Math.min(255, b * 255); this.u8[o + 19] = tipo;
    this.nv++;
  }
  quad(b) {
    if (this.ni + 6 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx.set([b, b + 1, b + 2, b, b + 2, b + 3], this.ni);
    this.ni += 6;
  }
  cerrar() {
    return { vertices: this.buf.slice(0, this.nv * 20), indices: this.idx.slice(0, this.ni).buffer, n: this.ni };
  }
}
