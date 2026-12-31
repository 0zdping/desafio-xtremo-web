// POST /api/auth/passkey/opciones  { tipo: 'alta' | 'entrar', codigo? }
// Opciones para navigator.credentials.create/get, con un reto nuevo de un solo uso (5 min).
import { requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/authGuard.js';
import { getUserRolesAndPermissions } from '../../../../backend/lib/permissions.js';
import { rateLimit } from '../../../../backend/lib/rateLimit.js';
import { origenYRp, crearReto, passkeysDe, motivoNoAlta, opcionesAlta, opcionesEntrar } from '../../../../backend/lib/passkeys.js';

const NO_CACHE = { 'Cache-Control': 'no-store' };

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const { allowed } = await rateLimit(env, `passkey-opciones:${g.user.id}`, 12, 60);
  if (!allowed) return jsonResponse({ error: 'Demasiados intentos. Espera un minuto.' }, 429);
  const rp = origenYRp(request);
  if (!rp) return jsonResponse({ error: 'Las passkeys solo funcionan en desafioxtremo.site.' }, 400);
  const body = (await request.json().catch(() => null)) || {};
  const existentes = await passkeysDe(env, g.user.id);
  if (body.tipo === 'alta') {
    const { roles } = await getUserRolesAndPermissions(env, g.user.id);
    const no = await motivoNoAlta(env, g.sesion, roles, body.codigo);
    if (no) return jsonResponse(no, 403, NO_CACHE);
    const reto = await crearReto(env, g.sesion, 'alta');
    return jsonResponse({ publicKey: opcionesAlta({ rpId: rp.rpId, reto, user: g.user, existentes }) }, 200, NO_CACHE);
  }
  if (body.tipo === 'entrar') {
    if (!existentes.length) return jsonResponse({ error: 'Aún no tienes ninguna passkey.', mfa: 'alta' }, 409, NO_CACHE);
    const reto = await crearReto(env, g.sesion, 'entrar');
    return jsonResponse({ publicKey: opcionesEntrar({ rpId: rp.rpId, reto, existentes }) }, 200, NO_CACHE);
  }
  return jsonResponse({ error: 'Tipo no válido.' }, 400);
});
