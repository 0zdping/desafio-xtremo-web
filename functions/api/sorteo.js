// GET /api/sorteo: bases del sorteo, meta y contador (página /sorteo). Solo si la campaña es pública.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { ajustes, inscritosPublicos } from '../../backend/lib/promo.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 60, async () => {
    const a = await ajustes(context.env);
    if (!a.publica) return { publica: false };
    return { publica: true, apertura: a.apertura, meta: a.meta, maxReferidos: a.maxReferidos, bases: a.basesSorteo, inscritos: await inscritosPublicos(context.env, a) };
  });
});
