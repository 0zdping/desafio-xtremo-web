// Panel > Tienda (estructura preparada, sin pagos).
//   GET  /api/admin/tienda   todos los productos (también los ocultos)
//   POST /api/admin/tienda   { slug, nombre, descripcion?, tipo?, cosmetico?, imagen?, precio_centimos?, visible?, orden? }
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Select, d1Run } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { validarProducto, TIPOS } from '../../../backend/lib/tienda.js';
import { registrar } from '../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'tienda.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const productos = await d1Select(env, `SELECT * FROM tienda_productos ORDER BY orden, id`);
  return jsonResponse({ productos, tipos: TIPOS });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'tienda.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const val = validarProducto(body);
  if (val.error) return jsonResponse({ error: val.error }, 400);
  const v = { descripcion: '', tipo: 'capa', cosmetico: null, imagen: null, precio_centimos: null, visible: 0, orden: 0, ...val.value };
  try {
    await d1Run(
      env,
      `INSERT INTO tienda_productos (slug, nombre, descripcion, tipo, cosmetico, imagen, precio_centimos, visible, orden, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.slug, v.nombre, v.descripcion, v.tipo, v.cosmetico, v.imagen, v.precio_centimos, v.visible, v.orden, guard.user.id]
    );
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return jsonResponse({ error: 'Ya hay un producto con ese identificador.' }, 409);
    throw err;
  }
  await purgeEdgeCache(context, [`${new URL(request.url).origin}/api/tienda`]);
  await registrar(env, guard, 'tienda', 'crear', v.slug);
  return jsonResponse({ ok: true }, 201);
});
