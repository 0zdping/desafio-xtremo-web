// Panel > Tienda: configuración de Tebex y Discord (solo lo que no es secreto).
//   GET   /api/admin/tienda/ajustes   ajustes y qué secretos están puestos (sí/no, nunca su valor)
//   PATCH /api/admin/tienda/ajustes   { clave: valor }
import { requirePermission, requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { d1Run } from '../../../../backend/lib/db.js';
import { ajustesTienda, lista, configurada, purgarPases, CLAVES } from '../../../../backend/lib/pases.js';
import { registrar } from '../../../../backend/lib/registro.js';

const FORMA = { abierta: /^[01]$/, token_publico: /^[A-Za-z0-9-]{0,64}$/, rol_xtremo: /^(\d{15,22})?$/, rol_plus: /^(\d{15,22})?$/ };

async function estado(env) {
  const a = await ajustesTienda(env);
  return {
    ajustes: Object.fromEntries(CLAVES.map((c) => [c, a[c] || ''])),
    secretos: { TEBEX_PRIVADA: Boolean(env.TEBEX_PRIVADA), TEBEX_WEBHOOK_SECRETO: Boolean(env.TEBEX_WEBHOOK_SECRETO), DISCORD_BOT_TOKEN: Boolean(env.DISCORD_BOT_TOKEN) },
    lista: lista(env, a),
    configurada: configurada(env, a),
  };
}

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const g = await requirePermission(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  return jsonResponse(await estado(env));
});

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const g = await requirePermissionAndCsrf(request, env, 'tienda.manage');
  if (!g.ok) return jsonResponse(g.body, g.status);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  const cambios = Object.entries(b).filter(([k]) => CLAVES.includes(k)).map(([k, v]) => [k, String(v == null ? '' : v).trim()]);
  for (const [k, v] of cambios) if (!(FORMA[k] || /^\d{0,12}$/).test(v)) return jsonResponse({ error: `Valor no válido en «${k}».` }, 400);
  for (const [k, v] of cambios) {
    await d1Run(env, `INSERT INTO tienda_ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, updated_at = datetime('now')`, [k, v]);
  }
  await purgarPases(context);
  await registrar(env, g, 'tienda', 'ajustes', cambios.map(([k]) => k).join(', '), Object.fromEntries(cambios));
  return jsonResponse(await estado(env));
});
