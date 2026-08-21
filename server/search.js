'use strict';
const { db } = require('./db');

/**
 * Пользовательский запрос → выражение FTS5.
 * «рез 10к» → "рез"* AND "10к"*  — префиксный поиск по каждому слову.
 */
function ftsQuery(raw) {
  const tokens = String(raw || '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.replace(/["'^*(){}\[\]:]/g, '').trim())
    .filter(Boolean);
  if (!tokens.length) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

/** id позиций, найденных полнотекстовым поиском, в порядке релевантности. */
function ftsIds(raw, limit = 500) {
  const q = ftsQuery(raw);
  if (!q) return null;
  try {
    return db
      .prepare('SELECT rowid AS id FROM items_fts WHERE items_fts MATCH ? ORDER BY rank LIMIT ?')
      .all(q, limit)
      .map((r) => r.id);
  } catch {
    return null; // синтаксис не понравился FTS — вызывающий код откатится на LIKE
  }
}

/** Перестроить индекс (после массового импорта или ручной правки БД). */
function rebuildIndex() {
  db.exec("INSERT INTO items_fts(items_fts) VALUES('rebuild')");
}

module.exports = { ftsQuery, ftsIds, rebuildIndex };
