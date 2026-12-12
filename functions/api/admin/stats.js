// Panel > Estadísticas. Analítica propia sin cookies (ver backend/lib/analytics.js).
//   GET /api/admin/stats?range=today|7d|30d|90d&tz=<getTimezoneOffset()>[&fresco=1]
//
// Gasto mínimo de D1 (los límites gratis de Cloudflare no se pueden superar nunca):
//  - Los días ya cerrados se leen de analytics_dia (resúmenes de unas decenas de filas por día, ver
//    backend/lib/analyticsDia.js). Solo "hoy" se recorre en bruto, y es poco.
//  - Del periodo anterior solo se lee una fila por día (más las horas del día equivalente a hoy).
//  - La respuesta se guarda en la caché del borde (de 2 minutos a 1 hora según el rango) y "Actualizar"
//    no recalcula si lo guardado tiene menos de un minuto.
//  - Si hoy ya se ha gastado más de la mitad de las lecturas gratis de D1, no se calcula nada nuevo.
//
// Días en UTC (como la huella anónima, que rota a medianoche UTC). "7d" son hoy y los 6 días anteriores;
// el periodo anterior es el mismo tramo N días antes, con su último día cortado a la hora actual.
import { requirePermission, jsonResponse, withQuotaHandling } from '../../../backend/lib/adminGuard.js';
import { d1Select } from '../../../backend/lib/db.js';
import { SEP, diaUTC, sumarDias, diasEntre, hayMargen, calcularDias, asegurarDias, columnasLeave, tablaResumen } from '../../../backend/lib/analyticsDia.js';

const DIAS = { today: 1, '7d': 7, '30d': 30, '90d': 90 };
const TTL = { today: 120, '7d': 600, '30d': 1800, '90d': 3600 };
const COLS = 'dia, dim, k, n, reb, pags, t, x, y, z';
const N = (v) => Number(v) || 0;
const vacio = () => [];

function sumaDims(filas) {
  const m = new Map();
  for (const f of filas) {
    const key = `${f.dim}|${f.k}`;
    let a = m.get(key);
    if (!a) m.set(key, (a = { dim: f.dim, k: f.k, n: 0, reb: 0, pags: 0, t: 0, x: 0, y: 0, z: 0 }));
    for (const c of ['n', 'reb', 'pags', 't', 'x', 'y', 'z']) a[c] += N(f[c]);
  }
  return [...m.values()];
}
const totalesDe = (filasD) => {
  const s = (c) => filasD.reduce((a, f) => a + N(f[c]), 0);
  const y = s('y');
  return { pv: s('n'), uv: s('reb'), clics: s('pags'), visitas: s('reb'), rebotes: s('z'), paginas: s('n'), tiempo: s('t'), scroll: y ? Math.round(s('x') / y) : null };
};

