export function parseCookie(header, name) {
  if (!header) return null;
  const parts = header.split(';').map((p) => p.trim());
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq) === name) {
      try { return decodeURIComponent(part.slice(eq + 1)); } catch { return null; }
    }
  }
  return null;
}

/** Siempre Secure y Path=/ (lo exige el prefijo __Host-), HttpOnly salvo que se pida lo contrario.
 *  SameSite=Lax por defecto: la sesión tiene que llegar al abrir un enlace a la web desde Discord;
 *  lo que cambia datos lo protegen el CSRF ligado a la sesión y la comprobación de Origin. */
export function serializeCookie(name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push('Path=/');
  parts.push('Secure');
  parts.push(`SameSite=${opts.sameSite || 'Lax'}`);
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (opts.maxAgeSeconds !== undefined) parts.push(`Max-Age=${opts.maxAgeSeconds}`);
  return parts.join('; ');
}
