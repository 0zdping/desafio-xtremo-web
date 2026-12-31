// Panel > Sorteo: inscritos con sus papeletas.
//   GET /api/admin/sorteo   (sorteo.manage)
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Lote } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { ajustes, listaInscritos, papeletas, esBorrada } from '../../../backend/lib/promo.js';
import { registrar } from '../../../backend/lib/registro.js';
import { estado as estadoRacha, hoyMadrid } from '../../../backend/lib/racha.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'sorteo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const a = await ajustes(env);
  const filas = await listaInscritos(env);
  const nombres = new Map(filas.map((f) => [f.user_id, f.mc_nombre]));
  const hoy = hoyMadrid();
  const inscritos = filas.map((f) => ({
    user_id: f.user_id,
    username: f.username,
    avatar: f.avatar,
    mc_nombre: esBorrada(f.mc_nombre) ? '(borró sus datos)' : f.mc_nombre,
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
    racha: f.racha_ultimo
      ? (() => {
          const e = estadoRacha({ actual: f.racha_actual, mejor: f.racha_mejor, ultimo_dia: f.racha_ultimo, perdon_semana: f.racha_perdon, ganadas: f.racha_ganadas, total_dias: f.racha_dias }, hoy);
          return { actual: e.actual, mejor: e.mejor, ganadas: e.ganadas, hoy: e.hoyHecho, dias: e.totalDias, ultimo: f.racha_ultimo };
        })()
      : null,
  }));
  return jsonResponse({ inscritos, maxReferidos: a.maxReferidos, hoy, totalPapeletas: inscritos.reduce((s, x) => s + x.papeletas, 0) });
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
  const [r] = await d1Lote(env, [[`DELETE FROM inscripciones`], [`DELETE FROM racha`]]);
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`]);
  await registrar(env, guard, 'sorteo', 'borrar todas las inscripciones', null, `${(r.meta && r.meta.changes) || 0} borradas`);
  return jsonResponse({ ok: true, borradas: (r.meta && r.meta.changes) || 0 });
});
