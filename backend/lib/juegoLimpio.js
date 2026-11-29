// Juego limpio del launcher (core/juego-limpio.js del launcher): lo que el equipo prohíbe además de
// la lista fija que trae el propio launcher. El panel solo puede AÑADIR: la lista fija no se toca.
//   modrinth  proyecto de Modrinth (mod, paquete de texturas o shaders): valor = id del proyecto
//   mod       id interno de un mod de Fabric (fabric.mod.json)
//   palabra   texto en el nombre o la descripción
//   permitido sha512 de un archivo que no está en Modrinth y el equipo ha revisado a mano
import { d1Select } from './db.js';

export const TIPOS = ['modrinth', 'mod', 'palabra', 'permitido'];
const UA = 'desafioxtremo-web (desafioxtremo.site)';

/** Lo que lee el launcher: /api/launcher/juego-limpio */
export async function listaParaLauncher(env) {
  const filas = await d1Select(env, `SELECT tipo, valor, nombre, motivo FROM juego_limpio ORDER BY id`).catch(() => []);
  const out = { modrinth: {}, idsMod: {}, palabras: [], permitidos: {} };
  for (const f of filas) {
    const motivo = f.motivo || 'Prohibido por el equipo';
    if (f.tipo === 'modrinth') out.modrinth[f.valor] = motivo;
    else if (f.tipo === 'mod') out.idsMod[f.valor] = motivo;
    else if (f.tipo === 'palabra') out.palabras.push(f.valor);
    else if (f.tipo === 'permitido') out.permitidos[f.valor] = f.nombre || 'Aprobado por el equipo';
  }
  return out;
}

/**
 * Valida una entrada nueva. Para Modrinth acepta el enlace, el slug o el id y pregunta a
 * Modrinth qué proyecto es (se guarda el id, que no cambia aunque lo renombren).
 */
export async function validarEntrada(body) {
  const tipo = String(body.tipo || '');
  if (!TIPOS.includes(tipo)) return { error: 'Tipo no válido.' };
  const motivo = String(body.motivo || '').trim().slice(0, 120);
  let valor = String(body.valor || '').trim();
  let nombre = String(body.nombre || '').trim().slice(0, 80);
  if (tipo === 'modrinth') {
    const m = /modrinth\.com\/(?:mod|resourcepack|shader|datapack|plugin|modpack)\/([^/?#\s]+)/i.exec(valor);
    const slug = (m ? m[1] : valor).trim();
    if (!/^[\w.-]{2,64}$/.test(slug)) return { error: 'Pega el enlace de Modrinth del mod o paquete.' };
    let p;
    try {
      const r = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(slug)}`, { headers: { 'User-Agent': UA } });
      if (r.status === 404) return { error: 'Modrinth no conoce ese proyecto.' };
      if (!r.ok) return { error: `Modrinth respondió ${r.status}. Inténtalo en un rato.` };
      p = await r.json();
    } catch {
      return { error: 'No se pudo preguntar a Modrinth. Inténtalo en un rato.' };
    }
    const TIPO = { mod: 'Mod', resourcepack: 'Paquete de texturas', shader: 'Shaders' };
    return { value: { tipo, valor: p.id, nombre: `${p.title} (${TIPO[p.project_type] || p.project_type})`.slice(0, 80), motivo } };
  }
  if (tipo === 'mod') {
    valor = valor.toLowerCase();
    if (!/^[a-z][a-z0-9_-]{1,63}$/.test(valor)) return { error: 'El id del mod son minúsculas, números, - y _ (lo pone su fabric.mod.json).' };
    return { value: { tipo, valor, nombre: nombre || valor, motivo } };
  }
  if (tipo === 'palabra') {
    valor = valor.toLowerCase();
    if (valor.length < 3 || valor.length > 40) return { error: 'La palabra tiene que tener entre 3 y 40 letras.' };
    return { value: { tipo, valor, nombre: valor, motivo } };
  }
  valor = valor.toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(valor)) return { error: 'Pega el SHA-512 del archivo (128 caracteres).' };
  if (!nombre) return { error: 'Pon un nombre para reconocerlo.' };
  return { value: { tipo, valor, nombre, motivo } };
}

export async function listaPanel(env) {
  return d1Select(
    env,
    `SELECT j.id, j.tipo, j.valor, j.nombre, j.motivo, j.created_at, u.username AS autor FROM juego_limpio j LEFT JOIN users u ON u.id = j.created_by ORDER BY j.id DESC`
  );
}
