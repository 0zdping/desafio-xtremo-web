-- 0025 · Seguridad 3.0 (2026-12-19)
-- Solo crea tablas nuevas: no toca ni borra nada de lo que ya existe.
-- Hay que aplicarla ANTES de publicar el código que la usa.

-- Sesiones de la web. Antes vivían en KV con el id en claro como clave (quien leyera KV podía
-- usarlas) y gastaban del límite de 1.000 escrituras diarias de KV. Ahora en D1, guardando solo
-- el sha256 del id. La cookie lleva el id; la base de datos, nunca.
CREATE TABLE IF NOT EXISTS sesiones (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usuario TEXT NOT NULL,                 -- JSON {id, username, avatar} del login
  csrf TEXT NOT NULL,                    -- token CSRF ligado a esta sesión
  creada INTEGER NOT NULL,               -- segundos unix
  ultima INTEGER NOT NULL,               -- última vez usada (se actualiza como mucho cada hora)
  caduca INTEGER NOT NULL,               -- caducidad absoluta, no se alarga
  mfa_hasta INTEGER,                     -- hasta cuándo vale la passkey confirmada en esta sesión
  mfa_ultima INTEGER,                    -- última confirmación con passkey (para acciones peligrosas)
  navegador TEXT,                        -- "Chrome en Windows", para la lista de sesiones
  pais TEXT                              -- país de Cloudflare al iniciar sesión (sin IP)
);
CREATE INDEX IF NOT EXISTS idx_sesiones_user ON sesiones(user_id);
CREATE INDEX IF NOT EXISTS idx_sesiones_caduca ON sesiones(caduca);

-- Passkeys (WebAuthn). Solo la clave pública: la privada no sale nunca del dispositivo.
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,                   -- credential id en base64url
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clave TEXT NOT NULL,                   -- JWK de la clave pública (JSON)
  alg INTEGER NOT NULL,                  -- -7 ES256, -8 EdDSA, -257 RS256
  contador INTEGER NOT NULL DEFAULT 0,
  nombre TEXT,                           -- "Windows Hello", lo pone el usuario
  transportes TEXT,
  creada INTEGER NOT NULL,
  ultima INTEGER
);
CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);

-- Retos de un solo uso para crear o usar una passkey (duran 5 minutos).
CREATE TABLE IF NOT EXISTS passkey_retos (
  reto TEXT PRIMARY KEY,
  sesion_hash TEXT NOT NULL,
  tipo TEXT NOT NULL,                    -- 'alta' o 'entrar'
  caduca INTEGER NOT NULL
);

-- Códigos de alta: un owner da uno a un miembro del staff para que registre su primera passkey.
-- Se guarda el sha256 del código; el código solo se ve una vez, al crearlo.
CREATE TABLE IF NOT EXISTS passkey_altas (
  codigo_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creado_por TEXT NOT NULL,
  caduca INTEGER NOT NULL
);
