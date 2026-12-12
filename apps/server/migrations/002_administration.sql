ALTER TABLE tournaments ADD COLUMN operations TEXT NOT NULL DEFAULT '{}';
ALTER TABLE matches ADD COLUMN extra_draws INTEGER NOT NULL DEFAULT 0 CHECK(extra_draws >= 0);
ALTER TABLE matches ADD COLUMN decision TEXT CHECK(decision IN ('absence','technical','draw'));

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  request_id TEXT UNIQUE,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  match_id TEXT REFERENCES matches(id),
  actor_id TEXT REFERENCES users(id),
  time INTEGER NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL
) STRICT;
CREATE INDEX audit_tournament ON audit_log(tournament_id, id DESC);

CREATE TABLE replays (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id),
  round_number INTEGER NOT NULL CHECK(round_number >= 1),
  started_at INTEGER NOT NULL,
  duration INTEGER NOT NULL CHECK(duration >= 0),
  status TEXT NOT NULL CHECK(status IN ('finished','aborted','voided')),
  payload BLOB NOT NULL,
  trace BLOB NOT NULL
) STRICT;
CREATE INDEX replays_by_match ON replays(match_id, started_at DESC);
