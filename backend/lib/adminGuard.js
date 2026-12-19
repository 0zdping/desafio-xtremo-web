import { leerSesion } from './session.js';
import { getUserRolesAndPermissions, hasPermission } from './permissions.js';
import { verifyCsrf } from './csrf.js';
import { faltaMfa, pideReciente } from './mfa.js';

export { jsonResponse, withQuotaHandling } from './http.js';

/** Sesión + permisos + passkey del staff. Devuelve { ok:true, user, roles, permissions, sesion }
 *  o { ok:false, status, body }. opts.reciente fuerza passkey de los últimos 10 minutos. */
export async function requirePermission(request, env, permKey, opts = {}) {
  const s = await leerSesion(request, env);
  if (!s) return { ok: false, status: 401, body: { error: 'No autenticado.' } };
  const { roles, permissions } = await getUserRolesAndPermissions(env, s.user.id);
  if (!hasPermission(permissions, permKey)) {
    return { ok: false, status: 403, body: { error: 'No autorizado.' } };
  }
  const falta = await faltaMfa(env, s.sesion, roles, opts);
  if (falta) return { ok: false, ...falta };
  return { ok: true, user: s.user, roles, permissions, sesion: s.sesion };
}

/** Para escrituras: lo mismo + CSRF ligado a la sesión. Borrar y los permisos peligrosos piden
 *  passkey reciente. */
export async function requirePermissionAndCsrf(request, env, permKey, opts = {}) {
  const s = await leerSesion(request, env);
  if (!s) return { ok: false, status: 401, body: { error: 'No autenticado.' } };
  if (!verifyCsrf(s.sesion, request.headers.get('x-csrf-token'))) {
    return { ok: false, status: 403, body: { error: 'CSRF inválido. Recarga la página.' } };
  }
  const { roles, permissions } = await getUserRolesAndPermissions(env, s.user.id);
  if (!hasPermission(permissions, permKey)) {
    return { ok: false, status: 403, body: { error: 'No autorizado.' } };
  }
  const falta = await faltaMfa(env, s.sesion, roles, { reciente: opts.reciente || pideReciente(request, permKey) });
  if (falta) return { ok: false, ...falta };
  return { ok: true, user: s.user, roles, permissions, sesion: s.sesion };
}
