// POST /api/auth/passkey/alta  { respuesta, nombre?, codigo? }: guarda una passkey nueva.
import { requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/authGuard.js';
import { getUserRolesAndPermissions } from '../../../../backend/lib/permissions.js';
import { d1Run, d1First } from '../../../../backend/lib/db.js';
import { ahoraSeg } from '../../../../backend/lib/session.js';
import { verificarAlta } from '../../../../backend/lib/webauthn.js';
import { origenYRp, consumirReto, motivoNoAlta, confirmarSesion } from '../../../../backend/lib/passkeys.js';
import { sha256Hex } from '../../../../backend/lib/launcher.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const rp = origenYRp(request);
  if (!rp) return jsonResponse({ error: 'Las passkeys solo funcionan en desafioxtremo.site.' }, 400);
  const texto = await request.text();
  if (texto.length > 16000) return jsonResponse({ error: 'Respuesta demasiado grande.' }, 413);
  let body;
  try { body = JSON.parse(texto); } catch { body = null; }
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Petición no válida.' }, 400);
  const reto = await consumirReto(env, g.sesion, 'alta');
  if (!reto) return jsonResponse({ error: 'El reto ha caducado. Vuelve a intentarlo.' }, 400);
  // Las reglas se comprueban otra vez: entre pedir opciones y llegar aquí pudo cambiar algo.
  const { roles } = await getUserRolesAndPermissions(env, g.user.id);
  const no = await motivoNoAlta(env, g.sesion, roles, body.codigo);
  if (no) return jsonResponse(no, 403);
  let cred;
  try {
    cred = await verificarAlta({ respuesta: body.respuesta, reto, origen: rp.origen, rpId: rp.rpId });
  } catch (err) {
    return jsonResponse({ error: `No se pudo registrar la passkey: ${err.message}` }, 400);
  }
  if (await d1First(env, `SELECT 1 AS si FROM passkeys WHERE id = ?`, [cred.id])) return jsonResponse({ error: 'Esa passkey ya está registrada.' }, 409);
  const nombre = typeof body.nombre === 'string' ? body.nombre.replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 40) : '';
  await d1Run(env, `INSERT INTO passkeys (id, user_id, clave, alg, contador, nombre, transportes, creada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [cred.id, g.user.id, JSON.stringify(cred.jwk), cred.alg, cred.contador, nombre || 'Passkey', JSON.stringify(cred.transportes), ahoraSeg()]);
  if (typeof body.codigo === 'string') await d1Run(env, `DELETE FROM passkey_altas WHERE codigo_hash = ?`, [await sha256Hex(body.codigo)]).catch(() => {});
  await registrar(env, g, 'seguridad', 'crear passkey', g.user.username, nombre || 'Passkey');
  // Crearla también cuenta como confirmarla.
  const { cookie, hasta } = await confirmarSesion(env, g.sesion);
  const res = jsonResponse({ ok: true, hasta }, 201, { 'Cache-Control': 'no-store' });
  res.headers.append('Set-Cookie', cookie);
  return res;
});
