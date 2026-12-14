CREATE TABLE battle_catalog (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('field','scenario')),
 head INTEGER NOT NULL,
 published INTEGER,
 archived INTEGER NOT NULL DEFAULT 0,
 official INTEGER NOT NULL DEFAULT 0,
 updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX battle_catalog_owner ON battle_catalog(owner,kind,updated);
--> statement-breakpoint
CREATE INDEX battle_catalog_public ON battle_catalog(kind,published) WHERE published IS NOT NULL;
--> statement-breakpoint
CREATE TABLE battle_versions (
 item TEXT NOT NULL REFERENCES battle_catalog(id),
 version INTEGER NOT NULL,
 author TEXT NOT NULL REFERENCES users(id),
 title TEXT NOT NULL,
 payload TEXT NOT NULL,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(item,version)
);
