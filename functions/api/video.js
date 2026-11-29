// GET /api/video: el último devlog del canal de YouTube del Desafío (Inicio del launcher y portada).
// Lee el RSS público de YouTube (sin clave de API). Caché de borde 30 min: YouTube se consulta como
// mucho ~50 veces al día aunque haya miles de visitas.
import { withQuotaHandling } from '../../backend/lib/http.js';
import { cachedPublicJson } from '../../backend/lib/edgeCache.js';

const CANAL = 'UCf7mSt_sr1yXyNJShLkca2g'; // youtube.com/@DesafíoXtremoOficial
const CANAL_URL = 'https://www.youtube.com/@Desaf%C3%ADoXtremoOficial';

const desescapar = (s) =>
  String(s || '').replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" })[e]);

function leerRss(xml) {
  const videos = [];
  for (const bloque of xml.split('<entry>').slice(1)) {
    const id = (bloque.match(/<yt:videoId>([\w-]{6,20})<\/yt:videoId>/) || [])[1];
    const titulo = (bloque.match(/<title>([^<]*)<\/title>/) || [])[1];
    const fecha = (bloque.match(/<published>([^<]*)<\/published>/) || [])[1];
    if (id && titulo) videos.push({ id, titulo: desescapar(titulo).slice(0, 200), fecha: fecha || null });
  }
  return videos;
}

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 1800, async () => {
    let videos = [];
    try {
      const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CANAL}`, { cf: { cacheTtl: 900 } });
      if (r.ok) videos = leerRss(await r.text());
    } catch {
      /* sin vídeo: el launcher y la web lo esconden */
    }
    const conUrl = (v) => v && { ...v, url: `https://www.youtube.com/watch?v=${v.id}`, miniatura: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` };
    const devlog = videos.find((v) => /devlog/i.test(v.titulo)) || null;
    return { canal: CANAL_URL, devlog: conUrl(devlog), ultimo: conUrl(videos[0] || null), recientes: videos.slice(0, 4).map(conUrl) };
  });
});
