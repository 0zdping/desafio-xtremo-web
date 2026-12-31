// Recorre páginas en un Edge sin ventana y guarda capturas; apunta errores y cosas que se salen.
//   node pruebas/recorrer.mjs <carpeta> <ancho>x<alto> <base> </ruta#ancla> [</ruta> ...]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [dir, tam, base, ...rutas] = process.argv.slice(2);
const [w, h] = tam.split('x').map(Number); mkdirSync(dir, { recursive: true });
const puerto = 9400 + Math.floor(Math.random() * 500), espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const p = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'dxrec-'))}`, '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 40 && !t; i++) { await espera(250); t = await fetch(`http://127.0.0.1:${puerto}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let n = 0, ahora = ''; const esperan = new Map(), avisos = new Set();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { esperan.get(d.id)?.(d.result ?? {}); return esperan.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') avisos.add(`${ahora} [error] ${(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300)}`);
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') avisos.add(`${ahora} [log] ${d.params.entry.text} ${d.params.entry.url || ''}`.slice(0, 260));
};
const pide = (method, params = {}) => new Promise((ok) => { esperan.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (e) => (await pide('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
await pide('Runtime.enable'); await pide('Log.enable'); await pide('Page.enable');
await pide('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
let pagina = '';
for (const r of rutas) {
  ahora = r; const nueva = r.split('#')[0];
  if (nueva !== pagina) { await pide('Page.navigate', { url: base + r }); pagina = nueva; await espera(2600); } else { await js(`location.hash = ${JSON.stringify(r.slice(r.indexOf('#')))}`); await espera(1300); }
  const f = await pide('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  writeFileSync(path.join(dir, `${w}_${r.replace(/[^a-z0-9]+/gi, '-').replace(/^-/, '') || 'inicio'}.jpg`), Buffer.from(f.data, 'base64'));
  const x = await js(`(() => { const v = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height; });
    const corto = (e) => (e.id ? '#' + e.id : e.tagName + '.' + String(e.className.baseVal ?? e.className).split(' ')[0]) + ' «' + (e.textContent || '').trim().slice(0, 30) + '»';
    const raro = v.filter((e) => !e.children.length && /\\b(undefined|NaN|null|\\[object)/.test(e.textContent) && !/SCRIPT|STYLE/.test(e.tagName)).map(corto);
    const nombres = v.filter((e) => e.matches('button,a[href]') && !e.textContent.trim() && !e.getAttribute('aria-label') && !e.title && !e.querySelector('img[alt]:not([alt=""])')).map(corto);
    const campos = v.filter((e) => e.matches('input:not([type=hidden]),select,textarea') && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title).map(corto);
    return JSON.stringify({ seSale: document.documentElement.scrollWidth - innerWidth || undefined, raro: raro.length ? raro.slice(0, 5) : undefined, sinNombre: nombres.length ? nombres.slice(0, 4) : undefined, campos: campos.length ? campos.slice(0, 5) : undefined }); })()`);
  if (x !== '{}') console.log(w, r, x);
}
console.log([...avisos].join('\n') || `${w}: sin errores`);
p.kill(); process.exit(0);
