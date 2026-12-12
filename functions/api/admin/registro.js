// Panel > Registro de actividad: quién del staff cambió qué y cuándo (backend/lib/registro.js).
//   GET /api/admin/registro?seccion=&quien=&antes=<id>
// Solo owners (rango bloqueado), como las capas del launcher.
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { actorRank } from '../../../backend/lib/permissions.js';
import { d1Select } from '../../../backend/lib/db.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  if (actorRank(guard.roles) !== Infinity) return jsonResponse({ error: 'Solo los owners ven el registro de actividad.' }, 403);

  const p = new URL(request.url).searchParams;
  const conds = [];
  const vals = [];
  const seccion = (p.get('seccion') || '').slice(0, 32);
  const quien = (p.get('quien') || '').slice(0, 32);
  const antes = Number(p.get('antes'));
  if (seccion) { conds.push('seccion = ?'); vals.push(seccion); }
  if (quien) { conds.push('user_id = ?'); vals.push(quien); }
  if (Number.isInteger(antes) && antes > 0) { conds.push('id < ?'); vals.push(antes); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  try {
    const [filas, secciones, personas] = await Promise.all([
      d1Select(env, `SELECT id, user_id, username, seccion, accion, objetivo, detalle, created_at FROM admin_log ${where} ORDER BY id DESC LIMIT 80`, vals),
      d1Select(env, `SELECT seccion AS k, COUNT(*) AS n FROM admin_log WHERE created_at >= datetime('now', '-30 days') GROUP BY seccion ORDER BY n DESC`),
      d1Select(env, `SELECT user_id AS id, MAX(username) AS nombre, COUNT(*) AS n FROM admin_log WHERE created_at >= datetime('now', '-30 days') GROUP BY user_id ORDER BY n DESC LIMIT 20`),
    ]);
    return jsonResponse({ filas, secciones, personas, hayMas: filas.length === 80 }, 200, { 'Cache-Control': 'private, no-store' });
  } catch (err) {
    if (/no such table/i.test(String(err && err.message))) {
      return jsonResponse({ filas: [], secciones: [], personas: [], hayMas: false, falta: 'Falta aplicar la migración 0024_panel.sql en D1: hasta entonces no se guarda la actividad.' });
    }
    throw err;
  }
});
