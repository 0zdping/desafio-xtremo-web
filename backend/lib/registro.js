// Registro de actividad del panel (tabla admin_log, migración 0024): quién del staff cambió qué
// y cuándo. Lo ven los owners en Panel > Registro de actividad.
//
// Nunca rompe la acción que lo llama: si la tabla aún no existe o D1 falla, se ignora. Se llama
// DESPUÉS de que la acción haya salido bien, con el `guard` que devuelve requirePermission.
import { d1Run } from './db.js';

const corta = (v, max) => (v == null ? null : String(v).slice(0, max));

/**
 * @param {object} env
 * @param {{user?: {id?: string, username?: string}} | {id?: string, username?: string}} quien guard o usuario
 * @param {string} seccion  p. ej. 'anuncios', 'rangos', 'sorteo'
 * @param {string} accion   p. ej. 'crear', 'editar', 'borrar', 'asignar'
 * @param {string} [objetivo] sobre qué (título, nick, nombre del rango...)
 * @param {string|object} [detalle] texto corto o un objeto con lo que cambió
 */
export async function registrar(env, quien, seccion, accion, objetivo, detalle) {
  try {
    const u = (quien && quien.user) || quien || {};
    const det = detalle && typeof detalle === 'object' ? JSON.stringify(detalle) : detalle;
    await d1Run(
      env,
      `INSERT INTO admin_log (user_id, username, seccion, accion, objetivo, detalle) VALUES (?, ?, ?, ?, ?, ?)`,
      [corta(u.id, 32), corta(u.username, 64), corta(seccion, 32), corta(accion, 32), corta(objetivo, 160), corta(det, 600)]
    );
  } catch (err) {
    // Sin tabla (migración 0024 sin aplicar) o sin cuota: la acción ya se hizo, no se avisa.
  }
}
