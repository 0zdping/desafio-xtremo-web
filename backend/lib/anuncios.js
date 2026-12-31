// Comprobación de un anuncio (crear y editar usan la misma).
import { sanitizeHtml } from './sanitizeHtml.js';

const SLUG_RE = /^[a-z0-9-]+$/;

function slugify(title) {
  return (title || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // quita acentos
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export async function validateAnnouncement(body) {
  const title = (body?.title || '').trim();
  const rawText = (body?.body || '').trim();
  const pinned = body?.pinned ? 1 : 0;
  const category = (body?.category || '').trim() || 'Anuncio';
  const excerpt = (body?.excerpt || '').trim();
  const heroImageUrl = (body?.hero_image_url || '').trim();

  if (!title || title.length > 140) return { error: 'Título inválido.' };
  if (!rawText) return { error: 'El contenido no puede estar vacío.' };

  // Server-side sanitization is the real security boundary here: the
  // client-side DOMPurify pass in admin.js is only advisory (it silently
  // no-ops if the CDN script fails to load, and a direct API call skips
  // the browser entirely). See backend/lib/sanitizeHtml.js.
  const text = await sanitizeHtml(rawText);
  // An image-only post (a poster, a screenshot) is valid content.
  if (!text || (!text.replace(/<[^>]*>/g, '').trim() && !/<img\b/i.test(text))) {
    return { error: 'El contenido no puede estar vacío.' };
  }
  if (text.length > 50000) {
    return { error: `El contenido es demasiado largo (${text.length} caracteres, máx. 50000). Si pegaste una imagen directamente, quítala y súbela con el botón de imagen.` };
  }
  if (category.length > 40) return { error: 'Categoría inválida.' };
  if (excerpt.length > 220) return { error: 'Extracto demasiado largo.' };
  if (heroImageUrl && !/^https:\/\//i.test(heroImageUrl)) {
    return { error: 'La imagen de portada debe ser una URL https válida (súbela con el botón de portada).' };
  }

  let slug = (body?.slug || '').trim();
  if (slug) {
    if (!SLUG_RE.test(slug)) {
      return { error: 'Slug inválido (usa minúsculas, números y guiones).' };
    }
  } else {
    slug = slugify(title);
  }

  return {
    value: {
      title,
      body: text,
      pinned,
      category,
      excerpt,
      hero_image_url: heroImageUrl,
      slug,
    },
  };
}
