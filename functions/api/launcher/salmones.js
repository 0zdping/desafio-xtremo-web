// POST /api/launcher/salmones { salmones: [...] }: lo mismo que /api/salmones, con la sesión del launcher.
import { withQuotaHandling, jsonResponse } from '../../../backend/lib/http.js';
import { conLauncher, leerJson } from '../../../backend/lib/launcherHttp.js';
import { rateLimit } from '../../../backend/lib/rateLimit.js';
import { apuntar } from '../../../backend/lib/salmones.js';

export const onRequestPost = withQuotaHandling(async (context) => {
  const { u, error } = await conLauncher(context.request, context.env);
  if (error) return error;
  const { allowed } = await rateLimit(context.env, `salmones:${u.id}`, 20, 60);
  if (!allowed) return jsonResponse({ error: 'Espera un momento.' }, 429);
  const { datos } = await leerJson(context.request, 1000);
  if (!datos) return jsonResponse({ error: 'Datos no válidos.' }, 400);
  return jsonResponse(await apuntar(context, u.id, datos.salmones));
});
