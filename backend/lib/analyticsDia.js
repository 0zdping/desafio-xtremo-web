// Resúmenes diarios de la analítica (tabla analytics_dia, migración 0024).
//
// Por qué: recorrer analytics_events en bruto para cada vista de Estadísticas lee muchas filas (y cada
// fila leída cuenta para el límite gratis de D1). Un día que ya terminó no cambia, así que se resume UNA
// sola vez en unas decenas de filas y a partir de ahí se lee el resumen. Solo "hoy" se calcula en bruto.
//
// Días en UTC, igual que la huella anónima (rota a medianoche UTC): una visita es un visitante en un día.
//
// Filas por día (dim, k) y qué guarda cada columna:
//   d    ''        n=páginas vistas, reb=visitas, pags=clics, t=segundos, x=suma de scroll, y=nº de scroll, z=rebotes
//   sh   'HH'      lo mismo por hora (las visitas cuentan en la hora en que empiezan)
//   entrada/salida/ref/dev/pais/origen/codigo/prof   n=visitas, reb=rebotes, pags=páginas, t=segundos
//   pag  ruta      n=vistas, reb=visitantes, t=segundos, x=suma de scroll, y=nº de scroll
//   clic destino␟ruta   n=clics, reb=personas
// Cada dimensión guarda como mucho TOPE valores por día (el resto va a "(otros)"), para que alguien que
// mande rutas o referencias inventadas no pueda inflar la tabla.
import { checkQuota, addUsage, QUOTA_LIMITS, QuotaExceededError } from './quota.js';
import { d1Select } from './db.js';

export const SEP = String.fromCharCode(31);
const TOPE = 40;
const MAX_DIAS_POR_PASADA = 14;

export const diaUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
export const sumarDias = (dia, n) => diaUTC(Date.parse(dia + 'T00:00:00Z') + n * 86400000);
export function diasEntre(desde, hasta) {
  const out = [];
  for (let d = desde; d < hasta; d = sumarDias(d, 1)) out.push(d);
  return out;
}

/** ¿Queda margen? Devuelve false si ya se ha gastado más de `fraccion` del límite de hoy. */
export async function hayMargen(env, recurso, fraccion) {
  const q = await checkQuota(env, recurso);
  return !q.limit || q.current < q.limit * fraccion;
}

/** Calcula las filas de resumen de [desde, hasta) (días UTC) desde los eventos en bruto, con 4 consultas
 *  para todo el tramo. No guarda nada. Devuelve Map "dia|dim|k" → fila. */
