CREATE TABLE trapdoor_rooms (
  code TEXT PRIMARY KEY NOT NULL,
  host_hash TEXT NOT NULL,
  guest_hash TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('human','watch')),
  white_engine TEXT,
  black_engine TEXT,
  white_engine_commit TEXT,
  black_engine_commit TEXT,
  hints_host INTEGER NOT NULL DEFAULT 0 CHECK (hints_host IN (0,1)),
  hints_guest INTEGER NOT NULL DEFAULT 0 CHECK (hints_guest IN (0,1)),
  fen TEXT NOT NULL,
  position_counts TEXT NOT NULL,
  move_log TEXT NOT NULL DEFAULT '[]',
  outcome TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX trapdoor_rooms_expiry ON trapdoor_rooms(expires_at);

