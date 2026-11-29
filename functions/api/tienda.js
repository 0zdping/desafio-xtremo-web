// GET /api/tienda: productos visibles de la tienda (cosméticos del launcher). Todavía sin pagos:
// la estructura está lista para cuando se decidan los cosméticos y el método de pago.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { d1Select } from '../../backend/lib/db.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 300, async () => {
    const productos = await d1Select(
      context.env,
      `SELECT slug, nombre, descripcion, tipo, cosmetico, imagen, precio_centimos FROM tienda_productos WHERE visible = 1 ORDER BY orden, id`
    ).catch(() => []);
    return { abierta: false, productos };
  });
});
