#!/usr/bin/env node
'use strict';
/**
 * Перенос данных из первой версии MySklad (data.json) в новую базу.
 *   node scripts/import-legacy.js [путь/к/data.json]
 * Скрипт идемпотентен по названиям: повторный запуск не плодит категории,
 * но заново создаёт органайзеры, поэтому запускать его стоит один раз.
 */
const fs = require('fs');
const path = require('path');
const { db, now } = require('../server/db');
const { buildCells } = require('../server/routes/locations');
const { recomputeSubtree, suggestSegment } = require('../server/codes');
const { applyStock, logMovement, nextSku } = require('../server/routes/items');

const src = process.argv[2] || path.join(__dirname, '..', 'data.json');
if (!fs.existsSync(src)) {
  console.error('Не найден файл ' + src);
  process.exit(1);
}
const old = JSON.parse(fs.readFileSync(src, 'utf8'));
const ts = now();

const catMap = new Map(); // старый id → новый id
const cellMap = new Map(); // старый id ячейки → новый id места

const run = db.transaction(() => {
  // ─── Категории ─────────────────────────────────────────────────────────────
  for (const c of old.categories || []) {
    const found = db.prepare('SELECT id FROM categories WHERE lower_u(name) = ?').get(String(c.name || '').toLowerCase());
    if (found) {
      catMap.set(c.id, found.id);
      continue;
    }
    const prefix = String(c.name || 'X').replace(/[^A-Za-zА-Яа-я]/g, '').slice(0, 2).toUpperCase() || 'X';
    const info = db
      .prepare(`INSERT INTO categories (name, icon, color, sku_prefix, fields, sort_order, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(c.name, c.icon || '', c.color || '#f97316', prefix, JSON.stringify(c.fields || []), 0, ts);
    catMap.set(c.id, Number(info.lastInsertRowid));
  }

  // ─── Органайзеры и ячейки ──────────────────────────────────────────────────
  for (const m of old.modules || []) {
    const rows = Array.isArray(m.rows_config) && m.rows_config.length ? m.rows_config : [4, 4, 4, 4];
    const segment = suggestSegment(null, 'organizer');
    const info = db
      .prepare(`INSERT INTO locations (parent_id, kind, name, segment, code, path, depth, grid_rows, cell_naming, created_at, updated_at)
                VALUES (NULL, 'organizer', ?, ?, '', '/', 0, ?, 'grid', ?, ?)`)
      .run(String(m.name || 'Органайзер'), segment, JSON.stringify(rows), ts, ts);
    const locId = Number(info.lastInsertRowid);
    recomputeSubtree(locId);
    buildCells(locId, rows, 'grid');

    const created = db.prepare("SELECT id, row_index, col_index FROM locations WHERE parent_id = ? AND kind = 'cell'").all(locId);
    const byPos = new Map(created.map((c) => [`${c.row_index}:${c.col_index}`, c.id]));

    for (const cell of (old.cells || []).filter((c) => c.module_id === m.id)) {
      const newId = byPos.get(`${cell.row_index}:${cell.col_index}`);
      if (!newId) continue;
      cellMap.set(cell.id, newId);
      if (cell.label || cell.notes) {
        db.prepare('UPDATE locations SET name = ?, notes = ?, updated_at = ? WHERE id = ?')
          .run(String(cell.label || ''), String(cell.notes || ''), ts, newId);
      }
    }
  }

  // ─── Позиции и остатки ─────────────────────────────────────────────────────
  for (const it of old.items || []) {
    const fields = { ...(it.fields || {}) };
    const qty = Number(fields.qty || fields.quantity || 0) || 0;
    delete fields.qty;
    delete fields.quantity;

    const categoryId = catMap.get(it.category_id) || null;
    const info = db
      .prepare(`INSERT INTO items (sku, name, category_id, description, attrs, tags, unit, min_qty, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, '', 'шт', 0, ?, ?)`)
      .run(nextSku(categoryId), String(it.name || 'Без названия'), categoryId, String(it.notes || ''),
           JSON.stringify(fields), it.created_at || ts, it.updated_at || ts);
    const itemId = Number(info.lastInsertRowid);

    const locId = it.cell_id ? cellMap.get(it.cell_id) : null;
    if (locId && qty > 0) {
      applyStock(itemId, locId, { delta: qty });
      logMovement({ item_id: itemId, to_location_id: locId, qty, kind: 'in', note: 'Импорт из старой версии' });
    } else {
      logMovement({ item_id: itemId, qty: 0, kind: 'create', note: 'Импорт из старой версии' });
    }
  }
});

run();

console.log('Импорт завершён:');
console.log('  органайзеров: ' + (old.modules || []).length);
console.log('  категорий:    ' + catMap.size);
console.log('  позиций:      ' + (old.items || []).length);
