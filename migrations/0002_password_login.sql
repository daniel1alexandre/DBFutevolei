-- Login com usuário e senha no próprio painel.
ALTER TABLE users RENAME COLUMN email TO username;
ALTER TABLE users ADD COLUMN password_salt TEXT;
ALTER TABLE users ADD COLUMN password_hash TEXT;

-- Guarda só o resumo (hash) do código da sessão; o código em si fica no cookie de quem entrou.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (username);
