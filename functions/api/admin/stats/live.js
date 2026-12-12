// Panel > Estadísticas > En directo: quién está en la web ahora mismo (últimos 5 minutos) y en qué
// página, la actividad minuto a minuto de la última media hora y los jugadores conectados.
//   GET /api/admin/stats/live
// Solo lee filas recientes (índice por fecha). La respuesta se comparte 30 s en la caché del borde entre
// todo el staff (el panel la pide cada pocos minutos, y solo con la pestaña visible), y si hoy ya se gastó
// la mitad de las lecturas gratis de D1 no consulta nada.
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1First } from '../../../../backend/lib/db.js';
import { hayMargen } from '../../../../backend/lib/analyticsDia.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermission(request, env, 'panel.view_stats');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const privado = { 'Cache-Control': 'private, no-store' };
  let cache = null;
  const clave = new Request(`${new URL(request.url).origin}/__cache/admin-live`, { method: 'GET' });
  try {
    cache = caches.default;
    const hit = await cache.match(clave);
    if (hit) return jsonResponse(await hit.json(), 200, privado);
  } catch (err) {
    cache = null;
  }
  if (!(await hayMargen(env, 'd1_reads', 0.5))) {
    return jsonResponse({ ahora: 0, movil: 0, paginas: [], minutos: [], jugadores: null, generado: new Date().toISOString(), sinMargen: true }, 200, privado);
  }

  const [ahora, paginas, minutos, online] = await Promise.all([
    d1First(
      env,
      `SELECT COUNT(DISTINCT visitor_hash) AS n, COUNT(DISTINCT CASE WHEN device = 'mobile' THEN visitor_hash END) AS movil
       FROM analytics_events WHERE created_at >= datetime('now', '-5 minutes')`
    ),
    d1Select(
      env,
      `SELECT path, COUNT(DISTINCT visitor_hash) AS n FROM analytics_events
       WHERE created_at >= datetime('now', '-5 minutes') AND type = 'pageview' GROUP BY path ORDER BY n DESC LIMIT 8`
    ),
    d1Select(
      env,
      `SELECT strftime('%Y-%m-%dT%H:%M:00Z', created_at) AS m, COUNT(*) AS n FROM analytics_events
       WHERE created_at >= datetime('now', '-30 minutes') AND type = 'pageview' GROUP BY m ORDER BY m`
    ),
    d1First(env, `SELECT valor, updated_at FROM servidor_estado WHERE clave = 'online'`).catch(() => null),
  ]);

  let jugadores = null;
  if (online && Date.now() - Date.parse(`${online.updated_at.replace(' ', 'T')}Z`) < 12 * 60000) {
    try {
      const s = JSON.parse(online.valor) || {};
      jugadores = { total: Object.values(s).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0), servidores: Object.fromEntries(Object.entries(s).map(([k, l]) => [k, Array.isArray(l) ? l.length : 0])) };
    } catch (err) {
      jugadores = null;
    }
  }

  const datos = { ahora: Number(ahora && ahora.n) || 0, movil: Number(ahora && ahora.movil) || 0, paginas, minutos, jugadores, generado: new Date().toISOString() };
  if (cache) {
    try {
      context.waitUntil(cache.put(clave, jsonResponse(datos, 200, { 'Cache-Control': 'public, max-age=30' })));
    } catch (err) {
      // sin caché: se devuelve igual
    }
  }
  return jsonResponse(datos, 200, privado);
});
