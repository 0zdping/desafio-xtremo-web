// GET /api/og: la imagen que enseñan Discord, WhatsApp, X... al compartir la web (og:image).
// Con la campaña de apertura pública, la del logo DX con «Abrimos el 17 de julio»; si no, la de
// siempre. Es una redirección: los rastreadores la siguen y apenas gasta peticiones.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { ajustes } from '../../backend/lib/promo.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  const origin = new URL(context.request.url).origin;
  // el ajuste se lee a través de la caché de borde (una consulta cada 10 min como mucho)
  const r = await cachedPublicJson(context, `${origin}/api/og`, 600, async () => ({ publica: (await ajustes(context.env)).publica }));
  const { publica } = await r.clone().json().catch(() => ({ publica: false }));
  const img = publica ? '/assets/og-apertura.png' : '/assets/og-image.png';
  return new Response(null, { status: 302, headers: { Location: origin + img, 'Cache-Control': 'public, max-age=600' } });
});
