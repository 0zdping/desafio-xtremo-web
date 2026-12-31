// Campaña de apertura de Desafío Xtremo 2: inscripción, referidos, sorteo y creadores.
//
// Todo cuelga del interruptor `publica` (panel > Promoción). Mientras está apagado, nada de la
// campaña sale en la web ni en el launcher (ni siquiera la fecha en el JSON público): solo el
// staff con promo.manage o sorteo.manage la ve, para revisarla antes de abrirla.
import { d1Select, d1First } from './db.js';
import { getUserRolesAndPermissions, hasPermission } from './permissions.js';
import { RACHA_MAX_PAPELETAS, PAPELETAS_TOPE } from './racha.js';

export const PRIVACIDAD_VERSION = '2026-11-29';
export const DISCORD_GUILD_ID = '1293515920098201672';

const DEFECTO = {
  publica: '0',
  apertura: '2027-07-17T20:00:00Z', // 17/07/2027 22:00 hora de España (CEST, UTC+2)
  meta: '1000',
  max_referidos: '10',
};

export const BASES_SORTEO = `## Quién puede participar

Cualquier persona inscrita en la apertura de Desafío Xtremo 2 desde desafioxtremo.site/inscripcion, con una cuenta de Discord que esté en el servidor de Discord del Desafío.

Si eres menor de 14 años necesitas el permiso de tu madre, padre o tutor para inscribirte y participar.

## Premio

**[POR DECIDIR: escribe aquí el premio antes de hacer pública la campaña]**

## Cómo se consiguen papeletas

- **1 papeleta** por inscribirte estando en el Discord del Desafío.
- **+1 papeleta** por cada persona que se inscriba con tu enlace y también esté en el Discord, **hasta 10 invitados**.
- **+1 papeleta** por cada 7 días seguidos de racha en la web (pulsando «Reclamar el día»), **hasta 5**. Las ganadas no se pierden aunque se rompa la racha, y fallar un solo día a la semana no la rompe.
- Como máximo, **15 papeletas** por persona.

Cuantas más papeletas tengas, más posibilidades, pero una sola papeleta ya puede ganar.

## Cuándo se hace

El sorteo se hará cuando la apertura llegue a **1.000 inscritos**, o el día de la apertura si no se llega antes. Se anunciará en el Discord y en la web.

## Cómo se elige

El staff exporta la lista de papeletas válidas ese día y se elige una al azar. Quien gane tendrá **7 días** para responder por Discord; si no, se repite el sorteo.

## Descalificaciones

Se descalifica a quien use cuentas falsas o de otras personas, se inscriba varias veces o intente hacer trampas con los invitados. Las papeletas de esas cuentas no cuentan, tampoco para quien las invitó.

## Aviso

Este sorteo lo organiza el equipo de Desafío Xtremo, un proyecto independiente. **No está patrocinado, avalado ni administrado por Mojang, Microsoft, Discord, TikTok, YouTube ni Instagram**, ni está asociado con ellos.`;

export const BASES_CREADOR = `## Qué es

Creador Xtremo es el programa para quienes crean contenido del Desafío en TikTok, YouTube, Twitch o Instagram. No hace falta ser grande: buscamos gente con ganas de contarlo.

## Qué tienes

- Tu **enlace de invitación propio**: cada persona que se inscriba con él cuenta para ti y lo ves en tu página de creador.
- El rango **Creador** en la web y el Discord.
- Una **capa de Creador** en el launcher, que ven todos los que juegan con él.
- Los primeros creadores del programa, los **fundadores**, tienen además una capa con su propio nombre.

## Qué pedimos

- Hablar del Desafío con respeto y sin prometer cosas que no existen.
- No hacer spam con el enlace ni comprar inscripciones o seguidores.
- Dejar claro que el Desafío es un proyecto independiente, no oficial de Minecraft.

## Cómo entrar

Postúlate en desafioxtremo.site/postular eligiendo **Creador Xtremo**. El equipo revisa cada postulación a mano y te responde allí mismo.`;

export async function ajustes(env) {
  const filas = await d1Select(env, `SELECT clave, valor FROM promo_ajustes`).catch(() => []);
  const a = { ...DEFECTO };
  for (const f of filas) a[f.clave] = f.valor;
  return {
    publica: a.publica === '1',
    apertura: a.apertura,
    meta: Math.max(1, Number(a.meta) || 1000),
    maxReferidos: Math.max(0, Number(a.max_referidos) || 10),
    basesSorteo: a.bases_sorteo || BASES_SORTEO,
    basesCreador: a.bases_creador || BASES_CREADOR,
  };
}

/** Quien puede ver la campaña aunque no sea pública (para revisarla). */
export async function puedeVerPrivada(env, userId) {
  if (!userId) return false;
  const { permissions } = await getUserRolesAndPermissions(env, userId);
  return hasPermission(permissions, 'promo.manage') || hasPermission(permissions, 'sorteo.manage');
}

export async function totalInscritos(env) {
  const f = await d1First(env, `SELECT COUNT(*) AS n FROM inscripciones WHERE descalificada = 0`);
  return f ? f.n : 0;
}

/** El contador público solo sale desde el 10 % de la meta: antes resta más de lo que suma. El panel siempre lo ve. */
export async function inscritosPublicos(env, a) {
  const n = await totalInscritos(env);
  return n >= a.meta * 0.1 ? n : null;
}

