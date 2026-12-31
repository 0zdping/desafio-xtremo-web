import {
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../../backend/lib/adminGuard.js';
import { d1Run, d1First } from '../../../../backend/lib/db.js';
import { resolveMinecraftUuid } from '../../../../backend/lib/mojang.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { registrar } from '../../../../backend/lib/registro.js';
import { validateMember } from '../../../../backend/lib/equipo.js';

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'team.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const memberId = Number(params.id);
  if (!Number.isInteger(memberId)) return jsonResponse({ error: 'Miembro inválido.' }, 400);

  const existing = await d1First(env, `SELECT id, mc_nick, mc_uuid FROM team_members WHERE id = ?`, [memberId]);
  if (!existing) return jsonResponse({ error: 'Miembro no encontrado.' }, 404);

  const body = await request.json().catch(() => null);
  const parsed = validateMember(body);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400);
  const { mc_nick, rank_label, rank_color, function_text, team, position } = parsed.value;

  // Only hit Mojang again if the nick actually changed, or if we never
  // managed to resolve one for this member before (mc_uuid still null from
  // a past API failure, or a row created before migration 0003 added the
  // column): no need to re-resolve on every unrelated edit otherwise.
  const mc_uuid = (mc_nick === existing.mc_nick && existing.mc_uuid)
    ? existing.mc_uuid
    : await resolveMinecraftUuid(mc_nick);

  await d1Run(
    env,
    `UPDATE team_members SET mc_nick = ?, mc_uuid = ?, rank_label = ?, rank_color = ?, function_text = ?, team = ?, position = ? WHERE id = ?`,
    [mc_nick, mc_uuid, rank_label, rank_color, function_text, team, position, memberId]
  );

  const member = await d1First(env, `SELECT * FROM team_members WHERE id = ?`, [memberId]);

  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/team`]);

  await registrar(env, guard, 'equipo', 'editar', mc_nick);
  return jsonResponse({ member });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'team.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const memberId = Number(params.id);
  if (!Number.isInteger(memberId)) return jsonResponse({ error: 'Miembro inválido.' }, 400);

  const existing = await d1First(env, `SELECT id, mc_nick FROM team_members WHERE id = ?`, [memberId]);
  if (!existing) return jsonResponse({ error: 'Miembro no encontrado.' }, 404);

  await d1Run(env, `DELETE FROM team_members WHERE id = ?`, [memberId]);

  const origin = new URL(request.url).origin;
  await purgeEdgeCache(context, [`${origin}/api/team`]);
  await registrar(env, guard, 'equipo', 'quitar', existing.mc_nick);

  return jsonResponse({ ok: true });
});
