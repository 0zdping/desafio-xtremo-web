// GET /api/launcher/juego-limpio: lo que el equipo ha prohibido (o aprobado a mano) desde el panel,
// además de la lista fija del launcher. Lo lee el launcher al pulsar JUGAR. Público, caché 5 min;
// el panel lo purga al cambiarlo.
import { withQuotaHandling } from '../../../backend/lib/http.js';
import { cachedPublicJson } from '../../../backend/lib/edgeCache.js';
import { listaParaLauncher } from '../../../backend/lib/juegoLimpio.js';

export const onRequestGet = withQuotaHandling(async (context) =>
  cachedPublicJson(context, context.request.url, 300, () => listaParaLauncher(context.env))
);
