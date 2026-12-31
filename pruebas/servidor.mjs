// La web entera en tu ordenador, con las Functions de verdad y datos inventados: sirve para ver el
// panel o la cuenta de un jugador sin passkey y sin tocar producción. Se borra todo al cerrarlo.
//   node pruebas/servidor.mjs [puerto] [Owner | Admin | Mod | Developer | Creador | jugador | nadie]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { crearEntorno, persona, pedir, simularRed, json, RAIZ, RUTAS } from './entorno.mjs';

const puerto = Number(process.argv[2]) || 8790, como = process.argv[3] || 'Owner';
const m = crearEntorno();
simularRed(() => json({}, 503)); // nada sale a internet
const { sql, db } = m;

// ---------------------------------------------------------------- datos inventados
const NOMBRES = ['Nutria', 'Bigotes', 'Almeja', 'Salmon', 'Corriente', 'Piedrita', 'Orilla', 'Junco', 'Remolino', 'Chapoteo', 'Marea', 'NombreMuyLargo16'];
db.exec(`UPDATE promo_ajustes SET valor = '1' WHERE clave = 'publica'; INSERT OR IGNORE INTO promo_ajustes (clave, valor) VALUES ('publica', '1')`);
const gente = [];
for (const [i, n] of NOMBRES.entries()) {
  const p = await persona(m, n.toLowerCase(), { vinculo: n });
  gente.push(p);
  await p.post('/api/inscripcion', { mc_nombre: n, pais: ['ES', 'MX', 'AR'][i % 3], acepto: true, origen: ['tiktok', 'instagram'][i % 2] });
  await p.post('/api/racha');
  db.prepare(`UPDATE inscripciones SET created_at = datetime('now', ?) WHERE user_id = ?`).run(`-${i * 2} days`, p.id);
  db.prepare(`INSERT INTO jugadores (uuid, nombre, nombre_lower, primera_vez, ultima_vez, ultima_real, ultimo_servidor, minutos) VALUES (?, ?, ?, datetime('now', '-9 days'), datetime('now', ?), datetime('now'), 'lobby', ?)`).run(crypto.randomUUID(), n, n.toLowerCase(), `-${i} hours`, 40 * i);
  await p.post('/api/reportes', { objetivo: NOMBRES[(i + 1) % 12], motivo: 'trampas', detalle: 'Me ha robado un salmón delante de todo el mundo.' }).catch(() => {});
}
for (let d = 0; d < 40; d++) for (let i = 0; i < 6 + (d % 5); i++) {
  db.prepare(`INSERT INTO analytics_events (type, path, target, visitor_hash, device, country, origen, dur, scroll, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`)
    .run(['pageview', 'click', 'leave'][i % 3], ['/', '/wiki', '/inscripcion', '/launcher'][i % 4], i % 3 === 1 ? 'descargar' : null, `v${d}-${i % 4}`, ['movil', 'pc'][i % 2], ['ES', 'MX'][i % 2], ['tiktok', 'youtube', null][i % 3], 20 + i * 9, 40 + i * 5, `-${d} days`);
}
const jefe = await persona(m, 'jefatura', { rango: 'Owner', passkey: 'fresca', vinculo: 'Jefatura' });
for (const [i, t] of ['Un anuncio de prueba con un título bastante largo para ver cómo parte la línea', 'Corto'].entries())
  db.prepare(`INSERT INTO announcements (title, body, slug, excerpt, category, author_id, pinned, views) VALUES (?, '<p>Texto de prueba.</p>', ?, 'Resumen de prueba.', 'Anuncio', ?, ?, ?)`).run(t, `prueba-${i}`, jefe.id, i, 30 * i);
for (const [i, e] of ['todo', 'doing', 'blocked', 'done'].entries()) await jefe.post('/api/devzone/tasks', { title: `Tarea de prueba ${i + 1}`, description: 'Para ver el tablero.', system: 'Web', status: e }).catch(() => {});
for (const [i, n] of NOMBRES.slice(0, 6).entries()) {
  db.prepare(`INSERT INTO sanctions (target_nick, type, reason, staff_id, staff_name, origen) VALUES (?, ?, 'Motivo de prueba', ?, 'jefatura', 'web')`).run(n, ['warn', 'mute', 'ban'][i % 3], jefe.id);
  db.prepare(`INSERT INTO pases_compras (id, pase, nombre, user_id, importe_centimos, moneda) VALUES (?, ?, ?, ?, ?, 'EUR')`).run(`tbx-prueba-${i}`, i % 2 ? 'plus' : 'xtremo', n, gente[i].id, i % 2 ? 1000 : 500);
}

const yo = como === 'nadie' ? null : como === 'Owner' ? jefe : await persona(m, 'prueba', { ...(como === 'jugador' ? {} : { rango: como, passkey: 'fresca' }), vinculo: 'Prueba' });
if (yo) { // sesión del launcher (DX_PRUEBA_TOKEN)
  const token = randomBytes(32).toString('base64url');
  db.prepare(`INSERT INTO launcher_sesiones (token_hash, user_id, last_used) VALUES (?, ?, datetime('now'))`).run(createHash('sha256').update(token).digest('hex'), yo.id);
  console.log(`TOKEN ${token}`); // solo vale aquí
}

// ---------------------------------------------------------------- servidor
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', woff2: 'font/woff2', mp4: 'video/mp4', glb: 'model/gltf-binary' };
const redirecciones = new Map((await readFile(path.join(RAIZ, 'frontend/_redirects'), 'utf8')).split(/\r?\n/).filter((l) => l.startsWith('/')).map((l) => l.split(/\s+/).slice(0, 2)));
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (RUTAS.some((r) => r.re.test(url.pathname))) {
      const trozos = []; for await (const t of req) trozos.push(t);
      const { host, cookie, connection, origin, 'content-length': _l, ...cab } = req.headers;
      const r = await pedir(m.env, req.method, req.url, { texto: trozos.length ? Buffer.concat(trozos).toString('utf8') : undefined, cabeceras: cab, galletas: yo && !req.headers.authorization ? yo.galletas : {} });
      if (r.status >= 500) console.log(`${r.status} ${req.method} ${req.url}`);
      const h = Object.fromEntries(r.headers); delete h['set-cookie'];
      res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (redirecciones.has(url.pathname)) { res.writeHead(302, { location: redirecciones.get(url.pathname) }); return res.end(); }
    let f = path.join(RAIZ, 'frontend', decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!f.startsWith(path.join(RAIZ, 'frontend'))) { res.writeHead(403); return res.end(); }
    if (!path.extname(f)) f += '.html';
    const datos = await readFile(f);
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store', ...(yo ? { 'set-cookie': 'dx_hay_sesion=1; Path=/' } : {}) }); res.end(datos);
  } catch (e) {
    if (e.code !== 'ENOENT') console.log(`ERROR ${req.method} ${req.url}: ${e.message}`);
    res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end();
  }
}).listen(puerto, '127.0.0.1', () => console.log(`Web de prueba en http://localhost:${puerto} como ${como}`));
