// CSRF (Seguridad 3.0): token sincronizado, ligado a la sesión (columna sesiones.csrf).
// La página lo recibe de /api/auth/me y lo repite en la cabecera X-CSRF-Token. Antes era una
// cookie de doble envío sin firmar: valía cualquier valor que coincidiera con la cookie.
// Además, functions/api/_middleware.js rechaza cualquier escritura con cookies que no venga de
// este mismo origen (Origin / Sec-Fetch-Site).

/** Comparación en tiempo constante. */
export function igualSeguro(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function verifyCsrf(sesion, headerValue) {
  return Boolean(sesion && sesion.csrf) && igualSeguro(sesion.csrf, headerValue || '');
}
