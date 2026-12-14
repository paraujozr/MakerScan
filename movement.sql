CREATE TABLE IF NOT EXISTS movement (
  event INTEGER PRIMARY KEY REFERENCES history(id),
  quantity INTEGER NOT NULL,
  asset TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT
);
