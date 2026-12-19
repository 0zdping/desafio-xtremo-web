// Sesiones de la web (Seguridad 3.0, migración 0025).
//
// - La cookie (__Host-dx_sesion) lleva un id aleatorio de 256 bits. En D1 solo se guarda su sha256:
//   quien lea la base de datos no puede usar ninguna sesión.
// - El prefijo __Host- obliga al navegador a que la cookie sea Secure, de este dominio exacto
//   (ningún subdominio puede pisarla) y con Path=/.
// - Caducidad absoluta de 30 días (no se alarga sola) y cierre por inactividad a los 7 días.
// - El token CSRF va ligado a cada sesión: uno robado de otra sesión no sirve.
// - La passkey confirmada (mfa_hasta) es de la sesión, no de la cuenta.
import { parseCookie } from './cookies.js';
import { d1First, d1Run, d1Select } from './db.js';

export const SESSION_COOKIE = '__Host-dx_sesion';
// Cookie de las sesiones de antes (KV). Ya no se acepta: se borra y toca volver a entrar.
export const LEGACY_SESSION_COOKIE = 'dx_session';
// Pista visible para el JS (sin el id de sesión, solo "1"): si no está, la página sabe que no hay
// sesión y se ahorra la petición a /api/auth/me, que gasta del límite diario de Functions.
export const SESSION_HINT_COOKIE = 'dx_hay_sesion';
export const OAUTH_STATE_COOKIE = '__Host-dx_oauth';
export const OAUTH_RETURN_COOKIE = '__Host-dx_volver';

const DIAS_MAX = 30;
const DIAS_INACTIVA = 7;
const enc = new TextEncoder();

export const ahoraSeg = () => Math.floor(Date.now() / 1000);

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function aleatorioB64(n = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(n)));
}

export async function hashId(id) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(`dx-sesion:${id}`));
  return b64url(new Uint8Array(h));
}

/** "Chrome en Windows": lo justo para reconocer la sesión en la lista, sin guardar el UA entero. */
export function describirNavegador(ua) {
  ua = String(ua || '');
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Electron\//.test(ua) ? 'Launcher' : 'Navegador';
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'otro sistema';
  return `${nav} en ${so}`;
}

export async function createSession(env, user, request) {
  const id = aleatorioB64(32);
  const csrf = aleatorioB64(24);
  const t = ahoraSeg();
  const pais = (request && request.cf && request.cf.country) || null;
  await d1Run(
    env,
    `INSERT INTO sesiones (id_hash, user_id, usuario, csrf, creada, ultima, caduca, navegador, pais)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [await hashId(id), user.id, JSON.stringify(user), csrf, t, t, t + DIAS_MAX * 86400,
      describirNavegador(request && request.headers.get('user-agent')), pais]
  );
  // Limpieza barata de sesiones caducadas (de vez en cuando, no en cada login).
  if (Math.random() < 0.1) await d1Run(env, `DELETE FROM sesiones WHERE caduca < ? OR ultima < ?`, [t, t - DIAS_INACTIVA * 86400]).catch(() => {});
  return { id, csrf };
}

/** Sesión de la petición, o null. Devuelve { user, sesion } con sesion = fila de D1. */
export async function leerSesion(request, env) {
  const id = parseCookie(request.headers.get('cookie'), SESSION_COOKIE);
  if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  const idHash = await hashId(id);
  const fila = await d1First(env, `SELECT * FROM sesiones WHERE id_hash = ?`, [idHash]);
  if (!fila) return null;
  const t = ahoraSeg();
  if (fila.caduca < t || fila.ultima < t - DIAS_INACTIVA * 86400) {
    await d1Run(env, `DELETE FROM sesiones WHERE id_hash = ?`, [idHash]).catch(() => {});
    return null;
  }
  if (t - fila.ultima > 3600) {
    await d1Run(env, `UPDATE sesiones SET ultima = ? WHERE id_hash = ?`, [t, idHash]).catch(() => {});
  }
  let user;
  try { user = JSON.parse(fila.usuario); } catch { return null; }
  if (!user || user.id !== fila.user_id) return null;
  return { user, sesion: fila };
}

/** Compatibilidad con el código que solo quiere el usuario. */
export async function getUserFromRequest(request, env) {
  const s = await leerSesion(request, env);
  return s ? s.user : null;
}

export async function destroySession(env, idHash) {
  await d1Run(env, `DELETE FROM sesiones WHERE id_hash = ?`, [idHash]);
}

/** Cierra todas las sesiones de un usuario (menos, si se indica, la actual). */
export async function destroyUserSessions(env, userId, exceptoHash = null) {
  if (exceptoHash) await d1Run(env, `DELETE FROM sesiones WHERE user_id = ? AND id_hash <> ?`, [userId, exceptoHash]);
  else await d1Run(env, `DELETE FROM sesiones WHERE user_id = ?`, [userId]);
}

/** Tras un cambio de rangos: las sesiones de ese usuario tienen que volver a confirmar la passkey. */
export async function olvidarMfa(env, userId) {
  await d1Run(env, `UPDATE sesiones SET mfa_hasta = NULL, mfa_ultima = NULL WHERE user_id = ?`, [userId]).catch(() => {});
}

export async function listarSesiones(env, userId) {
  return d1Select(
    env,
    `SELECT id_hash, creada, ultima, caduca, navegador, pais, mfa_hasta FROM sesiones WHERE user_id = ? AND caduca > ? ORDER BY ultima DESC LIMIT 30`,
    [userId, ahoraSeg()]
  );
}

export function sessionMaxAgeSeconds() {
  return DIAS_MAX * 86400;
}
