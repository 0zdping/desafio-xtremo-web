// Panel > Juego > Reportes: los reportes que mandan los jugadores desde el launcher.
//   GET  /api/admin/juego/reportes?estado=abierto|revisado|descartado|todos
//   POST /api/admin/juego/reportes {id, estado?, respuesta?}   igual que en el launcher: el autor
//        lo ve en "Tus reportes" con un aviso.
// Permiso sanctions.access (el mismo que la sección de staff del launcher).
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1First } from '../../../../backend/lib/db.js';
import { registrar } from '../../../../backend/lib/registro.js';

const ESTADOS = ['abierto', 'revisado', 'descartado'];

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'sanctions.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const estado = new URL(request.url).searchParams.get('estado') || 'abierto';
  const filtro = ESTADOS.includes(estado) ? 'WHERE estado = ?' : '';
  const [reportes, cuentas, porMotivo] = await Promise.all([
    d1Select(
      env,
      `SELECT id, autor_nombre, objetivo, motivo, detalle, estado, revisado_por, revisado_at, respuesta, respuesta_por, respuesta_at, created_at
       FROM reportes ${filtro} ORDER BY created_at DESC LIMIT 150`,
      filtro ? [estado] : []
    ),
    d1Select(env, `SELECT estado, COUNT(*) AS n FROM reportes GROUP BY estado`),
    d1Select(env, `SELECT motivo AS k, COUNT(*) AS n FROM reportes WHERE created_at >= datetime('now', '-30 days') GROUP BY motivo ORDER BY n DESC LIMIT 8`),
  ]);
  return jsonResponse({ reportes, cuentas: Object.fromEntries(cuentas.map((c) => [c.estado, c.n])), porMotivo }, 200, { 'Cache-Control': 'private, no-store' });
});

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermissionAndCsrf(request, env, 'sanctions.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const datos = await request.json().catch(() => null);
  const estado = datos && datos.estado;
  const tieneRespuesta = datos && typeof datos.respuesta === 'string';
  if (!datos || !Number.isInteger(datos.id) || (estado !== undefined && !ESTADOS.includes(estado)) || (estado === undefined && !tieneRespuesta)) {
    return jsonResponse({ error: 'Datos no válidos.' }, 400);
  }
  const r = await d1First(env, `SELECT id, objetivo FROM reportes WHERE id = ?`, [datos.id]);
  if (!r) return jsonResponse({ error: 'Ese reporte no existe.' }, 404);
  const quien = guard.user.username || String(guard.user.id);
  if (estado !== undefined) {
    await d1Run(
      env,
      `UPDATE reportes SET estado = ?, revisado_por = ?, revisado_at = datetime('now'), novedad = CASE WHEN ? = 'abierto' THEN novedad ELSE 1 END WHERE id = ?`,
      [estado, quien, estado, datos.id]
    );
  }
  if (tieneRespuesta) {
    const respuesta = datos.respuesta.trim().slice(0, 1000);
    if (respuesta) {
      await d1Run(env, `UPDATE reportes SET respuesta = ?, respuesta_por = ?, respuesta_at = datetime('now'), novedad = 1 WHERE id = ?`, [respuesta, quien, datos.id]);
    } else {
      await d1Run(env, `UPDATE reportes SET respuesta = NULL, respuesta_por = NULL, respuesta_at = NULL WHERE id = ?`, [datos.id]);
    }
  }
  await registrar(env, guard, 'reportes', estado ? `marcar ${estado}` : 'responder', r.objetivo, `reporte #${r.id}`);
  return jsonResponse({ ok: true });
});
