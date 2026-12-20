// Panel > Sorteo: corregir la racha de alguien (p. ej. si un fallo de la web le impidió reclamar).
//   POST /api/admin/racha  { userId, actual, ganadas, motivo }   (sorteo.manage + passkey reciente)
// La racha queda como si hubiera reclamado ayer: hoy puede seguir con normalidad.
// Todo cambio queda en el Registro de actividad con el motivo.
import { requirePermissionAndCsrf, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1First, d1Run } from '../../../backend/lib/db.js';
import { registrar } from '../../../backend/lib/registro.js';
import { hoyMadrid, RACHA_MAX_PAPELETAS } from '../../../backend/lib/racha.js';

export const onRequestPost = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermissionAndCsrf(request, env, 'sorteo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const b = await request.json().catch(() => null);
  const userId = b && String(b.userId || '');
  const actual = Number(b && b.actual);
  const ganadas = Number(b && b.ganadas);
  const motivo = String((b && b.motivo) || '').trim().slice(0, 300);
  if (!/^\d{5,25}$/.test(userId)) return jsonResponse({ error: 'Persona no válida.' }, 400);
  if (!Number.isInteger(actual) || actual < 0 || actual > 3650) return jsonResponse({ error: 'Días de racha no válidos.' }, 400);
  if (!Number.isInteger(ganadas) || ganadas < 0 || ganadas > RACHA_MAX_PAPELETAS) return jsonResponse({ error: `Papeletas de racha entre 0 y ${RACHA_MAX_PAPELETAS}.` }, 400);
  if (motivo.length < 4) return jsonResponse({ error: 'Escribe el motivo de la corrección.' }, 400);
  const ins = await d1First(env, `SELECT mc_nombre FROM inscripciones WHERE user_id = ?`, [userId]);
  if (!ins) return jsonResponse({ error: 'Esa persona no está inscrita.' }, 404);
  const previa = await d1First(env, `SELECT actual, ganadas FROM racha WHERE user_id = ?`, [userId]);
  const ayer = hoyMadrid(new Date(Date.now() - 86400000));
  await d1Run(
    env,
    `INSERT INTO racha (user_id, actual, mejor, ultimo_dia, ganadas, total_dias, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET actual = excluded.actual, mejor = MAX(racha.mejor, excluded.actual),
       ultimo_dia = excluded.ultimo_dia, ganadas = excluded.ganadas, updated_at = excluded.updated_at`,
    [userId, actual, actual, actual > 0 ? ayer : null, ganadas, actual]
  );
  await registrar(env, guard, 'sorteo', 'corregir racha', ins.mc_nombre, {
    antes: previa ? `${previa.actual} días, ${previa.ganadas} papeletas` : 'sin racha',
    ahora: `${actual} días, ${ganadas} papeletas`,
    motivo,
  });
  return jsonResponse({ ok: true });
});
