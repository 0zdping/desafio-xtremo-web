// Panel > Creadores (Creador Xtremo).
//   GET  /api/admin/creadores   creadores con sus números + postulaciones de creador aceptadas sin dar de alta
//   POST /api/admin/creadores   { user_id, codigo, nombre, canal?, mc_nombre?, fundador?, nota? }
// Dar de alta también da el rango Creador (no cuenta como staff: ver rangosStaff).
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Select, d1First, d1Run } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { statsCodigos, validarCreador, darRolCreador, enlaceCreador } from '../../../backend/lib/creadores.js';
import { registrar } from '../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'creadores.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const filas = await d1Select(
    env,
    `SELECT c.*, u.username, u.avatar, v.nombre AS mc_vinculado FROM creadores c
     LEFT JOIN users u ON u.id = c.user_id LEFT JOIN mc_vinculos v ON v.user_id = c.user_id ORDER BY c.fundador DESC, c.created_at`
  );
  const stats = await statsCodigos(env, filas.map((f) => f.codigo));
  const candidatos = await d1Select(
    env,
    `SELECT p.user_id, u.username, u.avatar, p.mc_nombre, p.respuestas, p.updated_at FROM postulaciones p JOIN users u ON u.id = p.user_id
     WHERE p.puesto = 'creador' AND p.estado = 'aceptada' AND p.user_id NOT IN (SELECT user_id FROM creadores) ORDER BY p.updated_at DESC LIMIT 50`
  ).catch(() => []);
  return jsonResponse({
    creadores: filas.map((f) => ({ ...f, fundador: !!f.fundador, activo: !!f.activo, enlace: enlaceCreador(f.codigo), ...stats.get(f.codigo) })),
    candidatos,
  });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'creadores.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const userId = String(body.user_id || '').trim();
  if (!/^\d{15,22}$/.test(userId)) return jsonResponse({ error: 'ID de Discord no válido.' }, 400);
  const user = await d1First(env, `SELECT id FROM users WHERE id = ?`, [userId]);
  if (!user) return jsonResponse({ error: 'Esa cuenta nunca ha entrado en la web. Pídele que inicie sesión una vez con Discord.' }, 404);
  const val = validarCreador(body);
  if (val.error) return jsonResponse({ error: val.error }, 400);
  const v = val.value;
  const choca = await d1First(
    env,
    `SELECT 1 AS si FROM creadores WHERE codigo = ? UNION ALL SELECT 1 FROM inscripciones WHERE codigo = ? LIMIT 1`,
    [v.codigo, v.codigo]
  );
  if (choca) return jsonResponse({ error: 'Ese código ya está en uso.' }, 409);
  try {
    await d1Run(
      env,
      `INSERT INTO creadores (user_id, codigo, nombre, canal, mc_nombre, fundador, nota, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, v.codigo, v.nombre, v.canal || '', v.mc_nombre || null, v.fundador || 0, v.nota || '', guard.user.id]
    );
  } catch (err) {
    if (/UNIQUE|PRIMARY/i.test(String(err && err.message))) return jsonResponse({ error: 'Esa cuenta ya es creador o el código está en uso.' }, 409);
    throw err;
  }
  await darRolCreador(env, userId);
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/launcher/capas`]);
  await registrar(env, guard, 'creadores', 'dar de alta', v.nombre, v.codigo);
  return jsonResponse({ ok: true }, 201);
});
