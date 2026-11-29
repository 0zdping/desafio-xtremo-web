// Panel > Sorteo > Exportar (el día del sorteo). CSV para Excel/Sheets (UTF-8 con BOM, separado por ;).
//   GET /api/admin/sorteo/exportar              una fila por inscripción válida (con papeletas)
//   GET /api/admin/sorteo/exportar?modo=papeletas  una fila por papeleta (numeradas), para sortear
//   GET /api/admin/sorteo/exportar?modo=todos   todas, también descalificadas y sin papeletas
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../../backend/lib/adminGuard.js';
import { ajustes, listaInscritos, papeletas } from '../../../../backend/lib/promo.js';

const celda = (v) => {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // que Excel no lo tome por una fórmula
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const onRequestGet = withQuotaHandling(async ({ request, env }) => {
  const guard = await requirePermission(request, env, 'sorteo.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);
  const modo = new URL(request.url).searchParams.get('modo') || 'inscritos';
  const a = await ajustes(env);
  const filas = (await listaInscritos(env)).map((f) => ({ ...f, papeletas: papeletas(f, a.maxReferidos) }));
  const lineas = [];
  if (modo === 'papeletas') {
    lineas.push(['papeleta', 'discord_id', 'discord', 'nick_minecraft'].join(';'));
    let n = 0;
    for (const f of filas) for (let i = 0; i < f.papeletas; i++) lineas.push([++n, f.user_id, f.username, f.mc_nombre].map(celda).join(';'));
  } else {
    lineas.push(['discord_id', 'discord', 'nick_minecraft', 'premium', 'pais', 'en_discord', 'invitados_validos', 'papeletas', 'descalificada', 'motivo', 'origen', 'inscrito'].join(';'));
    for (const f of filas) {
      if (modo !== 'todos' && (f.descalificada || !f.papeletas)) continue;
      lineas.push([f.user_id, f.username, f.mc_nombre, f.premium ? 'si' : 'no', f.pais, f.en_discord === 1 ? 'si' : 'no', f.invitados_validos,
        f.papeletas, f.descalificada ? 'si' : 'no', f.motivo, f.origen || '', f.created_at].map(celda).join(';'));
    }
  }
  const fecha = new Date().toISOString().slice(0, 10);
  return new Response('﻿' + lineas.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="sorteo-${modo}-${fecha}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
