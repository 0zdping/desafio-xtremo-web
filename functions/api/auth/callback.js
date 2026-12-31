import { exchangeCodeForToken, fetchDiscordUser, discordAvatarUrl, esMiembroDelServidor, revocarToken } from '../../../backend/lib/discord.js';
import { DISCORD_GUILD_ID } from '../../../backend/lib/promo.js';
import { parseCookie, serializeCookie } from '../../../backend/lib/cookies.js';
import { rateLimit, clientIp } from '../../../backend/lib/rateLimit.js';
import { withQuotaHandling } from '../../../backend/lib/http.js';
import { d1Run } from '../../../backend/lib/db.js';
import { safeReturnPath } from '../../../backend/lib/redirect.js';
import {
  createSession,
  destroySession,
  hashId,
  SESSION_COOKIE,
  LEGACY_SESSION_COOKIE,
  SESSION_HINT_COOKIE,
  OAUTH_STATE_COOKIE,
  OAUTH_RETURN_COOKIE,
  sessionMaxAgeSeconds,
} from '../../../backend/lib/session.js';

/** Sin sesión: de vuelta a la página donde estaba, que lo explica con un aviso (site.js), en vez de
 *  dejarle delante de un JSON. El motivo va tras la almohadilla para no partir la caché de borde. */
function volverSinSesion(cookieHeader, motivo) {
  const destino = safeReturnPath(parseCookie(cookieHeader, OAUTH_RETURN_COOKIE)).split('#')[0];
  const headers = new Headers({ Location: `${destino}#login-${motivo}`, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', serializeCookie(OAUTH_STATE_COOKIE, '', { maxAgeSeconds: 0 }));
  headers.append('Set-Cookie', serializeCookie(OAUTH_RETURN_COOKIE, '', { maxAgeSeconds: 0 }));
  return new Response(null, { status: 302, headers });
}

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const ip = clientIp(request);
  const { allowed } = await rateLimit(env, `auth-callback:${ip}`, 15, 60);
  if (!allowed) return volverSinSesion(request.headers.get('cookie'), 'espera');

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieHeader = request.headers.get('cookie');
  const expectedState = parseCookie(cookieHeader, OAUTH_STATE_COOKIE);

  if (!state || !expectedState || state !== expectedState) return volverSinSesion(cookieHeader, 'caducado');
  if (!code) return volverSinSesion(cookieHeader, url.searchParams.get('error') === 'access_denied' ? 'cancelado' : 'error');

  try {
    const token = await exchangeCodeForToken(env, code);
    const discordUser = await fetchDiscordUser(token.access_token);
    const avatar = discordAvatarUrl(discordUser);
    const user = { id: discordUser.id, username: discordUser.username, avatar };

    // Keep a persistent profile row so roles can be assigned to a Discord ID
    // even before/independently of the session snapshot below.
    await d1Run(
      env,
      `INSERT INTO users (id, username, avatar, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = datetime('now')`,
      [user.id, user.username, user.avatar]
    );

    // ¿Está en el Discord del Desafío? Se guarda solo el sí/no (inscripción y sorteo).
    const scopes = String(token.scope || '').split(' ');
    if (scopes.includes('guilds.members.read')) {
      const miembro = await esMiembroDelServidor(token.access_token, env.DISCORD_GUILD_ID || DISCORD_GUILD_ID);
      if (miembro !== null) {
        await d1Run(env, `UPDATE users SET en_discord = ?, discord_comprobado_at = datetime('now') WHERE id = ?`, [miembro ? 1 : 0, user.id]).catch(() => {});
      }
    }

    context.waitUntil(revocarToken(env, token.access_token));

    // La sesión anterior de este navegador (si había) se cierra: cada login estrena id.
    const previa = parseCookie(cookieHeader, SESSION_COOKIE);
    if (previa && /^[A-Za-z0-9_-]{43}$/.test(previa)) await destroySession(env, await hashId(previa)).catch(() => {});
    const { id: sessionId } = await createSession(env, user, request);
    // Re-validated here too: the cookie is client-controlled.
    const returnTo = safeReturnPath(parseCookie(cookieHeader, OAUTH_RETURN_COOKIE));

    const headers = new Headers();
    headers.append('Set-Cookie', serializeCookie(SESSION_COOKIE, sessionId, { maxAgeSeconds: sessionMaxAgeSeconds() }));
    headers.append('Set-Cookie', serializeCookie(SESSION_HINT_COOKIE, '1', { maxAgeSeconds: sessionMaxAgeSeconds(), httpOnly: false }));
    headers.append('Set-Cookie', serializeCookie(OAUTH_STATE_COOKIE, '', { maxAgeSeconds: 0 }));
    headers.append('Set-Cookie', serializeCookie(OAUTH_RETURN_COOKIE, '', { maxAgeSeconds: 0 }));
    // Restos de las sesiones de antes de Seguridad 3.0.
    headers.append('Set-Cookie', serializeCookie(LEGACY_SESSION_COOKIE, '', { maxAgeSeconds: 0 }));
    headers.append('Set-Cookie', serializeCookie('dx_csrf', '', { maxAgeSeconds: 0, httpOnly: false }));
    headers.set('Cache-Control', 'no-store');
    // No query string here: cachedPublicJson keys the edge cache by exact
    // URL, and an unused `?authed=1` would split the cache for e.g.
    // /anuncios/<slug> into two entries that never both get purged together.
    headers.set('Location', returnTo);
    return new Response(null, { status: 302, headers });
  } catch (err) {
    if (err && err.resource) throw err; // let withQuotaHandling turn this into a 429
    console.error('discord oauth callback failed', err);
    return volverSinSesion(cookieHeader, 'error');
  }
});
