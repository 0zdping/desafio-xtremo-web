// GET    /api/auth/passkey          tus passkeys
// DELETE /api/auth/passkey?id=...   quita una (pide passkey reciente; al staff no le deja quitar la última)
import { requireAuth, requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/authGuard.js';
import { getUserRolesAndPermissions } from '../../../../backend/lib/permissions.js';
import { d1Run } from '../../../../backend/lib/db.js';
import { ahoraSeg } from '../../../../backend/lib/session.js';
import { esStaffPorRangos, RECIENTE_SEGUNDOS } from '../../../../backend/lib/mfa.js';
import { passkeysDe } from '../../../../backend/lib/passkeys.js';
import { registrar } from '../../../../backend/lib/registro.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuth(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const lista = await passkeysDe(env, g.user.id);
  return jsonResponse({ passkeys: lista.map((p) => ({ id: p.id, corto: p.id.slice(0, 8), nombre: p.nombre, creada: p.creada, ultima: p.ultima })) }, 200, NO_CACHE);
});

export const onRequestDelete = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status);
  const t = ahoraSeg();
  if (!g.sesion.mfa_ultima || t - g.sesion.mfa_ultima > RECIENTE_SEGUNDOS) {
    return jsonResponse({ error: 'Confirma tu passkey para quitar una.', mfa: 'confirmar' }, 401);
  }
  const id = new URL(request.url).searchParams.get('id') || '';
  const lista = await passkeysDe(env, g.user.id);
  const p = lista.find((x) => x.id === id);
  if (!p) return jsonResponse({ error: 'No existe.' }, 404);
  const { roles } = await getUserRolesAndPermissions(env, g.user.id);
  if (lista.length === 1 && esStaffPorRangos(roles)) {
    return jsonResponse({ error: 'Es tu única passkey: añade otra antes de quitar esta, o te quedarías fuera del panel.' }, 409);
  }
  await d1Run(env, `DELETE FROM passkeys WHERE id = ? AND user_id = ?`, [id, g.user.id]);
  await registrar(env, g, 'seguridad', 'quitar passkey', g.user.username, p.nombre);
  return jsonResponse({ ok: true }, 200, NO_CACHE);
});
