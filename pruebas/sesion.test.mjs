// Entrar con Discord, la sesión y sus cierres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearEntorno, persona, pedir, simularRed, json, llamadas } from './entorno.mjs';

const m = crearEntorno();
const COOKIE = '__Host-dx_sesion';
const galletasDe = (res) => Object.fromEntries(res.headers.getSetCookie().map((c) => { const i = c.indexOf('='); return [c.slice(0, i), { valor: decodeURIComponent(c.slice(i + 1).split(';')[0]), todo: c }]; }));

function discord({ miembro = 200, id = '123456789012345678' } = {}) {
  simularRed((url) => {
    if (url.endsWith('/oauth2/token')) return json({ access_token: 'tk', scope: 'identify guilds.members.read' });
    if (url.endsWith('/users/@me')) return json({ id, username: 'pepa', avatar: 'abc' });
    if (/\/guilds\/\d+\/member$/.test(url)) return json({}, miembro);
    if (url.endsWith('/token/revoke')) return json({});
  });
}

async function entrar(volver = '/inscripcion', ip) {
  const r1 = await pedir(m.env, 'GET', `/api/auth/login?return_to=${encodeURIComponent(volver)}`, { ip });
  const g = galletasDe(r1);
  const state = new URL(r1.headers.get('location')).searchParams.get('state');
  const galletas = { '__Host-dx_oauth': g['__Host-dx_oauth'].valor, '__Host-dx_volver': g['__Host-dx_volver'].valor };
  return { r1, state, galletas, vuelta: (q = `code=c&state=${state}`, ga = galletas) => pedir(m.env, 'GET', `/api/auth/callback?${q}`, { galletas: ga, ip }) };
}

test('entrar con Discord: vuelve a su página, con cookie segura y sin guardar el id', async () => {
  discord();
  const e = await entrar('/inscripcion?ref=abc', '198.51.100.1');
  const r = await e.vuelta();
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/inscripcion?ref=abc');
  const c = galletasDe(r)[COOKIE];
  assert.match(c.todo, /HttpOnly/); assert.match(c.todo, /Secure/); assert.match(c.todo, /SameSite=Lax/);
  assert.ok(!JSON.stringify(m.sql('SELECT * FROM sesiones')).includes(c.valor), 'el id de sesión no está en la base');
  const yo = await pedir(m.env, 'GET', '/api/auth/me', { galletas: { [COOKIE]: c.valor } });
  assert.equal(yo.datos.user.username, 'pepa');
  assert.ok(yo.datos.csrfToken);
  assert.match(yo.headers.get('cache-control'), /no-store/);
  assert.equal(m.sql(`SELECT en_discord FROM users WHERE username = 'pepa'`)[0].en_discord, 1);
  assert.ok(llamadas.some((l) => l.url.endsWith('/token/revoke')), 'el token de Discord se revoca');
});

test('si Discord no contesta si está en el servidor, no se pierde el sí que había', async () => {
  discord({ miembro: 500 });
  await (await entrar('/', '198.51.100.2')).vuelta();
  assert.equal(m.sql(`SELECT en_discord FROM users WHERE username = 'pepa'`)[0].en_discord, 1);
  discord({ miembro: 404 });
  await (await entrar('/', '198.51.100.2')).vuelta();
  assert.equal(m.sql(`SELECT en_discord FROM users WHERE username = 'pepa'`)[0].en_discord, 0);
});

test('estado cambiado, cancelado o Discord caído: vuelve con aviso y sin sesión', async () => {
  discord();
  const e = await entrar('/tienda', '198.51.100.3');
  for (const [q, aviso] of [['code=c&state=otro', 'caducado'], [`error=access_denied&state=${e.state}`, 'cancelado']]) {
    const r = await e.vuelta(q);
    assert.equal(r.headers.get('location'), `/tienda#login-${aviso}`);
    assert.ok(!galletasDe(r)[COOKIE]);
  }
  simularRed(() => json({}, 500));
  assert.equal((await e.vuelta()).headers.get('location'), '/tienda#login-error');
});

test('no se puede usar la entrada para mandar a otra web', async () => {
  for (const malo of ['https://malo.com', '//malo.com', '/\\malo.com', '/%09/malo.com', 'javascript:alert(1)']) {
    const { galletas } = await entrar(malo, `198.51.100.${10 + malo.length}`);
    const destino = new URL(galletas['__Host-dx_volver'], 'https://desafioxtremo.site');
    assert.equal(destino.origin, 'https://desafioxtremo.site', malo);
  }
});

test('muchos intentos seguidos: a la página con el aviso, no a un JSON', async () => {
  let r;
  for (let i = 0; i < 11; i++) r = await pedir(m.env, 'GET', '/api/auth/login?return_to=/wiki', { ip: '198.51.100.99' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/wiki#login-espera');
});

test('caducada o sin usar en 7 días: deja de valer y se borra', async () => {
  const t = Math.floor(Date.now() / 1000);
  for (const [col, v] of [['caduca', t - 1], ['ultima', t - 8 * 86400]]) {
    const p = await persona(m, `vieja-${col}`);
    assert.ok((await p.get('/api/auth/me')).datos.user);
    m.db.prepare(`UPDATE sesiones SET ${col} = ? WHERE user_id = ?`).run(v, p.id);
    assert.equal((await p.get('/api/auth/me')).datos.user, null);
    assert.equal(m.sql('SELECT COUNT(*) n FROM sesiones WHERE user_id = ?', p.id)[0].n, 0);
  }
});

test('el CSRF de una sesión no vale en otra', async () => {
  const [a, b] = [await persona(m, 'a'), await persona(m, 'b')];
  assert.equal((await a.post('/api/salmones', { salmones: [] }, { cabeceras: { 'x-csrf-token': b.csrf } })).status, 403);
  assert.equal((await a.post('/api/salmones', { salmones: [] })).status, 200);
});

test('cerrar las demás sesiones deja viva solo esta, y no toca las de otros', async () => {
  const [a, b] = [await persona(m, 'multi'), await persona(m, 'vecino')];
  m.db.prepare(`INSERT INTO sesiones (id_hash, user_id, usuario, csrf, creada, ultima, caduca) SELECT 'otra-sesion-mas-larga', user_id, usuario, 'x', creada, ultima, caduca FROM sesiones WHERE user_id = ?`).run(a.id);
  assert.equal((await a.get('/api/auth/sesiones')).datos.sesiones.length, 2);
  await a.borrar('/api/auth/sesiones?todas=1');
  assert.equal((await a.get('/api/auth/sesiones')).datos.sesiones.length, 1);
  const deB = (await b.get('/api/auth/sesiones')).datos.sesiones[0].id;
  await a.borrar(`/api/auth/sesiones?id=${deB}`);
  assert.ok((await b.get('/api/auth/me')).datos.user, 'no se puede cerrar la sesión de otra persona');
});

test('salir cierra la sesión de verdad', async () => {
  const p = await persona(m, 'mevoy');
  await p.post('/api/auth/logout');
  assert.equal((await p.get('/api/auth/me')).datos.user, null);
});
