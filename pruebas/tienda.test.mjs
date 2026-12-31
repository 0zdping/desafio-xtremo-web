// La tienda: abrir, crear la cesta, avisos de Tebex, pases y roles de Discord.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { crearEntorno, persona, pedir, simularRed, json, llamadas, vaciarCache } from './entorno.mjs';

const SECRETO = 'secreto-webhook-de-prueba';
const m = crearEntorno({ TEBEX_PRIVADA: 'privada-de-prueba', TEBEX_WEBHOOK_SECRETO: SECRETO, DISCORD_BOT_TOKEN: 'bot-de-prueba' });
const poner = (o) => { for (const [k, v] of Object.entries(o)) m.db.prepare('INSERT INTO tienda_ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor').run(k, v); vaciarCache(); };
const ROL = { xtremo: '111111111111111111', plus: '222222222222222222' };
poner({ token_publico: 'publico-de-prueba', paquete_xtremo: '1', paquete_plus: '2', paquete_mejora: '3', rol_xtremo: ROL.xtremo, rol_plus: ROL.plus });

let destino = 'https://pay.tebex.io/abc';
const red = () => simularRed(
  (url) => (url.endsWith('/baskets') ? json({ data: { ident: 'ces-ta', links: {} } }) : undefined),
  (url) => (url.includes('/packages') ? json({ data: { links: { checkout: destino } } }) : undefined),
  (url) => (url.includes('discord.com/api') ? new Response(null, { status: 204 }) : undefined),
);
const roles = () => llamadas.filter((l) => l.url.includes('/roles/')).map((l) => `${l.metodo} ${l.url.endsWith(ROL.plus) ? 'plus' : 'xtremo'}`);

const compra = (pase, nombre, extra = {}) => ({ pase, nombre, acepto: true, ...extra });
async function aviso(tipo, subject, { firma, id = 'aviso-1' } = {}) {
  const texto = JSON.stringify({ id, type: tipo, subject });
  const buena = createHmac('sha256', SECRETO).update(createHash('sha256').update(texto).digest('hex')).digest('hex');
  return pedir(m.env, 'POST', '/api/tienda/webhook', { texto, cabeceras: { 'x-signature': firma === undefined ? buena : firma } });
}
const pago = (tx, paquete, nombre, custom = {}) => ({ transaction_id: tx, products: [{ id: paquete, username: { username: nombre } }], price_paid: { amount: 2.99, currency: 'EUR' }, custom: { nombre, ...custom } });
const pases = async () => (await pedir(m.env, 'GET', '/api/launcher/pases')).datos.pases;

test('cerrada: no se puede comprar aunque alguien llame a mano', async () => {
  red();
  const p = await persona(m, 'impaciente');
  assert.equal((await pedir(m.env, 'GET', '/api/tienda')).datos.abierta, false);
  assert.equal((await p.post('/api/tienda/cesta', compra('xtremo', 'Impaciente'))).status, 409);
  assert.equal(llamadas.length, 0, 'ni se habla con Tebex');
  poner({ abierta: '1' });
  assert.equal((await pedir(m.env, 'GET', '/api/tienda')).datos.abierta, true);
});

test('abierta pero sin las claves de Tebex: sigue cerrada', async () => {
  const { TEBEX_PRIVADA, ...sin } = m.env;
  vaciarCache();
  assert.equal((await pedir(sin, 'GET', '/api/tienda')).datos.abierta, false);
  vaciarCache();
});

test('la cesta: datos malos fuera, y el pago solo puede ir a tebex.io', async () => {
  red();
  const p = await persona(m, 'compradora');
  assert.equal((await pedir(m.env, 'POST', '/api/tienda/cesta', { cuerpo: compra('xtremo', 'Nadie') })).status, 401);
  for (const malo of [compra('gratis', 'Compra'), compra('mejora', 'Compra'), compra('xtremo', 'a b'), compra('xtremo', 'Compra', { acepto: false })]) {
    assert.equal((await p.post('/api/tienda/cesta', malo)).status, 400, JSON.stringify(malo));
  }
  const r = await p.post('/api/tienda/cesta', compra('plus', 'Compra'));
  assert.deepEqual([r.status, r.datos.url], [200, 'https://pay.tebex.io/abc']);
  assert.equal(JSON.parse(llamadas.find((l) => l.url.includes('/packages')).cuerpo).package_id, 2);
  assert.ok(!JSON.stringify(r.datos).includes('privada'));
  destino = 'https://tebex.io.malo.com/abc';
  assert.equal((await p.post('/api/tienda/cesta', compra('xtremo', 'Compra'))).status, 502);
  destino = 'https://pay.tebex.io/abc';
});

test('aviso sin firma o con firma mala: no da nada', async () => {
  for (const firma of ['', 'a'.repeat(64), 'corta']) assert.equal((await aviso('payment.completed', pago('tbx-falso', 1, 'Ladron'), { firma })).status, 401);
  assert.equal(m.sql('SELECT COUNT(*) n FROM pases_compras')[0].n, 0);
  assert.deepEqual((await aviso('validation.webhook', {}, { id: 'val-9' })).datos, { id: 'val-9' });
});

