-- Usuários do painel. O login é feito pelo Cloudflare Access; aqui fica só o que cada e-mail pode fazer.
CREATE TABLE users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'OPERATOR', 'VIEWER')),
  permissions TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE tournaments (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  published INTEGER NOT NULL DEFAULT 0,
  registration_open INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- id = 'info' | 'finance' | 'schedule' (separados porque têm permissões diferentes)
CREATE TABLE tournament_parts (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  PRIMARY KEY (tournament_id, id)
);

CREATE TABLE categories (
  seq INTEGER PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  UNIQUE (tournament_id, id)
);

CREATE TABLE teams (
  seq INTEGER PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  category_id TEXT GENERATED ALWAYS AS (json_extract(data, '$.categoryId')) VIRTUAL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  UNIQUE (tournament_id, id)
);
CREATE INDEX teams_by_category ON teams (tournament_id, category_id);

-- id = id da categoria
CREATE TABLE brackets (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  PRIMARY KEY (tournament_id, id)
);

-- Sempre vazia. Inserir NULL aqui falha e desfaz o lote inteiro quando outra pessoa já mudou o registro.
CREATE TABLE version_guard (ok INTEGER NOT NULL);
