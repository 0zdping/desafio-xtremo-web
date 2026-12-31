import {
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../../backend/lib/adminGuard.js';
import { d1Run, d1First } from '../../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { validateAnnouncement } from '../../../../backend/lib/anuncios.js';
import { registrar } from '../../../../backend/lib/registro.js';

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'announcements.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const announcementId = Number(params.id);
  if (!Number.isInteger(announcementId)) return jsonResponse({ error: 'Anuncio inválido.' }, 400);

  const existing = await d1First(env, `SELECT id, slug FROM announcements WHERE id = ?`, [announcementId]);
  if (!existing) return jsonResponse({ error: 'Anuncio no encontrado.' }, 404);

  const body = await request.json().catch(() => null);
  const parsed = await validateAnnouncement(body);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400);
  const { title, body: text, pinned, category, excerpt, hero_image_url, slug } = parsed.value;

  if (slug) {
    const dupe = await d1First(
      env,
      `SELECT id FROM announcements WHERE slug = ? AND id != ?`,
      [slug, announcementId]
    );
    if (dupe) return jsonResponse({ error: 'Ya existe un anuncio con ese slug.' }, 409);
  }

  await d1Run(
    env,
    `UPDATE announcements
     SET title = ?, body = ?, pinned = ?, slug = ?, excerpt = ?, hero_image_url = ?, category = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [title, text, pinned, slug || null, excerpt, hero_image_url || null, category, announcementId]
  );

  const announcement = await d1First(env, `SELECT * FROM announcements WHERE id = ?`, [announcementId]);

  const origin = new URL(request.url).origin;
  const purgeUrls = new Set([`${origin}/api/announcements`]);
  if (existing.slug) purgeUrls.add(`${origin}/anuncios/${existing.slug}`);
  if (slug) purgeUrls.add(`${origin}/anuncios/${slug}`);
  await purgeEdgeCache(context, [...purgeUrls]);

  await registrar(env, guard, 'anuncios', 'editar', title);
  return jsonResponse({ announcement });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'announcements.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const announcementId = Number(params.id);
  if (!Number.isInteger(announcementId)) return jsonResponse({ error: 'Anuncio inválido.' }, 400);

  const existing = await d1First(env, `SELECT id, slug, title FROM announcements WHERE id = ?`, [announcementId]);
  if (!existing) return jsonResponse({ error: 'Anuncio no encontrado.' }, 404);

  await d1Run(env, `DELETE FROM announcements WHERE id = ?`, [announcementId]);

  const origin = new URL(request.url).origin;
  const purgeUrls = [`${origin}/api/announcements`];
  if (existing.slug) purgeUrls.push(`${origin}/anuncios/${existing.slug}`);
  await purgeEdgeCache(context, purgeUrls);
  await registrar(env, guard, 'anuncios', 'borrar', existing.title);

  return jsonResponse({ ok: true });
});
