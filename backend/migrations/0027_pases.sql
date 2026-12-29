CREATE TABLE IF NOT EXISTS pases_compras (id TEXT PRIMARY KEY, pase TEXT NOT NULL, nombre TEXT NOT NULL, user_id TEXT, origen TEXT NOT NULL DEFAULT 'tebex', importe_centimos INTEGER, moneda TEXT, estado TEXT NOT NULL DEFAULT 'activa', edicion TEXT NOT NULL DEFAULT 'dx2', mostrar INTEGER NOT NULL DEFAULT 1, nota TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_pases_compras_nombre ON pases_compras (nombre COLLATE NOCASE, edicion, estado);
CREATE INDEX IF NOT EXISTS idx_pases_compras_user ON pases_compras (user_id);
CREATE TABLE IF NOT EXISTS tienda_ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
INSERT OR IGNORE INTO tienda_ajustes (clave, valor) VALUES ('abierta', '0');
