CREATE TABLE friendly_results (
  id INTEGER PRIMARY KEY,
  finished_at INTEGER NOT NULL,
  room_code TEXT NOT NULL,
  round_number INTEGER NOT NULL,
  difficulty TEXT NOT NULL CHECK(difficulty IN ('easy','normal','hard')),
  mode TEXT NOT NULL CHECK(mode IN ('full','fog')),
  blue_user TEXT REFERENCES users(id),
  orange_user TEXT REFERENCES users(id),
  blue_name TEXT NOT NULL,
  orange_name TEXT NOT NULL,
  winner TEXT CHECK(winner IN ('blue','orange')),
  reason TEXT NOT NULL
);
CREATE INDEX friendly_results_blue ON friendly_results(blue_user, finished_at);
CREATE INDEX friendly_results_orange ON friendly_results(orange_user, finished_at);
