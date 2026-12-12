// Panel > Juego limpio.
//   GET  /api/admin/juego-limpio   lo añadido por el equipo
//   POST /api/admin/juego-limpio   { tipo: 'modrinth'|'mod'|'palabra'|'permitido', valor, nombre?, motivo? }
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Run } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { validarEntrada, listaPanel } from '../../../backend/lib/juegoLimpio.js';
import { registrar } from '../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'juegolimpio.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  return jsonResponse({ lista: await listaPanel(env) });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'juegolimpio.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const val = await validarEntrada(body);
  if (val.error) return jsonResponse({ error: val.error }, 400);
  const v = val.value;
  try {
    await d1Run(env, `INSERT INTO juego_limpio (tipo, valor, nombre, motivo, created_by) VALUES (?, ?, ?, ?, ?)`, [v.tipo, v.valor, v.nombre, v.motivo, guard.user.id]);
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return jsonResponse({ error: 'Eso ya está en la lista.' }, 409);
    throw err;
  }
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/launcher/juego-limpio`]);
  await registrar(env, guard, 'juego limpio', v.tipo === 'permitido' ? 'aprobar' : 'prohibir', v.nombre || v.valor, v.motivo);
  return jsonResponse({ ok: true, nombre: v.nombre }, 201);
});
