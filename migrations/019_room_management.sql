INSERT OR IGNORE INTO game_permissions(id) VALUES ('battle.rooms.manage');
--> statement-breakpoint
INSERT OR IGNORE INTO game_role_permissions(role_id,permission_id) VALUES ('SUPERADMIN','battle.rooms.manage');
