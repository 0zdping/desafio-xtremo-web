import {
  requirePermission,
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../backend/lib/adminGuard.js';
import { d1Select, d1Run, d1First } from '../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../backend/lib/edgeCache.js';
import { validateAnnouncement } from '../../../backend/lib/anuncios.js';
import { registrar } from '../../../backend/lib/registro.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermission(request, env, 'panel.access');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const announcements = await d1Select(
    env,
    `SELECT a.*, (SELECT COUNT(*) FROM announcement_likes l WHERE l.announcement_id = a.id) AS likes FROM announcements a ORDER BY a.pinned DESC, a.created_at DESC`
  );
  return jsonResponse({ announcements });
});

export const onRequestPost = withQuotaHandling(async (context) => {
  const { request, env } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'announcements.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const body = await request.json().catch(() => null);
  const parsed = await validateAnnouncement(body);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400);
  const { title, body: text, pinned, category, excerpt, hero_image_url, slug } = parsed.value;

  if (slug) {
    const dupe = await d1First(env, `SELECT id FROM announcements WHERE slug = ?`, [slug]);
    if (dupe) return jsonResponse({ error: 'Ya existe un anuncio con ese slug.' }, 409);
  }

  const insert = await d1Run(
    env,
    `INSERT INTO announcements (title, body, pinned, author_id, slug, excerpt, hero_image_url, category)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [title, text, pinned, guard.user.id, slug || null, excerpt, hero_image_url || null, category]
  );

  const announcement = await d1First(env, `SELECT * FROM announcements WHERE id = ?`, [insert.meta.last_row_id]);

  const origin = new URL(request.url).origin;
  const purgeUrls = [`${origin}/api/announcements`];
  if (slug) purgeUrls.push(`${origin}/anuncios/${slug}`);
  await purgeEdgeCache(context, purgeUrls);

  await registrar(env, guard, 'anuncios', 'publicar', title);
  return jsonResponse({ announcement }, 201);
});
