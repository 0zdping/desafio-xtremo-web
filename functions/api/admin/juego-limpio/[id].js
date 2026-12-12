// Panel > Juego limpio: quitar algo de lo añadido por el equipo (la lista fija del launcher no se toca).
//   DELETE /api/admin/juego-limpio/<id>
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Run, d1First } from '../../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'juegolimpio.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return jsonResponse({ error: 'Id no válido.' }, 400);
  const previo = await d1First(env, `SELECT nombre, valor FROM juego_limpio WHERE id = ?`, [id]).catch(() => null);
  await d1Run(env, `DELETE FROM juego_limpio WHERE id = ?`, [id]);
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/launcher/juego-limpio`]);
  await registrar(env, guard, 'juego limpio', 'quitar', previo ? previo.nombre || previo.valor : `#${id}`);
  return jsonResponse({ ok: true });
});
