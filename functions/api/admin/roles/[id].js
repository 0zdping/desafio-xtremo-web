import {
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1First, d1Lote } from '../../../../backend/lib/db.js';
import { actorRank, canManageRole, grantablePermissions } from '../../../../backend/lib/permissions.js';
import { registrar } from '../../../../backend/lib/registro.js';
import { texto } from '../../../../backend/lib/http.js';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'panel.manage_roles');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const roleId = Number(params.id);
  if (!Number.isInteger(roleId)) return jsonResponse({ error: 'Rango inválido.' }, 400);

  const role = await d1First(env, `SELECT id, is_locked, position FROM roles WHERE id = ?`, [roleId]);
  if (!role) return jsonResponse({ error: 'Rango no encontrado.' }, 404);
  if (role.is_locked) {
    return jsonResponse({ error: 'Este rango no se puede modificar.' }, 400);
  }
  if (!canManageRole(guard.roles, role)) {
    return jsonResponse({ error: 'Solo puedes editar rangos por debajo del tuyo.' }, 403);
  }

  const body = await request.json().catch(() => null);
  const name = texto(body?.name);
  const color = texto(body?.color);
  const position = Number.isFinite(body?.position) ? Math.trunc(body.position) : 0;
  const permissionKeys = Array.isArray(body?.permissionKeys) ? body.permissionKeys.filter((k) => typeof k === 'string').slice(0, 100) : [];

  if (!name || name.length > 40) return jsonResponse({ error: 'Nombre inválido.' }, 400);
  if (!HEX_COLOR.test(color)) return jsonResponse({ error: 'Color inválido (usa formato #RRGGBB).' }, 400);
  if (position >= actorRank(guard.roles)) {
    return jsonResponse({ error: 'La posición debe ser menor que la de tu rango más alto.' }, 403);
  }
  // A non-owner can't add permissions they lack, but a role an owner set up
  // may already carry some: those are kept as they are (the editor can't
  // see-and-remove what they couldn't grant back), instead of failing.
  if (actorRank(guard.roles) !== Infinity) {
    const current = await d1Select(
      env,
      `SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ?`,
      [roleId]
    );
    const own = new Set(guard.permissions || []);
    const kept = current.map((r) => r.key).filter((k) => !own.has(k));
    const grant = grantablePermissions(guard.roles, guard.permissions, permissionKeys.filter((k) => !kept.includes(k)));
    if (!grant.ok) return jsonResponse({ error: `No puedes conceder permisos que no tienes: ${grant.extra.join(', ')}.` }, 403);
    for (const k of kept) if (!permissionKeys.includes(k)) permissionKeys.push(k);
  }

  const dupe = await d1First(env, `SELECT id FROM roles WHERE name = ? AND id != ?`, [name, roleId]);
  if (dupe) return jsonResponse({ error: 'Ya existe un rango con ese nombre.' }, 409);

  const known = permissionKeys.length
    ? await d1Select(env, `SELECT id FROM permissions WHERE key IN (${permissionKeys.map(() => '?').join(',')})`, permissionKeys)
    : [];
  // Todo junto: si algo falla a mitad, el rango se queda como estaba y no sin permisos.
  await d1Lote(env, [
    [`UPDATE roles SET name = ?, color = ?, position = ? WHERE id = ?`, [name, color, position, roleId]],
    [`DELETE FROM role_permissions WHERE role_id = ?`, [roleId]],
    ...known.map((perm) => [`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [roleId, perm.id]]),
  ]);

  await registrar(env, guard, 'rangos', 'editar', (body && body.name) || `#${roleId}`, Array.isArray(permissionKeys) ? `${permissionKeys.length} permisos` : null);
  return jsonResponse({ ok: true });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'panel.manage_roles');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const roleId = Number(params.id);
  if (!Number.isInteger(roleId)) return jsonResponse({ error: 'Rango inválido.' }, 400);

  const role = await d1First(env, `SELECT id, is_locked, position FROM roles WHERE id = ?`, [roleId]);
  if (!role) return jsonResponse({ error: 'Rango no encontrado.' }, 404);
  if (role.is_locked) {
    return jsonResponse({ error: 'Este rango no se puede eliminar.' }, 400);
  }
  if (!canManageRole(guard.roles, role)) {
    return jsonResponse({ error: 'Solo puedes eliminar rangos por debajo del tuyo.' }, 403);
  }

  const nombreRango = await d1First(env, `SELECT name FROM roles WHERE id = ?`, [roleId]).catch(() => null);
  await d1Run(env, `DELETE FROM roles WHERE id = ?`, [roleId]);
  await registrar(env, guard, 'rangos', 'borrar', nombreRango ? nombreRango.name : `#${roleId}`);
  return jsonResponse({ ok: true });
});
