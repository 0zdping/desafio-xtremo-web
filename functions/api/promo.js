// GET /api/promo: estado público de la campaña de apertura (portada, launcher).
// Mientras no es pública solo dice { publica: false }: ni la fecha sale de aquí.
// Caché de borde 60 s; el panel la purga al cambiar los ajustes.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { ajustes, inscritosPublicos } from '../../backend/lib/promo.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 60, async () => {
    const a = await ajustes(context.env);
    if (!a.publica) return { publica: false };
    return { publica: true, apertura: a.apertura, meta: a.meta, maxReferidos: a.maxReferidos, inscritos: await inscritosPublicos(context.env, a) };
  });
});
