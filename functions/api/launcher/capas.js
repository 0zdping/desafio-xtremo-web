// GET /api/launcher/capas: quién puede llevar cada capa exclusiva del launcher (por nombre de
// Minecraft). Lo leen el launcher (para ofrecerla) y DX Models (para no enseñar a los demás una
// capa que el jugador no tiene). Público, caché 2 min; el panel lo purga al cambiarlo.
import { withQuotaHandling } from '../../../backend/lib/http.js';
import { d1Select } from '../../../backend/lib/db.js';
import { cachedPublicJson } from '../../../backend/lib/edgeCache.js';
import { SQL_CREADORES_MC } from '../../../backend/lib/creadores.js';

export const onRequestGet = withQuotaHandling(async (context) => {
  return cachedPublicJson(context, context.request.url, 120, async () => {
    const filas = await d1Select(context.env, `SELECT nombre, capa FROM launcher_capas ORDER BY capa, nombre`);
    const capas = {};
    for (const f of filas) (capas[f.capa] = capas[f.capa] || []).push(f.nombre);
    // capas de airdrop (cupones canjeados): mismas reglas que las exclusivas
    const deAirdrop = await d1Select(context.env, `SELECT DISTINCT cosmetico, nombre FROM launcher_cosmeticos WHERE substr(cosmetico, 1, 5) = 'capa_' ORDER BY cosmetico, nombre`).catch(() => []);
    for (const f of deAirdrop) (capas[f.cosmetico] = capas[f.cosmetico] || []).push(f.nombre);
    // Creador Xtremo: 'creador' para todos los creadores activos con nick; 'fundador' (capa con su
    // nombre) para los fundadores. El panel de Creadores purga esta caché al cambiarlos.
    const creadores = await d1Select(context.env, `${SQL_CREADORES_MC} AND COALESCE(NULLIF(c.mc_nombre, ''), v.nombre) IS NOT NULL`).catch(() => []);
    for (const f of creadores) {
      (capas.creador = capas.creador || []).push(f.mc);
      if (f.fundador) (capas.fundador = capas.fundador || []).push(f.mc);
    }
    return { capas };
  });
});
