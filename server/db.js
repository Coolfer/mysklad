const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

/**
 * Инициализирует SQLite базу данных и гарантирует наличие директории uploads.
 * @param {string} dataDir
 */
function initDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const dbPath = path.join(dataDir, 'mysklad.db');
  const db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS storages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'rack',
      rows INTEGER NOT NULL DEFAULT 4,
      cols INTEGER NOT NULL DEFAULT 1,
      grid_rows TEXT NOT NULL DEFAULT '[]',
      cell_naming TEXT NOT NULL DEFAULT 'grid',
      cells_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      storage_id INTEGER REFERENCES storages(id) ON DELETE SET NULL,
      cell_label TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'шт',
      tags TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      photo_path TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_items_location ON items(location);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
    CREATE INDEX IF NOT EXISTS idx_items_updated ON items(updated_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );
  `);

  // Безопасная миграция для существующих БД v3.0
  const cols = db.prepare('PRAGMA table_info(items)').all().map((c) => c.name);
  if (!cols.includes('storage_id')) {
    db.exec('ALTER TABLE items ADD COLUMN storage_id INTEGER REFERENCES storages(id) ON DELETE SET NULL');
  }
  if (!cols.includes('cell_label')) {
    db.exec("ALTER TABLE items ADD COLUMN cell_label TEXT NOT NULL DEFAULT ''");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_items_storage ON items(storage_id, cell_label)');

  const stCols = db.prepare('PRAGMA table_info(storages)').all().map((c) => c.name);
  if (!stCols.includes('grid_rows')) {
    db.exec("ALTER TABLE storages ADD COLUMN grid_rows TEXT NOT NULL DEFAULT '[]'");
  }
  if (!stCols.includes('cell_naming')) {
    db.exec("ALTER TABLE storages ADD COLUMN cell_naming TEXT NOT NULL DEFAULT 'grid'");
  }

  return { db, uploadsDir };
}

module.exports = { initDb };
