import { leerSesion } from './session.js';
import { verifyCsrf } from './csrf.js';

export { jsonResponse, withQuotaHandling } from './http.js';

/** Acciones públicas que solo necesitan una sesión (sin rangos). */
export async function requireAuth(request, env) {
  const s = await leerSesion(request, env);
  if (!s) return { ok: false, status: 401, body: { error: 'Inicia sesión para hacer esto.' } };
  return { ok: true, user: s.user, sesion: s.sesion };
}

/** Lo mismo + CSRF ligado a la sesión, para lo que cambia datos. */
export async function requireAuthAndCsrf(request, env) {
  const guard = await requireAuth(request, env);
  if (!guard.ok) return guard;
  if (!verifyCsrf(guard.sesion, request.headers.get('x-csrf-token'))) {
    return { ok: false, status: 403, body: { error: 'CSRF inválido. Recarga la página.' } };
  }
  return guard;
}
