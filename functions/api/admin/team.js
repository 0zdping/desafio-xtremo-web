import {
  requirePermission,
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1First } from '../../../backend/lib/db.js';
import { resolveMinecraftUuid } from '../../../backend/lib/mojang.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { registrar } from '../../../backend/lib/registro.js';
import { validateMember } from '../../../backend/lib/equipo.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const members = await d1Select(env, `SELECT * FROM team_members ORDER BY team, position DESC`);
  return jsonResponse({ members });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'team.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const body = await request.json().catch(() => null);
  const parsed = validateMember(body);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400);
  const { mc_nick, rank_label, rank_color, function_text, team, position } = parsed.value;
  const mc_uuid = await resolveMinecraftUuid(mc_nick);

  const insert = await d1Run(
    env,
    `INSERT INTO team_members (mc_nick, mc_uuid, rank_label, rank_color, function_text, team, position) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [mc_nick, mc_uuid, rank_label, rank_color, function_text, team, position]
  );

  const member = await d1First(env, `SELECT * FROM team_members WHERE id = ?`, [insert.meta.last_row_id]);

  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/team`]);

  await registrar(env, guard, 'equipo', 'añadir', mc_nick);
  return jsonResponse({ member }, 201);
});
