// Panel > Tienda > Pases.
//   GET   /api/admin/tienda/compras                      las últimas 200 compras y pases dados a mano
//   POST  /api/admin/tienda/compras { nombre, pase, nota } dar un pase a mano (premio, prueba, error de pago)
//   PATCH /api/admin/tienda/compras { id, estado }        retirar o devolver uno dado A MANO
// Lo comprado se reembolsa en Tebex: el aviso llega solo y aquí se retira solo.
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1First, d1Run } from '../../../../backend/lib/db.js';
import { NICK_RE } from '../../../../backend/lib/promo.js';
import { purgarPases, ponerRol, paseDeNombre, PASES, EDICION } from '../../../../backend/lib/pases.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requirePermission(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  const compras = await d1Select(env, `SELECT c.id, c.pase, c.nombre, c.origen, c.importe_centimos, c.moneda, c.estado, c.edicion, c.nota, c.created_at, u.username AS discord FROM pases_compras c LEFT JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC LIMIT 200`).catch(() => null);
  return jsonResponse({ compras: compras || [], falta_migracion: compras === null, edicion: EDICION });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const g = await requirePermissionAndCsrf(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  const b = (await request.json().catch(() => null)) || {};
  const nombre = String(b.nombre || '').trim();
  if (!NICK_RE.test(nombre)) return jsonResponse({ error: 'Nick de Minecraft no válido.' }, 400);
  if (!['xtremo', 'plus'].includes(b.pase)) return jsonResponse({ error: 'Pase no válido.' }, 400);
  const tiene = await paseDeNombre(env, nombre);
  if (tiene === 'plus' || tiene === b.pase) return jsonResponse({ error: `${nombre} ya tiene el ${PASES[tiene].nombre}.` }, 409);
  const v = await d1First(env, `SELECT user_id FROM mc_vinculos WHERE nombre = ? COLLATE NOCASE`, [nombre]);
  await d1Run(env, `INSERT INTO pases_compras (id, pase, nombre, user_id, origen, nota) VALUES (?, ?, ?, ?, 'manual', ?)`, [`manual-${crypto.randomUUID()}`, b.pase, nombre, v ? v.user_id : null, String(b.nota || '').slice(0, 200) || null]);
  if (v) await ponerRol(env, v.user_id);
  await purgarPases(context, nombre);
  await registrar(env, g, 'tienda', 'dar pase', nombre, b.pase);
  return jsonResponse({ ok: true }, 201);
});

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const g = await requirePermissionAndCsrf(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  const b = (await request.json().catch(() => null)) || {};
  if (!['activa', 'retirada'].includes(b.estado)) return jsonResponse({ error: 'Estado no válido.' }, 400);
  const c = await d1First(env, `SELECT id, nombre, user_id, origen FROM pases_compras WHERE id = ?`, [String(b.id || '')]);
  if (!c) return jsonResponse({ error: 'Esa compra no existe.' }, 404);
  if (c.origen !== 'manual') return jsonResponse({ error: 'Esta compra es de Tebex: reembólsala allí y se retira sola.' }, 409);
  await d1Run(env, `UPDATE pases_compras SET estado = ?, updated_at = datetime('now') WHERE id = ?`, [b.estado, c.id]);
  if (c.user_id) await ponerRol(env, c.user_id);
  await purgarPases(context, c.nombre);
  await registrar(env, g, 'tienda', b.estado === 'activa' ? 'devolver pase' : 'retirar pase', c.nombre);
  return jsonResponse({ ok: true });
});
