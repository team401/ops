-- Provenance for sessions approved through the central device-sign-in broker.
-- Required by @team401/auth-worker 0.3.0 and later.
ALTER TABLE team401_auth_sessions ADD COLUMN approved_by_member_id TEXT;
ALTER TABLE team401_auth_sessions ADD COLUMN approved_by_email TEXT;
