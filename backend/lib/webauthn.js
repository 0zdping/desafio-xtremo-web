// WebAuthn (passkeys) en el servidor, sin dependencias: Pages Functions no tiene npm ni bundler.
// Solo lo necesario para registrar y comprobar passkeys de forma estricta:
//  - CBOR mínimo para leer attestationObject y la clave COSE.
//  - Comprueba tipo, reto de un solo uso, origen exacto, hash del rpId, presencia (UP) y
//    verificación del usuario (UV: huella, PIN o Windows Hello). Sin UV no vale.
//  - Firmas ES256 (P-256), EdDSA (Ed25519) y RS256 con WebCrypto.
//  - Contador de firmas: si baja o se repite (y no es 0), la passkey puede estar clonada: se rechaza.
// No se pide atestación (attestation: 'none'): no hace falta saber la marca del dispositivo.

const dec = new TextDecoder();
const enc = new TextEncoder();

export function b64urlDecode(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('base64url no válido');
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export function b64urlEncode(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/* ---------- CBOR (RFC 8949), solo lo que usan WebAuthn y COSE ---------- */
function cborDecode(bytes) {
  let p = 0;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function largo(info) {
    if (info < 24) return info;
    if (info === 24) { const v = dv.getUint8(p); p += 1; return v; }
    if (info === 25) { const v = dv.getUint16(p); p += 2; return v; }
    if (info === 26) { const v = dv.getUint32(p); p += 4; return v; }
    if (info === 27) { const hi = dv.getUint32(p), lo = dv.getUint32(p + 4); p += 8; if (hi > 0x1fffff) throw new Error('CBOR: entero enorme'); return hi * 2 ** 32 + lo; }
    throw new Error('CBOR: longitud indefinida no admitida');
  }
  function item(prof) {
    if (prof > 16) throw new Error('CBOR: demasiado anidado');
    if (p >= bytes.length) throw new Error('CBOR: corto');
    const ini = dv.getUint8(p++);
    const tipo = ini >> 5, info = ini & 31;
    switch (tipo) {
      case 0: return largo(info);
      case 1: return -1 - largo(info);
      case 2: { const n = largo(info); if (p + n > bytes.length) throw new Error('CBOR: corto'); const v = bytes.slice(p, p + n); p += n; return v; }
      case 3: { const n = largo(info); if (p + n > bytes.length) throw new Error('CBOR: corto'); const v = dec.decode(bytes.subarray(p, p + n)); p += n; return v; }
      case 4: { const n = largo(info); if (n > 64) throw new Error('CBOR: lista enorme'); const a = []; for (let i = 0; i < n; i++) a.push(item(prof + 1)); return a; }
      case 5: { const n = largo(info); if (n > 64) throw new Error('CBOR: mapa enorme'); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(prof + 1); m.set(k, item(prof + 1)); } return m; }
      case 7: if (info === 20) return false; if (info === 21) return true; if (info === 22) return null; throw new Error('CBOR: simple no admitido');
      default: throw new Error('CBOR: tipo no admitido');
    }
  }
  const v = item(0);
  return { valor: v, fin: p };
}

/* ---------- authenticatorData ---------- */
function leerAuthData(ad) {
  if (ad.length < 37) throw new Error('authData corto');
  const flags = ad[32];
  const contador = new DataView(ad.buffer, ad.byteOffset + 33, 4).getUint32(0);
  const r = { rpIdHash: ad.slice(0, 32), up: !!(flags & 0x01), uv: !!(flags & 0x04), at: !!(flags & 0x40), contador };
  if (r.at) {
    if (ad.length < 55) throw new Error('authData sin credencial');
    const n = (ad[53] << 8) | ad[54];
    if (n > 1023 || ad.length < 55 + n) throw new Error('credencial no válida');
    r.credId = ad.slice(55, 55 + n);
    const { valor } = cborDecode(ad.subarray(55 + n));
    r.cose = valor;
  }
  return r;
}

/** Clave COSE -> { jwk, alg } que WebCrypto entiende. */
function coseAJwk(cose) {
  if (!(cose instanceof Map)) throw new Error('clave no válida');
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) {
    return { alg, jwk: { kty: 'EC', crv: 'P-256', x: b64urlEncode(cose.get(-2)), y: b64urlEncode(cose.get(-3)), ext: true } };
  }
  if (kty === 1 && alg === -8 && cose.get(-1) === 6) {
    return { alg, jwk: { kty: 'OKP', crv: 'Ed25519', x: b64urlEncode(cose.get(-2)), ext: true } };
  }
  if (kty === 3 && alg === -257) {
    return { alg, jwk: { kty: 'RSA', n: b64urlEncode(cose.get(-1)), e: b64urlEncode(cose.get(-2)), alg: 'RS256', ext: true } };
  }
  throw new Error('Tipo de passkey no admitido');
}

