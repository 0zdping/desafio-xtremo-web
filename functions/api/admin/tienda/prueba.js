// POST /api/admin/tienda/prueba { pase, nombre }: cesta de prueba para comprobar toda la cadena (Tebex, aviso,
// rol, servidor y launcher) con la tienda todavía cerrada al público. Solo quien gestiona la tienda. Mientras
// Tebex no apruebe la tienda solo deja pagar con sus métodos de prueba; después, sería una compra de verdad.
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { clientIp } from '../../../../backend/lib/rateLimit.js';
import { NICK_RE } from '../../../../backend/lib/promo.js';
import { ajustesTienda, configurada, crearCesta, paseDeNombre, PASES } from '../../../../backend/lib/pases.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requirePermissionAndCsrf(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  const b = await request.json().catch(() => null);
  const pase = b && String(b.pase || '');
  const nombre = b && String(b.nombre || '').trim();
  if (!b || !Object.prototype.hasOwnProperty.call(PASES, pase)) return jsonResponse({ error: 'Ese pase no existe.' }, 400);
  if (!NICK_RE.test(nombre)) return jsonResponse({ error: 'Nick de Minecraft no válido.' }, 400);
  const a = await ajustesTienda(env);
  if (!configurada(env, a) || !a[`paquete_${pase}`]) return jsonResponse({ error: 'Faltan el token público, las claves o el número de ese paquete.' }, 409);
  const tiene = await paseDeNombre(env, nombre);
  if (pase === 'mejora' && tiene !== 'xtremo') return jsonResponse({ error: `La mejora solo sirve si ${nombre} tiene el Pase Xtremo.` }, 409);
  if (tiene === 'plus' || tiene === pase) return jsonResponse({ error: `${nombre} ya tiene el ${PASES[tiene].nombre}.` }, 409);
  try {
    const url = await crearCesta(env, a, {
      pase, nombre, ip: clientIp(request), origen: new URL(request.url).origin,
      custom: { user: g.user.id, nombre, regalo: 0, oculto: 1 },
    });
    await registrar(env, g, 'tienda', 'compra de prueba', `${nombre}: ${PASES[pase].nombre}`);
    return jsonResponse({ url });
  } catch (err) {
    // Al equipo sí se le dice qué ha contestado Tebex: es justo lo que se está probando.
    return jsonResponse({ error: `Tebex no ha creado la cesta (${String(err && err.message).slice(0, 80)}).` }, 502);
  }
});
