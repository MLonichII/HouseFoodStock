-- HouseFoodStock database (Cloudflare D1: housefoodstock-db)

-- What's in the house right now
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'Pantry',   -- Fridge, Freezer, Pantry
  qty INTEGER NOT NULL DEFAULT 1,
  expires TEXT,                               -- YYYY-MM-DD, optional
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Shared shopping list
CREATE TABLE IF NOT EXISTS shopping (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  note TEXT,
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Who bought what, and what it cost
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  buyer TEXT NOT NULL,
  bought_on TEXT NOT NULL DEFAULT (date('now'))
);
