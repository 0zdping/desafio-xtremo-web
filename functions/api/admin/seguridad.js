// Panel > Seguridad (solo owners, rango bloqueado).
//   GET  /api/admin/seguridad                               staff con su estado de passkey
//   POST /api/admin/seguridad { accion: 'codigo', userId }  código de alta de un solo uso (24 h)
//   POST /api/admin/seguridad { accion: 'reiniciar', userId } quita sus passkeys y cierra sus sesiones
//                                                            (dispositivo perdido o cuenta comprometida)
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1First } from '../../../backend/lib/db.js';
import { ahoraSeg, destroyUserSessions } from '../../../backend/lib/session.js';
import { esOwner } from '../../../backend/lib/mfa.js';
import { codigoLegible, sha256Hex } from '../../../backend/lib/launcher.js';
import { registrar } from '../../../backend/lib/registro.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };
const DISCORD_ID = /^\d{15,25}$/;

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requirePermission(request, env, 'panel.access');
  if (!g.ok) return jsonResponse(g.body, g.status);
  if (!esOwner(g.roles)) return jsonResponse({ error: 'Solo los owners.' }, 403);
  const t = ahoraSeg();
  const filas = await d1Select(env, `
    SELECT u.id, u.username, u.avatar,
      (SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id) AS passkeys,
      (SELECT MAX(p.ultima) FROM passkeys p WHERE p.user_id = u.id) AS ultima_passkey,
      (SELECT COUNT(*) FROM sesiones s WHERE s.user_id = u.id AND s.caduca > ?) AS sesiones,
      (SELECT GROUP_CONCAT(r.name, ', ') FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND COALESCE(r.team, '') <> 'creador') AS rangos,
      (SELECT MAX(a.caduca) FROM passkey_altas a WHERE a.user_id = u.id AND a.caduca > ?) AS codigo_hasta
    FROM users u
    WHERE EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND COALESCE(r.team, '') <> 'creador')
    ORDER BY u.username`, [t, t]);
  return jsonResponse({ staff: filas }, 200, NO_CACHE);
});

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requirePermissionAndCsrf(request, env, 'panel.access', { reciente: true });
  if (!g.ok) return jsonResponse(g.body, g.status);
  if (!esOwner(g.roles)) return jsonResponse({ error: 'Solo los owners.' }, 403);
  const body = (await request.json().catch(() => null)) || {};
  const userId = String(body.userId || '');
  if (!DISCORD_ID.test(userId)) return jsonResponse({ error: 'Usuario no válido.' }, 400);
  const u = await d1First(env, `SELECT username FROM users WHERE id = ?`, [userId]);
  if (!u) return jsonResponse({ error: 'Ese usuario no existe.' }, 404);

  if (body.accion === 'codigo') {
    const c = codigoLegible(12);
    const codigo = `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
    const caduca = ahoraSeg() + 86400;
    await d1Run(env, `DELETE FROM passkey_altas WHERE user_id = ? OR caduca < ?`, [userId, ahoraSeg()]);
    await d1Run(env, `INSERT INTO passkey_altas (codigo_hash, user_id, creado_por, caduca) VALUES (?, ?, ?, ?)`, [await sha256Hex(codigo), userId, g.user.id, caduca]);
    await registrar(env, g, 'seguridad', 'código de alta', u.username || userId);
    // El código solo se enseña aquí, una vez. En la base de datos queda su hash.
    return jsonResponse({ codigo, caduca }, 201, NO_CACHE);
  }
  if (body.accion === 'reiniciar') {
    if (userId === g.user.id) return jsonResponse({ error: 'No puedes reiniciarte a ti mismo desde aquí.' }, 400);
    await d1Run(env, `DELETE FROM passkeys WHERE user_id = ?`, [userId]);
    await d1Run(env, `DELETE FROM passkey_altas WHERE user_id = ?`, [userId]);
    await destroyUserSessions(env, userId);
    await d1Run(env, `DELETE FROM launcher_sesiones WHERE user_id = ?`, [userId]);
    await registrar(env, g, 'seguridad', 'reiniciar acceso', u.username || userId);
    return jsonResponse({ ok: true }, 200, NO_CACHE);
  }
  return jsonResponse({ error: 'Acción no válida.' }, 400);
});