/**
 * Papeletas de una inscripción: 1 si está en el Discord y +1 por invitado válido (también en el
 * Discord y sin descalificar), hasta maxReferidos. Una cuenta descalificada no tiene ninguna.
 */
export function papeletas(fila, maxReferidos) {
  if (!fila || fila.descalificada) return 0;
  const base = fila.en_discord ? 1 : 0;
  if (!base) return 0;
  const invitados = Math.min(Number(fila.invitados_validos) || 0, maxReferidos);
  const racha = Math.min(Number(fila.racha_ganadas) || 0, RACHA_MAX_PAPELETAS);
  return Math.min(base + invitados + racha, PAPELETAS_TOPE);
}

/**
 * Inscritos con su estado del Discord y sus invitados (válidos y totales). Dos lecturas lineales
 * (inscripciones + un GROUP BY) en vez de subconsultas por fila: con miles de inscritos, una
 * subconsulta por fila leería millones de filas del límite diario de D1.
 * `where`/`params` filtran la lista principal (p. ej. 'i.user_id = ?').
 */
export async function listaInscritos(env, where = '1=1', params = []) {
  const filas = await d1Select(
    env,
    `SELECT i.user_id, i.mc_nombre, i.premium, i.pais, i.codigo, i.invitado_por, i.ref_codigo, i.origen,
            i.descalificada, i.motivo, i.created_at, u.username, u.avatar, u.en_discord, u.discord_comprobado_at,
            COALESCE(r.ganadas, 0) AS racha_ganadas, r.actual AS racha_actual, r.mejor AS racha_mejor,
            r.ultimo_dia AS racha_ultimo, r.perdon_semana AS racha_perdon, r.total_dias AS racha_dias
     FROM inscripciones i JOIN users u ON u.id = i.user_id LEFT JOIN racha r ON r.user_id = i.user_id
     WHERE ${where} ORDER BY i.created_at`,
    params
  );
  if (!filas.length) return [];
  const solo = filas.length === 1 ? filas[0].user_id : null;
  const cuentas = await d1Select(
    env,
    `SELECT j.invitado_por AS id, COUNT(*) AS total,
            SUM(CASE WHEN j.descalificada = 0 AND uj.en_discord = 1 THEN 1 ELSE 0 END) AS validos
     FROM inscripciones j JOIN users uj ON uj.id = j.user_id
     WHERE j.invitado_por IS NOT NULL ${solo ? 'AND j.invitado_por = ?' : ''} GROUP BY j.invitado_por`,
    solo ? [solo] : []
  );
  const porId = new Map(cuentas.map((c) => [c.id, c]));
  return filas.map((f) => {
    const c = porId.get(f.user_id);
    return { ...f, invitados: c ? c.total : 0, invitados_validos: c ? c.validos || 0 : 0 };
  });
}

export const NICK_RE = /^[A-Za-z0-9_]{3,16}$/;

// Códigos ISO 3166-1 alfa-2. La página los enseña con su nombre en español (Intl.DisplayNames).
export const PAISES = new Set(
  ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
    'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
    'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO ' +
    'JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR ' +
    'MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO ' +
    'RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV ' +
    'TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ')
);

/** Código de invitación: 7 caracteres sin los que se confunden (0/O, 1/l/I). */
export function nuevoCodigo() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(7));
  return Array.from(b, (x) => abc[x % abc.length]).join('');
}

/** ?ref= y códigos de creador: minúsculas, letras, números y guion, 3-24. */
export function limpiarCodigo(c) {
  const s = String(c || '').toLowerCase().trim();
  return /^[a-z0-9-]{3,24}$/.test(s) ? s : null;
}

export const ORIGENES = new Set(['tiktok', 'youtube', 'instagram', 'creador', 'discord', 'twitch', 'launcher']);
export function limpiarOrigen(o) {
  const s = String(o || '').toLowerCase().trim();
  return ORIGENES.has(s) ? s : null;
}

// Quien está descalificado también puede borrar sus datos, pero no limpiarse así: la fila se queda sin
// nick, país ni enlace (con esta marca, que no puede ser un nick) y sigue descalificada si vuelve.
export const marcaBorrada = (userId) => `~${userId}`;
export const esBorrada = (nick) => String(nick || '').startsWith('~');

/** Mi inscripción con papeletas e invitados (página /inscripcion y launcher). null si no hay. */
export async function miInscripcion(env, userId, a) {
  const [yo] = await listaInscritos(env, 'i.user_id = ?', [userId]);
  if (!yo || esBorrada(yo.mc_nombre)) return null;
  const invitados = await d1Select(
    env,
    `SELECT i.mc_nombre, i.descalificada, u.en_discord, i.created_at FROM inscripciones i JOIN users u ON u.id = i.user_id
     WHERE i.invitado_por = ? ORDER BY i.created_at LIMIT 50`,
    [userId]
  );
  return {
    mc_nombre: yo.mc_nombre,
    premium: !!yo.premium,
    pais: yo.pais,
    codigo: yo.codigo,
    created_at: yo.created_at,
    en_discord: yo.en_discord === 1,
    descalificada: !!yo.descalificada,
    papeletas: papeletas(yo, a.maxReferidos),
    invitados_validos: yo.invitados_validos,
    racha_papeletas: Number(yo.racha_ganadas) || 0,
    invitados: invitados.map((x) => ({ nombre: x.mc_nombre, valido: !x.descalificada && x.en_discord === 1, fecha: x.created_at })),
  };
}
