// Panel > Tienda: editar o borrar un producto.
//   PATCH  /api/admin/tienda/<id>
//   DELETE /api/admin/tienda/<id>
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1First, d1Run } from '../../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { validarProducto } from '../../../../backend/lib/tienda.js';
import { registrar } from '../../../../backend/lib/registro.js';

async function cargar(context) {
  const guard = await requirePermissionAndCsrf(context.request, context.env, 'tienda.manage');
  if (!guard.ok) return { res: jsonResponse(guard.body, guard.status) };
  const id = Number(context.params.id);
  const p = Number.isInteger(id) ? await d1First(context.env, `SELECT id FROM tienda_productos WHERE id = ?`, [id]) : null;
  if (!p) return { res: jsonResponse({ error: 'Ese producto no existe.' }, 404) };
  return { guard, p };
}
const purgar = (context) => purgeEdgeCache(context, [`${new URL(context.request.url).origin}/api/tienda`]);

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { res, guard, p } = await cargar(context);
  if (res) return res;
  const body = await context.request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const val = validarProducto(body, true);
  if (val.error) return jsonResponse({ error: val.error }, 400);
  const campos = Object.keys(val.value);
  if (!campos.length) return jsonResponse({ error: 'Nada que cambiar.' }, 400);
  try {
    await d1Run(
      context.env,
      `UPDATE tienda_productos SET ${campos.map((k) => `${k} = ?`).join(', ')}, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
      [...campos.map((k) => val.value[k]), guard.user.id, p.id]
    );
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return jsonResponse({ error: 'Ya hay un producto con ese identificador.' }, 409);
    throw err;
  }
  await purgar(context);
  await registrar(context.env, guard, 'tienda', 'editar', p.slug || `#${p.id}`);
  return jsonResponse({ ok: true });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { res, p, guard } = await cargar(context);
  if (res) return res;
  await d1Run(context.env, `DELETE FROM tienda_productos WHERE id = ?`, [p.id]);
  await purgar(context);
  await registrar(context.env, guard, 'tienda', 'borrar', p.slug || `#${p.id}`);
  return jsonResponse({ ok: true });
});
