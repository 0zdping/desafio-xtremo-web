// Panel > Creadores: editar o dar de baja.
//   PATCH  /api/admin/creadores/<discord id>   { codigo?, nombre?, canal?, mc_nombre?, fundador?, activo?, nota? }
//   DELETE /api/admin/creadores/<discord id>   (quita también el rango Creador)
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1First, d1Run } from '../../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { validarCreador, darRolCreador, quitarRolCreador } from '../../../../backend/lib/creadores.js';
import { registrar } from '../../../../backend/lib/registro.js';

async function cargar(context) {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'creadores.manage');
  if (!guard.ok) return { res: jsonResponse(guard.body, guard.status) };
  const id = String(params.id || '');
  const c = await d1First(env, `SELECT user_id, codigo FROM creadores WHERE user_id = ?`, [id]);
  if (!c) return { res: jsonResponse({ error: 'Ese creador no existe.' }, 404) };
  return { guard, c };
}

const purgar = (context) => {
  const origin = new URL(context.request.url).origin;
  return purgeEdgeCache(context, [`${origin}/api/launcher/capas`]);
};

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { res, c, guard } = await cargar(context);
  if (res) return res;
  const { env, request } = context;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const val = validarCreador(body, true);
  if (val.error) return jsonResponse({ error: val.error }, 400);
  const v = val.value;
  if (v.codigo && v.codigo !== c.codigo) {
    const choca = await d1First(env, `SELECT 1 AS si FROM creadores WHERE codigo = ? UNION ALL SELECT 1 FROM inscripciones WHERE codigo = ? LIMIT 1`, [v.codigo, v.codigo]);
    if (choca) return jsonResponse({ error: 'Ese código ya está en uso.' }, 409);
  }
  const campos = Object.keys(v);
  if (!campos.length) return jsonResponse({ error: 'Nada que cambiar.' }, 400);
  await d1Run(
    env,
    `UPDATE creadores SET ${campos.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE user_id = ?`,
    [...campos.map((k) => v[k]), c.user_id]
  );
  if (v.activo === 0) await quitarRolCreador(env, c.user_id);
  if (v.activo === 1) await darRolCreador(env, c.user_id);
  await purgar(context);
  await registrar(env, guard, 'creadores', 'editar', c.codigo, campos.join(', '));
  return jsonResponse({ ok: true });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { res, c, guard } = await cargar(context);
  if (res) return res;
  await d1Run(context.env, `DELETE FROM creadores WHERE user_id = ?`, [c.user_id]);
  await quitarRolCreador(context.env, c.user_id);
  await purgar(context);
  await registrar(context.env, guard, 'creadores', 'dar de baja', c.codigo);
  return jsonResponse({ ok: true });
});
