// GET /api/creador/yo: la página de un creador (su enlace y lo que ha traído). Solo creadores activos.
import { requireAuth, jsonResponse, withQuotaHandling } from '../../../backend/lib/authGuard.js';
import { d1First, d1Select } from '../../../backend/lib/db.js';
import { statsCodigos, enlaceCreador } from '../../../backend/lib/creadores.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requireAuth(request, env);
  if (!guard.ok) return jsonResponse({ creador: null, sesion: false }, 200, { 'Cache-Control': 'private, no-store' });
  const c = await d1First(
    env,
    `SELECT c.codigo, c.nombre, c.canal, c.fundador, c.activo, COALESCE(NULLIF(c.mc_nombre, ''), v.nombre) AS mc
     FROM creadores c LEFT JOIN mc_vinculos v ON v.user_id = c.user_id WHERE c.user_id = ?`,
    [guard.user.id]
  ).catch(() => null);
  if (!c || !c.activo) return jsonResponse({ creador: null, sesion: true }, 200, { 'Cache-Control': 'private, no-store' });
  const stats = (await statsCodigos(env, [c.codigo])).get(c.codigo);
  const dias = await d1Select(
    env,
    `SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS n FROM inscripciones WHERE ref_codigo = ? AND created_at >= datetime('now', '-30 days') GROUP BY d ORDER BY d`,
    [c.codigo]
  );
  return jsonResponse(
    {
      sesion: true,
      creador: { nombre: c.nombre, codigo: c.codigo, canal: c.canal, fundador: !!c.fundador, mc: c.mc, enlace: enlaceCreador(c.codigo), ...stats, dias },
    },
    200,
    { 'Cache-Control': 'private, no-store' }
  );
});
