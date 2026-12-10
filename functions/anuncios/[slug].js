import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';
import { d1First, d1Run } from '../../backend/lib/db.js';
import { rateLimit, clientIp } from '../../backend/lib/rateLimit.js';
import { checkQuota, addUsage } from '../../backend/lib/quota.js';

/* Server-rendered announcement page (/anuncios/<slug>). Rendered here rather
 * than client-side so link previews (Discord, X) get the real title, excerpt
 * and cover image. The NAV/FOOTER markup below mirrors frontend/index.html so
 * the shell is identical on every page: if you change the nav or footer
 * there, mirror it here too. */

function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

/** D1 stores "YYYY-MM-DD HH:MM:SS" in UTC without a zone marker. */
function toDate(iso) {
  if (!iso) return null;
  let s = String(iso);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function formatDate(iso) {
  const d = toDate(iso);
  return d ? d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' }) : '';
}

function readingTime(html) {
  const words = String(html || '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Crawlers, link unfurlers and speculative prefetches shouldn't inflate the
 *  public view counter (each of them was also a D1 write). */
function isCountableView(request) {
  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  if (!ua || /bot|crawl|spider|slurp|preview|facebookexternalhit|embed|discord|whatsapp|telegram|curl|wget|python|headless/.test(ua)) return false;
  const purpose = (request.headers.get('sec-purpose') || request.headers.get('purpose') || '').toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('prerender')) return false;
  return true;
}

const HEAD = `<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#090c0c">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/assets/favicon-16.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..900&family=Geist+Mono:wght@400..700&family=Silkscreen&family=Unbounded:wght@600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/site.css">
<link rel="stylesheet" href="/css/content.css">`;

const NAV = `<header class="site-nav">
  <div class="container">
    <a href="/" class="nav-logo" aria-label="Desafío Xtremo, inicio"><img src="/assets/wordmark.png" alt="Desafío Xtremo" width="148" height="20"></a>
    <ul class="nav-links">
      <li><a href="/">Inicio</a></li>
      <li><a href="/wiki">Wiki</a></li>
      <li><a href="/comunidad">Comunidad</a></li>
      <li><a href="/launcher">Launcher</a></li>
      <li><a href="/tienda">Tienda</a></li>
    </ul>
    <div class="nav-right">
      <div id="account-slot"></div>
      <a href="/invite" target="_blank" rel="noopener" class="btn btn-discord btn-sm nav-cta">Discord</a>
      <button class="nav-toggle" type="button" aria-label="Abrir menú" aria-expanded="false" aria-controls="mobile-menu"><span></span><span></span><span></span></button>
    </div>
  </div>
</header>
<div class="mobile-menu" id="mobile-menu">
  <nav aria-label="Menú móvil">
    <a href="/"><small>01</small>Inicio</a>
    <a href="/wiki"><small>02</small>Wiki</a>
    <a href="/comunidad"><small>03</small>Comunidad</a>
    <a href="/launcher"><small>04</small>Launcher</a>
    <a href="/tienda"><small>05</small>Tienda</a>
    <a href="/invite" target="_blank" rel="noopener"><small>06</small>Discord</a>
  </nav>
  <div class="mobile-menu-account" id="mobile-account"></div>
</div>`;

const FOOTER = `<footer class="site-footer">
  <div class="container">
    <div class="footer-top">
      <div class="footer-brand">
        <img src="/assets/wordmark.png" alt="Desafío Xtremo" width="163" height="22" loading="lazy">
        <p>Supervivencia estilo Rust dentro de Minecraft. Un evento por equipos, gratis y hecho por y para jugadores. Proyecto independiente.</p>
        <div class="social-links" aria-label="Redes de Desafío Xtremo">
          <a href="https://www.tiktok.com/@desafioxtremo" target="_blank" rel="noopener" aria-label="TikTok" title="TikTok" data-red="tiktok"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg></a>
          <a href="https://www.youtube.com/@Desaf%C3%ADoXtremoOficial" target="_blank" rel="noopener" aria-label="YouTube" title="YouTube" data-red="youtube"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>
          <a href="https://www.instagram.com/desafioxtremooficial/" target="_blank" rel="noopener" aria-label="Instagram" title="Instagram" data-red="instagram"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg></a>
          <a href="/invite" target="_blank" rel="noopener" aria-label="Discord" title="Discord" data-red="discord"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg></a>
          <a href="https://www.twitch.tv/desafioxtremo" target="_blank" rel="noopener" aria-label="Twitch" title="Twitch" data-red="twitch"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg></a>
        </div>
      </div>
      <div class="footer-col">
        <h3>El juego</h3>
        <ul><li><a href="/#en-30-segundos">Cómo se juega</a></li><li><a href="/wiki">Wiki</a></li><li><a href="/wiki#primeros-pasos">Tus primeros minutos</a></li><li><a href="/launcher">Launcher</a></li><li><a href="/launcher#tv">DX TV</a></li><li><a href="/tienda">Tienda</a></li></ul>
      </div>
      <div class="footer-col">
        <h3>Comunidad</h3>
        <ul><li data-promo hidden><a href="/inscripcion">Inscripción</a></li><li data-promo hidden><a href="/inscripcion#sorteo">Sorteo</a></li><li><a href="/comunidad#anuncios">Anuncios</a></li><li><a href="/comunidad#equipo">Equipo</a></li><li><a href="/comunidad#postular">Postulaciones</a></li><li><a href="/comunidad#creador">Creador Xtremo</a></li><li><a href="/invite" target="_blank" rel="noopener">Discord</a></li></ul>
      </div>
      <div class="footer-col">
        <h3>Servidor</h3>
        <div class="server-ip"><span class="status-dot"></span><div><p class="server-ip-label">IP del servidor</p><p class="server-ip-value">Próximamente</p></div></div>
      </div>
    </div>
    <div class="footer-bottom">
      <p>© 2026 Desafío Xtremo. No es un producto oficial de Minecraft. No está aprobado por Mojang ni Microsoft, ni asociado con ellos.</p>
      <p><a href="/privacidad">Privacidad</a> · Hecho a mano por el equipo.</p>
    </div>
  </div>
</footer>`;

const BACKDROP = `<a class="skip-link" href="#main">Saltar al contenido</a>
<div class="scroll-progress" aria-hidden="true"></div>
<div class="backdrop" aria-hidden="true"></div>
<canvas id="dust" aria-hidden="true"></canvas>
<div class="grain" aria-hidden="true"></div>`;

const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 000-7.8z"/></svg>';

function notFound() {
  const html = `<!DOCTYPE html>
<html lang="es" class="no-js">
<head>
<title>Anuncio no encontrado · Desafio Xtremo</title>
<meta name="robots" content="noindex">
${HEAD}
</head>
<body>
${BACKDROP}
${NAV}
<main id="main">
  <section class="page-head">
    <div class="container">
      <p class="eyebrow">Error 404</p>
      <h1>Te has perdido<br>en la niebla.</h1>
      <p>Este anuncio no existe o se ha retirado. Vuelve al diario para ver las últimas novedades.</p>
      <p style="margin-top:28px"><a class="btn btn-primary" href="/comunidad#anuncios">Ver todos los anuncios</a></p>
    </div>
  </section>
</main>
${FOOTER}
<script src="/js/site.js"></script>
<script src="/js/motion.js"></script>
</body>
</html>`;
  return new Response(html, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export const onRequestGet = withQuotaHandling(async (context) => {
  const { request, env, params } = context;

  const { post } = await cachedPublicJson(context, request.url, 120, async () => {
    const post = await d1First(
      env,
      `SELECT a.*, (SELECT COUNT(*) FROM announcement_likes l WHERE l.announcement_id = a.id) AS likes
       FROM announcements a WHERE a.slug = ?`,
      [params.slug]
    );
    return { post };
  }).then((res) => res.clone().json());

  if (!post) return notFound();

  // One counted view per visitor IP and post per hour, inside the analytics
  // write budget: a reload loop can't inflate the counter or spend the D1
  // write quota the rest of the site needs.
  const firstViewThisHour = (await rateLimit(env, `view:${clientIp(request)}:${post.id}`, 1, 3600)).allowed;
  if (isCountableView(request) && firstViewThisHour && (await checkQuota(env, 'analytics_writes')).allowed) {
    // Best-effort and off the critical path: a failed counter update must
    // never break or slow down the page itself.
    const bump = d1Run(env, 'UPDATE announcements SET views = views + 1 WHERE id = ?', [post.id])
      .then(() => addUsage(env, 'analytics_writes', 1))
      .catch(() => {});
    if (context.waitUntil) context.waitUntil(bump);
    else await bump;
  }

  const origin = new URL(request.url).origin;
  const url = `${origin}/anuncios/${encodeURIComponent(post.slug)}`;
  const title = escapeHtml(post.title);
  // Posts without an excerpt still get a real description for search
  // engines and link previews: the first sentences of the body.
  const plain = String(post.body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const excerpt = escapeHtml(post.excerpt || (plain.length > 160 ? plain.slice(0, 157) + '...' : plain));
  const heroUrl = post.hero_image_url ? escapeHtml(post.hero_image_url) : '';
  const ogImage = heroUrl || `${origin}/assets/og-image.png`;
  const category = escapeHtml(post.category || 'Anuncio');
  const published = toDate(post.created_at);
  const mins = readingTime(post.body);
  const likes = Number(post.likes) || 0;
  const id = Number(post.id);

  const html = `<!DOCTYPE html>
<html lang="es" class="no-js">
<head>
<title>${title} · Desafio Xtremo</title>
<meta name="description" content="${excerpt}">
<link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Desafio Xtremo">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${excerpt}">
<meta property="og:image" content="${ogImage}">
<meta property="og:url" content="${escapeHtml(url)}">
${published ? `<meta property="article:published_time" content="${published.toISOString()}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${excerpt}">
<meta name="twitter:image" content="${ogImage}">
${HEAD}
</head>
<body class="page-post">
${BACKDROP}
${NAV}
<main id="main">
  <article class="post" data-post-id="${id}" data-slug="${escapeHtml(post.slug)}">
    <div class="container">
      <div class="post-wrap">
        <a href="/comunidad#anuncios" class="post-back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>Volver a los anuncios</a>
        <div class="post-meta" data-reveal="up">
          <span class="category-pill">${category}</span>
          ${published ? `<time datetime="${published.toISOString()}">${escapeHtml(formatDate(post.created_at))}</time>` : ''}
          <span>${mins} min de lectura</span>
        </div>
        <h1 class="post-title" data-split>${title}</h1>
        ${excerpt ? `<p class="post-dek" data-reveal="up" data-delay="0.1">${excerpt}</p>` : ''}
        <div class="post-actions" data-reveal="up" data-delay="0.15">
          <span class="stat" title="Visitas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>${Number(post.views) || 0}</span>
          <button type="button" class="like-btn" data-like-id="${id}" aria-pressed="false" aria-label="Me gusta">${HEART}<span class="like-count">${likes}</span></button>
          <button type="button" class="btn btn-ghost btn-sm share-btn" data-share="${escapeHtml(url)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>
            Compartir
          </button>
        </div>
      </div>
      ${heroUrl ? `<figure class="post-hero" data-reveal="scale"><img src="${heroUrl}" alt="" fetchpriority="high"></figure>` : ''}
      <div class="md-content post-body">${post.body || ''}</div>
      <aside class="post-end">
        <p>¿Te ha gustado?</p>
        <button type="button" class="like-btn" data-like-id="${id}" aria-pressed="false" aria-label="Me gusta">${HEART}<span class="like-count">${likes}</span></button>
      </aside>
    </div>
  </article>
  <section class="post-related" id="post-related" hidden>
    <div class="container">
      <h2>Más del diario</h2>
      <div class="posts-grid" id="related-grid"></div>
    </div>
  </section>
</main>
${FOOTER}
<script src="/js/site.js"></script>
<script src="/js/motion.js"></script>
<script src="/js/analytics.js"></script>
<script src="/js/posts.js"></script>
<script src="/js/post.js"></script>
</body>
</html>`;

  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
});
