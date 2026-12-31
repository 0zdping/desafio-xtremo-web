// El secreto de las nutrias: 7 salmones escondidos (5 en la web, 2 en el launcher). Quien los
// encuentra todos y tiene su cuenta de Minecraft vinculada se lleva la capa de nutria.
//
// Se guarda en launcher_cosmeticos (la tabla de los cosméticos), sin tabla nueva: una fila por
// salmón con el código «salmon:<usuario>:<cuál>» y, al completarlos, la capa con «nutria:<usuario>»
// (una por cuenta de Discord, aunque luego cambie de nombre de Minecraft).
import { d1Select, d1First, d1Run } from './db.js';
import { purgeEdgeCache } from './edgeCache.js';

export const SALMONES = ['portada', 'wiki', 'comunidad', 'tienda', 'launcher', 'app-galeria', 'app-ajustes'];
export const CAPA_NUTRIA = 'capa_nutria';

export async function encontrados(env, userId) {
  const filas = await d1Select(env, `SELECT origen FROM launcher_cosmeticos WHERE codigo IN (${SALMONES.map(() => '?').join(',')})`, SALMONES.map((s) => `salmon:${userId}:${s}`));
  return SALMONES.filter((s) => filas.some((f) => f.origen === s));
}

/** Apunta los salmones nuevos y, si ya están todos, da la capa. */
export async function apuntar(context, userId, lista) {
  const { env, request } = context;
  const tenia = await encontrados(env, userId);
  const nuevos = SALMONES.filter((s) => Array.isArray(lista) && lista.includes(s) && !tenia.includes(s));
  if (nuevos.length) {
    await d1Run(env, `INSERT OR IGNORE INTO launcher_cosmeticos (codigo, nombre, uuid, cosmetico, origen) VALUES ${nuevos.map(() => `(?, '', '', 'salmon', ?)`).join(', ')}`,
      nuevos.flatMap((s) => [`salmon:${userId}:${s}`, s]));
  }
  const todos = SALMONES.filter((s) => tenia.includes(s) || nuevos.includes(s));
  const estado = { encontrados: todos, total: SALMONES.length, capa: false };
  if (todos.length < SALMONES.length) return estado;

  const codigo = `nutria:${userId}`;
  if (await d1First(env, `SELECT 1 AS si FROM launcher_cosmeticos WHERE codigo = ?`, [codigo])) return { ...estado, capa: true };
  const v = await d1First(env, `SELECT nombre, uuid FROM mc_vinculos WHERE user_id = ?`, [userId]);
  if (!v) return { ...estado, falta: 'vincular' };
  await d1Run(env, `INSERT OR IGNORE INTO launcher_cosmeticos (codigo, nombre, uuid, cosmetico, origen) VALUES (?, ?, ?, ?, 'salmones')`, [codigo, v.nombre, v.uuid || '', CAPA_NUTRIA]);
  const base = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${base}/api/launcher/capas`, `${base}/api/launcher/cosmeticos`, `${base}/api/jugador/${v.nombre.toLowerCase()}`]);
  return { ...estado, capa: true, nueva: true };
}
