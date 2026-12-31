// Pases de la tienda (Pase Xtremo y Pase Xtremo+): quién los tiene, cesta de Tebex, webhook y rol
// de Discord. Tablas en la migración 0027. Un pase vale para la edición en curso (EDICION).
//
// Ajustes que no son secretos (tabla tienda_ajustes, se cambian en Panel > Tienda):
//   abierta 0|1 · token_publico · paquete_xtremo · paquete_plus · paquete_mejora · rol_xtremo · rol_plus
// Secretos (Pages > Settings > Variables, nunca en la base ni en el panel):
//   TEBEX_PRIVADA (clave privada de la tienda) · TEBEX_WEBHOOK_SECRETO · DISCORD_BOT_TOKEN
import { d1Select, d1Run } from './db.js';
import { purgeEdgeCache } from './edgeCache.js';
import { DISCORD_GUILD_ID } from './promo.js';

export const EDICION = 'dx2';
export const PASES = {
  xtremo: { nombre: 'Pase Xtremo', centimos: 299 },
  plus: { nombre: 'Pase Xtremo+', centimos: 699 },
  // Quien ya tiene el Pase Xtremo paga solo la diferencia.
  mejora: { nombre: 'Mejora a Pase Xtremo+', centimos: 400 },
};
export const CLAVES = ['abierta', 'token_publico', 'paquete_xtremo', 'paquete_plus', 'paquete_mejora', 'rol_xtremo', 'rol_plus'];
const HEADLESS = 'https://headless.tebex.io/api';

export async function ajustesTienda(env) {
  const filas = await d1Select(env, `SELECT clave, valor FROM tienda_ajustes`).catch(() => []);
  return Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
}

/** ¿Se puede comprar? Hace falta abrirla en el panel y tener Tebex configurado del todo. */
export function lista(env, a) {
  return a.abierta === '1' && configurada(env, a);
}

/** Tebex enlazado del todo, esté o no abierta al público. */
export function configurada(env, a) {
  return Boolean(a.token_publico && a.paquete_xtremo && a.paquete_plus && env.TEBEX_PRIVADA && env.TEBEX_WEBHOOK_SECRETO);
}

/** Pase que dan unas compras activas: 'plus', 'xtremo' o null. La mejora solo cuenta con el pase base. */
export function paseDe(compras) {
  const t = new Set(compras.map((c) => c.pase));
  if (t.has('plus') || (t.has('mejora') && t.has('xtremo'))) return 'plus';
  return t.has('xtremo') ? 'xtremo' : null;
}

export async function paseDeNombre(env, nombre) {
  return paseDe(await d1Select(env, `SELECT pase FROM pases_compras WHERE nombre = ? COLLATE NOCASE AND edicion = ? AND estado = 'activa'`, [nombre, EDICION]));
}

/** Todos los que tienen pase ahora: [{ nombre, pase, mostrar, desde }], el más antiguo primero. */
export async function todosLosPases(env) {
  const filas = await d1Select(env, `SELECT nombre, pase, mostrar, created_at FROM pases_compras WHERE edicion = ? AND estado = 'activa' ORDER BY created_at, id`, [EDICION]).catch(() => []);
  const m = new Map();
  for (const f of filas) {
    const k = f.nombre.toLowerCase();
    if (!m.has(k)) m.set(k, { nombre: f.nombre, compras: [], mostrar: true, desde: f.created_at });
    const j = m.get(k);
    j.compras.push(f);
    if (!f.mostrar) j.mostrar = false;
  }
  return [...m.values()].map((j) => ({ nombre: j.nombre, pase: paseDe(j.compras), mostrar: j.mostrar, desde: j.desde })).filter((j) => j.pase);
}

export function purgarPases(context, nombre) {
  const o = new URL(context.request.url).origin;
  return purgeEdgeCache(context, [`${o}/api/tienda`, `${o}/api/launcher/pases`, `${o}/api/launcher/cosmeticos`, ...(nombre ? [`${o}/api/jugador/${nombre.toLowerCase()}`] : [])]);
}

// ------------------------------------------------------------------ Discord

