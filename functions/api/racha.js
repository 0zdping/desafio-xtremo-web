// GET  /api/racha   tu racha de hoy (con sesión)
// POST /api/racha   «Reclamar el día» (sesión + CSRF; inscrito y en el Discord del Desafío)
// Reglas en backend/lib/racha.js. Una escritura por persona y día.
import { requireAuth, requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../backend/lib/authGuard.js';
import { d1First } from '../../backend/lib/db.js';
import { rateLimit } from '../../backend/lib/rateLimit.js';
import { leerRacha, guardarRacha, reclamar, estado, hoyMadrid, RACHA_CADA, RACHA_MAX_PAPELETAS, PAPELETAS_TOPE } from '../../backend/lib/racha.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

async function requisitos(env, userId) {
  const f = await d1First(env, `SELECT u.en_discord, i.descalificada, i.user_id AS inscrito FROM users u LEFT JOIN inscripciones i ON i.user_id = u.id WHERE u.id = ?`, [userId]);
  return { inscrito: Boolean(f && f.inscrito), enDiscord: Boolean(f && f.en_discord === 1), descalificada: Boolean(f && f.descalificada) };
}

function respuesta(fila, req, extra = {}) {
  return { ...estado(fila), reglas: { cada: RACHA_CADA, max: RACHA_MAX_PAPELETAS, tope: PAPELETAS_TOPE }, requisitos: req, hoy: hoyMadrid(), ...extra };
}

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuth(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status, NO_CACHE);
  const [fila, req] = await Promise.all([leerRacha(env, g.user.id), requisitos(env, g.user.id)]);
  return jsonResponse(respuesta(fila, req), 200, NO_CACHE);
});

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const g = await requireAuthAndCsrf(request, env);
  if (!g.ok) return jsonResponse(g.body, g.status, NO_CACHE);
  const { allowed } = await rateLimit(env, `racha:${g.user.id}`, 6, 60);
  if (!allowed) return jsonResponse({ error: 'Espera un momento.' }, 429, NO_CACHE);
  const req = await requisitos(env, g.user.id);
  if (!req.inscrito) return jsonResponse({ error: 'Inscríbete primero para empezar tu racha.', requisitos: req }, 409, NO_CACHE);
  if (!req.enDiscord) return jsonResponse({ error: 'Entra en el Discord del Desafío y vuelve a iniciar sesión para contar tu racha.', requisitos: req }, 409, NO_CACHE);
  if (req.descalificada) return jsonResponse({ error: 'Tu inscripción está descalificada.', requisitos: req }, 403, NO_CACHE);
  const previa = await leerRacha(env, g.user.id);
  const r = reclamar(previa);
  if (!r) return jsonResponse(respuesta(previa, req, { yaHecho: true }), 200, NO_CACHE);
  const ok = await guardarRacha(env, g.user.id, previa, r.fila);
  if (!ok) return jsonResponse(respuesta(await leerRacha(env, g.user.id), req, { yaHecho: true }), 200, NO_CACHE);
  return jsonResponse(respuesta(r.fila, req, { papeleta: r.papeleta, perdonUsado: r.perdonUsado }), 200, NO_CACHE);
});
