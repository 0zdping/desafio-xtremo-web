import {
  requirePermissionAndCsrf,
  jsonResponse,
  withQuotaHandling,
} from '../../../../backend/lib/adminGuard.js';
import { d1Run, d1First } from '../../../../backend/lib/db.js';
import { purgeEdgeCache } from '../../../../backend/lib/edgeCache.js';
import { stripDangerousHtml } from '../../../../backend/lib/sanitizeHtml.js';
import { texto } from '../../../../backend/lib/http.js';

const SLUG_RE = /^[a-z0-9-]+$/;

async function validatePage(body) {
  const slug = texto(body?.slug);
  const title = texto(body?.title);
  const category = texto(body?.category) || 'General';
  const rawContent = typeof body?.content === 'string' ? body.content : '';
  const position = Number.isFinite(body?.position) ? Math.trunc(body.position) : 0;

  if (!slug || slug.length > 60 || !SLUG_RE.test(slug)) {
    return { error: 'Slug inválido (solo minúsculas, números y guiones, máx. 60 caracteres).' };
  }
  if (!title || title.length > 120) return { error: 'Título inválido.' };
  if (category.length > 60) return { error: 'Categoría inválida.' };

  // Server-side backstop for embedded raw HTML in the Markdown source, see
  // backend/lib/sanitizeHtml.js.
  const content = await stripDangerousHtml(rawContent);

  return { value: { slug, title, category, content, position } };
}

export const onRequestPatch = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'wiki.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const pageId = Number(params.id);
  if (!Number.isInteger(pageId)) return jsonResponse({ error: 'Página inválida.' }, 400);

  const existing = await d1First(env, `SELECT id, slug FROM wiki_pages WHERE id = ?`, [pageId]);
  if (!existing) return jsonResponse({ error: 'Página no encontrada.' }, 404);

  const body = await request.json().catch(() => null);
  const parsed = await validatePage(body);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400);
  const { slug, title, category, content, position } = parsed.value;

  const dupe = await d1First(env, `SELECT id FROM wiki_pages WHERE slug = ? AND id != ?`, [slug, pageId]);
  if (dupe) return jsonResponse({ error: 'Ya existe una página con ese slug.' }, 409);

  await d1Run(
    env,
    `UPDATE wiki_pages SET slug = ?, title = ?, category = ?, content = ?, position = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
    [slug, title, category, content, position, guard.user.id, pageId]
  );

  const page = await d1First(env, `SELECT * FROM wiki_pages WHERE id = ?`, [pageId]);

  const origin = new URL(request.url).origin;
  const purgeUrls = new Set([`${origin}/api/wiki`, `${origin}/api/wiki/${slug}`]);
  if (existing.slug) purgeUrls.add(`${origin}/api/wiki/${existing.slug}`);
  await purgeEdgeCache(context, [...purgeUrls]);

  return jsonResponse({ page });
});

export const onRequestDelete = withQuotaHandling(async (context) => {
  const { request, env, params } = context;
  const guard = await requirePermissionAndCsrf(request, env, 'wiki.manage');
  if (!guard.ok) return jsonResponse(guard.body, guard.status);

  const pageId = Number(params.id);
  if (!Number.isInteger(pageId)) return jsonResponse({ error: 'Página inválida.' }, 400);

  const existing = await d1First(env, `SELECT id, slug FROM wiki_pages WHERE id = ?`, [pageId]);
  if (!existing) return jsonResponse({ error: 'Página no encontrada.' }, 404);

  await d1Run(env, `DELETE FROM wiki_pages WHERE id = ?`, [pageId]);

  const origin = new URL(request.url).origin;
  const purgeUrls = [`${origin}/api/wiki`];
  if (existing.slug) purgeUrls.push(`${origin}/api/wiki/${existing.slug}`);
  await purgeEdgeCache(context, purgeUrls);

  return jsonResponse({ ok: true });
});
