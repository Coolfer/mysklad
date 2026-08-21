'use strict';
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'mysklad.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Встроенный lower() в SQLite умеет только латиницу: «Резистор» после него
// остаётся «Резистор», и сравнение без учёта регистра для русских названий
// молча ломается — появляются дубли. Отдаём приведение регистра в JS.
// Функция детерминированная, поэтому по ней можно строить индекс.
db.function('lower_u', { deterministic: true, varargs: false }, (value) =>
  value == null ? null : String(value).toLowerCase()
);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- ─── Места хранения: одно дерево для комнат, стеллажей, органайзеров,
--     ячеек, коробок и пакетов ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS locations (
  id          INTEGER PRIMARY KEY,
  parent_id   INTEGER REFERENCES locations(id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL DEFAULT 'box',   -- zone|rack|shelf|organizer|cell|box|bag|other
  name        TEXT    NOT NULL DEFAULT '',
  segment     TEXT    NOT NULL DEFAULT '',      -- сегмент кода на своём уровне
  code        TEXT    NOT NULL DEFAULT '',      -- полный код: A-1-C3
  path        TEXT    NOT NULL DEFAULT '/',     -- '/1/7/22/' — id предков для поддерева
  depth       INTEGER NOT NULL DEFAULT 0,
  row_index   INTEGER,                          -- для ячеек органайзера
  col_index   INTEGER,
  grid_rows   TEXT,                             -- JSON [4,4,4,4,4,2,2] для органайзера
  cell_naming TEXT    NOT NULL DEFAULT 'grid',  -- grid (A1,B2) | seq (1..N)
  color       TEXT,
  notes       TEXT    NOT NULL DEFAULT '',
  photo       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
-- Пустой код — это заготовка, которую тут же пересчитает recomputeSubtree,
-- поэтому уникальность требуем только от заполненных кодов.
CREATE UNIQUE INDEX IF NOT EXISTS idx_loc_code   ON locations(code) WHERE code <> '';
CREATE INDEX IF NOT EXISTS        idx_loc_parent ON locations(parent_id);
CREATE INDEX IF NOT EXISTS        idx_loc_path   ON locations(path);

-- ─── Категории деталей с настраиваемыми полями ──────────────────────────────
CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL DEFAULT '',
  color      TEXT NOT NULL DEFAULT '#f97316',
  sku_prefix TEXT NOT NULL DEFAULT '',
  fields     TEXT NOT NULL DEFAULT '[]',        -- JSON [{key,label,type,options,unit}]
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Номенклатура (что именно храним) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS items (
  id          INTEGER PRIMARY KEY,
  sku         TEXT UNIQUE,
  name        TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  attrs       TEXT NOT NULL DEFAULT '{}',       -- JSON значения полей категории
  tags        TEXT NOT NULL DEFAULT '',
  unit        TEXT NOT NULL DEFAULT 'шт',
  min_qty     REAL NOT NULL DEFAULT 0,
  price       REAL,
  link        TEXT,                             -- даташит / ссылка на магазин
  photo       TEXT,
  archived    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_cat  ON items(category_id);
CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
-- поиск позиции по названию без учёта регистра (в том числе кириллицы)
CREATE INDEX IF NOT EXISTS idx_items_name_lc ON items(lower_u(name));

-- ─── Остатки: одна деталь может лежать в нескольких местах ──────────────────
CREATE TABLE IF NOT EXISTS stock (
  id          INTEGER PRIMARY KEY,
  item_id     INTEGER NOT NULL REFERENCES items(id)     ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  qty         REAL    NOT NULL DEFAULT 0,
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(item_id, location_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_loc  ON stock(location_id);
CREATE INDEX IF NOT EXISTS idx_stock_item ON stock(item_id);

-- ─── История движений — журнал, который отвечает на «куда делось» ───────────
CREATE TABLE IF NOT EXISTS movements (
  id               INTEGER PRIMARY KEY,
  item_id          INTEGER REFERENCES items(id) ON DELETE CASCADE,
  from_location_id INTEGER,
  to_location_id   INTEGER,
  from_code        TEXT NOT NULL DEFAULT '',
  to_code          TEXT NOT NULL DEFAULT '',
  qty              REAL NOT NULL DEFAULT 0,
  kind             TEXT NOT NULL,               -- in|out|move|adjust|count|create
  note             TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_item ON movements(item_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_mov_date ON movements(id DESC);

-- ─── Полнотекстовый поиск ───────────────────────────────────────────────────
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
  name, sku, tags, attrs, description,
  content='items', content_rowid='id',
  tokenize="unicode61 remove_diacritics 2"
);

CREATE TRIGGER IF NOT EXISTS items_fts_ai AFTER INSERT ON items BEGIN
  INSERT INTO items_fts(rowid, name, sku, tags, attrs, description)
  VALUES (new.id, new.name, COALESCE(new.sku,''), new.tags, new.attrs, new.description);
END;
CREATE TRIGGER IF NOT EXISTS items_fts_ad AFTER DELETE ON items BEGIN
  INSERT INTO items_fts(items_fts, rowid, name, sku, tags, attrs, description)
  VALUES ('delete', old.id, old.name, COALESCE(old.sku,''), old.tags, old.attrs, old.description);
END;
CREATE TRIGGER IF NOT EXISTS items_fts_au AFTER UPDATE ON items BEGIN
  INSERT INTO items_fts(items_fts, rowid, name, sku, tags, attrs, description)
  VALUES ('delete', old.id, old.name, COALESCE(old.sku,''), old.tags, old.attrs, old.description);
  INSERT INTO items_fts(rowid, name, sku, tags, attrs, description)
  VALUES (new.id, new.name, COALESCE(new.sku,''), new.tags, new.attrs, new.description);
END;
`;

db.exec(SCHEMA);

// Базы, созданные до частичного индекса, переводим на новую версию.
const codeIndex = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_loc_code'").get();
if (codeIndex && !/where/i.test(codeIndex.sql || '')) {
  db.exec("DROP INDEX idx_loc_code; CREATE UNIQUE INDEX idx_loc_code ON locations(code) WHERE code <> '';");
}

// ─── Значения по умолчанию ────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  schema_version: '1',
  label_width_mm: '50',
  label_height_mm: '20',
  theme: 'dark'
};
const setSetting = db.prepare(
  'INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'
);
const getSettingStmt = db.prepare('SELECT value FROM settings WHERE key = ?');
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  if (!getSettingStmt.get(k)) setSetting.run(k, v);
}

function getSetting(key, fallback = null) {
  const row = getSettingStmt.get(key);
  return row ? row.value : fallback;
}
function putSetting(key, value) {
  setSetting.run(key, String(value));
}
function allSettings() {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

module.exports = { db, DATA_DIR, DB_PATH, getSetting, putSetting, allSettings, now };
