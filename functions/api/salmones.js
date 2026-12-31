// POST /api/salmones { salmones: [...] }: salmones que ha encontrado en la web quien tiene la sesión
// (los guarda el navegador hasta entonces). Devuelve los de su cuenta, también los del launcher.
import { requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../backend/lib/authGuard.js';
import { rateLimit } from '../../backend/lib/rateLimit.js';
import { leerJson } from '../../backend/lib/launcherHttp.js';
import { apuntar } from '../../backend/lib/salmones.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

export const onRequestPost = withQuotaHandling(async (context) => {
  const g = await requireAuthAndCsrf(context.request, context.env);
  if (!g.ok) return jsonResponse(g.body, g.status, NO_CACHE);
  const { allowed } = await rateLimit(context.env, `salmones:${g.user.id}`, 20, 60);
  if (!allowed) return jsonResponse({ error: 'Espera un momento.' }, 429, NO_CACHE);
  const { datos } = await leerJson(context.request, 1000);
  if (!datos) return jsonResponse({ error: 'Datos no válidos.' }, 400, NO_CACHE);
  return jsonResponse(await apuntar(context, g.user.id, datos.salmones), 200, NO_CACHE);
});
