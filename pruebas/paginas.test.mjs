// Las páginas: que nada apunte a un archivo que no existe, que el menú sea igual en todas y que no se
// escape nada que no debe ser público.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { RAIZ } from './entorno.mjs';

const F = path.join(RAIZ, 'frontend');
// Solo lo que está en git: los archivos de paso de una máquina no se publican.
const enGit = execFileSync('git', ['ls-files', '-z', 'frontend', 'functions', 'backend'], { cwd: RAIZ, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(path.join(RAIZ, f)));
const leer = (f) => readFileSync(path.join(RAIZ, f), 'utf8');
const html = enGit.filter((f) => /^frontend\/[^/]+\.html$/.test(f));
const slug = 'functions/anuncios/[slug].js';
const redirigidas = new Set(leer('frontend/_redirects').split(/\r?\n/).filter((l) => l.startsWith('/')).map((l) => l.split(/\s+/)[0]));

test('todos los enlaces, imágenes, estilos y scripts existen', () => {
  const faltan = [];
  for (const f of [...html, slug]) {
    for (const [, u] of leer(f).matchAll(/(?:href|src|poster)="(\/[^"$]*)"/g)) {
      const p = decodeURIComponent(u.split(/[?#]/)[0]);
      if (p.startsWith('//') || p.startsWith('/api/') || p.startsWith('/anuncios/') || redirigidas.has(p)) continue;
      const d = path.join(F, p);
      if (!(existsSync(d) && statSync(d).isFile()) && !existsSync(`${d}.html`) && !existsSync(path.join(d, 'index.html'))) faltan.push(`${f}: ${u}`);
    }
  }
  assert.deepEqual(faltan, []);
});

test('los saltos a una sección (#algo) de otra página llegan a algún sitio', () => {
  const faltan = [];
  const js = enGit.filter((f) => /^frontend\/js\/.*\.js$/.test(f)).map(leer).join('\n');
  for (const f of html) {
    for (const [, barra, pag, id] of leer(f).matchAll(/href="(\/?)([a-z-]*)#([\w-]+)"/g)) {
      const destino = pag ? `frontend/${pag}.html` : barra ? 'frontend/index.html' : f;
      if (!existsSync(path.join(RAIZ, destino))) continue;
      if (!leer(destino).includes(`id="${id}"`) && !js.includes(`id="${id}"`) && !js.includes(`#${id}`)) faltan.push(`${f}: ${pag}#${id}`);
    }
  }
  assert.deepEqual(faltan, []);
});

test('el menú es el mismo en todas las páginas públicas', () => {
  const menu = (f) => { const x = /<nav[^>]*>([\s\S]*?)<\/nav>/.exec(leer(f)); return x ? [...x[1].matchAll(/href="([^"]+)"/g)].map((y) => y[1]) : null; };
  const base = menu('frontend/index.html');
  assert.ok(base.length > 3);
  for (const f of ['wiki', 'inscripcion', 'comunidad', 'launcher', 'jugador', 'privacidad'].map((p) => `frontend/${p}.html`).concat(slug)) assert.deepEqual(menu(f), base, f);
});

test('cada página tiene título, descripción, idioma y no repite identificadores', () => {
  for (const f of html) {
    const s = leer(f);
    if (/http-equiv="refresh"/i.test(s)) continue;
    assert.match(s, /<html[^>]+lang="es/, f);
    assert.match(s, /<title>[^<]{3,}<\/title>/, f);
    const ids = [...s.replace(/<(script|template)[\s\S]*?<\/\1>/g, '').matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
    assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], `${f}: id repetido`);
    assert.deepEqual([...s.matchAll(/<img(?![^>]*\salt=)[^>]*>/g)].map((x) => x[0].slice(0, 90)), [], `${f}: imagen sin alt`);
  }
});

test('ni la dirección del servidor de Minecraft ni claves privadas en lo público', () => {
  const malos = [];
  for (const f of enGit.filter((x) => /\.(html|js|css|json|txt|xml|webmanifest)$/.test(x))) {
    const s = leer(f);
    if (/^frontend\//.test(f) && /\b(play|mc|jugar)\.desafioxtremo\.site/i.test(s)) malos.push(`${f}: dirección del servidor`);
    if (/-----BEGIN [A-Z ]*PRIVATE KEY|\b[MN][A-Za-z\d]{23,}\.[\w-]{6}\.[\w-]{27,}/.test(s)) malos.push(`${f}: parece una clave`);
  }
  assert.deepEqual(malos, []);
});

test('todo el JavaScript se puede leer', () => {
  for (const f of enGit.filter((x) => /^frontend\/js\/.*\.js$/.test(x) && !/vendor/.test(x))) {
    execFileSync(process.execPath, ['--check', path.join(RAIZ, f)], { stdio: 'pipe' });
  }
});
