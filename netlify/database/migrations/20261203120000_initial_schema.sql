-- DM Engine — Esquema inicial para Netlify Database (PostgreSQL)
-- Migrado desde entidades JPA: users, characters, campaigns, sessions

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ROLE_USER',
  subscription_tier TEXT NOT NULL DEFAULT 'AVENTURERO'
    CHECK (subscription_tier IN ('AVENTURERO', 'DUNGEON_MASTER', 'LEYENDA')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE characters (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,
  race TEXT,
  gender TEXT,
  char_class TEXT,
  background TEXT,
  alignment TEXT,
  status TEXT,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  max_hp INTEGER,
  current_hp INTEGER,
  hp INTEGER,
  is_dead BOOLEAN NOT NULL DEFAULT FALSE,
  str INTEGER,
  dex INTEGER,
  con INTEGER,
  intel INTEGER,
  wis INTEGER,
  cha INTEGER,
  description TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE campaigns (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  system TEXT,
  setting TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED')),
  current_arc TEXT,
  arc_progress INTEGER NOT NULL DEFAULT 0
    CHECK (arc_progress >= 0 AND arc_progress <= 100),
  player_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_played_at TIMESTAMPTZ,
  dm_notes TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE sessions (
  id SERIAL PRIMARY KEY,
  session_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'COMPLETED'
    CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  duration_minutes INTEGER,
  combat_count INTEGER NOT NULL DEFAULT 0,
  enemies_defeated INTEGER NOT NULL DEFAULT 0,
  npc_count INTEGER NOT NULL DEFAULT 0,
  tags TEXT,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE
);

CREATE INDEX idx_characters_user_id ON characters(user_id);
CREATE INDEX idx_characters_user_dead ON characters(user_id, is_dead);
CREATE INDEX idx_campaigns_owner_id ON campaigns(owner_id);
CREATE INDEX idx_sessions_campaign_id ON sessions(campaign_id);
