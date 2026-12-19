// Servicio de passkeys: retos de un solo uso, opciones para el navegador y reglas de alta.
import { d1First, d1Run, d1Select } from './db.js';
import { ahoraSeg, aleatorioB64, hashId, SESSION_COOKIE } from './session.js';
import { serializeCookie } from './cookies.js';
import { b64urlEncode } from './webauthn.js';
import { MFA_SEGUNDOS, RECIENTE_SEGUNDOS } from './mfa.js';
import { sha256Hex } from './launcher.js';

const HOSTS = new Set(['desafioxtremo.site', 'localhost', '127.0.0.1']);

/** Origen y rpId de la passkey: solo el dominio real (y localhost para las pruebas). */
export function origenYRp(request) {
  const u = new URL(request.url);
  if (!HOSTS.has(u.hostname)) return null;
  return { origen: u.origin, rpId: u.hostname };
}

export async function crearReto(env, sesion, tipo) {
  const reto = aleatorioB64(32);
  const t = ahoraSeg();
  await d1Run(env, `DELETE FROM passkey_retos WHERE caduca < ? OR sesion_hash = ?`, [t, sesion.id_hash]);
  await d1Run(env, `INSERT INTO passkey_retos (reto, sesion_hash, tipo, caduca) VALUES (?, ?, ?, ?)`, [reto, sesion.id_hash, tipo, t + 300]);
  return reto;
}

/** Saca el reto (y lo borra): solo vale una vez, para esta sesión y este tipo. */
export async function consumirReto(env, sesion, tipo) {
  const fila = await d1First(env, `SELECT reto, tipo, caduca FROM passkey_retos WHERE sesion_hash = ?`, [sesion.id_hash]);
  await d1Run(env, `DELETE FROM passkey_retos WHERE sesion_hash = ?`, [sesion.id_hash]);
  if (!fila || fila.tipo !== tipo || fila.caduca < ahoraSeg()) return null;
  return fila.reto;
}

export async function passkeysDe(env, userId) {
  return d1Select(env, `SELECT id, nombre, transportes, creada, ultima FROM passkeys WHERE user_id = ? ORDER BY creada`, [userId]);
}

/** ¿Puede esta sesión registrar una passkey? Devuelve null si sí, o el motivo si no. */
export async function motivoNoAlta(env, sesion, roles, codigo) {
  const t = ahoraSeg();
  const tiene = await d1First(env, `SELECT 1 AS si FROM passkeys WHERE user_id = ? LIMIT 1`, [sesion.user_id]);
  if (tiene) {
    // Añadir otra passkey: hay que haber confirmado una de las que ya tienes hace poco.
    if (sesion.mfa_ultima && t - sesion.mfa_ultima <= RECIENTE_SEGUNDOS) return null;
    return { error: 'Confirma primero una de tus passkeys para añadir otra.', mfa: 'confirmar' };
  }
  if ((roles || []).some((r) => r.is_locked)) return null; // owners: su primera passkey
  if (typeof codigo === 'string' && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(codigo)) {
    const fila = await d1First(env, `SELECT user_id, caduca FROM passkey_altas WHERE codigo_hash = ?`, [await sha256Hex(codigo)]);
    if (fila && fila.user_id === sesion.user_id && fila.caduca > t) return null;
    return { error: 'Ese código de alta no vale (no es tuyo o ha caducado).' };
  }
  return { error: 'Para tu primera passkey necesitas un código de alta. Pídeselo a un owner.', codigo: true };
}

export function opcionesAlta({ rpId, reto, user, existentes }) {
  return {
    rp: { id: rpId, name: 'Desafío Xtremo' },
    user: { id: b64urlEncode(new TextEncoder().encode(user.id)), name: user.username || user.id, displayName: user.username || user.id },
    challenge: reto,
    pubKeyCredParams: [{ type: 'public-key', alg: -8 }, { type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    attestation: 'none',
    timeout: 120000,
    excludeCredentials: existentes.map((p) => ({ type: 'public-key', id: p.id })),
  };
}

export function opcionesEntrar({ rpId, reto, existentes }) {
  return {
    rpId,
    challenge: reto,
    userVerification: 'required',
    timeout: 120000,
    allowCredentials: existentes.map((p) => {
      let transports = [];
      try { transports = JSON.parse(p.transportes || '[]'); } catch {}
      return { type: 'public-key', id: p.id, ...(transports.length ? { transports } : {}) };
    }),
  };
}

/** Marca la sesión como confirmada con passkey y le cambia el id (contra la fijación de sesión).
 *  Devuelve la cabecera Set-Cookie con el id nuevo. */
export async function confirmarSesion(env, sesion) {
  const t = ahoraSeg();
  const nuevo = aleatorioB64(32);
  const hasta = Math.min(t + MFA_SEGUNDOS, sesion.caduca);
  await d1Run(env, `UPDATE sesiones SET id_hash = ?, mfa_hasta = ?, mfa_ultima = ?, ultima = ? WHERE id_hash = ?`,
    [await hashId(nuevo), hasta, t, t, sesion.id_hash]);
  return { cookie: serializeCookie(SESSION_COOKIE, nuevo, { maxAgeSeconds: Math.max(0, sesion.caduca - t) }), hasta };
}