export async function calcularDias(env, desde, hasta, leave) {
  const win = [`${desde} 00:00:00`, `${hasta} 00:00:00`];
  const W = `created_at >= ? AND created_at < ?`;
  const pv = `SUM(CASE WHEN type = 'pageview' THEN 1 ELSE 0 END)`;
  const dur = leave ? `SUM(CASE WHEN type = 'leave' THEN COALESCE(dur, 0) ELSE 0 END)` : '0';
  const ssum = leave ? `SUM(CASE WHEN type = 'leave' AND scroll IS NOT NULL THEN scroll ELSE 0 END)` : '0';
  const sn = leave ? `SUM(CASE WHEN type = 'leave' AND scroll IS NOT NULL THEN 1 ELSE 0 END)` : '0';
  const [horas, visitas, paginas, clics] = await Promise.all([
    d1Select(
      env,
      `SELECT substr(created_at, 1, 10) AS dia, substr(created_at, 12, 2) AS h, ${pv} AS pv,
              SUM(CASE WHEN type = 'click' THEN 1 ELSE 0 END) AS clics, ${dur} AS dur, ${ssum} AS ssum, ${sn} AS sn
       FROM analytics_events WHERE ${W} GROUP BY dia, h`,
      win
    ),
    d1Select(
      env,
      `SELECT substr(created_at, 1, 10) AS dia,
              substr(MIN(CASE WHEN type = 'pageview' THEN printf('%012d', id) || char(31) || path || char(31) || referrer || char(31) ||
                substr(device, 1, 1) || char(31) || COALESCE(country, '') || char(31) || COALESCE(origen, '') || char(31) || COALESCE(ref, '') END), 14) AS a,
              substr(MAX(CASE WHEN type = 'pageview' THEN printf('%012d', id) || char(31) || path END), 14) AS b,
              substr(MIN(CASE WHEN type = 'pageview' THEN created_at END), 12, 2) AS h, ${pv} AS np, ${dur} AS tt
       FROM analytics_events WHERE ${W} GROUP BY dia, visitor_hash HAVING np > 0`,
      win
    ),
    d1Select(
      env,
      `SELECT substr(created_at, 1, 10) AS dia, path, ${pv} AS pv, COUNT(DISTINCT CASE WHEN type = 'pageview' THEN visitor_hash END) AS uv,
              ${dur} AS dur, ${ssum} AS ssum, ${sn} AS sn
       FROM analytics_events WHERE ${W} AND type IN ('pageview', 'leave') GROUP BY dia, path`,
      win
    ),
    d1Select(
      env,
      `SELECT substr(created_at, 1, 10) AS dia, target, path, COUNT(*) AS n, COUNT(DISTINCT visitor_hash) AS uv
       FROM analytics_events WHERE ${W} AND type = 'click' AND target IS NOT NULL GROUP BY dia, target, path`,
      win
    ),
  ]);

  const filas = new Map();
  const fila = (dia, dim, k) => {
    const key = `${dia}|${dim}|${k}`;
    let f = filas.get(key);
    if (!f) filas.set(key, (f = { dia, dim, k: String(k), n: 0, reb: 0, pags: 0, t: 0, x: 0, y: 0, z: 0 }));
    return f;
  };
  // todos los días del tramo llevan su fila 'd' (aunque sea a cero): así se sabe que ya están resumidos
  for (const dia of diasEntre(desde, hasta)) fila(dia, 'd', '');
  const N = (v) => Number(v) || 0;
  for (const r of horas) {
    for (const f of [fila(r.dia, 'd', ''), fila(r.dia, 'sh', r.h)]) {
      f.n += N(r.pv);
      f.pags += N(r.clics);
      f.t += N(r.dur);
      f.x += N(r.ssum);
      f.y += N(r.sn);
    }
  }
  for (const r of visitas) {
    const np = N(r.np), tt = N(r.tt), reb = np === 1 ? 1 : 0;
    for (const f of [fila(r.dia, 'd', ''), fila(r.dia, 'sh', r.h || '00')]) {
      f.reb += 1;
      f.z += reb;
    }
    const [entrada, ref, dev, pais, origen, codigo] = String(r.a || '').split(SEP);
    const dims = [
      ['entrada', entrada || '/'],
      ['salida', String(r.b || '').split(SEP)[0] || '/'],
      ['ref', ref || 'direct'],
      ['dev', dev === 'm' ? 'mobile' : 'desktop'],
      ['pais', pais || ''],
      ['origen', origen || ''],
      ['prof', String(Math.min(np, 8))],
    ];
    if (codigo) dims.push(['codigo', codigo]);
    for (const [dim, k] of dims) {
      const f = fila(r.dia, dim, String(k).slice(0, 200));
      f.n += 1;
      f.reb += reb;
      f.pags += np;
      f.t += tt;
    }
  }
  for (const r of paginas) {
    if (!N(r.pv)) continue;
    const f = fila(r.dia, 'pag', String(r.path || '/').slice(0, 200));
    f.n += N(r.pv);
    f.reb += N(r.uv);
    f.t += N(r.dur);
    f.x += N(r.ssum);
    f.y += N(r.sn);
  }
  for (const r of clics) {
    const f = fila(r.dia, 'clic', `${String(r.target).slice(0, 200)}${SEP}${String(r.path || '').slice(0, 120)}`);
    f.n += N(r.n);
    f.reb += N(r.uv);
  }
  return recortar(filas);
}

// Deja como mucho TOPE valores por día y dimensión; el resto se suma en "(otros)".
function recortar(filas) {
  const grupos = new Map();
  for (const f of filas.values()) {
    if (f.dim === 'd' || f.dim === 'sh' || f.dim === 'prof' || f.dim === 'dev') continue;
    const g = `${f.dia}|${f.dim}`;
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(f);
  }
  for (const lista of grupos.values()) {
    if (lista.length <= TOPE) continue;
    lista.sort((a, b) => b.n - a.n);
    const resto = lista.slice(TOPE - 1);
    const o = { dia: resto[0].dia, dim: resto[0].dim, k: '(otros)', n: 0, reb: 0, pags: 0, t: 0, x: 0, y: 0, z: 0 };
    for (const f of resto) {
      filas.delete(`${f.dia}|${f.dim}|${f.k}`);
      for (const c of ['n', 'reb', 'pags', 't', 'x', 'y', 'z']) o[c] += f[c];
    }
    filas.set(`${o.dia}|${o.dim}|${o.k}`, o);
  }
  return filas;
}

