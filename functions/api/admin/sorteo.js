// Panel > Sorteo: inscritos con sus papeletas.
//   GET /api/admin/sorteo   (sorteo.manage)
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Run } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { ajustes, listaInscritos, papeletas } from '../../../backend/lib/promo.js';
import { registrar } from '../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'sorteo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const a = await ajustes(env);
  const filas = await listaInscritos(env);
  const nombres = new Map(filas.map((f) => [f.user_id, f.mc_nombre]));
  const inscritos = filas.map((f) => ({
    user_id: f.user_id,
    username: f.username,
    avatar: f.avatar,
    mc_nombre: f.mc_nombre,
    premium: !!f.premium,
    pais: f.pais,
    codigo: f.codigo,
    origen: f.origen,
    invitado_por: f.invitado_por ? nombres.get(f.invitado_por) || f.ref_codigo || 'creador' : null,
    en_discord: f.en_discord === 1 ? true : f.en_discord === 0 ? false : null,
    invitados: f.invitados,
    invitados_validos: f.invitados_validos,
    papeletas: papeletas(f, a.maxReferidos),
    descalificada: !!f.descalificada,
    motivo: f.motivo,
    created_at: f.created_at,
  }));
  return jsonResponse({ inscritos, maxReferidos: a.maxReferidos, totalPapeletas: inscritos.reduce((s, x) => s + x.papeletas, 0) });
});

// DELETE /api/admin/sorteo  { confirmar: 'BORRAR' }  (promo.manage)
// Borra todas las inscripciones: lo que promete el aviso de privacidad (como mucho 30 días
// después del sorteo). Antes, exporta la lista del ganador si hace falta guardarla.
export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'promo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const body = await request.json().catch(() => null);
  if (!body || body.confirmar !== 'BORRAR') return jsonResponse({ error: 'Escribe BORRAR para confirmar.' }, 400);
  const r = await d1Run(env, `DELETE FROM inscripciones`);
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`]);
  await registrar(env, guard, 'sorteo', 'borrar todas las inscripciones', null, `${(r.meta && r.meta.changes) || 0} borradas`);
  return jsonResponse({ ok: true, borradas: (r.meta && r.meta.changes) || 0 });
});
