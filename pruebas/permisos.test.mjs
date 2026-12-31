// Quién entra dónde. Recorre TODAS las rutas del panel, la Dev Zone y el staff, también las que se
// añadan más adelante: una ruta nueva sin protección hace fallar esta prueba sola.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearEntorno, persona, pedir, simularRed, cargar, RUTAS } from './entorno.mjs';

const m = crearEntorno();
simularRed();
const privadas = RUTAS.filter((r) => /^\/api\/(admin|devzone|staff)(\/|$)/.test(r.ruta) || /^\/api\/launcher\/staff\//.test(r.ruta));
const casos = [];
for (const r of privadas) {
  const mod = await cargar(r.archivo);
  for (const k of Object.keys(mod)) {
    const x = /^onRequest(Get|Post|Put|Patch|Delete)$/.exec(k);
    if (x) casos.push([x[1].toUpperCase(), r.ruta.replace(/\[\w+\]/g, '1'), r.ruta]);
  }
}
const web = casos.filter(([, , r]) => !r.startsWith('/api/launcher/'));

test('hay rutas que comprobar', () => assert.ok(casos.length > 60, String(casos.length)));

test('sin sesión no se entra en ninguna', async () => {
  for (const [met, ruta] of casos) {
    const r = await pedir(m.env, met, ruta, met === 'GET' ? {} : { cuerpo: {} });
    assert.ok([401, 403].includes(r.status), `${met} ${ruta} respondió ${r.status}`);
  }
});

test('un jugador y un Creador con sesión tampoco', async () => {
  for (const p of [await persona(m, 'jugador'), await persona(m, 'creadora', { rango: 'Creador' })]) {
    for (const [met, ruta] of web) {
      const r = await p.pide(met, ruta, {});
      assert.ok([401, 403].includes(r.status), `${p.nombre}: ${met} ${ruta} respondió ${r.status}`);
    }
  }
});

test('el Owner sin passkey confirmada no pasa: le pide la passkey', async () => {
  const p = await persona(m, 'owner-sin', { rango: 'Owner' });
  for (const [met, ruta] of web) {
    const r = await p.pide(met, ruta, {});
    assert.equal(r.status, 401, `${met} ${ruta} respondió ${r.status}`);
    assert.equal(r.datos.mfa, 'alta', `${met} ${ruta}`);
  }
});

test('con la passkey confirmada, el Owner abre todas las pantallas sin errores', async () => {
  const p = await persona(m, 'owner-con', { rango: 'Owner', passkey: 'fresca' });
  for (const [met, ruta, plantilla] of web.filter(([met]) => met === 'GET')) {
    const r = await p.get(ruta);
    assert.ok(r.status < 500, `${met} ${ruta} respondió ${r.status} ${JSON.stringify(r.datos)}`);
    if (!plantilla.includes('[') && r.status !== 200) assert.ok(r.status === 400, `${met} ${ruta} respondió ${r.status} ${JSON.stringify(r.datos)}`);
  }
});

test('un cuerpo vacío o raro en el panel da un aviso, no un error interno', async () => {
  const p = await persona(m, 'owner-raro', { rango: 'Owner', passkey: 'fresca' });
  const malos = [];
  for (const [met, ruta] of web.filter(([met]) => met !== 'GET')) {
    if (/media/.test(ruta)) continue; // suben archivos: van aparte
    for (const cuerpo of [null, [], 'texto', { nombre: { a: 1 }, id: [], name: 5 }]) {
      const r = await p.pide(met, ruta, cuerpo);
      if (r.status >= 500) malos.push(`${met} ${ruta} con ${JSON.stringify(cuerpo)}: ${r.status}`);
    }
  }
  assert.deepEqual(malos, []);
});

test('nadie se sube de rango: un Admin no puede dar ni quitar un rango igual o superior', async () => {
  const id = (n) => m.sql('SELECT id FROM roles WHERE name = ?', n)[0].id;
  m.db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE key = 'panel.manage_roles'`).run(id('Admin'));
  const admin = await persona(m, 'admin', { rango: 'Admin', passkey: 'fresca' });
  const owner = await persona(m, 'owner', { rango: 'Owner' });
  const otro = await persona(m, 'otro-admin', { rango: 'Admin' });
  for (const n of ['Owner', 'Co-Owner', 'Community Manager', 'Admin']) {
    assert.equal((await admin.post(`/api/admin/users/${admin.id}/roles`, { roleId: id(n) })).status, 403, n);
  }
  assert.equal((await admin.borrar(`/api/admin/users/${owner.id}/roles/${id('Owner')}`)).status, 403);
  assert.equal((await admin.borrar(`/api/admin/users/${otro.id}/roles/${id('Admin')}`)).status, 403);
});

test('lo peligroso pide la passkey otra vez pasados 10 minutos', async () => {
  const p = await persona(m, 'owner-viejo', { rango: 'Owner', passkey: 'antigua' });
  assert.equal((await p.get('/api/admin/roles')).status, 200);
  const r = await p.post(`/api/admin/users/${p.id}/roles`, { roleId: 5 });
  assert.deepEqual([r.status, r.datos.mfa], [401, 'alta']);
});
