CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('player', 'organizer'))
) STRICT;
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX session_expiry ON sessions(expires_at);
CREATE TABLE tournaments (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, difficulty TEXT NOT NULL CHECK(difficulty IN ('easy','normal','hard')),
  mode TEXT NOT NULL CHECK(mode IN ('full','fog')), formats TEXT NOT NULL,
  max_draws INTEGER NOT NULL CHECK(max_draws BETWEEN 1 AND 12), created_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('open','running','complete'))
) STRICT;
CREATE TABLE registrations (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id), user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
  seed INTEGER CHECK(seed BETWEEN 1 AND 50), PRIMARY KEY(tournament_id, user_id)
) STRICT;
CREATE UNIQUE INDEX approved_seed ON registrations(tournament_id, seed) WHERE status='approved' AND seed IS NOT NULL;
CREATE TABLE matches (
  id TEXT PRIMARY KEY, tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  stage TEXT NOT NULL CHECK(stage IN ('qualifier','round32','round16','quarter','semi','final','bronze')),
  round INTEGER NOT NULL CHECK(round >= 0), number INTEGER NOT NULL CHECK(number >= 0),
  best_of INTEGER NOT NULL CHECK(best_of IN (1,3,5)),
  blue_id TEXT, orange_id TEXT, winner_id TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending','ready','active','complete','bye','review')),
  blue_wins INTEGER NOT NULL DEFAULT 0, orange_wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0,
  scheduled_at INTEGER, next_game_at INTEGER,
  UNIQUE(tournament_id, round, number),
  CHECK(blue_id IS NULL OR orange_id IS NULL OR blue_id <> orange_id),
  CHECK(winner_id IS NULL OR winner_id IS blue_id OR winner_id IS orange_id),
  FOREIGN KEY(tournament_id,blue_id) REFERENCES registrations(tournament_id,user_id),
  FOREIGN KEY(tournament_id,orange_id) REFERENCES registrations(tournament_id,user_id),
  FOREIGN KEY(tournament_id,winner_id) REFERENCES registrations(tournament_id,user_id)
) STRICT;
CREATE INDEX matches_schedule ON matches(tournament_id, scheduled_at) WHERE scheduled_at IS NOT NULL;
CREATE TABLE game_rounds (
  match_id TEXT NOT NULL REFERENCES matches(id), number INTEGER NOT NULL CHECK(number >= 1),
  winner TEXT CHECK(winner IN ('blue','orange')), reason TEXT NOT NULL, finished_at INTEGER NOT NULL,
  PRIMARY KEY(match_id, number)
) STRICT;
