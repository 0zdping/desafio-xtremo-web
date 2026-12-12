// Creador Xtremo: creadores de contenido con su enlace de invitación (?ref=<codigo>&origen=creador).
import { d1Select, d1First, d1Run } from './db.js';
import { limpiarCodigo, NICK_RE } from './promo.js';
import { asegurarDias, columnasLeave, diaUTC, sumarDias, tablaResumen, hayMargen } from './analyticsDia.js';

export const SITIO = 'https://desafioxtremo.site';
export const enlaceCreador = (codigo) => `${SITIO}/?ref=${encodeURIComponent(codigo)}&origen=creador`;

/** Inscritos (válidos y totales) y visitas únicas que trajo cada código. */
export async function statsCodigos(env, codigos) {
  if (!codigos.length) return new Map();
  const ph = codigos.map(() => '?').join(',');
  // que los días cerrados estén resumidos (cada día una sola vez; después no cuesta nada)
  try {
    if ((await tablaResumen(env)) && (await hayMargen(env, 'd1_reads', 0.5))) {
      const hoy = diaUTC(Date.now());
      await asegurarDias(env, sumarDias(hoy, -400), hoy, await columnasLeave(env));
    }
  } catch (err) {
    // sin resúmenes: las visitas salen a 0 y lo demás funciona
  }
  const [ins, vis] = await Promise.all([
    d1Select(
      env,
      `SELECT ref_codigo AS c, COUNT(*) AS total, SUM(CASE WHEN descalificada = 0 THEN 1 ELSE 0 END) AS validos
       FROM inscripciones WHERE ref_codigo IN (${ph}) GROUP BY ref_codigo`,
      codigos
    ),
    // Visitas con su enlace: de los resúmenes diarios (analytics_dia, dim 'codigo') más lo de hoy, en vez
    // de recorrer analytics_events entera cada vez que un creador mira su página.
    d1Select(
      env,
      `SELECT k AS c, SUM(n) AS visitas FROM analytics_dia WHERE dim = 'codigo' AND k IN (${ph}) GROUP BY k
       UNION ALL
       SELECT ref, COUNT(DISTINCT visitor_hash) FROM analytics_events
       WHERE created_at >= date('now') AND type = 'pageview' AND ref IN (${ph}) GROUP BY ref`,
      codigos.concat(codigos)
    ).catch(() => []),
  ]);
  const m = new Map(codigos.map((c) => [c, { inscritos: 0, inscritos_validos: 0, visitas: 0 }]));
  for (const r of ins) Object.assign(m.get(r.c), { inscritos: r.total, inscritos_validos: r.validos || 0 });
  for (const r of vis) if (m.has(r.c)) m.get(r.c).visitas += Number(r.visitas) || 0;
  return m;
}

/** Valida los datos del panel. Devuelve { value } o { error }. */
export function validarCreador(b, parcial = false) {
  const v = {};
  if (!parcial || b.codigo !== undefined) {
    const c = limpiarCodigo(b.codigo);
    if (!c) return { error: 'El código tiene que tener entre 3 y 24 letras minúsculas, números o guiones.' };
    v.codigo = c;
  }
  if (!parcial || b.nombre !== undefined) {
    const n = String(b.nombre || '').trim();
    if (!n || n.length > 40) return { error: 'Escribe el nombre del creador (máx. 40).' };
    v.nombre = n;
  }
  if (b.canal !== undefined) {
    const c = String(b.canal || '').trim();
    if (c && (!/^https:\/\/[^\s]+$/.test(c) || c.length > 200)) return { error: 'El enlace del canal tiene que empezar por https://' };
    v.canal = c;
  }
  if (b.mc_nombre !== undefined) {
    const n = String(b.mc_nombre || '').trim();
    if (n && !NICK_RE.test(n)) return { error: 'Nick de Minecraft no válido.' };
    v.mc_nombre = n || null;
  }
  if (b.fundador !== undefined) v.fundador = b.fundador ? 1 : 0;
  if (b.activo !== undefined) v.activo = b.activo ? 1 : 0;
  if (b.nota !== undefined) v.nota = String(b.nota || '').slice(0, 500);
  return { value: v };
}

async function rolCreador(env) {
  const r = await d1First(env, `SELECT id FROM roles WHERE name = 'Creador'`);
  return r ? r.id : null;
}

export async function darRolCreador(env, userId) {
  const id = await rolCreador(env);
  if (id) await d1Run(env, `INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)`, [userId, id]);
}

export async function quitarRolCreador(env, userId) {
  const id = await rolCreador(env);
  if (id) await d1Run(env, `DELETE FROM user_roles WHERE user_id = ? AND role_id = ?`, [userId, id]);
}

/** Nick con el que el creador juega: el que puso el staff o el vinculado en el launcher. */
export const SQL_CREADORES_MC = `
  SELECT c.user_id, c.codigo, c.fundador, COALESCE(NULLIF(c.mc_nombre, ''), v.nombre) AS mc
  FROM creadores c LEFT JOIN mc_vinculos v ON v.user_id = c.user_id WHERE c.activo = 1`;
