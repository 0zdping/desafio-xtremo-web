// GET /api/tienda/mi: tu nick y el pase que tienes. Si te regalaron uno y tu cuenta de Minecraft está
// vinculada desde el launcher (así se sabe que es tuya), queda a tu nombre y te llega el rol de Discord.
import { requireAuth, jsonResponse, withQuotaHandling } from '../../../backend/lib/authGuard.js';
import { d1First, d1Run } from '../../../backend/lib/db.js';
import { paseDeNombre, ponerRol, EDICION } from '../../../backend/lib/pases.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const g = await requireAuth(request, env);
  if (!g.ok) return jsonResponse({ sesion: false }, 200, NO_CACHE);
  const f = await d1First(
    env,
    `SELECT v.nombre AS vinculo, i.mc_nombre AS inscrito, u.en_discord FROM users u LEFT JOIN mc_vinculos v ON v.user_id = u.id LEFT JOIN inscripciones i ON i.user_id = u.id AND i.mc_nombre NOT LIKE '~%' WHERE u.id = ?`,
    [g.user.id]
  ).catch(() => null);
  const nombre = (f && (f.vinculo || f.inscrito)) || '';
  let pase = null;
  if (nombre) {
    pase = await paseDeNombre(env, nombre).catch(() => null);
    if (pase && f.vinculo) {
      const suelto = await d1First(env, `SELECT id FROM pases_compras WHERE nombre = ? COLLATE NOCASE AND edicion = ? AND estado = 'activa' AND user_id IS NULL LIMIT 1`, [nombre, EDICION]);
      if (suelto) {
        await d1Run(env, `UPDATE pases_compras SET user_id = ?, updated_at = datetime('now') WHERE nombre = ? COLLATE NOCASE AND edicion = ? AND estado = 'activa' AND user_id IS NULL`, [g.user.id, nombre, EDICION]);
        context.waitUntil(ponerRol(env, g.user.id));
      }
    }
  }
  return jsonResponse({ sesion: true, nombre, pase, en_discord: f && f.en_discord === 1 }, 200, NO_CACHE);
});
