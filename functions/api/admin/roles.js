import {
  requirePermission,
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1Lote } from '../../../backend/lib/db.js';
import { actorRank, grantablePermissions } from '../../../backend/lib/permissions.js';
import { registrar } from '../../../backend/lib/registro.js';
import { texto } from '../../../backend/lib/http.js';

async function loadRolesWithPermissions(env) {
  const roles = await d1Select(
    env,
    `SELECT r.id, r.name, r.color, r.position, r.is_locked, (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) AS miembros FROM roles r ORDER BY r.position DESC, r.name`
  );
  if (!roles.length) return [];

  const rolePerms = await d1Select(
    env,
    `SELECT rp.role_id, p.key
     FROM role_permissions rp
     JOIN permissions p ON p.id = rp.permission_id`
  );
  const byRole = new Map();
  for (const row of rolePerms) {
    if (!byRole.has(row.role_id)) byRole.set(row.role_id, []);
    byRole.get(row.role_id).push(row.key);
  }
  return roles.map((r) => ({ ...r, is_locked: !!r.is_locked, permissions: byRole.get(r.id) || [] }));
}

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const roles = await loadRolesWithPermissions(env);
  return jsonResponse({ roles });
});

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'panel.manage_roles');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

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
  const grant = grantablePermissions(guard.roles, guard.permissions, permissionKeys);
  if (!grant.ok) return jsonResponse({ error: `No puedes conceder permisos que no tienes: ${grant.extra.join(', ')}.` }, 403);

  const existing = await d1Select(env, `SELECT id FROM roles WHERE name = ?`, [name]);
  if (existing.length) return jsonResponse({ error: 'Ya existe un rango con ese nombre.' }, 409);

  const insert = await d1Run(
    env,
    `INSERT INTO roles (name, color, position, is_locked) VALUES (?, ?, ?, 0)`,
    [name, color, position]
  );
  const roleId = insert.meta.last_row_id;

  if (permissionKeys.length) {
    const known = await d1Select(
      env,
      `SELECT id, key FROM permissions WHERE key IN (${permissionKeys.map(() => '?').join(',')})`,
      permissionKeys
    );
    if (known.length) await d1Lote(env, known.map((perm) => [`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`, [roleId, perm.id]]));
  }

  const roles = await loadRolesWithPermissions(env);
  await registrar(env, guard, 'rangos', 'crear', name, `${permissionKeys.length} permisos`);
  return jsonResponse({ roles }, 201);
});