function importar(jwk, alg) {
  if (alg === -7) return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (alg === -8) return crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['verify']);
  if (alg === -257) return crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  throw new Error('alg no admitido');
}

/** Firma ECDSA en DER (lo que da WebAuthn) -> r||s de 64 bytes (lo que pide WebCrypto). */
function derARaw(der) {
  if (der[0] !== 0x30) throw new Error('firma no válida');
  let p = 2;
  if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const parte = () => {
    if (der[p] !== 0x02) throw new Error('firma no válida');
    const n = der[p + 1];
    let v = der.slice(p + 2, p + 2 + n);
    p += 2 + n;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error('firma no válida');
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = parte(), s = parte();
  const raw = new Uint8Array(64);
  raw.set(r); raw.set(s, 32);
  return raw;
}

function comprobarClientData(clientDataBytes, tipo, retoEsperado, origen) {
  let cd;
  try { cd = JSON.parse(dec.decode(clientDataBytes)); } catch { throw new Error('clientData no válido'); }
  if (cd.type !== tipo) throw new Error('Tipo de operación incorrecto');
  if (typeof cd.challenge !== 'string' || cd.challenge !== retoEsperado) throw new Error('El reto no coincide');
  if (cd.origin !== origen) throw new Error('Origen no permitido');
  if (cd.crossOrigin === true) throw new Error('No se admite desde otro sitio');
  return cd;
}

/** Registro: devuelve { id, jwk, alg, contador } listo para guardar. */
export async function verificarAlta({ respuesta, reto, origen, rpId }) {
  const r = respuesta && respuesta.response;
  if (!r || typeof r.clientDataJSON !== 'string' || typeof r.attestationObject !== 'string') throw new Error('Respuesta incompleta');
  comprobarClientData(b64urlDecode(r.clientDataJSON), 'webauthn.create', reto, origen);
  const { valor: att } = cborDecode(b64urlDecode(r.attestationObject));
  if (!(att instanceof Map) || !(att.get('authData') instanceof Uint8Array)) throw new Error('Atestación no válida');
  const ad = leerAuthData(att.get('authData'));
  if (!iguales(ad.rpIdHash, await sha256(enc.encode(rpId)))) throw new Error('Dominio de la passkey incorrecto');
  if (!ad.up || !ad.uv) throw new Error('La passkey tiene que pedir tu huella, PIN o Windows Hello');
  if (!ad.at || !ad.credId) throw new Error('Falta la credencial');
  const id = b64urlEncode(ad.credId);
  if (typeof respuesta.id === 'string' && respuesta.id !== id) throw new Error('Id de credencial incoherente');
  const { jwk, alg } = coseAJwk(ad.cose);
  await importar(jwk, alg); // que se pueda usar de verdad
  const transportes = Array.isArray(r.transports) ? r.transports.filter((t) => typeof t === 'string').slice(0, 6) : [];
  return { id, jwk, alg, contador: ad.contador, transportes };
}

/** Inicio con passkey: comprueba la firma con la clave guardada. Devuelve el contador nuevo. */
export async function verificarEntrada({ respuesta, reto, origen, rpId, clave }) {
  const r = respuesta && respuesta.response;
  if (!r || typeof r.clientDataJSON !== 'string' || typeof r.authenticatorData !== 'string' || typeof r.signature !== 'string') throw new Error('Respuesta incompleta');
  const cdBytes = b64urlDecode(r.clientDataJSON);
  comprobarClientData(cdBytes, 'webauthn.get', reto, origen);
  const adBytes = b64urlDecode(r.authenticatorData);
  const ad = leerAuthData(adBytes);
  if (!iguales(ad.rpIdHash, await sha256(enc.encode(rpId)))) throw new Error('Dominio de la passkey incorrecto');
  if (!ad.up || !ad.uv) throw new Error('La passkey tiene que pedir tu huella, PIN o Windows Hello');
  const firmado = new Uint8Array(adBytes.length + 32);
  firmado.set(adBytes);
  firmado.set(await sha256(cdBytes), adBytes.length);
  let firma = b64urlDecode(r.signature);
  const k = await importar(JSON.parse(clave.clave), clave.alg);
  let ok;
  if (clave.alg === -7) ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derARaw(firma), firmado);
  else if (clave.alg === -8) ok = await crypto.subtle.verify({ name: 'Ed25519' }, k, firma, firmado);
  else ok = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, k, firma, firmado);
  if (!ok) throw new Error('Firma no válida');
  const previo = Number(clave.contador) || 0;
  if ((ad.contador !== 0 || previo !== 0) && ad.contador <= previo) throw new Error('Esta passkey parece clonada. Avisa a un owner.');
  return { contador: ad.contador };
}

// Exportado solo para las pruebas.
export const _interno = { cborDecode, leerAuthData, coseAJwk, derARaw };
