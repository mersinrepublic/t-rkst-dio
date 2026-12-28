-- TÜRK STÜDİO PostgreSQL schema
-- Only OAuth tokens (encrypted) and project/audit metadata are stored.
-- Roblox passwords and .ROBLOSECURITY cookies are NEVER stored.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roblox_user_id TEXT UNIQUE NOT NULL,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  profile_url TEXT,
  api_key_enc TEXT, -- optional user-owned Roblox Open Cloud API key (BYOK), AES-256-GCM encrypted
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  id_token_enc TEXT,
  scopes TEXT[] NOT NULL DEFAULT '{}',
  access_expires_at TIMESTAMPTZ NOT NULL,
  refresh_expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '90 days'),
  granted_resource_infos JSONB NOT NULL DEFAULT '[]'::jsonb,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS oauth_sessions_user_idx ON oauth_sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS app_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  oauth_session_id UUID NOT NULL REFERENCES oauth_sessions(id) ON DELETE CASCADE,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_sessions_user_idx ON app_sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS universes (
  id BIGINT PRIMARY KEY, -- Roblox Universe ID
  owner_user_id TEXT,
  owner_group_id TEXT,
  display_name TEXT NOT NULL,
  description TEXT,
  visibility TEXT,
  root_place_id BIGINT,
  roblox_create_time TIMESTAMPTZ,
  roblox_update_time TIMESTAMPTZ,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS places (
  id BIGINT PRIMARY KEY, -- Roblox Place ID (also Asset ID)
  universe_id BIGINT NOT NULL REFERENCES universes(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  description TEXT,
  is_root BOOLEAN NOT NULL DEFAULT false,
  server_size INTEGER,
  current_version BIGINT,
  roblox_update_time TIMESTAMPTZ,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  universe_id BIGINT NOT NULL REFERENCES universes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, universe_id)
);

CREATE TABLE IF NOT EXISTS recent_projects (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  universe_id BIGINT NOT NULL REFERENCES universes(id) ON DELETE CASCADE,
  place_id BIGINT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, universe_id)
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  universe_id BIGINT NOT NULL REFERENCES universes(id) ON DELETE CASCADE,
  place_id BIGINT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  source_format TEXT NOT NULL CHECK (source_format IN ('rbxlx', 'rbxl', 'rbxmx', 'rbxm')),
  original_file_sha256 TEXT NOT NULL,
  original_file BYTEA NOT NULL, -- exact user-exported file from Roblox Studio
  document JSONB NOT NULL, -- editable PlaceDocument (binary files are decoded to XML)
  base_version BIGINT, -- Roblox version at import time
  current_revision INTEGER NOT NULL DEFAULT 1,
  dirty BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, place_id)
);
-- Upgrade existing installations created before .rbxm/.rbxmx support was added.
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_source_format_check;
ALTER TABLE projects ADD CONSTRAINT projects_source_format_check
  CHECK (source_format IN ('rbxlx', 'rbxl', 'rbxmx', 'rbxm'));

CREATE TABLE IF NOT EXISTS project_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  operation_type TEXT NOT NULL,
  operation_payload JSONB,
  document_diff JSONB,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, revision)
);

CREATE TABLE IF NOT EXISTS project_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  revision INTEGER NOT NULL,
  file_sha256 TEXT NOT NULL,
  content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS project_snapshots_project_idx ON project_snapshots(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS publish_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  place_id BIGINT NOT NULL,
  operation_id TEXT NOT NULL,
  published BOOLEAN NOT NULL,
  file_sha256 TEXT NOT NULL,
  revision_id BIGINT,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  success BOOLEAN NOT NULL DEFAULT true,
  details JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log(created_at DESC);
