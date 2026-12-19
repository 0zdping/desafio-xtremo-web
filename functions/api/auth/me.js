import { serializeCookie, parseCookie } from '../../../backend/lib/cookies.js';
import { leerSesion, SESSION_HINT_COOKIE, LEGACY_SESSION_COOKIE, sessionMaxAgeSeconds, ahoraSeg } from '../../../backend/lib/session.js';
import { getUserRolesAndPermissions } from '../../../backend/lib/permissions.js';
import { esStaffPorRangos, tienePasskey } from '../../../backend/lib/mfa.js';
import { withQuotaHandling, jsonResponse } from '../../../backend/lib/http.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const cookieHeader = request.headers.get('cookie');
  const s = await leerSesion(request, env);

  let user = null;
  let seguridad = null;
  if (s) {
    const { roles, permissions } = await getUserRolesAndPermissions(env, s.user.id);
    user = { ...s.user, roles, permissions };
    if (esStaffPorRangos(roles)) {
      const t = ahoraSeg();
      seguridad = {
        staff: true,
        passkey: await tienePasskey(env, s.user.id),
        confirmada: Boolean(s.sesion.mfa_hasta && s.sesion.mfa_hasta > t),
        hasta: s.sesion.mfa_hasta || null,
      };
    }
  }

  const response = jsonResponse({ user, csrfToken: s ? s.sesion.csrf : '', seguridad }, 200, { 'Cache-Control': 'private, no-store' });
  // la pista de sesión sigue a la sesión real
  const pista = parseCookie(cookieHeader, SESSION_HINT_COOKIE);
  if (user && pista !== '1') response.headers.append('Set-Cookie', serializeCookie(SESSION_HINT_COOKIE, '1', { maxAgeSeconds: sessionMaxAgeSeconds(), httpOnly: false }));
  if (!user && pista) response.headers.append('Set-Cookie', serializeCookie(SESSION_HINT_COOKIE, '', { maxAgeSeconds: 0, httpOnly: false }));
  // Cookies de antes de Seguridad 3.0: ya no valen, se borran.
  if (parseCookie(cookieHeader, LEGACY_SESSION_COOKIE)) response.headers.append('Set-Cookie', serializeCookie(LEGACY_SESSION_COOKIE, '', { maxAgeSeconds: 0 }));
  if (parseCookie(cookieHeader, 'dx_csrf')) response.headers.append('Set-Cookie', serializeCookie('dx_csrf', '', { maxAgeSeconds: 0, httpOnly: false }));
  return response;
});
