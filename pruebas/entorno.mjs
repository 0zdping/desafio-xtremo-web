// Banco de pruebas de la web: ejecuta las Functions de verdad (functions/ y backend/lib) con una base
// de datos en memoria hecha con las migraciones reales. No instala nada, no usa la red y no toca
// producción: cualquier petición a fuera que no esté simulada hace fallar la prueba.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ORIGEN = 'https://desafioxtremo.site';
const MAX_PARAMS = 100; // el tope real de D1 por consulta

// ------------------------------------------------------------------ D1

class Consulta {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) {
    if (params.length > MAX_PARAMS) throw new Error(`D1_ERROR: too many SQL variables (${params.length})`);
    if (params.some((p) => p === undefined)) throw new Error(`D1_TYPE_ERROR: undefined en ${this.sql.slice(0, 80)}`);
    return new Consulta(this.db, this.sql, params.map((p) => (typeof p === 'boolean' ? Number(p) : p)));
  }
  #hacer() {
    const st = this.db.prepare(this.sql);
    if (st.columns().length) {
      const results = st.all(...this.params).map((f) => ({ ...f }));
      return { results, success: true, meta: { rows_read: results.length, rows_written: 0, changes: 0 } };
    }
    const r = st.run(...this.params);
    return { results: [], success: true, meta: { rows_read: 0, rows_written: Number(r.changes), changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async all() { return this.#hacer(); }
  async run() { return this.#hacer(); }
  async first(col) { const f = this.#hacer().results[0] || null; return f && col ? f[col] : f; }
  ahora() { return this.#hacer(); }
}

export function crearBase() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const dir = path.join(RAIZ, 'backend', 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    try { db.exec(readFileSync(path.join(dir, f), 'utf8')); } catch (e) { throw new Error(`Migración ${f}: ${e.message}`); }
  }
  return db;
}

export function crearEntorno(extra = {}) {
  const db = crearBase();
  const env = {
    DB: {
      prepare: (sql) => new Consulta(db, sql),
      async batch(lista) {
        db.exec('BEGIN');
        try { const r = lista.map((c) => c.ahora()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    },
    DISCORD_CLIENT_ID: 'app-de-prueba',
    DISCORD_CLIENT_SECRET: 'secreto-de-prueba',
    DISCORD_REDIRECT_URI: `${ORIGEN}/api/auth/callback`,
    ...extra,
  };
  return { env, db, sql: (q, ...p) => db.prepare(q).all(...p).map((f) => ({ ...f })) };
}

// ------------------------------------------------------------------ caché de borde y red

const guardado = new Map();
globalThis.caches = {
  default: {
    async match(r) { const x = r.method === 'GET' && guardado.get(r.url); return x ? x.clone() : undefined; },
    async put(r, res) { guardado.set(r.url, res.clone()); },
    async delete(r) { return r.method === 'GET' && guardado.delete(r.url); },
  },
};
export const vaciarCache = () => guardado.clear();

let respondedores = [];
export const llamadas = [];
/** Simula la red: (url, opciones) => Response, o nada si no es cosa suya. */
export function simularRed(...fns) { respondedores = fns; llamadas.length = 0; }
globalThis.fetch = async (url, opciones = {}) => {
  llamadas.push({ url: String(url), metodo: opciones.method || 'GET', cuerpo: opciones.body, cabeceras: opciones.headers });
  for (const f of respondedores) { const r = await f(String(url), opciones); if (r) return r; }
  throw new Error(`Petición a la red sin simular: ${url}`);
};
export const json = (datos, status = 200) => new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json' } });

// ------------------------------------------------------------------ rutas

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.js') ? [p] : []; });
}

/** Las rutas de functions/, como las monta Cloudflare Pages: [param] y las fijas por delante. */
export const RUTAS = archivos(path.join(RAIZ, 'functions'))
  .filter((f) => path.basename(f) !== '_middleware.js')
  .map((archivo) => {
    const ruta = '/' + path.relative(path.join(RAIZ, 'functions'), archivo).replace(/\\/g, '/').replace(/\.js$/, '').replace(/(^|\/)index$/, '');
    const nombres = [];
    const re = new RegExp('^' + ruta.replace(/\[(\w+)\]/g, (_, n) => { nombres.push(n); return '([^/]+)'; }) + '/?$');
    return { ruta, archivo, nombres, re };
  })
  .sort((a, b) => a.nombres.length - b.nombres.length);

export const cargar = (archivo) => import(pathToFileURL(archivo).href);
const middleware = await cargar(path.join(RAIZ, 'functions', 'api', '_middleware.js'));

/** Una petición como la haría un navegador. Devuelve la Response con .datos ya leído si es JSON. */
export async function pedir(env, metodo, ruta, { cuerpo, texto, galletas = {}, cabeceras = {}, ip = '203.0.113.7' } = {}) {
  const url = new URL(ruta, ORIGEN);
  const r = RUTAS.find((x) => x.re.test(url.pathname));
  if (!r) throw new Error(`No hay ruta para ${url.pathname}`);
  const mod = await cargar(r.archivo);
  const fn = mod[`onRequest${metodo[0]}${metodo.slice(1).toLowerCase()}`] || mod.onRequest;
  if (!fn) return new Response(null, { status: 405 });
  const h = new Headers({ 'cf-connecting-ip': ip, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0', ...cabeceras });
  const cookie = Object.entries(galletas).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  if (cookie) h.set('cookie', cookie);
  const request = new Request(url, { method: metodo, headers: h, body: texto !== undefined ? texto : cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined });
  const pendientes = [];
  const context = { request, env, params: {}, waitUntil: (p) => pendientes.push(p), data: {} };
  const m = r.re.exec(url.pathname);
  r.nombres.forEach((n, i) => { context.params[n] = decodeURIComponent(m[i + 1]); });
  const res = url.pathname.startsWith('/api/')
    ? await middleware.onRequest({ ...context, next: () => fn(context) })
    : await fn(context);
  await Promise.all(pendientes);
  if (/json/.test(res.headers.get('content-type') || '')) res.datos = await res.clone().json();
  return res;
}

// ------------------------------------------------------------------ personas

const { createSession, SESSION_COOKIE } = await cargar(path.join(RAIZ, 'backend', 'lib', 'session.js'));
let siguiente = 0;

/** Alguien con la sesión iniciada. opciones: enDiscord, rango (nombre), passkey ('sin' | 'antigua' | 'fresca'), vinculo (nick). */
export async function persona(m, nombre, { enDiscord = true, rango, passkey = 'sin', vinculo } = {}) {
  const id = String(900000000000000000n + BigInt(++siguiente));
  m.db.prepare('INSERT INTO users (id, username, en_discord) VALUES (?, ?, ?)').run(id, nombre, enDiscord ? 1 : 0);
  if (rango) {
    const r = m.db.prepare('INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = ?').run(id, rango);
    if (!r.changes) throw new Error(`No existe el rango ${rango}`);
  }
  if (vinculo) m.db.prepare('INSERT INTO mc_vinculos (user_id, nombre, nombre_lower, uuid, premium) VALUES (?, ?, ?, ?, 0)').run(id, vinculo, vinculo.toLowerCase(), crypto.randomUUID());
  const s = await createSession(m.env, { id, username: nombre, avatar: null });
  if (passkey !== 'sin') {
    const t = Math.floor(Date.now() / 1000);
    m.db.prepare('UPDATE sesiones SET mfa_hasta = ?, mfa_ultima = ? WHERE user_id = ?').run(t + 3600, passkey === 'fresca' ? t : t - 3600, id);
  }
  const galletas = { [SESSION_COOKIE]: s.id };
  const pide = (metodo, ruta, op = {}) => pedir(m.env, metodo, ruta, {
    ...op, galletas: { ...galletas, ...op.galletas },
    cabeceras: { 'sec-fetch-site': 'same-origin', ...(metodo === 'GET' || op.sinCsrf ? {} : { 'x-csrf-token': s.csrf }), ...op.cabeceras },
  });
  return { id, nombre, galletas, csrf: s.csrf, pide: (metodo, r, cuerpo) => pide(metodo, r, metodo === 'GET' ? {} : { cuerpo }), get: (r, op) => pide('GET', r, op), post: (r, cuerpo, op) => pide('POST', r, { cuerpo, ...op }), patch: (r, cuerpo, op) => pide('PATCH', r, { cuerpo, ...op }), borrar: (r, cuerpo, op) => pide('DELETE', r, { cuerpo, ...op }) };
}
