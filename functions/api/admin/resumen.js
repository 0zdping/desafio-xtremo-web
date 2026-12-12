// Panel > Resumen: todo lo que hay que ver al entrar, en una sola petición. Cada bloque solo sale
// si quien mira tiene el permiso de esa sección (los demás vienen a null).
//   GET /api/admin/resumen?tz=<getTimezoneOffset()>
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { hasPermission, actorRank } from '../../../backend/lib/permissions.js';
import { d1Select, d1First } from '../../../backend/lib/db.js';
import { ajustes } from '../../../backend/lib/promo.js';
import { getUsageSnapshot } from '../../../backend/lib/quota.js';
import { diaUTC, sumarDias, hayMargen, asegurarDias, columnasLeave, tablaResumen } from '../../../backend/lib/analyticsDia.js';

const nada = () => null;

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const can = (k) => hasPermission(guard.permissions, k);
  const owner = actorRank(guard.roles) === Infinity;
  // ?solo=pendientes: solo las insignias del menú, al entrar al panel por otra sección.
  const solo = new URL(request.url).searchParams.get('solo') === 'pendientes';

  // Visitas: días cerrados desde los resúmenes de analytics_dia (una fila por día) y hoy en bruto (poco).
  // Si falta la migración o hoy ya se gastó la mitad de las lecturas gratis, este bloque no sale.
  const web = !solo && can('panel.view_stats')
    ? (async () => {
        if (!(await tablaResumen(env)) || !(await hayMargen(env, 'd1_reads', 0.5))) return null;
        const hoy = diaUTC(Date.now());
        await asegurarDias(env, sumarDias(hoy, -13), hoy, await columnasLeave(env));
        const [dias, deHoy, vivo, refs] = await Promise.all([
          d1Select(env, `SELECT dia AS d, n AS pv, reb AS uv FROM analytics_dia WHERE dim = 'd' AND dia >= ? AND dia < ? ORDER BY dia`, [sumarDias(hoy, -13), hoy]),
          d1First(
            env,
            `SELECT SUM(CASE WHEN type = 'pageview' THEN 1 ELSE 0 END) AS pv, COUNT(DISTINCT CASE WHEN type = 'pageview' THEN visitor_hash END) AS uv
             FROM analytics_events WHERE created_at >= ?`,
            [`${hoy} 00:00:00`]
          ),
          d1First(env, `SELECT COUNT(DISTINCT visitor_hash) AS n FROM analytics_events WHERE created_at >= datetime('now', '-5 minutes')`),
          d1Select(
            env,
            `SELECT k, SUM(n) AS n FROM analytics_dia WHERE dim = 'ref' AND dia >= ? AND dia < ? AND k NOT IN ('direct', '(otros)') GROUP BY k ORDER BY n DESC LIMIT 5`,
            [sumarDias(hoy, -7), hoy]
          ),
        ]);
        dias.push({ d: hoy, pv: Number(deHoy && deHoy.pv) || 0, uv: Number(deHoy && deHoy.uv) || 0 });
        return { hoy, dias, ahora: Number(vivo && vivo.n) || 0, refs };
      })().catch(() => null)
    : null;

  const campana = !solo && ((can('promo.manage') || can('sorteo.manage'))
    ? Promise.all([
        ajustes(env),
        d1First(env, `SELECT COUNT(*) AS n FROM inscripciones WHERE descalificada = 0`),
        d1Select(env, `SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS n FROM inscripciones WHERE created_at >= datetime('now', '-15 days') GROUP BY d ORDER BY d`),
        d1First(env, `SELECT COUNT(*) AS n FROM inscripciones WHERE created_at >= datetime('now', '-1 days')`),
      ]).then(([a, t, dias, hoy]) => ({ publica: a.publica, apertura: a.apertura, meta: a.meta, inscritos: Number(t && t.n) || 0, dias, ultimas24: Number(hoy && hoy.n) || 0 }))
    : null);

  const pendientes = Promise.all([
    can('postulaciones.review') ? d1First(env, `SELECT COUNT(*) AS n FROM postulaciones WHERE estado IN ('pendiente', 'en_revision')`).catch(nada) : null,
    can('sanctions.access') ? d1First(env, `SELECT COUNT(*) AS n FROM reportes WHERE estado = 'abierto'`).catch(nada) : null,
    can('sanctions.access') || can('devzone.access') ? d1First(env, `SELECT COUNT(*) AS n FROM informes_fallo WHERE created_at >= datetime('now', '-7 days')`).catch(nada) : null,
    can('sanctions.access') ? d1First(env, `SELECT COUNT(*) AS n FROM sanctions WHERE created_at >= datetime('now', '-1 days')`).catch(nada) : null,
  ]).then(([post, rep, inf, sanc]) => ({
    postulaciones: post ? post.n : null,
    reportes: rep ? rep.n : null,
    informes: inf ? inf.n : null,
    sanciones24: sanc ? sanc.n : null,
  }));

  if (solo) return jsonResponse({ pendientes: await pendientes }, 200, { 'Cache-Control': 'private, no-store' });

  const juego = Promise.all([
    d1Select(env, `SELECT clave, valor, updated_at FROM servidor_estado WHERE clave IN ('online', 'desafio', 'acceso')`).catch(() => []),
    can('sanctions.access')
      ? d1First(
          env,
          `SELECT COUNT(*) AS total, SUM(CASE WHEN COALESCE(ultima_real, ultima_vez) >= datetime('now', '-1 days') THEN 1 ELSE 0 END) AS activos1,
                  SUM(CASE WHEN primera_vez >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS nuevos7 FROM jugadores`
        ).catch(nada)
      : null,
  ]).then(([estado, jug]) => {
    const f = (k) => estado.find((e) => e.clave === k);
    const on = f('online');
    let servidores = null;
    if (on && Date.now() - Date.parse(`${on.updated_at.replace(' ', 'T')}Z`) < 12 * 60000) {
      try {
        const s = JSON.parse(on.valor) || {};
        servidores = Object.fromEntries(Object.entries(s).map(([k, l]) => [k, Array.isArray(l) ? l.length : 0]));
      } catch (err) {
        servidores = null;
      }
    }
    return {
      servidores,
      online: servidores ? Object.values(servidores).reduce((a, b) => a + b, 0) : null,
      desafio: (f('desafio') || {}).valor || 'desconocido',
      acceso: (f('acceso') || {}).valor || 'staff',
      jugadores: jug,
    };
  });

  const anuncios = d1Select(env, `SELECT id, title, slug, views, hero_image_url, pinned, created_at, (SELECT COUNT(*) FROM announcement_likes l WHERE l.announcement_id = a.id) AS likes FROM announcements a ORDER BY created_at DESC LIMIT 4`).catch(() => []);
  const actividad = owner ? d1Select(env, `SELECT username, seccion, accion, objetivo, created_at FROM admin_log ORDER BY id DESC LIMIT 8`).catch(() => null) : null;
  const uso = can('panel.view_usage')
    ? getUsageSnapshot(env).then(({ usage }) => {
        const filas = Object.entries(usage || {}).map(([k, u]) => ({ k, pct: u.limit ? (u.current / u.limit) * 100 : 0 }));
        filas.sort((a, b) => b.pct - a.pct);
        return filas.slice(0, 3);
      }).catch(nada)
    : null;

  const [w, c, p, j, a, act, u] = await Promise.all([web, campana, pendientes, juego, anuncios, actividad, uso]);
  return jsonResponse({ web: w, campana: c, pendientes: p, juego: j, anuncios: a, actividad: act, uso: u }, 200, { 'Cache-Control': 'private, no-store' });
});
