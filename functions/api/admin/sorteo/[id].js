// Panel > Sorteo: descalificar o volver a admitir una inscripción.
//   PATCH /api/admin/sorteo/<discord id>   { descalificada: bool, motivo }
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1First, d1Run } from '../../../../backend/lib/db.js';
import { esBorrada } from '../../../../backend/lib/promo.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'sorteo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const id = String(params.id || '');
  const fila = await d1First(env, `SELECT mc_nombre FROM inscripciones WHERE user_id = ?`, [id]);
  if (!fila) return jsonResponse({ error: 'Esa inscripción no existe.' }, 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const motivo = String(body.motivo || '').trim().slice(0, 300);
  const desc = body.descalificada ? 1 : 0;
  if (desc && !motivo) return jsonResponse({ error: 'Escribe el motivo de la descalificación.' }, 400);
  // Readmitir a quien borró sus datos es quitarle la marca: cuando quiera, se apunta de cero.
  if (!desc && esBorrada(fila.mc_nombre)) await d1Run(env, `DELETE FROM inscripciones WHERE user_id = ?`, [id]);
  else await d1Run(
    env,
    `UPDATE inscripciones SET descalificada = ?, motivo = ?, descalificada_por = ?, updated_at = datetime('now') WHERE user_id = ?`,
    [desc, desc ? motivo : '', desc ? guard.user.id : null, id]
  );
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`]);
  await registrar(env, guard, 'sorteo', desc ? 'descalificar' : 'readmitir', id, motivo);
  return jsonResponse({ ok: true });
});
