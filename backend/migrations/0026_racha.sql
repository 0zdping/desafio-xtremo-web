-- 0026 · Racha diaria (Web 3.0, decisión de zdping 2026-12-19)
-- Solo crea una tabla nueva. Una fila por persona: reclamar el día es una sola escritura.
CREATE TABLE IF NOT EXISTS racha (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  actual INTEGER NOT NULL DEFAULT 0,        -- días seguidos ahora mismo
  mejor INTEGER NOT NULL DEFAULT 0,         -- la mejor racha que ha tenido
  ultimo_dia TEXT,                          -- último día reclamado (YYYY-MM-DD, hora de Madrid)
  perdon_semana TEXT,                       -- semana (YYYY-Www) en la que gastó su perdón
  ganadas INTEGER NOT NULL DEFAULT 0,       -- papeletas ganadas con la racha (máx. 5, no se pierden)
  total_dias INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
