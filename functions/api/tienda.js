// GET /api/tienda: si está abierta, precios, productos sueltos visibles y quién apoya (los que tienen
// pase y no han pedido salir). Público, caché de 5 min; las compras y el panel lo purgan.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { d1Select } from '../../backend/lib/db.js';
import { ajustesTienda, lista, todosLosPases, PASES } from '../../backend/lib/pases.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 300, async () => {
    const [productos, a, pases] = await Promise.all([
      d1Select(context.env, `SELECT slug, nombre, descripcion, tipo, cosmetico, imagen, precio_centimos FROM tienda_productos WHERE visible = 1 ORDER BY orden, id`).catch(() => []),
      ajustesTienda(context.env),
      todosLosPases(context.env),
    ]);
    return {
      abierta: lista(context.env, a),
      precios: Object.fromEntries(Object.entries(PASES).map(([k, p]) => [k, p.centimos])),
      mejora: Boolean(a.paquete_mejora),
      productos,
      apoyos: pases.filter((p) => p.mostrar).map(({ nombre, pase }) => ({ nombre, pase })),
    };
  });
});
