// GET    /api/auth/sesiones                 tus sesiones abiertas (navegador, país, cuándo)
// DELETE /api/auth/sesiones?id=<id>         cierra una
// DELETE /api/auth/sesiones?todas=1         cierra todas menos esta
import { requireAuth, requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/authGuard.js';
import { listarSesiones, destroyUserSessions, ahoraSeg } from '../../../backend/lib/session.js';
import { d1Run } from '../../../backend/lib/db.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuth(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const filas = await listarSesiones(env, g.user.id);
  return jsonResponse({
    sesiones: filas.map((f) => ({
      id: f.id_hash.slice(0, 16), actual: f.id_hash === g.sesion.id_hash,
      navegador: f.navegador, pais: f.pais, creada: f.creada, ultima: f.ultima, passkey: Boolean(f.mfa_hasta && f.mfa_hasta > ahoraSeg()),
    })),
  }, 200, NO_CACHE);
});

export const onRequestDelete = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const u = new URL(request.url);
  if (u.searchParams.get('todas') === '1') {
    await destroyUserSessions(env, g.user.id, g.sesion.id_hash);
    return jsonResponse({ ok: true }, 200, NO_CACHE);
  }
  const id = u.searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_-]{16}$/.test(id)) return jsonResponse({ error: 'Sesión no válida.' }, 400);
  // El prefijo de 16 caracteres del hash basta para elegirla y no deja ver el hash entero.
  await d1Run(env, `DELETE FROM sesiones WHERE user_id = ? AND substr(id_hash, 1, 16) = ?`, [g.user.id, id]);
  return jsonResponse({ ok: true }, 200, NO_CACHE);
});
