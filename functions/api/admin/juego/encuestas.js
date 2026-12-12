// Panel > Juego > Encuestas: las del launcher, con resultados.
//   GET  /api/admin/juego/encuestas                                  todas (panel.access)
//   POST /api/admin/juego/encuestas {pregunta, opciones[]}           crear (announcements.manage, como en el launcher)
//   POST /api/admin/juego/encuestas {id, abierta}                    cerrar o reabrir
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { hasPermission } from '../../../../backend/lib/permissions.js';
import { d1Select, d1Run, d1First } from '../../../../backend/lib/db.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const encuestas = await d1Select(env, `SELECT id, pregunta, opciones, abierta, creada_por, created_at FROM encuestas ORDER BY abierta DESC, created_at DESC LIMIT 40`);
  const votos = encuestas.length
    ? await d1Select(env, `SELECT encuesta_id, opcion, COUNT(*) AS n FROM encuesta_votos GROUP BY encuesta_id, opcion`)
    : [];
  return jsonResponse(
    {
      puedeGestionar: hasPermission(guard.permissions, 'announcements.manage'),
      encuestas: encuestas.map((e) => {
        let opciones = [];
        try { opciones = JSON.parse(e.opciones); } catch (err) { opciones = []; }
        return {
          id: e.id, pregunta: e.pregunta, opciones, abierta: Boolean(e.abierta), creadaPor: e.creada_por, fecha: e.created_at,
          votos: opciones.map((_, i) => Number((votos.find((v) => v.encuesta_id === e.id && v.opcion === i) || {}).n) || 0),
        };
      }),
    },
    200,
    { 'Cache-Control': 'private, no-store' }
  );
});

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermissionAndCsrf(request, env, 'announcements.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const datos = await request.json().catch(() => null);
  if (!datos || typeof datos !== 'object') return jsonResponse({ error: 'Datos no válidos.' }, 400);
  if (Number.isInteger(datos.id)) {
    const e = await d1First(env, `SELECT pregunta FROM encuestas WHERE id = ?`, [datos.id]);
    if (!e) return jsonResponse({ error: 'Esa encuesta no existe.' }, 404);
    await d1Run(env, `UPDATE encuestas SET abierta = ? WHERE id = ?`, [datos.abierta ? 1 : 0, datos.id]);
    await registrar(env, guard, 'encuestas', datos.abierta ? 'reabrir' : 'cerrar', e.pregunta);
    return jsonResponse({ ok: true });
  }
  const pregunta = typeof datos.pregunta === 'string' ? datos.pregunta.trim().slice(0, 200) : '';
  const opciones = Array.isArray(datos.opciones)
    ? datos.opciones.map((o) => (typeof o === 'string' ? o.trim().slice(0, 80) : '')).filter(Boolean).slice(0, 6)
    : [];
  if (pregunta.length < 5 || opciones.length < 2) return jsonResponse({ error: 'Escribe la pregunta y al menos dos opciones.' }, 400);
  await d1Run(env, `INSERT INTO encuestas (pregunta, opciones, creada_por) VALUES (?, ?, ?)`, [pregunta, JSON.stringify(opciones), guard.user.username || String(guard.user.id)]);
  await registrar(env, guard, 'encuestas', 'crear', pregunta, `${opciones.length} opciones`);
  return jsonResponse({ ok: true }, 201);
});
