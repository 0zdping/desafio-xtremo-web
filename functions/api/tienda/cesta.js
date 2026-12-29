// POST /api/tienda/cesta { pase, nombre, regalo?, oculto?, acepto }: crea la cesta en Tebex y devuelve
// adónde hay que ir a pagar. Con sesión (el rol de Discord va a esa cuenta) y CSRF.
import { requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/authGuard.js';
import { rateLimit, clientIp } from '../../../backend/lib/rateLimit.js';
import { NICK_RE } from '../../../backend/lib/promo.js';
import { ajustesTienda, lista, crearCesta, paseDeNombre, PASES } from '../../../backend/lib/pases.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status, NO_CACHE);
  const { allowed } = await rateLimit(env, `cesta:${g.user.id}`, 8, 600);
  if (!allowed) return jsonResponse({ error: 'Demasiados intentos. Espera unos minutos.' }, 429, NO_CACHE);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400, NO_CACHE);
  let pase = String(b.pase || '');
  if (!['xtremo', 'plus'].includes(pase)) return jsonResponse({ error: 'Ese pase no existe.' }, 400, NO_CACHE);
  const nombre = String(b.nombre || '').trim();
  if (!NICK_RE.test(nombre)) return jsonResponse({ error: 'El nick de Minecraft tiene que tener entre 3 y 16 letras, números o guiones bajos.' }, 400, NO_CACHE);
  if (b.acepto !== true) return jsonResponse({ error: 'Marca que has leído qué incluye y cómo se devuelve.' }, 400, NO_CACHE);
  const a = await ajustesTienda(env);
  if (!lista(env, a)) return jsonResponse({ error: 'La tienda todavía no está abierta.' }, 409, NO_CACHE);
  const tiene = await paseDeNombre(env, nombre);
  if (tiene === 'plus' || tiene === pase) return jsonResponse({ error: `${nombre} ya tiene el ${PASES[tiene].nombre}.` }, 409, NO_CACHE);
  if (tiene === 'xtremo' && pase === 'plus' && a.paquete_mejora) pase = 'mejora';
  try {
    const url = await crearCesta(env, a, {
      pase, nombre, ip: clientIp(request), origen: new URL(request.url).origin,
      custom: { user: g.user.id, nombre, regalo: b.regalo ? 1 : 0, oculto: b.oculto ? 1 : 0 },
    });
    return jsonResponse({ url }, 200, NO_CACHE);
  } catch (err) {
    console.error('cesta', String(err && err.message));
    return jsonResponse({ error: 'No se pudo preparar el pago. Prueba otra vez en un momento.' }, 502, NO_CACHE);
  }
});
