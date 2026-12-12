// Panel > Promoción: el interruptor de la campaña de apertura, la fecha, la meta y las bases.
//   GET /api/admin/promo   ajustes + resumen (promo.manage o sorteo.manage)
//   PUT /api/admin/promo   { publica?, apertura?, meta?, max_referidos?, bases_sorteo?, bases_creador? } (promo.manage)
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { hasPermission } from '../../../backend/lib/permissions.js';
import { d1Select, d1Run } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { ajustes, BASES_SORTEO, BASES_CREADOR } from '../../../backend/lib/promo.js';
import { registrar } from '../../../backend/lib/registro.js';

async function guardia(request, env, csrf) {
  const fn = csrf ? requirePermissionAndCsrf : requirePermission;
  let g = await fn(request, env, 'promo.manage');
  if (!g.ok && !csrf && g.status === 403) g = await fn(request, env, 'sorteo.manage');
  return g;
}

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await guardia(request, env, false);
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const a = await ajustes(env);
  const [tot] = await d1Select(
    env,
    `SELECT COUNT(*) AS total, SUM(CASE WHEN i.descalificada = 0 THEN 1 ELSE 0 END) AS validas,
            SUM(CASE WHEN i.descalificada = 0 AND u.en_discord = 1 THEN 1 ELSE 0 END) AS en_discord,
            SUM(CASE WHEN i.invitado_por IS NOT NULL THEN 1 ELSE 0 END) AS invitados,
            SUM(CASE WHEN i.premium = 1 THEN 1 ELSE 0 END) AS premium
     FROM inscripciones i JOIN users u ON u.id = i.user_id`
  );
  const [origenes, paises, dias] = await Promise.all([
    d1Select(env, `SELECT COALESCE(origen, 'directo') AS k, COUNT(*) AS n FROM inscripciones GROUP BY k ORDER BY n DESC`),
    d1Select(env, `SELECT pais AS k, COUNT(*) AS n FROM inscripciones GROUP BY pais ORDER BY n DESC LIMIT 12`),
    d1Select(env, `SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS n FROM inscripciones WHERE created_at >= datetime('now', '-30 days') GROUP BY d ORDER BY d`),
  ]);
  return jsonResponse({
    ajustes: { ...a, basesSorteoDefecto: BASES_SORTEO, basesCreadorDefecto: BASES_CREADOR },
    resumen: { ...(tot || {}), origenes, paises, dias },
    puedeGestionar: hasPermission(guard.permissions, 'promo.manage'),
  });
});

const FECHA_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z$/;

export const onRequestPut = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await guardia(request, env, true);
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);

  const cambios = [];
  if (body.apertura !== undefined) {
    const f = String(body.apertura);
    if (!FECHA_RE.test(f) || isNaN(Date.parse(f))) return jsonResponse({ error: 'Fecha no válida.' }, 400);
    cambios.push(['apertura', new Date(f).toISOString().replace('.000Z', 'Z')]);
  }
  if (body.meta !== undefined) {
    const n = Number(body.meta);
    if (!Number.isInteger(n) || n < 1 || n > 1000000) return jsonResponse({ error: 'Meta no válida.' }, 400);
    cambios.push(['meta', String(n)]);
  }
  if (body.max_referidos !== undefined) {
    const n = Number(body.max_referidos);
    if (!Number.isInteger(n) || n < 0 || n > 100) return jsonResponse({ error: 'Máximo de invitados no válido (0 a 100).' }, 400);
    cambios.push(['max_referidos', String(n)]);
  }
  for (const k of ['bases_sorteo', 'bases_creador']) {
    if (body[k] === undefined) continue;
    const t = String(body[k] || '').trim();
    if (t.length > 20000) return jsonResponse({ error: 'Las bases son demasiado largas.' }, 400);
    cambios.push([k, t]);
  }
  if (body.publica !== undefined) {
    if (body.publica) {
      // Con el premio sin escribir no se abre: evita publicar el borrador por accidente.
      const bases = cambios.find((c) => c[0] === 'bases_sorteo');
      const texto = bases ? bases[1] || BASES_SORTEO : (await ajustes(env)).basesSorteo;
      if (/\[POR DECIDIR/i.test(texto)) {
        return jsonResponse({ error: 'Las bases del sorteo todavía tienen partes [POR DECIDIR]. Complétalas antes de hacer pública la campaña.' }, 409);
      }
    }
    cambios.push(['publica', body.publica ? '1' : '0']);
  }
  if (!cambios.length) return jsonResponse({ error: 'Nada que cambiar.' }, 400);

  for (const [clave, valor] of cambios) {
    // bases vacías = volver al texto por defecto
    if ((clave === 'bases_sorteo' || clave === 'bases_creador') && !valor) {
      await d1Run(env, `DELETE FROM promo_ajustes WHERE clave = ?`, [clave]);
      continue;
    }
    await d1Run(
      env,
      `INSERT INTO promo_ajustes (clave, valor, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, updated_by = excluded.updated_by, updated_at = datetime('now')`,
      [clave, valor, guard.user.id]
    );
  }
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`, `${origin}/api/creador/info`, `${origin}/api/og`]);
  await registrar(env, guard, 'promoción', body.publica !== undefined ? (body.publica ? 'hacer pública' : 'hacer privada') : 'editar ajustes', 'campaña de apertura', cambios.map((c) => c[0]).join(', '));
  return jsonResponse({ ok: true, ajustes: await ajustes(env) });
});
