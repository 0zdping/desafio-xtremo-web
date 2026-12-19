// POST /api/auth/passkey/entrar  { respuesta }: confirma la sesión con una passkey (12 h).
import { requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/authGuard.js';
import { d1First, d1Run } from '../../../../backend/lib/db.js';
import { ahoraSeg } from '../../../../backend/lib/session.js';
import { rateLimit } from '../../../../backend/lib/rateLimit.js';
import { verificarEntrada } from '../../../../backend/lib/webauthn.js';
import { origenYRp, consumirReto, confirmarSesion } from '../../../../backend/lib/passkeys.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const { allowed } = await rateLimit(env, `passkey-entrar:${g.user.id}`, 10, 300);
  if (!allowed) return jsonResponse({ error: 'Demasiados intentos. Espera unos minutos.' }, 429);
  const rp = origenYRp(request);
  if (!rp) return jsonResponse({ error: 'Las passkeys solo funcionan en desafioxtremo.site.' }, 400);
  const texto = await request.text();
  if (texto.length > 16000) return jsonResponse({ error: 'Respuesta demasiado grande.' }, 413);
  let body;
  try { body = JSON.parse(texto); } catch { return jsonResponse({ error: 'Petición no válida.' }, 400); }
  const reto = await consumirReto(env, g.sesion, 'entrar');
  if (!reto) return jsonResponse({ error: 'El reto ha caducado. Vuelve a intentarlo.' }, 400);
  const id = body && body.respuesta && body.respuesta.id;
  if (typeof id !== 'string' || id.length > 1400) return jsonResponse({ error: 'Passkey no válida.' }, 400);
  // Solo una passkey de ESTA cuenta: la de otro no sirve aunque la firma sea buena.
  const clave = await d1First(env, `SELECT id, clave, alg, contador FROM passkeys WHERE id = ? AND user_id = ?`, [id, g.user.id]);
  if (!clave) return jsonResponse({ error: 'Esa passkey no es de esta cuenta.' }, 403);
  let r;
  try {
    r = await verificarEntrada({ respuesta: body.respuesta, reto, origen: rp.origen, rpId: rp.rpId, clave });
  } catch (err) {
    await registrar(env, g, 'seguridad', 'passkey rechazada', g.user.username, err.message);
    return jsonResponse({ error: err.message }, 403);
  }
  await d1Run(env, `UPDATE passkeys SET contador = ?, ultima = ? WHERE id = ?`, [r.contador, ahoraSeg(), clave.id]);
  const { cookie, hasta } = await confirmarSesion(env, g.sesion);
  const res = jsonResponse({ ok: true, hasta }, 200, { 'Cache-Control': 'no-store' });
  res.headers.append('Set-Cookie', cookie);
  return res;
});