async function calcular(env, range, tz) {
  const leave = await columnasLeave(env);
  const n = DIAS[range];
  const ahora = Date.now();
  const hoy = diaUTC(ahora);
  const manana = sumarDias(hoy, 1);
  const hora = new Date(ahora).toISOString().slice(11, 13);
  const porHoras = range === 'today';
  const curDesde = sumarDias(hoy, -(n - 1));
  const prevDesde = sumarDias(curDesde, -n);
  const prevHoy = sumarDias(hoy, -n); // el día del periodo anterior que equivale a hoy

  // 1) días cerrados resumidos (la primera vez se van haciendo por tandas)
  const faltan = await asegurarDias(env, prevDesde, hoy, leave);
  if (faltan > 0) return { preparando: faltan };

  // 2) lecturas: resúmenes del periodo actual, una fila por día del anterior y hoy en bruto
  const [cur, prev, hoyCalc] = await Promise.all([
    porHoras ? Promise.resolve([]) : d1Select(env, `SELECT ${COLS} FROM analytics_dia WHERE dia >= ? AND dia < ?`, [curDesde, hoy]),
    d1Select(
      env,
      `SELECT ${COLS} FROM analytics_dia WHERE (dim = 'd' AND dia >= ? AND dia < ?) OR (dim = 'sh' AND dia = ? AND k <= ?)`,
      [prevDesde, prevHoy, prevHoy, hora]
    ),
    calcularDias(env, hoy, manana, leave),
  ]);
  const actual = cur.concat([...hoyCalc.values()]);
  const prevD = prev.filter((f) => f.dim === 'd');
  const prevSh = prev.filter((f) => f.dim === 'sh');
  const prevHoySuma = totalesDe(prevSh);

  // 3) serie y claves de cada punto (k: hora "HH" o día "AAAA-MM-DD", en UTC)
  const claves = porHoras
    ? Array.from({ length: Number(hora) + 1 }, (_, i) => String(i).padStart(2, '0')).map((h) => ({ k: h, p: h }))
    : diasEntre(curDesde, manana).map((d) => ({ k: d, p: sumarDias(d, -n) }));
  const punto = (f) => ({ k: porHoras ? f.k : f.dia, pv: N(f.n), uv: N(f.reb), clics: N(f.pags), dur: N(f.t) });
  const serie = actual.filter((f) => f.dim === (porHoras ? 'sh' : 'd')).map(punto);
  const serieAnterior = porHoras
    ? prevSh.map(punto)
    : prevD.map(punto).concat([{ k: prevHoy, pv: prevHoySuma.pv, uv: prevHoySuma.uv, clics: prevHoySuma.clics, dur: prevHoySuma.tiempo }]);

  // 4) dimensiones de las visitas, páginas, clics y mapa de horas (en la hora de quien mira)
  const dims = sumaDims(actual.filter((f) => !['d', 'sh', 'pag', 'clic'].includes(f.dim)));
  const dim = (d) => dims.filter((x) => x.dim === d).map((x) => ({ k: x.k, n: x.n, reb: x.reb, pags: x.pags, t: x.t }));
  const paginas = sumaDims(actual.filter((f) => f.dim === 'pag'))
    .map((x) => ({ path: x.k, pv: x.n, uv: x.reb, dur: x.t, scroll: x.y ? x.x / x.y : null }))
    .sort((a, b) => b.pv - a.pv)
    .slice(0, 40);
  const clics = sumaDims(actual.filter((f) => f.dim === 'clic'))
    .map((x) => {
      const [target, path] = x.k.split(SEP);
      return { target, path: path || '', n: x.n, uv: x.reb };
    })
    .sort((a, b) => b.n - a.n)
    .slice(0, 60);
  const calorM = new Map();
  if (!porHoras) {
    for (const f of actual) {
      if (f.dim !== 'sh' || !N(f.reb)) continue;
      const d = new Date(Date.parse(`${f.dia}T${f.k}:00:00Z`) - tz * 60000);
      const key = d.getUTCDay() * 24 + d.getUTCHours();
      calorM.set(key, (calorM.get(key) || 0) + N(f.reb));
    }
  }
  const calor = [...calorM].map(([key, v]) => ({ w: Math.floor(key / 24), h: key % 24, n: v }));

  // 5) embudo (tablas pequeñas, en bruto)
  const tCur = `${curDesde} 00:00:00`;
  const tPrev = `${prevDesde} 00:00:00`;
  const tPrevHasta = new Date(ahora - n * 86400000).toISOString().slice(0, 19).replace('T', ' ');
  const per = (col) => `CASE WHEN ${col} >= ? THEN 'c' ELSE 'p' END`;
  const ventana = (col) => `((${col} >= ? AND ${col} < ?) OR ${col} >= ?)`;
  const vals = [tCur, tPrev, tPrevHasta, tCur];
  const bucket = porHoras ? `substr(created_at, 12, 2)` : `substr(created_at, 1, 10)`;
  const [insSerie, insOrigen, insCodigo, cuentas, vinculos, jugadores, creadores] = await Promise.all([
    d1Select(
      env,
      `SELECT ${per('created_at')} AS per, ${bucket} AS k, COUNT(*) AS n, SUM(CASE WHEN descalificada = 0 THEN 1 ELSE 0 END) AS validas
       FROM inscripciones WHERE ${ventana('created_at')} GROUP BY per, k ORDER BY k`,
      vals
    ).catch(vacio),
    d1Select(env, `SELECT COALESCE(origen, '') AS k, COUNT(*) AS n FROM inscripciones WHERE created_at >= ? AND descalificada = 0 GROUP BY k`, [tCur]).catch(vacio),
    d1Select(env, `SELECT ref_codigo AS k, COUNT(*) AS n FROM inscripciones WHERE created_at >= ? AND descalificada = 0 AND ref_codigo IS NOT NULL GROUP BY k`, [tCur]).catch(vacio),
    d1Select(env, `SELECT ${per('created_at')} AS per, COUNT(*) AS n FROM users WHERE ${ventana('created_at')} GROUP BY per`, vals).catch(vacio),
    d1Select(env, `SELECT ${per('created_at')} AS per, COUNT(*) AS n FROM mc_vinculos WHERE ${ventana('created_at')} GROUP BY per`, vals).catch(vacio),
    d1Select(env, `SELECT ${per('primera_vez')} AS per, COUNT(*) AS n FROM jugadores WHERE ${ventana('primera_vez')} GROUP BY per`, vals).catch(vacio),
    d1Select(env, `SELECT codigo, nombre FROM creadores`).catch(vacio),
  ]);
  const deP = (filas, p) => filas.filter((f) => f.per === p).map(({ per: _p, ...r }) => r);
  const cuenta = (filas, p) => N((filas.find((f) => f.per === p) || {}).n);
  const resumen = (p, base) => ({
    ...base,
    inscritos: insSerie.filter((r) => r.per === p).reduce((a, r) => a + N(r.validas), 0),
    cuentas: cuenta(cuentas, p),
    vinculados: cuenta(vinculos, p),
    jugadores: cuenta(jugadores, p),
  });
  let anteriores = prevHoySuma;
  if (!porHoras) {
    anteriores = totalesDe(prevD.concat(prevSh));
  }

  return {
    range,
    tz,
    generado: new Date().toISOString(),
    medicionTiempo: leave,
    bucket: porHoras ? 'hora' : 'dia',
    hoy,
    claves,
    totales: resumen('c', totalesDe(actual.filter((f) => f.dim === 'd'))),
    anteriores: resumen('p', anteriores),
    serie,
    serieAnterior,
    inscripciones: deP(insSerie, 'c'),
    inscripcionesAnterior: deP(insSerie, 'p'),
    visitas: { entrada: dim('entrada'), salida: dim('salida'), ref: dim('ref'), dev: dim('dev'), pais: dim('pais'), origen: dim('origen'), codigo: dim('codigo'), prof: dim('prof') },
    paginas,
    clics,
    calor,
    inscritosOrigen: insOrigen,
    inscritosCodigo: insCodigo,
    creadores,
  };
}

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermission(request, env, 'panel.view_stats');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const url = new URL(request.url);
  const range = Object.prototype.hasOwnProperty.call(DIAS, url.searchParams.get('range')) ? url.searchParams.get('range') : '7d';
  const tzRaw = Math.round(Number(url.searchParams.get('tz')));
  const tz = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, tzRaw)) : -60;
  const fresco = url.searchParams.get('fresco') === '1';
  const privado = { 'Cache-Control': 'private, no-store' };

  // Caché privada en el borde: la clave es una URL interna que nunca se sirve tal cual; solo se lee
  // aquí, después de comprobar el permiso.
  let cache = null;
  let guardado = null;
  const clave = new Request(`${url.origin}/__cache/admin-stats/${range}/${tz}`, { method: 'GET' });
  try {
    cache = caches.default;
    const hit = await cache.match(clave);
    if (hit) guardado = await hit.json();
  } catch (err) {
    cache = null;
  }
  // "Actualizar" solo recalcula si lo guardado tiene más de un minuto
  if (guardado && (!fresco || Date.now() - Date.parse(guardado.generado) < 60000)) return jsonResponse({ ...guardado, cache: true }, 200, privado);

  if (!(await tablaResumen(env))) {
    return jsonResponse({ error: 'Falta aplicar la migración 0024_panel.sql en D1 para ver las estadísticas.' }, 503, privado);
  }
  if (!(await hayMargen(env, 'd1_reads', 0.5))) {
    if (guardado) return jsonResponse({ ...guardado, cache: true }, 200, privado);
    return jsonResponse({ error: 'Hoy ya se ha gastado la mitad de las lecturas gratis de la base de datos. Para no acercarse al límite, las estadísticas vuelven mañana.' }, 503, privado);
  }

  const datos = await calcular(env, range, tz);
  if (cache && !datos.preparando) {
    try {
      context.waitUntil(cache.put(clave, jsonResponse(datos, 200, { 'Cache-Control': `public, max-age=${TTL[range]}` })));
    } catch (err) {
      // sin caché: se devuelve igual
    }
  }
  return jsonResponse(datos, 200, privado);
});
