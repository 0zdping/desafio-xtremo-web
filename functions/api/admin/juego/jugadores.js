// Panel > Juego > Jugadores: lo mismo que ve el staff en el launcher, pero en la web.
//   GET /api/admin/juego/jugadores?q=&orden=minutos|reciente|nuevos     lista + resumen + quién está conectado
//   GET /api/admin/juego/jugadores?nombre=X                            ficha (sanciones, reportes, cuenta web)
// Permiso sanctions.access (el mismo que la sección de staff del launcher). Sin caché: es privado.
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1First } from '../../../../backend/lib/db.js';
import { NOMBRE_MC } from '../../../../backend/lib/launcher.js';

const ORDEN = {
  minutos: 'j.minutos DESC',
  reciente: 'COALESCE(j.ultima_real, j.ultima_vez, j.primera_vez) DESC',
  nuevos: 'j.primera_vez DESC',
};

async function ficha(env, nombre) {
  const n = nombre.toLowerCase();
  const [j, vinculo, sanciones, reportes] = await Promise.all([
    d1First(env, `SELECT nombre, uuid, primera_vez, ultima_real, ultima_vez, ultimo_servidor, minutos, clan_siglas, clan_nombre FROM jugadores WHERE nombre_lower = ?`, [n]),
    d1First(env, `SELECT v.nombre, v.premium, v.created_at, u.username, u.id AS user_id FROM mc_vinculos v JOIN users u ON u.id = v.user_id WHERE v.nombre_lower = ?`, [n]).catch(() => null),
    d1Select(
      env,
      `SELECT id, type, reason, staff_name, created_at, origen, servidor, expires_at, revocada_at, revocada_por
       FROM sanctions WHERE lower(target_nick) = ? ORDER BY created_at DESC LIMIT 50`,
      [n]
    ),
    d1Select(env, `SELECT id, autor_nombre, motivo, detalle, estado, created_at FROM reportes WHERE lower(objetivo) = ? ORDER BY created_at DESC LIMIT 30`, [n]).catch(() => []),
  ]);
  const inscripcion = await d1First(env, `SELECT created_at, pais, premium, descalificada FROM inscripciones WHERE mc_nombre_lower = ?`, [n]).catch(() => null);
  if (!j && !vinculo && !sanciones.length && !reportes.length) return { existe: false, nombre };
  return { existe: true, nombre: j ? j.nombre : vinculo ? vinculo.nombre : nombre, jugador: j, cuentaWeb: vinculo, inscripcion, sanciones, reportes };
}

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'sanctions.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const url = new URL(request.url);
  const nombre = url.searchParams.get('nombre');
  if (nombre !== null) {
    if (!NOMBRE_MC.test(nombre)) return jsonResponse({ error: 'Nombre de Minecraft no válido.' }, 400);
    return jsonResponse(await ficha(env, nombre), 200, { 'Cache-Control': 'private, no-store' });
  }

  const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  const orden = ORDEN[url.searchParams.get('orden')] || ORDEN.reciente;
  const [lista, resumen, estado, staff, porDia] = await Promise.all([
    d1Select(
      env,
      `SELECT j.nombre, j.uuid, j.primera_vez, j.ultima_real, j.ultima_vez, j.ultimo_servidor, j.minutos, j.clan_siglas, j.clan_nombre,
              v.premium, u.username AS discord,
              (SELECT COUNT(*) FROM sanctions s WHERE lower(s.target_nick) = j.nombre_lower) AS sanciones
       FROM jugadores j LEFT JOIN mc_vinculos v ON v.nombre_lower = j.nombre_lower LEFT JOIN users u ON u.id = v.user_id
       ${q ? 'WHERE j.nombre_lower LIKE ?' : ''} ORDER BY ${orden} LIMIT 100`,
      q ? [`%${q}%`] : []
    ),
    d1First(
      env,
      `SELECT COUNT(*) AS total, COALESCE(SUM(minutos), 0) AS minutos,
              SUM(CASE WHEN primera_vez >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS nuevos7,
              SUM(CASE WHEN COALESCE(ultima_real, ultima_vez) >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS activos7,
              SUM(CASE WHEN COALESCE(ultima_real, ultima_vez) >= datetime('now', '-1 days') THEN 1 ELSE 0 END) AS activos1
       FROM jugadores`
    ),
    d1Select(env, `SELECT clave, valor, updated_at FROM servidor_estado`).catch(() => []),
    d1Select(env, `SELECT nombre, servidor, desde, vanish, modo_staff FROM staff_online ORDER BY nombre`).catch(() => []),
    d1Select(
      env,
      `SELECT date(primera_vez) AS d, COUNT(*) AS n FROM jugadores WHERE primera_vez >= datetime('now', '-30 days') GROUP BY d ORDER BY d`
    ),
  ]);
  const vinculados = await d1First(env, `SELECT COUNT(*) AS n, SUM(premium) AS premium FROM mc_vinculos`).catch(() => null);

  const fila = (k) => estado.find((e) => e.clave === k);
  const online = fila('online');
  let conectados = null;
  if (online && Date.now() - Date.parse(`${online.updated_at.replace(' ', 'T')}Z`) < 12 * 60000) {
    try { conectados = JSON.parse(online.valor) || {}; } catch (err) { conectados = {}; }
  }
  return jsonResponse(
    {
      jugadores: lista,
      resumen: { ...(resumen || {}), vinculados: Number(vinculados && vinculados.n) || 0, premium: Number(vinculados && vinculados.premium) || 0 },
      nuevosPorDia: porDia,
      conectados,
      conectadosActualizado: online ? online.updated_at : null,
      staffOnline: staff,
      servidor: {
        desafio: (fila('desafio') || {}).valor || 'desconocido',
        acceso: (fila('acceso') || {}).valor || 'staff',
        previsto: (fila('previsto') || {}).valor || '',
        actualizado: (fila('desafio') || {}).updated_at || null,
      },
    },
    200,
    { 'Cache-Control': 'private, no-store' }
  );
});
