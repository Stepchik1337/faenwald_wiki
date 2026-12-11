INSERT INTO game_roles VALUES ('PLAYER','Игрок',10),('EDITOR','Редактор',20),('JUDGE','Судья',30),('ADMIN','Администратор',40),('SUPERADMIN','Ординарий',50);
--> statement-breakpoint
INSERT INTO game_permissions VALUES
 ('wiki.article.read.restricted'),('wiki.article.read.private'),('wiki.article.create'),('wiki.article.edit'),('wiki.article.publish'),('wiki.article.archive'),('wiki.article.delete'),('wiki.taxonomy.manage'),
 ('state.create'),('state.read.own'),('state.read.all'),('state.edit.own'),('state.edit.all'),('state.activate'),('state.archive'),('state.transfer'),('state.members.manage'),
 ('economy.read.own'),('economy.read.all'),('economy.edit.own'),('economy.edit.all'),
 ('users.manage'),('roles.assign'),('roles.manage'),('audit.read');
--> statement-breakpoint
INSERT INTO game_role_permissions VALUES
 ('PLAYER','state.create'),('PLAYER','state.read.own'),('PLAYER','state.edit.own'),('PLAYER','economy.read.own'),('PLAYER','economy.edit.own'),
 ('EDITOR','wiki.article.read.restricted'),('EDITOR','wiki.article.create'),('EDITOR','wiki.article.edit'),('EDITOR','wiki.article.publish'),('EDITOR','wiki.article.archive'),
 ('JUDGE','state.read.all'),('JUDGE','state.activate'),('JUDGE','economy.read.all'),
 ('ADMIN','state.read.all'),('ADMIN','state.edit.all'),('ADMIN','state.activate'),('ADMIN','state.archive'),('ADMIN','state.transfer'),('ADMIN','state.members.manage'),
 ('ADMIN','economy.read.all'),('ADMIN','economy.edit.all'),('ADMIN','users.manage'),('ADMIN','roles.assign'),('ADMIN','audit.read'),
 ('ADMIN','wiki.article.read.restricted'),('ADMIN','wiki.article.read.private'),('ADMIN','wiki.article.create'),('ADMIN','wiki.article.edit'),('ADMIN','wiki.article.publish'),('ADMIN','wiki.article.archive'),('ADMIN','wiki.article.delete'),('ADMIN','wiki.taxonomy.manage');
--> statement-breakpoint
INSERT INTO game_role_permissions SELECT 'SUPERADMIN', id FROM game_permissions;
