// Inscripción y sorteo: lo que más se va a usar hasta julio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearEntorno, persona, pedir } from './entorno.mjs';

const m = crearEntorno();
const publica = (v) => m.db.prepare(`INSERT INTO promo_ajustes (clave, valor) VALUES ('publica', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`).run(v);
const alta = (mc_nombre, extra = {}) => ({ mc_nombre, premium: false, pais: 'ES', acepto: true, ...extra });
const mia = async (p) => (await p.get('/api/inscripcion')).datos.inscripcion;

test('con la campaña cerrada no se enseña nada ni se puede entrar', async () => {
  publica('0');
  const p = await persona(m, 'curioso');
  assert.deepEqual((await p.get('/api/inscripcion')).datos, { publica: false });
  assert.equal((await p.post('/api/inscripcion', alta('Curioso'))).status, 409);
  publica('1');
});

test('sin sesión, sin CSRF o desde otra web no se apunta nadie', async () => {
  assert.equal((await pedir(m.env, 'POST', '/api/inscripcion', { cuerpo: alta('Nadie1') })).status, 401);
  const p = await persona(m, 'sincsrf');
  assert.equal((await p.post('/api/inscripcion', alta('Nadie2'), { sinCsrf: true })).status, 403);
  assert.equal((await p.post('/api/inscripcion', alta('Nadie3'), { cabeceras: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  assert.equal(m.sql('SELECT COUNT(*) n FROM inscripciones')[0].n, 0);
});

test('los datos malos se rechazan con un mensaje', async () => {
  const p = await persona(m, 'torpe');
  for (const malo of [alta('ab'), alta('con espacio'), alta('x'.repeat(17)), alta('Bien', { pais: 'XX' }), alta('Bien', { acepto: false }), null]) {
    const r = await p.post('/api/inscripcion', malo);
    assert.equal(r.status, 400, JSON.stringify(malo));
    assert.ok(r.datos.error);
  }
});

test('apuntarse, cambiar el nick y volver a mirar', async () => {
  const p = await persona(m, 'ana');
  const r = await p.post('/api/inscripcion', alta('AnaMC', { origen: 'tiktok' }));
  assert.equal(r.status, 201);
  assert.equal(r.datos.inscripcion.papeletas, 1);
  assert.match(r.datos.inscripcion.codigo, /^[a-z2-9]{7}$/);
  const r2 = await p.post('/api/inscripcion', alta('AnaNueva'));
  assert.equal(r2.status, 200);
  assert.equal(r2.datos.inscripcion.mc_nombre, 'AnaNueva');
  assert.equal(r2.datos.inscripcion.codigo, r.datos.inscripcion.codigo, 'el enlace de invitar no cambia');
});

test('dos personas no pueden usar el mismo nick, aunque cambien mayúsculas', async () => {
  const [a, b] = [await persona(m, 'uno'), await persona(m, 'dos')];
  assert.equal((await a.post('/api/inscripcion', alta('Repetido'))).status, 201);
  assert.equal((await b.post('/api/inscripcion', alta('rEPETIDO'))).status, 409);
});

test('doble clic: una sola inscripción y ningún error', async () => {
  const p = await persona(m, 'rapido');
  const rs = await Promise.all([p.post('/api/inscripcion', alta('Rapido')), p.post('/api/inscripcion', alta('Rapido'))]);
  assert.ok(rs.every((r) => r.status < 300), rs.map((r) => r.status).join());
  assert.equal(m.sql('SELECT COUNT(*) n FROM inscripciones WHERE user_id = ?', p.id)[0].n, 1);
});

test('invitar: solo cuenta quien está en el Discord, y uno mismo no', async () => {
  const jefe = await persona(m, 'jefe');
  const { codigo } = (await jefe.post('/api/inscripcion', alta('Jefe'))).datos.inscripcion;
  const dentro = await persona(m, 'dentro');
  const fuera = await persona(m, 'fuera', { enDiscord: false });
  await dentro.post('/api/inscripcion', alta('Dentro', { ref: codigo.toUpperCase() }));
  await fuera.post('/api/inscripcion', alta('Fuera', { ref: codigo }));
  const y = await mia(jefe);
  assert.equal(y.invitados.length, 2);
  assert.equal(y.invitados_validos, 1);
  assert.equal(y.papeletas, 2);
  assert.equal((await mia(fuera)).papeletas, 0, 'sin Discord no hay papeleta');
});

test('las papeletas por invitar paran en 10', async () => {
  const jefe = await persona(m, 'popular');
  const { codigo } = (await jefe.post('/api/inscripcion', alta('Popular'))).datos.inscripcion;
  for (let i = 0; i < 13; i++) await (await persona(m, `amigo${i}`)).post('/api/inscripcion', alta(`Amigo_${i}`, { ref: codigo }));
  assert.equal((await mia(jefe)).papeletas, 11);
});

test('borrar la inscripción borra los datos y las papeletas de la racha', async () => {
  const p = await persona(m, 'adios');
  await p.post('/api/inscripcion', alta('Adios'));
  await p.post('/api/racha');
  assert.equal(m.sql('SELECT COUNT(*) n FROM racha WHERE user_id = ?', p.id)[0].n, 1);
  assert.equal((await p.borrar('/api/inscripcion')).status, 200);
  assert.equal(await mia(p), null);
  assert.equal(m.sql('SELECT COUNT(*) n FROM inscripciones WHERE user_id = ?', p.id)[0].n, 0);
  assert.equal(m.sql('SELECT COUNT(*) n FROM racha WHERE user_id = ?', p.id)[0].n, 0, 'el aviso de privacidad promete borrar también las papeletas');
});

test('un descalificado no se limpia borrándose y volviendo a apuntarse', async () => {
  const p = await persona(m, 'trampas');
  await p.post('/api/inscripcion', alta('Trampas'));
  m.db.prepare(`UPDATE inscripciones SET descalificada = 1, motivo = 'multicuenta' WHERE user_id = ?`).run(p.id);
  assert.equal((await mia(p)).papeletas, 0);
  assert.equal((await p.borrar('/api/inscripcion')).status, 200);
  assert.equal(await mia(p), null, 'para él queda borrada');
  assert.equal(m.sql(`SELECT COUNT(*) n FROM inscripciones WHERE mc_nombre_lower = 'trampas'`)[0].n, 0, 'su nick ya no está');
  await p.post('/api/inscripcion', alta('Trampas'));
  const y = await mia(p);
  assert.equal(y.descalificada, true);
  assert.equal(y.papeletas, 0);
  assert.equal(y.mc_nombre, 'Trampas');
});

test('el contador público se actualiza al apuntarse alguien y se calla por debajo del 10 %', async () => {
  const antes = (await pedir(m.env, 'GET', '/api/promo')).datos;
  assert.equal(antes.publica, true);
  assert.equal(antes.inscritos, null);
  m.db.prepare(`INSERT INTO promo_ajustes (clave, valor) VALUES ('meta', '20') ON CONFLICT(clave) DO UPDATE SET valor = '20'`).run();
  await (await persona(m, 'otro')).post('/api/inscripcion', alta('OtroMas'));
  const n = m.sql('SELECT COUNT(*) n FROM inscripciones WHERE descalificada = 0')[0].n;
  assert.equal((await pedir(m.env, 'GET', '/api/promo')).datos.inscritos, n);
});

test('demasiados cambios seguidos se frenan', async () => {
  const p = await persona(m, 'pesado');
  let ultimo;
  for (let i = 0; i < 13; i++) ultimo = await p.post('/api/inscripcion', alta(`Pesado${i}`));
  assert.equal(ultimo.status, 429);
});
