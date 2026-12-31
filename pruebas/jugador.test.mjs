// Racha diaria, salmones escondidos, lo que pide el launcher y las estadísticas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { crearEntorno, persona, pedir, simularRed, cargar, RAIZ } from './entorno.mjs';

const m = crearEntorno();
simularRed();
m.db.prepare(`INSERT INTO promo_ajustes (clave, valor) VALUES ('publica', '1') ON CONFLICT(clave) DO UPDATE SET valor = '1'`).run();
const { reclamar, estado, semanaIso, hoyMadrid } = await cargar(path.join(RAIZ, 'backend/lib/racha.js'));
const { SALMONES } = await cargar(path.join(RAIZ, 'backend/lib/salmones.js'));
const dia = (n, desde = '2027-01-04') => new Date(Date.parse(`${desde}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const correr = (dias) => dias.reduce((f, d) => { const r = reclamar(f, d); return r ? r.fila : f; }, null);

test('racha: una papeleta cada 7 días, 5 como mucho', () => {
  const f = correr(Array.from({ length: 60 }, (_, i) => dia(i)));
  assert.deepEqual([f.actual, f.ganadas, f.total_dias], [60, 5, 60]);
  assert.equal(correr(Array.from({ length: 6 }, (_, i) => dia(i))).ganadas, 0);
  assert.equal(correr(Array.from({ length: 7 }, (_, i) => dia(i))).ganadas, 1);
});

test('racha: un perdón por semana, y dos fallos seguidos la rompen sin quitar lo ganado', () => {
  assert.equal(correr([0, 1, 3].map((n) => dia(n))).actual, 3);
  assert.equal(correr([0, 2, 4].map((n) => dia(n))).actual, 1, 'el segundo fallo de la semana la rompe');
  const f = correr([0, 1, 2, 3, 4, 5, 6, 9].map((n) => dia(n)));
  assert.deepEqual([f.actual, f.ganadas, f.mejor], [1, 1, 7]);
  assert.equal(estado(correr([dia(0)]), dia(3)).actual, 0);
});

test('racha: el día cambia a medianoche de Madrid, también en verano y en Nochevieja', () => {
  assert.equal(hoyMadrid(new Date('2026-12-31T22:59:00Z')), '2026-12-31');
  assert.equal(hoyMadrid(new Date('2026-12-31T23:00:00Z')), '2027-01-01');
  assert.equal(hoyMadrid(new Date('2027-07-16T22:00:00Z')), '2027-07-17');
  assert.equal(semanaIso('2026-12-31'), semanaIso('2027-01-01'));
  assert.equal(semanaIso('2027-01-04'), '2027-W01');
  assert.equal(correr(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']).actual, 4);
});

test('racha: hay que estar inscrito y en el Discord, y dos clics cuentan uno', async () => {
  const p = await persona(m, 'diaria');
  assert.equal((await p.post('/api/racha')).status, 409);
  await p.post('/api/inscripcion', { mc_nombre: 'Diaria', pais: 'ES', acepto: true });
  const rs = await Promise.all([p.post('/api/racha'), p.post('/api/racha')]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200]);
  assert.equal(m.sql('SELECT total_dias FROM racha WHERE user_id = ?', p.id)[0].total_dias, 1);
});

test('salmones: hacen falta los 7 y la cuenta vinculada; los inventados no cuentan', async () => {
  const p = await persona(m, 'pescadora');
  assert.deepEqual((await p.post('/api/salmones', { salmones: ['falso', 'portada', 'portada'] })).datos.encontrados, ['portada']);
  const r = (await p.post('/api/salmones', { salmones: SALMONES })).datos;
  assert.deepEqual([r.encontrados.length, r.capa, r.falta], [7, false, 'vincular']);
  m.db.prepare(`INSERT INTO mc_vinculos (user_id, nombre, nombre_lower, uuid) VALUES (?, 'Pesca', 'pesca', 'u')`).run(p.id);
  assert.equal((await p.post('/api/salmones', { salmones: [] })).datos.nueva, true);
  assert.equal((await p.post('/api/salmones', { salmones: [] })).datos.capa, true);
  assert.equal(m.sql(`SELECT COUNT(*) n FROM launcher_cosmeticos WHERE cosmetico = 'capa_nutria' AND nombre = 'Pesca'`)[0].n, 1);
});

async function launcher(p, usada = `datetime('now')`) {
  const token = randomBytes(32).toString('base64url');
  m.db.exec(`INSERT INTO launcher_sesiones (token_hash, user_id, last_used) VALUES ('${createHash('sha256').update(token).digest('hex')}', '${p.id}', ${usada})`);
  return (met, ruta, op = {}) => pedir(m.env, met, ruta, { ...op, cabeceras: { authorization: `Bearer ${token}` } });
}

test('launcher: con su token ve lo suyo, y al salir deja de valer', async () => {
  const p = await persona(m, 'gamer', { vinculo: 'Gamer' });
  await p.post('/api/inscripcion', { mc_nombre: 'Gamer', pais: 'MX', acepto: true });
  const l = await launcher(p);
  assert.deepEqual((await l('GET', '/api/launcher/yo')).datos, { usuario: { nombre: 'gamer', avatar: null }, vinculo: { nombre: 'Gamer', premium: false }, staff: false });
  assert.equal((await l('GET', '/api/launcher/inscripcion')).datos.inscripcion.papeletas, 1);
  assert.equal((await l('POST', '/api/launcher/salir')).status, 200);
  assert.equal((await l('GET', '/api/launcher/yo')).status, 401);
});

test('launcher: sin token, con uno inventado o sin usar en 90 días no se entra', async () => {
  assert.equal((await pedir(m.env, 'GET', '/api/launcher/yo')).status, 401);
  assert.equal((await pedir(m.env, 'GET', '/api/launcher/yo', { cabeceras: { authorization: `Bearer ${'x'.repeat(43)}` } })).status, 401);
  const l = await launcher(await persona(m, 'perdido'), `datetime('now', '-91 days')`);
  assert.equal((await l('GET', '/api/launcher/yo')).status, 401);
});

test('launcher: el rango Creador no cuenta como staff', async () => {
  assert.equal((await (await launcher(await persona(m, 'crea', { rango: 'Creador' })))('GET', '/api/launcher/yo')).datos.staff, false);
  assert.equal((await (await launcher(await persona(m, 'mode', { rango: 'Mod' })))('GET', '/api/launcher/yo')).datos.staff, true);
});

test('estadísticas: 15 eventos de golpe caben en el tope de D1 y no guardan la IP', async () => {
  const eventos = [...Array.from({ length: 13 }, (_, i) => ({ type: i ? 'click' : 'pageview', path: '/wiki', target: `b${i}`, origen: 'tiktok', ref: 'abc' })), { type: 'leave', path: '/wiki', dur: 99999, scroll: 250 }, { type: 'leave', path: '/' }];
  assert.equal((await pedir(m.env, 'POST', '/api/track', { cuerpo: { events: eventos }, ip: '192.0.2.44' })).status, 204);
  const f = m.sql('SELECT * FROM analytics_events');
  assert.equal(f.length, 15);
  assert.ok(!JSON.stringify(f).includes('192.0.2.44'));
  assert.deepEqual(f.filter((x) => x.type === 'leave' && x.path === '/wiki').map((x) => [x.dur, x.scroll]), [[3600, 100]]);
  for (const raro of [null, { events: 'no' }, { events: [null, { type: 'otro' }] }]) assert.equal((await pedir(m.env, 'POST', '/api/track', { cuerpo: raro })).status, 204);
  assert.equal(m.sql('SELECT COUNT(*) n FROM analytics_events')[0].n, 15);
});
