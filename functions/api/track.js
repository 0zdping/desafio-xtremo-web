import { withQuotaHandling } from '../../backend/lib/http.js';
import { d1Run } from '../../backend/lib/db.js';
import { visitorHash, parseDevice, normalizeReferrer, sanitizePath, sanitizeTarget } from '../../backend/lib/analytics.js';
import { rateLimit, clientIp } from '../../backend/lib/rateLimit.js';
import { checkQuota, addUsage } from '../../backend/lib/quota.js';
import { limpiarOrigen, limpiarCodigo } from '../../backend/lib/promo.js';

const MAX_EVENTS_PER_BATCH = 15;
const MAX_PARAMS = 100; // tope de D1 por consulta
const TYPES = new Set(['pageview', 'click', 'leave']);
// 'leave': al salir u ocultar la página, cuánto tiempo estuvo visible (dur, segundos) y hasta
// dónde bajó (scroll, %). Necesita la migración 0024 (columnas dur/scroll); sin ella se descartan.
let sinColumnasLeave = false;
// This beacon is intentionally public/unauthenticated (every visitor needs
// to reach it), which also means it's the one write endpoint on the site
// with no session or CSRF gate at all. Without a rate limit, a single
// anonymous client could hammer it to burn through the self-tracked D1
// write quota (backend/lib/quota.js) well before the real Cloudflare free
// tier limit, tripping the 429 "quota exceeded" guard for every other
// visitor and every staff action for the rest of the day. 40 requests/min/IP
// comfortably covers real multi-tab browsing (each batches up to 15 events).

// Analytics beacon: no auth, so every visitor can reach it. Batched client-side
// (frontend/js/analytics.js) into one request per flush instead of one per
// pageview/click: each request here is a single d1Run() call regardless of
// how many events it carries, which matters because every D1 operation also
// costs one write against the site's shared KV quota bookkeeping (see
// backend/lib/quota.js). One insert per visit instead of per interaction
// keeps that shared budget mostly for the rest of the site.
export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;

  const ip = clientIp(request);
  const { allowed } = await rateLimit(env, `track:${ip}`, 20, 60);
  if (!allowed) return new Response(null, { status: 204 });

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).hostname !== new URL(request.url).hostname) {
        return new Response(null, { status: 204 });
      }
    } catch (err) {
      return new Response(null, { status: 204 });
    }
  }

  const body = await request.json().catch(() => null);
  const events = Array.isArray(body?.events) ? body.events.slice(0, MAX_EVENTS_PER_BATCH) : [];
  let leaves = 0;
  // como mucho 2 'leave' por envío (el navegador manda 1 por página)
  const valid = events.filter((e) => e && TYPES.has(e.type) && (e.type !== 'leave' || ++leaves <= 2));
  if (!valid.length) return new Response(null, { status: 204 });

  // Own soft budget (see QUOTA_LIMITS.analytics_writes): when it runs out,
  // analytics quietly stops for the day instead of eating the D1 write
  // quota that logins and staff edits depend on.
  const budget = await checkQuota(env, 'analytics_writes');
  if (!budget.allowed) return new Response(null, { status: 204 });

  const hash = await visitorHash(env, request);
  const referrer = normalizeReferrer(body?.ref, request.url);
  const device = parseDevice(request.headers.get('user-agent'));
  const country = (request.cf && request.cf.country) || null;

  // ?origen= (tiktok, youtube, instagram, creador...) y ?ref= (código de invitación) solo vienen en
  // la visita de entrada: así se sabe de dónde llega la gente de cada campaña y de cada creador.
  const entero = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
  };
  const insertar = async (eventos, conLeave) => {
    if (!eventos.length) return 0;
    const conCampana = eventos.some((e) => e.origen || e.ref);
    const cols = ['type', 'path', 'target', 'visitor_hash', 'referrer', 'device', 'country'];
    if (conCampana) cols.push('origen', 'ref');
    if (conLeave) cols.push('dur', 'scroll');
    // 15 eventos con todas las columnas pasan del tope de D1: se reparten en las consultas justas.
    const porConsulta = Math.floor(MAX_PARAMS / cols.length);
    if (eventos.length > porConsulta) {
      return (await insertar(eventos.slice(0, porConsulta), conLeave)) + (await insertar(eventos.slice(porConsulta), conLeave));
    }
    const rows = eventos.map(() => `(${new Array(cols.length).fill('?').join(', ')})`).join(', ');
    const params = [];
    for (const e of eventos) {
      params.push(e.type, sanitizePath(e.path), e.type === 'click' ? sanitizeTarget(e.target) : null, hash, referrer, device, country);
      if (conCampana) params.push(e.type === 'pageview' ? limpiarOrigen(e.origen) : null, e.type === 'pageview' ? limpiarCodigo(e.ref) : null);
      if (conLeave) params.push(e.type === 'leave' ? entero(e.dur, 0, 3600) : null, e.type === 'leave' ? entero(e.scroll, 0, 100) : null);
    }
    const r = await d1Run(env, `INSERT INTO analytics_events (${cols.join(', ')}) VALUES ${rows}`, params);
    // escrituras reales (fila + índices), que es lo que cuenta Cloudflare
    return Number(r && r.meta && r.meta.rows_written) || eventos.length * 3;
  };

  let escritos = 0;
  const conLeave = valid.some((e) => e.type === 'leave');
  if (conLeave && !sinColumnasLeave) {
    try {
      escritos = await insertar(valid, true);
    } catch (err) {
      // Migración 0024 sin aplicar: se guarda lo de siempre y se olvida el tiempo/scroll.
      if (!/no such column|has no column/i.test(String(err && err.message))) throw err;
      sinColumnasLeave = true;
    }
  }
  if (!escritos) escritos = await insertar(valid.filter((e) => e.type !== 'leave'), false);
  await addUsage(env, 'analytics_writes', escritos);

  return new Response(null, { status: 204 });
});
