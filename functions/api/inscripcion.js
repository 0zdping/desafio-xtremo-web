// Inscripción para la apertura (página /inscripcion). Una por cuenta de Discord.
//   GET    /api/inscripcion   mi inscripción, papeletas, invitados y si estoy en el Discord
//   POST   /api/inscripcion   { mc_nombre, premium, pais, acepto, ref?, origen? }  crear o actualizar
//   DELETE /api/inscripcion   borrar mi inscripción (y con ella mis datos de la campaña)
// Mientras la campaña no es pública solo pueden usarla quienes la revisan (promo.manage / sorteo.manage).
import { requireAuth, requireAuthAndCsrf, jsonResponse, withQuotaHandling } from '../../backend/lib/authGuard.js';
import { d1First, d1Run, d1Lote } from '../../backend/lib/db.js';
import { rateLimit } from '../../backend/lib/rateLimit.js';
import { purgeEdgeCache } from '../../backend/lib/edgeCache.js';
import {
  ajustes, puedeVerPrivada, miInscripcion, NICK_RE, PAISES, nuevoCodigo, limpiarCodigo, limpiarOrigen,
  PRIVACIDAD_VERSION, inscritosPublicos, marcaBorrada, esBorrada,
} from '../../backend/lib/promo.js';

const NO_CACHE = { 'Cache-Control': 'private, no-store' };

async function puede(env, user) {
  const a = await ajustes(env);
  const privada = !a.publica && user ? await puedeVerPrivada(env, user.id) : false;
  return { a, ok: a.publica || privada, vistaPrevia: !a.publica && privada };
}

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requireAuth(request, env);
  const user = guard.ok ? guard.user : null;
  const { a, ok, vistaPrevia } = await puede(env, user);
  if (!ok) return jsonResponse({ publica: false }, 200, NO_CACHE);
  const promo = { publica: a.publica, vistaPrevia, apertura: a.apertura, meta: a.meta, maxReferidos: a.maxReferidos, inscritos: await inscritosPublicos(env, a) };
  if (!user) return jsonResponse({ promo, sesion: false }, 200, NO_CACHE);
  const [u, vinculo, inscripcion] = await Promise.all([
    d1First(env, `SELECT en_discord, discord_comprobado_at FROM users WHERE id = ?`, [user.id]),
    d1First(env, `SELECT nombre, premium FROM mc_vinculos WHERE user_id = ?`, [user.id]),
    miInscripcion(env, user.id, a),
  ]);
  return jsonResponse(
    {
      promo,
      sesion: true,
      usuario: { nombre: user.username, avatar: user.avatar },
      en_discord: u && u.en_discord === 1 ? true : u && u.en_discord === 0 ? false : null,
      discord_comprobado_at: u ? u.discord_comprobado_at : null,
      vinculo: vinculo ? { nombre: vinculo.nombre, premium: !!vinculo.premium } : null,
      inscripcion,
    },
    200,
    NO_CACHE
  );
});

