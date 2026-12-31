// GET /api/launcher/inscripcion: para el Inicio del launcher (cuenta atrás, «Inscribirme» y si la
// cuenta de Discord conectada ya está inscrita). Mientras la campaña no es pública: { publica: false },
// salvo para quien la revisa (promo.manage / sorteo.manage), que la ve como vista previa.
import { withQuotaHandling, jsonResponse } from '../../../backend/lib/http.js';
import { conLauncher } from '../../../backend/lib/launcherHttp.js';
import { ajustes, puedeVerPrivada, miInscripcion, inscritosPublicos } from '../../../backend/lib/promo.js';
import { d1First } from '../../../backend/lib/db.js';

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const { u, error } = await conLauncher(request, env);
  if (error) return error;
  const a = await ajustes(env);
  const vistaPrevia = !a.publica && (await puedeVerPrivada(env, u.id));
  if (!a.publica && !vistaPrevia) return jsonResponse({ publica: false });
  const [ins, usr, total] = await Promise.all([
    miInscripcion(env, u.id, a),
    d1First(env, `SELECT en_discord FROM users WHERE id = ?`, [u.id]),
    inscritosPublicos(env, a),
  ]);
  return jsonResponse({
    publica: a.publica,
    vistaPrevia,
    apertura: a.apertura,
    meta: a.meta,
    inscritos: total,
    en_discord: usr ? usr.en_discord === 1 : false,
    inscripcion: ins && { nombre: ins.mc_nombre, papeletas: ins.papeletas, invitados: ins.invitados_validos, descalificada: ins.descalificada, codigo: ins.codigo },
  });
});