// Inserta con valores escritos en el SQL (no con parámetros): D1 limita a 100 parámetros por consulta y a
// 50 consultas por invocación en el plan gratis, y así caben miles de filas en 2 o 3 sentencias.
const lit = (s) => `'${String(s).replace(/\u0000/g, '').replace(/'/g, "''")}'`;
async function guardar(env, filas) {
  if (!filas.length) return;
  const w = await checkQuota(env, 'd1_writes');
  // sin margen de escrituras hoy: se para aquí (si no, cada visita al panel volvería a recalcular)
  if (!w.allowed || w.current + filas.length * 2 > QUOTA_LIMITS.d1_writes * 0.6) throw new QuotaExceededError('d1_writes');
  const stmts = [];
  let trozo = [];
  let largo = 0;
  const cerrar = () => {
    if (!trozo.length) return;
    stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO analytics_dia (dia, dim, k, n, reb, pags, t, x, y, z) VALUES ${trozo.join(',')}`));
    trozo = [];
    largo = 0;
  };
  for (const f of filas) {
    const v = `(${lit(f.dia)},${lit(f.dim)},${lit(f.k)},${[f.n, f.reb, f.pags, f.t, f.x, f.y, f.z].map((x) => Math.round(Number(x) || 0)).join(',')})`;
    if (largo + v.length > 60000) cerrar();
    trozo.push(v);
    largo += v.length + 1;
  }
  cerrar();
  await env.DB.batch(stmts);
  await addUsage(env, 'd1_writes', filas.length * 2); // fila + índice
}

const resumidos = new Set(); // días que esta instancia ya sabe que están en analytics_dia

/** Se asegura de que los días cerrados de [desde, hasta) estén resumidos. Resume como mucho
 *  MAX_DIAS_POR_PASADA por llamada y devuelve cuántos días faltan todavía. */
export async function asegurarDias(env, desde, hasta, leave) {
  const todos = diasEntre(desde, hasta).filter((d) => !resumidos.has(d));
  if (!todos.length) return 0;
  const hechos = await d1Select(env, `SELECT dia FROM analytics_dia WHERE dim = 'd' AND dia >= ? AND dia < ?`, [todos[0], hasta]);
  for (const h of hechos) resumidos.add(h.dia);
  const faltan = todos.filter((d) => !resumidos.has(d));
  if (!faltan.length) return 0;
  // los días anteriores al primer evento se marcan sin recorrer nada
  const primero = await d1Select(env, `SELECT substr(MIN(created_at), 1, 10) AS dia FROM analytics_events`);
  const inicio = (primero[0] && primero[0].dia) || hasta;
  const vacios = faltan.filter((d) => d < inicio);
  const conDatos = faltan.filter((d) => d >= inicio);
  const tanda = conDatos.slice(0, MAX_DIAS_POR_PASADA);
  let filas = vacios.map((dia) => ({ dia, dim: 'd', k: '', n: 0, reb: 0, pags: 0, t: 0, x: 0, y: 0, z: 0 }));
  if (tanda.length) {
    const calc = await calcularDias(env, tanda[0], sumarDias(tanda[tanda.length - 1], 1), leave);
    const enTanda = new Set(tanda);
    filas = filas.concat([...calc.values()].filter((f) => enTanda.has(f.dia)));
  }
  await guardar(env, filas);
  for (const d of vacios.concat(tanda)) resumidos.add(d);
  return conDatos.length - tanda.length;
}

let tieneLeave = null; // ¿columnas dur/scroll? (se mira una vez por instancia)
export async function columnasLeave(env) {
  if (tieneLeave !== null) return tieneLeave;
  try {
    const cols = await d1Select(env, `SELECT name FROM pragma_table_info('analytics_events')`);
    tieneLeave = cols.some((c) => c.name === 'dur');
  } catch (err) {
    tieneLeave = false;
  }
  return tieneLeave;
}

let hayTabla = null;
export async function tablaResumen(env) {
  if (hayTabla) return true;
  try {
    await env.DB.prepare(`SELECT 1 FROM analytics_dia LIMIT 1`).all();
    hayTabla = true;
  } catch (err) {
    hayTabla = false;
  }
  return hayTabla;
}