test('pago hecho: pase y rol, y repetir el aviso no lo duplica', async () => {
  red();
  const p = await persona(m, 'paga', { vinculo: 'PagaMC' });
  for (let i = 0; i < 3; i++) assert.equal((await aviso('payment.completed', pago('tbx-1', 1, 'PagaMC', { user: p.id }))).status, 200);
  const filas = m.sql(`SELECT * FROM pases_compras WHERE id = 'tbx-1'`);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].importe_centimos, 299);
  assert.deepEqual((await pases()).xtremo, ['PagaMC']);
  assert.deepEqual(roles().slice(0, 2), ['PUT xtremo', 'DELETE plus']);
  assert.equal((await p.get('/api/tienda/mi')).datos.pase, 'xtremo');
});

test('quien tiene el Xtremo y pide el Xtremo+ paga solo la mejora, y repetir pase no se puede', async () => {
  red();
  const p = await persona(m, 'mejora');
  assert.equal((await p.post('/api/tienda/cesta', compra('xtremo', 'pagamc'))).status, 409);
  assert.equal((await p.post('/api/tienda/cesta', compra('plus', 'PagaMC'))).status, 200);
  assert.equal(JSON.parse(llamadas.find((l) => l.url.includes('/packages')).cuerpo).package_id, 3);
  await aviso('payment.completed', pago('tbx-2', 3, 'PagaMC'));
  assert.deepEqual((await pases()).plus, ['PagaMC']);
});

test('una mejora suelta, sin el pase base, no da el Xtremo+', async () => {
  await aviso('payment.completed', pago('tbx-3', 3, 'Listillo'));
  const t = await pases();
  assert.ok(![...t.plus, ...t.xtremo].includes('Listillo'));
});

test('reembolso y disputa quitan el pase y el rol, y un aviso de pago repetido no lo devuelve', async () => {
  red();
  const p = await persona(m, 'devuelve');
  await aviso('payment.completed', pago('tbx-4', 2, 'Devuelve', { user: p.id }));
  assert.ok((await pases()).plus.includes('Devuelve'));
  llamadas.length = 0;
  await aviso('payment.refunded', { transaction_id: 'tbx-4' });
  assert.ok(!(await pases()).plus.includes('Devuelve'));
  assert.deepEqual(roles(), ['DELETE xtremo', 'DELETE plus']);
  await aviso('payment.completed', pago('tbx-4', 2, 'Devuelve', { user: p.id }));
  assert.ok(!(await pases()).plus.includes('Devuelve'), 'Tebex puede repetir el aviso viejo');
});

test('si el reembolso llega antes que el pago, el pase no se queda dado', async () => {
  red();
  await aviso('payment.refunded', pago('tbx-5', 2, 'Desorden'));
  await aviso('payment.completed', pago('tbx-5', 2, 'Desorden'));
  assert.ok(!(await pases()).plus.includes('Desorden'));
});

test('una disputa ganada devuelve el pase', async () => {
  red();
  await aviso('payment.completed', pago('tbx-6', 1, 'Disputa'));
  await aviso('payment.dispute.opened', { transaction_id: 'tbx-6' });
  assert.ok(!(await pases()).xtremo.includes('Disputa'));
  await aviso('payment.dispute.won', { transaction_id: 'tbx-6' });
  assert.ok((await pases()).xtremo.includes('Disputa'));
});

test('regalo: el rol no va a quien paga, y quien lo recibe lo reclama con su cuenta vinculada', async () => {
  red();
  const paga = await persona(m, 'generoso');
  await aviso('payment.completed', pago('tbx-7', 1, 'Regalado', { user: paga.id, regalo: 1 }));
  assert.equal(roles().length, 0);
  const recibe = await persona(m, 'afortunada', { vinculo: 'Regalado' });
  assert.equal((await recibe.get('/api/tienda/mi')).datos.pase, 'xtremo');
  assert.ok(roles().includes('PUT xtremo'));
  assert.equal(m.sql(`SELECT user_id FROM pases_compras WHERE id = 'tbx-7'`)[0].user_id, recibe.id);
});

test('quien pide no salir en «quién apoya» no sale, pero tiene su pase', async () => {
  await aviso('payment.completed', pago('tbx-8', 1, 'Timido', { oculto: 1 }));
  assert.ok((await pases()).xtremo.includes('Timido'));
  const t = (await pedir(m.env, 'GET', '/api/tienda')).datos;
  assert.ok(!t.apoyos.some((a) => a.nombre === 'Timido'));
  assert.ok(t.apoyos.some((a) => a.nombre === 'PagaMC'));
});

test('el panel nunca enseña los secretos y no toca lo comprado en Tebex', async () => {
  red();
  const jefe = await persona(m, 'jefa', { rango: 'Owner', passkey: 'fresca' });
  const r = await jefe.get('/api/admin/tienda/ajustes');
  assert.equal(r.status, 200);
  assert.deepEqual(r.datos.secretos, { TEBEX_PRIVADA: true, TEBEX_WEBHOOK_SECRETO: true, DISCORD_BOT_TOKEN: true });
  for (const s of [SECRETO, 'privada-de-prueba', 'bot-de-prueba']) assert.ok(!JSON.stringify(r.datos).includes(s));
  assert.equal((await jefe.patch('/api/admin/tienda/compras', { id: 'tbx-1', estado: 'retirada' })).status, 409);
  assert.equal((await jefe.post('/api/admin/tienda/compras', { nombre: 'Premiada', pase: 'plus' })).status, 201);
  assert.ok((await pases()).plus.includes('Premiada'));
  assert.equal((await jefe.patch('/api/admin/tienda/ajustes', { rol_plus: 'no-es-un-id' })).status, 400);
});
