// Passkey obligatoria para el staff (Seguridad 3.0, decisión de zdping 2026-12-19).
//
// - Quien tenga cualquier rango de staff/equipo (no Creador) necesita haber confirmado su passkey
//   en ESTA sesión en las últimas 12 horas para usar el panel, Dev Zone, sanciones o el Staff del
//   launcher. Discord solo ya no basta: con la cookie o el Discord robados no se entra.
// - Las acciones peligrosas (rangos y permisos, exportar datos personales, borrar, gestionar
//   passkeys) piden confirmarla otra vez si la última fue hace más de 10 minutos.
// - La primera passkey: los owners (rango bloqueado) la crean directamente; el resto necesita un
//   código de alta de un solo uso que da un owner desde el panel. Así, quien robe el Discord de
//   alguien del staff no puede registrar su propia passkey.
import { d1First } from './db.js';
import { rangosStaff } from './permissions.js';
import { ahoraSeg } from './session.js';

export const MFA_SEGUNDOS = 12 * 3600;
export const RECIENTE_SEGUNDOS = 10 * 60;

// Permisos cuyo uso para escribir siempre pide passkey reciente.
const PELIGROSOS = new Set(['panel.manage_roles', 'sorteo.manage', 'sanctions.manage', 'team.manage', 'juegolimpio.manage']);

export function esStaffPorRangos(roles) {
  return rangosStaff(roles).length > 0;
}

export function esOwner(roles) {
  return (roles || []).some((r) => r.is_locked);
}

export async function tienePasskey(env, userId) {
  return Boolean(await d1First(env, `SELECT 1 AS si FROM passkeys WHERE user_id = ? LIMIT 1`, [userId]));
}

/** Respuesta de error si falta la passkey, o null si todo bien. */
export async function faltaMfa(env, sesion, roles, { reciente = false } = {}) {
  if (!esStaffPorRangos(roles)) return null;
  const t = ahoraSeg();
  const vale = sesion && sesion.mfa_hasta && sesion.mfa_hasta > t;
  const fresca = vale && sesion.mfa_ultima && t - sesion.mfa_ultima <= RECIENTE_SEGUNDOS;
  if (vale && (!reciente || fresca)) return null;
  const tiene = await tienePasskey(env, sesion.user_id);
  return {
    status: 401,
    body: {
      error: !tiene ? 'El staff necesita una passkey para entrar aquí.' : reciente ? 'Confirma tu passkey para hacer esto.' : 'Confirma tu passkey para continuar.',
      mfa: !tiene ? 'alta' : 'confirmar',
      owner: esOwner(roles),
    },
  };
}

/** ¿Esta escritura necesita passkey reciente? */
export function pideReciente(request, permKey) {
  return request.method === 'DELETE' || PELIGROSOS.has(permKey);
}
