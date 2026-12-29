// POST /api/tienda/webhook: avisos de Tebex (pago hecho, reembolso, disputa). Lo que manda es la firma
// HMAC del cuerpo; sin ella no se lee nada. Tebex reintenta si no recibe un 2xx, y repetirlo no duplica.
import { withQuotaHandling, jsonResponse } from '../../../backend/lib/http.js';
import { firmaTebexValida, aplicarAviso, purgarPases } from '../../../backend/lib/pases.js';

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const texto = await request.text();
  if (texto.length > 100000) return jsonResponse({ error: 'Demasiado grande.' }, 413);
  if (!(await firmaTebexValida(env.TEBEX_WEBHOOK_SECRETO, texto, request.headers.get('x-signature')))) return jsonResponse({ error: 'Firma no válida.' }, 401);
  let aviso;
  try {
    aviso = JSON.parse(texto);
  } catch {
    return jsonResponse({ error: 'Cuerpo inválido.' }, 400);
  }
  // Al dar de alta la dirección, Tebex manda este aviso y espera su mismo id de vuelta.
  if (aviso.type === 'validation.webhook') return jsonResponse({ id: aviso.id });
  const r = await aplicarAviso(env, aviso);
  if (r.hecho) await purgarPases(context, r.nombre);
  return jsonResponse({ ok: true });
});
