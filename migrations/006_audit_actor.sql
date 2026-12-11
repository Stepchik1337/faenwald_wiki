CREATE INDEX IF NOT EXISTS game_audit_by_actor
ON game_audit(actor_id, created_at DESC, id);
