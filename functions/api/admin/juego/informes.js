// Panel > Juego > Informes de fallo: los que manda el launcher cuando el juego se cierra con un error.
//   GET /api/admin/juego/informes          lista (y cuántos por versión del launcher y sistema)
//   GET /api/admin/juego/informes?id=N     el texto del informe (bucket privado EVIDENCE)
// Para el staff (sanctions.access) y el equipo de desarrollo (devzone.access).
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1First } from '../../../../backend/lib/db.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  let guard = await requirePermission(request, env, 'sanctions.access');
  if (!guard.ok && guard.status === 403) guard = await requirePermission(request, env, 'devzone.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const id = Number(new URL(request.url).searchParams.get('id'));
  if (Number.isInteger(id) && id > 0) {
    const f = await d1First(env, `SELECT r2_key FROM informes_fallo WHERE id = ?`, [id]);
    if (!f || !env.EVIDENCE) return jsonResponse({ error: 'Ese informe no existe.' }, 404);
    const obj = await env.EVIDENCE.get(f.r2_key);
    if (!obj) return jsonResponse({ error: 'El archivo del informe ya no está.' }, 404);
    return new Response(obj.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' } });
  }

  const [informes, versiones, sistemas, porDia] = await Promise.all([
    d1Select(env, `SELECT id, nombre, version_launcher, sistema, resumen, tamano, created_at FROM informes_fallo ORDER BY id DESC LIMIT 100`),
    d1Select(env, `SELECT COALESCE(version_launcher, '?') AS k, COUNT(*) AS n FROM informes_fallo WHERE created_at >= datetime('now', '-30 days') GROUP BY k ORDER BY n DESC LIMIT 8`),
    d1Select(env, `SELECT COALESCE(sistema, '?') AS k, COUNT(*) AS n FROM informes_fallo WHERE created_at >= datetime('now', '-30 days') GROUP BY k ORDER BY n DESC LIMIT 8`),
    d1Select(env, `SELECT date(created_at) AS d, COUNT(*) AS n FROM informes_fallo WHERE created_at >= datetime('now', '-30 days') GROUP BY d ORDER BY d`),
  ]);
  return jsonResponse({ informes, versiones, sistemas, porDia }, 200, { 'Cache-Control': 'private, no-store' });
});
