// GET /api/creador/info: bases de Creador Xtremo y si se aceptan postulaciones (página /creador).
// Caché 120 s; la purgan el panel de Promoción y el de Postulaciones.
import { withQuotaHandling } from '../../../backend/lib/http.js';
import { cachedPublicJson } from '../../../backend/lib/edgeCache.js';
import { d1First, d1Select } from '../../../backend/lib/db.js';
import { ajustes } from '../../../backend/lib/promo.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 120, async () => {
    const { env } = context;
    const [a, puesto, fundadores] = await Promise.all([
      ajustes(env),
      d1First(env, `SELECT abierta FROM postulacion_puestos WHERE slug = 'creador'`),
      d1Select(env, `SELECT nombre, canal FROM creadores WHERE activo = 1 AND fundador = 1 ORDER BY created_at LIMIT 24`).catch(() => []),
    ]);
    return { abierto: !!(puesto && puesto.abierta), bases: a.basesCreador, fundadores };
  });
});