/** Pone o quita los dos roles según el pase que tenga esa cuenta. Nunca rompe la compra: devuelve true si salió bien. */
export async function ponerRol(env, userId) {
  if (!userId || !env.DISCORD_BOT_TOKEN) return false;
  const a = await ajustesTienda(env);
  const filas = await d1Select(env, `SELECT pase FROM pases_compras WHERE user_id = ? AND edicion = ? AND estado = 'activa'`, [userId, EDICION]);
  const pase = paseDe(filas);
  let ok = true;
  for (const [p, rol] of [['xtremo', a.rol_xtremo], ['plus', a.rol_plus]]) {
    if (!/^\d{15,22}$/.test(rol || '')) continue;
    try {
      const res = await fetch(`https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID || DISCORD_GUILD_ID}/members/${userId}/roles/${rol}`, {
        method: pase === p ? 'PUT' : 'DELETE',
        headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'X-Audit-Log-Reason': 'Tienda: pase' },
      });
      if (!res.ok && !(res.status === 404 && pase !== p)) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok;
}

// ------------------------------------------------------------------ Tebex

async function tebex(ruta, cuerpo, auth) {
  const res = await fetch(`${HEADLESS}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(cuerpo),
  });
  const d = await res.json().catch(() => null);
  if (!res.ok || !d) throw new Error(`Tebex ${ruta.split('/')[1]}: ${res.status}`);
  return d.data || d;
}

/** Crea la cesta con el pase dentro y devuelve la dirección de pago de Tebex. */
export async function crearCesta(env, a, { pase, nombre, ip, custom, origen }) {
  const auth = `Basic ${btoa(`${a.token_publico}:${env.TEBEX_PRIVADA}`)}`;
  const cesta = await tebex(`/accounts/${encodeURIComponent(a.token_publico)}/baskets`, {
    username: nombre,
    ip_address: ip,
    complete_url: `${origen}/tienda?compra=ok`,
    cancel_url: `${origen}/tienda?compra=cancelada`,
    complete_auto_redirect: true,
    custom,
  }, auth);
  const con = await tebex(`/baskets/${encodeURIComponent(cesta.ident)}/packages`, { package_id: Number(a[`paquete_${pase}`]), quantity: 1 }, auth);
  const url = (con.links && con.links.checkout) || (cesta.links && cesta.links.checkout);
  // Solo se manda a la gente a Tebex, pase lo que pase con la respuesta.
  const host = url ? new URL(url).hostname : '';
  if (!/(^|\.)tebex\.io$/.test(host)) throw new Error('Tebex: dirección de pago no válida');
  return url;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** X-Signature = HMAC-SHA256(secreto, hex(SHA-256(cuerpo tal cual))). Comparación en tiempo constante. */
export async function firmaTebexValida(secreto, cuerpo, firma) {
  if (!secreto || !/^[0-9a-f]{64}$/i.test(firma || '')) return false;
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const f = Uint8Array.from(firma.match(/../g), (x) => parseInt(x, 16));
  return crypto.subtle.verify('HMAC', k, f, enc.encode(hex(await crypto.subtle.digest('SHA-256', enc.encode(cuerpo)))));
}

const NICK = /^[A-Za-z0-9_]{3,16}$/;
const ESTADOS = { 'payment.refunded': 'reembolsada', 'payment.dispute.opened': 'disputa', 'payment.dispute.lost': 'reembolsada', 'payment.dispute.won': 'activa' };

/** Lo que se guarda de un pago de Tebex, o null si no es uno de los pases. */
async function datosDelPago(env, s) {
  const a = await ajustesTienda(env);
  const de = { [a.paquete_xtremo]: 'xtremo', [a.paquete_plus]: 'plus', [a.paquete_mejora]: 'mejora' };
  const prod = (Array.isArray(s.products) ? s.products : []).find((p) => p && de[String(p.id)]);
  if (!prod) return null;
  const c = s.custom && typeof s.custom === 'object' ? s.custom : {};
  const nombre = [c.nombre, prod.username && prod.username.username, s.customer && s.customer.username && s.customer.username.username].find((n) => NICK.test(String(n || '')));
  if (!nombre) return null;
  const pagado = s.price_paid || s.price || {};
  return {
    pase: de[String(prod.id)], nombre, mostrar: c.oculto ? 0 : 1,
    userId: !c.regalo && /^\d{15,22}$/.test(String(c.user || '')) ? String(c.user) : null,
    centimos: Math.round(Number(pagado.amount || 0) * 100) || 0, moneda: String(pagado.currency || '').slice(0, 3),
  };
}

/** Aplica un aviso de Tebex. Se puede repetir (Tebex reintenta) y llegar en otro orden: el
 *  identificador de la transacción es la clave, y un pago nunca pisa un reembolso ya apuntado. */
export async function aplicarAviso(env, aviso) {
  const s = (aviso && aviso.subject) || {};
  const id = String(s.transaction_id || '').slice(0, 80);
  const estado = aviso && aviso.type === 'payment.completed' ? 'activa' : ESTADOS[aviso && aviso.type];
  if (!id || !estado) return { hecho: false };
  let fila = (await d1Select(env, `SELECT user_id, nombre FROM pases_compras WHERE id = ?`, [id]))[0];
  if (!fila) {
    const d = await datosDelPago(env, s);
    if (!d) return { hecho: false };
    await d1Run(
      env,
      `INSERT INTO pases_compras (id, pase, nombre, user_id, importe_centimos, moneda, mostrar, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`,
      [id, d.pase, d.nombre, d.userId, d.centimos, d.moneda, d.mostrar, estado]
    );
    fila = { user_id: d.userId, nombre: d.nombre };
  } else if (aviso.type !== 'payment.completed') {
    await d1Run(env, `UPDATE pases_compras SET estado = ?, updated_at = datetime('now') WHERE id = ?`, [estado, id]);
  }
  if (fila.user_id) await ponerRol(env, fila.user_id);
  return { hecho: true, nombre: fila.nombre };
}
