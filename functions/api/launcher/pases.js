// GET /api/launcher/pases: quién tiene pase, por nombre de Minecraft. Lo leen DXPases (beneficios dentro
// del servidor), DX Login (entrada anticipada al lobby) y el launcher. Público, caché de 1 min.
import { withQuotaHandling } from '../../../backend/lib/http.js';
import { cachedPublicJson } from '../../../backend/lib/edgeCache.js';
import { todosLosPases } from '../../../backend/lib/pases.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 60, async () => {
    const pases = { xtremo: [], plus: [] };
    for (const p of await todosLosPases(context.env)) pases[p.pase].push(p.nombre);
    return { pases };
  });
});
