import { serializeCookie } from '../../../backend/lib/cookies.js';
import { leerSesion, destroySession, SESSION_COOKIE, SESSION_HINT_COOKIE, LEGACY_SESSION_COOKIE } from '../../../backend/lib/session.js';
import { verifyCsrf } from '../../../backend/lib/csrf.js';
import { withQuotaHandling, jsonResponse } from '../../../backend/lib/http.js';

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const s = await leerSesion(request, env);
  if (s) {
    if (!verifyCsrf(s.sesion, request.headers.get('x-csrf-token'))) return jsonResponse({ error: 'CSRF inválido.' }, 403);
    await destroySession(env, s.sesion.id_hash);
  }
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', serializeCookie(SESSION_COOKIE, '', { maxAgeSeconds: 0 }));
  headers.append('Set-Cookie', serializeCookie(LEGACY_SESSION_COOKIE, '', { maxAgeSeconds: 0 }));
  headers.append('Set-Cookie', serializeCookie(SESSION_HINT_COOKIE, '', { maxAgeSeconds: 0, httpOnly: false }));
  // Borra lo que el navegador guarde de este sitio para esta pestaña (caché incluida).
  headers.set('Clear-Site-Data', '"cache", "storage"');
  return new Response(null, { status: 204, headers });
});
