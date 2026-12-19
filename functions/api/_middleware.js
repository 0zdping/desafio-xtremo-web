// Pasa por aquí toda petición a /api/*.
//
// 1. Cuenta la petición para el monitor de cuotas del panel (el plan gratuito de Pages Functions
//    da 100.000 al día). Solo cuenta, en diferido.
// 2. Seguridad 3.0: una escritura (POST, PUT, PATCH, DELETE) que lleve la cookie de sesión tiene
//    que venir de esta misma web. Se mira Sec-Fetch-Site (lo pone el navegador y una página no
//    puede falsearlo) y, si no está, Origin. Es una segunda barrera además del token CSRF.
//    El launcher (token Bearer, sin cookies) y el proxy (petición firmada) no llevan la cookie,
//    así que no les afecta.
// 3. Nada que dependa de la sesión se queda en cachés intermedias: si la respuesta no dice nada
//    de caché y la petición llevaba sesión, sale como no-store.
//
// Va en functions/api/ y no en la raíz a propósito: un _middleware en la raíz haría pasar también
// los archivos estáticos por Functions, y cada imagen o CSS gastaría del límite.
import { addUsage } from '../../backend/lib/quota.js';
import { SESSION_COOKIE } from '../../backend/lib/session.js';

const SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

function json(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function onRequest(context) {
  try {
    context.waitUntil(addUsage(context.env, 'fn_requests', 1));
  } catch {
    // contar nunca debe romper la petición
  }

  const { request } = context;
  const cookies = request.headers.get('cookie') || '';
  const conSesion = cookies.includes(`${SESSION_COOKIE}=`);

  if (conSesion && !SEGUROS.has(request.method)) {
    const sitio = request.headers.get('sec-fetch-site');
    const origen = request.headers.get('origin');
    const propio = new URL(request.url).origin;
    const ajeno = sitio ? sitio !== 'same-origin' && sitio !== 'none' : origen ? origen !== propio : false;
    if (ajeno) return json({ error: 'Petición bloqueada: no viene de desafioxtremo.site.' }, 403);
  }

  const res = await context.next();
  if (conSesion && !res.headers.has('Cache-Control')) {
    const r = new Response(res.body, res);
    r.headers.set('Cache-Control', 'private, no-store');
    return r;
  }
  return res;
}