async function resolverRef(env, ref, yoId) {
  const codigo = limpiarCodigo(ref);
  if (!codigo) return { invitado_por: null, ref_codigo: null };
  const ins = await d1First(env, `SELECT user_id FROM inscripciones WHERE codigo = ? AND descalificada = 0`, [codigo]);
  if (ins && ins.user_id !== yoId) return { invitado_por: ins.user_id, ref_codigo: codigo };
  const cre = await d1First(env, `SELECT user_id FROM creadores WHERE codigo = ? AND activo = 1`, [codigo]);
  if (cre && cre.user_id !== yoId) return { invitado_por: cre.user_id, ref_codigo: codigo };
  return { invitado_por: null, ref_codigo: null };
}

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requireAuthAndCsrf(request, env);
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const user = guard.user;
  const rl = await rateLimit(env, `inscripcion:${user.id}`, 12, 3600);
  if (!rl.allowed) return jsonResponse({ error: 'Demasiados cambios seguidos. Prueba dentro de un rato.' }, 429);

  const { a, ok } = await puede(env, user);
  if (!ok) return jsonResponse({ error: 'La inscripción todavía no está abierta.' }, 409);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Datos no válidos.' }, 400);
  const nombre = String(body.mc_nombre || '').trim();
  if (!NICK_RE.test(nombre)) return jsonResponse({ error: 'El nick de Minecraft tiene que tener entre 3 y 16 letras, números o guiones bajos.' }, 400);
  const pais = String(body.pais || '').toUpperCase();
  if (!PAISES.has(pais)) return jsonResponse({ error: 'Elige tu país.' }, 400);
  if (body.acepto !== true) return jsonResponse({ error: 'Tienes que aceptar el aviso de privacidad.' }, 400);
  const premium = body.premium === true ? 1 : 0;

  const ocupado = await d1First(env, `SELECT user_id FROM inscripciones WHERE mc_nombre_lower = ?`, [nombre.toLowerCase()]);
  if (ocupado && ocupado.user_id !== user.id) {
    return jsonResponse({ error: 'Ese nick ya está inscrito con otra cuenta de Discord. Si es tuyo, escríbenos por Discord.' }, 409);
  }

  const previa = await d1First(env, `SELECT mc_nombre FROM inscripciones WHERE user_id = ?`, [user.id]);
  if (previa) {
    // Descalificado que borró sus datos y vuelve: necesita un enlace nuevo, y sigue descalificado.
    if (esBorrada(previa.mc_nombre)) await d1Run(env, `UPDATE inscripciones SET codigo = ? WHERE user_id = ?`, [nuevoCodigo(), user.id]);
    await d1Run(
      env,
      `UPDATE inscripciones SET mc_nombre = ?, mc_nombre_lower = ?, premium = ?, pais = ?, privacidad_version = ?, privacidad_at = datetime('now'), updated_at = datetime('now') WHERE user_id = ?`,
      [nombre, nombre.toLowerCase(), premium, pais, PRIVACIDAD_VERSION, user.id]
    );
  } else {
    const { invitado_por, ref_codigo } = await resolverRef(env, body.ref, user.id);
    const origen = limpiarOrigen(body.origen);
    let hecho = false;
    for (let i = 0; i < 4 && !hecho; i++) {
      try {
        await d1Run(
          env,
          `INSERT INTO inscripciones (user_id, mc_nombre, mc_nombre_lower, premium, pais, codigo, invitado_por, ref_codigo, origen, privacidad_version, privacidad_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
          [user.id, nombre, nombre.toLowerCase(), premium, pais, nuevoCodigo(), invitado_por, ref_codigo, origen, PRIVACIDAD_VERSION]
        );
        hecho = true;
      } catch (err) {
        const m = String(err && err.message);
        if (/mc_nombre_lower/.test(m)) return jsonResponse({ error: 'Ese nick ya está inscrito con otra cuenta de Discord.' }, 409);
        if (/inscripciones\.user_id/.test(m)) { hecho = true; break; } // doble clic: ya estaba
        if (!/codigo/.test(m)) throw err; // código repetido: se prueba otro
      }
    }
    if (!hecho) return jsonResponse({ error: 'No se pudo guardar. Vuelve a intentarlo.' }, 500);
  }
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`]);
  return jsonResponse({ ok: true, inscripcion: await miInscripcion(env, user.id, a) }, previa ? 200 : 201);
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requireAuthAndCsrf(request, env);
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const id = guard.user.id;
  const marca = marcaBorrada(id);
  // Se va todo lo de la campaña, también las papeletas de la racha (lo promete el aviso de privacidad).
  await d1Lote(env, [
    [`UPDATE inscripciones SET mc_nombre = ?, mc_nombre_lower = ?, codigo = ?, pais = '', premium = 0, invitado_por = NULL, ref_codigo = NULL, origen = NULL, updated_at = datetime('now') WHERE user_id = ? AND descalificada = 1`, [marca, marca, marca, id]],
    [`DELETE FROM inscripciones WHERE user_id = ? AND descalificada = 0`, [id]],
    [`DELETE FROM racha WHERE user_id = ?`, [id]],
  ]);
  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/promo`, `${origin}/api/sorteo`]);
  return jsonResponse({ ok: true });
});
