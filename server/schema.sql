-- giftScale schema. Raw responses are the single source of truth;
-- every analytical result is recalculated from them.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipient_profiles (
  id                INTEGER PRIMARY KEY,
  owner_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  access_token_hash TEXT NOT NULL UNIQUE,
  consent_at        TEXT,
  budget_min        INTEGER,
  budget_max        INTEGER,
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id     INTEGER PRIMARY KEY,
  slug   TEXT NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  icon   TEXT NOT NULL DEFAULT '🎁',
  sort   INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS subcategories (
  id          INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  slug        TEXT NOT NULL,
  name        TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1,
  UNIQUE (category_id, slug)
);

CREATE TABLE IF NOT EXISTS tags (
  id        INTEGER PRIMARY KEY,
  slug      TEXT NOT NULL UNIQUE,
  name      TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK (dimension IN ('aesthetic','material','color','functional','emotional','lifestyle','interest')),
  hint      TEXT NOT NULL DEFAULT '',
  active    INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS occasions (
  id   INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS budgets (
  id    INTEGER PRIMARY KEY,
  slug  TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  min   INTEGER NOT NULL,
  max   INTEGER            -- NULL = open-ended
);

CREATE TABLE IF NOT EXISTS cards (
  id                  INTEGER PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  title               TEXT NOT NULL,
  description         TEXT NOT NULL,
  type                TEXT NOT NULL CHECK (type IN ('product','experience','concept')),
  category_id         INTEGER NOT NULL REFERENCES categories(id),
  subcategory_id      INTEGER REFERENCES subcategories(id),
  -- Cards that are the same kind of object with deliberately different attributes.
  family              TEXT,
  price_min           INTEGER NOT NULL,
  price_max           INTEGER NOT NULL,
  personalizable      INTEGER NOT NULL DEFAULT 0,
  practicality        INTEGER NOT NULL DEFAULT 3 CHECK (practicality BETWEEN 1 AND 5),
  gift_suitability    INTEGER NOT NULL DEFAULT 3 CHECK (gift_suitability BETWEEN 1 AND 5),
  material            TEXT,
  style               TEXT,
  color               TEXT,
  functionality       TEXT,
  cover_icon          TEXT NOT NULL DEFAULT '🎁',
  cover_from          TEXT NOT NULL DEFAULT '#f3e7e9',
  cover_to            TEXT NOT NULL DEFAULT '#e3eeff',
  image_url           TEXT,
  active              INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Extra analytical categories beyond the primary one.
CREATE TABLE IF NOT EXISTS card_categories (
  card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, category_id)
);

CREATE TABLE IF NOT EXISTS card_tags (
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  source  TEXT NOT NULL DEFAULT 'explicit' CHECK (source IN ('explicit','inferred')),
  PRIMARY KEY (card_id, tag_id)
);

-- 0..1 suitability of a card for an occasion (absent = not suitable).
CREATE TABLE IF NOT EXISTS card_occasions (
  card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  occasion_id INTEGER NOT NULL REFERENCES occasions(id) ON DELETE CASCADE,
  suitability REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (card_id, occasion_id)
);

CREATE TABLE IF NOT EXISTS response_reasons (
  code     TEXT PRIMARY KEY,
  polarity TEXT NOT NULL CHECK (polarity IN ('negative','positive')),
  label    TEXT NOT NULL,
  sort     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS discovery_sessions (
  id             INTEGER PRIMARY KEY,
  recipient_id   INTEGER NOT NULL REFERENCES recipient_profiles(id) ON DELETE CASCADE,
  started_at     TEXT NOT NULL DEFAULT (datetime('now')),
  last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at       TEXT
);

-- One current response per (recipient, card): changing an answer updates it,
-- so analytics never see duplicate observations. Full history is in response_events.
CREATE TABLE IF NOT EXISTS responses (
  id                INTEGER PRIMARY KEY,
  recipient_id      INTEGER NOT NULL REFERENCES recipient_profiles(id) ON DELETE CASCADE,
  card_id           INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  session_id        INTEGER NOT NULL REFERENCES discovery_sessions(id) ON DELETE CASCADE,
  reaction          TEXT NOT NULL CHECK (reaction IN ('dislike','neutral','like','love')),
  score             INTEGER NOT NULL,
  reason_code       TEXT REFERENCES response_reasons(code),
  reason_text       TEXT,
  changed           INTEGER NOT NULL DEFAULT 0,
  previous_reaction TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (recipient_id, card_id)
);

CREATE TABLE IF NOT EXISTS response_events (
  id           INTEGER PRIMARY KEY,
  recipient_id INTEGER NOT NULL,
  card_id      INTEGER NOT NULL,
  session_id   INTEGER NOT NULL,
  action       TEXT NOT NULL CHECK (action IN ('answer','change','reason','undo')),
  reaction     TEXT,
  prev_reaction TEXT,
  prev_reason  TEXT,
  undone       INTEGER NOT NULL DEFAULT 0,
  reason_code  TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pairwise choices; stored apart from reactions and never overwrite them.
CREATE TABLE IF NOT EXISTS comparisons (
  id             INTEGER PRIMARY KEY,
  recipient_id   INTEGER NOT NULL REFERENCES recipient_profiles(id) ON DELETE CASCADE,
  session_id     INTEGER NOT NULL REFERENCES discovery_sessions(id) ON DELETE CASCADE,
  left_card_id   INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  right_card_id  INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  chosen_card_id INTEGER REFERENCES cards(id) ON DELETE CASCADE, -- NULL = "can't choose"
  dimension      TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Optional budget stage: interest per price band, independent of card reactions.
CREATE TABLE IF NOT EXISTS budget_answers (
  recipient_id INTEGER NOT NULL REFERENCES recipient_profiles(id) ON DELETE CASCADE,
  budget_id    INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  comfort      INTEGER NOT NULL CHECK (comfort BETWEEN -2 AND 2),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (recipient_id, budget_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_responses_recipient ON responses(recipient_id);
CREATE INDEX IF NOT EXISTS idx_events_recipient ON response_events(recipient_id);
CREATE INDEX IF NOT EXISTS idx_cmp_recipient ON comparisons(recipient_id);
CREATE INDEX IF NOT EXISTS idx_card_tags_tag ON card_tags(tag_id);
