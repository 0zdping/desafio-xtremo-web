// Racha diaria (Web 3.0). Reglas decididas por zdping el 2026-12-19:
// - Cada día (hora de Madrid) se pulsa «Reclamar el día» con la sesión iniciada.
// - Cada 7 días seguidos: +1 papeleta del sorteo. Como mucho 5 por racha, y no se pierden al
//   romperla. El tope total de papeletas sube de 11 a 15.
// - Un perdón por semana: si fallas UN día, la racha sigue (el día fallado no suma).
// - Hace falta estar inscrito y en el Discord del Desafío (una cuenta de Discord, una racha).
import { d1First, d1Run } from './db.js';

export const RACHA_CADA = 7;
export const RACHA_MAX_PAPELETAS = 5;
export const PAPELETAS_TOPE = 15;

/** Día de hoy en Madrid como YYYY-MM-DD. */
export function hoyMadrid(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
}

const diaNum = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);

/** Semana ISO (YYYY-Www) de un día YYYY-MM-DD. */
export function semanaIso(d) {
  const t = new Date(`${d}T00:00:00Z`);
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3);
  const y = t.getUTCFullYear();
  const s1 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((t - s1) / 86400000 - 3 + ((s1.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/** Estado de la racha visto HOY: si ya se rompió (más de un día fallado o sin perdón), actual = 0. */
export function estado(fila, hoy = hoyMadrid()) {
  if (!fila || !fila.ultimo_dia) return { actual: 0, mejor: fila ? fila.mejor : 0, ganadas: fila ? fila.ganadas : 0, hoyHecho: false, perdonDisponible: true, proxima: RACHA_CADA, totalDias: fila ? fila.total_dias : 0 };
  const gap = diaNum(hoy) - diaNum(fila.ultimo_dia);
  const semana = semanaIso(hoy);
  const perdonDisponible = fila.perdon_semana !== semana;
  let actual = fila.actual;
  if (gap > 2 || (gap === 2 && !perdonDisponible)) actual = 0;
  const ganadas = fila.ganadas;
  const proxima = ganadas >= RACHA_MAX_PAPELETAS ? null : RACHA_CADA - (actual % RACHA_CADA);
  return { actual, mejor: fila.mejor, ganadas, hoyHecho: gap === 0, perdonDisponible, enPeligro: gap === 2 && perdonDisponible, proxima, totalDias: fila.total_dias };
}

/** Calcula la fila nueva al reclamar hoy. Devuelve null si ya estaba reclamado. Pura, para probarla. */
export function reclamar(fila, hoy = hoyMadrid()) {
  const f = { actual: 0, mejor: 0, ganadas: 0, total_dias: 0, perdon_semana: null, ultimo_dia: null, ...(fila || {}) };
  let perdonUsado = false;
  if (f.ultimo_dia) {
    const gap = diaNum(hoy) - diaNum(f.ultimo_dia);
    if (gap <= 0) return null;
    if (gap === 1) f.actual += 1;
    else if (gap === 2 && f.perdon_semana !== semanaIso(hoy)) {
      f.actual += 1;
      f.perdon_semana = semanaIso(hoy);
      perdonUsado = true;
    } else f.actual = 1;
  } else f.actual = 1;
  f.ultimo_dia = hoy;
  f.total_dias += 1;
  f.mejor = Math.max(f.mejor, f.actual);
  let papeleta = false;
  if (f.actual % RACHA_CADA === 0 && f.ganadas < RACHA_MAX_PAPELETAS) {
    f.ganadas += 1;
    papeleta = true;
  }
  return { fila: f, papeleta, perdonUsado };
}

export async function leerRacha(env, userId) {
  return d1First(env, `SELECT actual, mejor, ultimo_dia, perdon_semana, ganadas, total_dias FROM racha WHERE user_id = ?`, [userId]).catch(() => null);
}

/** Guarda con comprobación de concurrencia: solo si nadie ha reclamado hoy entre medias. */
export async function guardarRacha(env, userId, previa, nueva) {
  const r = await d1Run(
    env,
    `INSERT INTO racha (user_id, actual, mejor, ultimo_dia, perdon_semana, ganadas, total_dias, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET actual = excluded.actual, mejor = excluded.mejor, ultimo_dia = excluded.ultimo_dia,
       perdon_semana = excluded.perdon_semana, ganadas = excluded.ganadas, total_dias = excluded.total_dias, updated_at = excluded.updated_at
     WHERE racha.ultimo_dia IS ?`,
    [userId, nueva.actual, nueva.mejor, nueva.ultimo_dia, nueva.perdon_semana, nueva.ganadas, nueva.total_dias, previa ? previa.ultimo_dia : null]
  );
  return (r.meta && r.meta.changes) > 0;
}
