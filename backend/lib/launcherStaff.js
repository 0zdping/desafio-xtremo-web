// Comprobación común de los endpoints de staff del launcher: sesión del launcher + permiso.
import { jsonResponse } from './http.js';
import { getUserRolesAndPermissions, hasPermission, rangosStaff } from './permissions.js';
import { conLauncher } from './launcherHttp.js';
import { d1First } from './db.js';
import { ahoraSeg } from './session.js';

export async function conStaff(request, env, permiso) {
  const { u, error } = await conLauncher(request, env);
  if (error) return { error };
  const { roles, permissions } = await getUserRolesAndPermissions(env, u.id);
  if (!rangosStaff(roles).length || (permiso && !hasPermission(permissions, permiso))) {
    return { error: jsonResponse({ error: 'Solo para el staff.' }, 403) };
  }
  const falta = await faltaMfaLauncher(env, u.id);
  if (falta) return { error: falta };
  return { u, roles, permissions };
}

/** Passkey obligatoria también en el Staff del launcher: se abre si el usuario ha confirmado su
 *  passkey en la web en las últimas 12 horas (Panel o cualquier página con sesión).
 *  OJO: 403 y no 401, porque el launcher borra su sesión al recibir un 401. */
export async function faltaMfaLauncher(env, userId) {
  const mfa = await d1First(env, `SELECT 1 AS si FROM sesiones WHERE user_id = ? AND mfa_hasta > ? LIMIT 1`, [userId, ahoraSeg()]);
  if (mfa) return null;
  return jsonResponse({ error: 'Confirma tu passkey en desafioxtremo.site/admin para usar Staff en el launcher (vale 12 horas).', mfa: 'confirmar' }, 403);
}
