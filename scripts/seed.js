#!/usr/bin/env node
'use strict';
/**
 * Демонстрационные данные — чтобы посмотреть, как всё работает.
 *   node scripts/seed.js
 * Создаёт зону, органайзер на 44 ящичка, стеллаж с ящиком и десяток позиций.
 */
const { db, now } = require('../server/db');
const { ensureDefaultCategories } = require('../server/defaults');
const { buildCells } = require('../server/routes/locations');
const { recomputeSubtree, suggestSegment } = require('../server/codes');
const { applyStock, logMovement, nextSku } = require('../server/routes/items');

ensureDefaultCategories();
const ts = now();

function makeLocation({ parentId = null, kind, name, gridRows = null }) {
  const segment = suggestSegment(parentId, kind);
  const info = db
    .prepare(`INSERT INTO locations (parent_id, kind, name, segment, code, path, depth, grid_rows, cell_naming, created_at, updated_at)
              VALUES (?, ?, ?, ?, '', '/', 0, ?, 'grid', ?, ?)`)
    .run(parentId, kind, name, segment, gridRows ? JSON.stringify(gridRows) : null, ts, ts);
  const id = Number(info.lastInsertRowid);
  recomputeSubtree(id);
  if (gridRows) buildCells(id, gridRows, 'grid');
  return db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
}

function makeItem({ name, categoryName, attrs = {}, qty, locationId, minQty = 0 }) {
  const cat = db.prepare('SELECT id FROM categories WHERE name = ?').get(categoryName);
  const categoryId = cat ? cat.id : null;
  const info = db
    .prepare(`INSERT INTO items (sku, name, category_id, attrs, unit, min_qty, created_at, updated_at)
              VALUES (?, ?, ?, ?, 'шт', ?, ?, ?)`)
    .run(nextSku(categoryId), name, categoryId, JSON.stringify(attrs), minQty, ts, ts);
  const id = Number(info.lastInsertRowid);
  if (locationId && qty) {
    applyStock(id, locationId, { delta: qty });
    logMovement({ item_id: id, to_location_id: locationId, qty, kind: 'in', note: 'Демо-данные' });
  }
  return id;
}

const zone = makeLocation({ kind: 'zone', name: 'Мастерская' });
const organizer = makeLocation({ parentId: zone.id, kind: 'organizer', name: 'Электроника SMD', gridRows: [8, 8, 8, 8, 4, 4, 4] });
const rack = makeLocation({ parentId: zone.id, kind: 'rack', name: 'Стеллаж у окна' });
const shelf = makeLocation({ parentId: rack.id, kind: 'shelf', name: 'Вторая полка' });
const box = makeLocation({ parentId: shelf.id, kind: 'box', name: 'Крепёж М3' });

const cells = db.prepare("SELECT id, segment FROM locations WHERE parent_id = ? AND kind = 'cell' ORDER BY sort_order").all(organizer.id);
const cell = (seg) => (cells.find((c) => c.segment === seg) || cells[0]).id;

db.prepare('UPDATE locations SET name = ? WHERE id = ?').run('Резисторы 0805', cell('A1'));
db.prepare('UPDATE locations SET name = ? WHERE id = ?').run('Конденсаторы 0805', cell('A2'));
db.prepare('UPDATE locations SET name = ? WHERE id = ?').run('Светодиоды', cell('B1'));

makeItem({ name: 'Резистор 10к 0805 1%', categoryName: 'Резисторы', attrs: { value: '10к', package: '0805', tolerance: '1%' }, qty: 180, locationId: cell('A1'), minQty: 50 });
makeItem({ name: 'Резистор 1к 0805 1%', categoryName: 'Резисторы', attrs: { value: '1к', package: '0805', tolerance: '1%' }, qty: 40, locationId: cell('A1'), minQty: 50 });
makeItem({ name: 'Резистор 100 Ом 0805', categoryName: 'Резисторы', attrs: { value: '100', package: '0805' }, qty: 95, locationId: cell('A1') });
makeItem({ name: 'Конденсатор 100н 0805', categoryName: 'Конденсаторы', attrs: { value: '100н', type: 'керамика', package: '0805' }, qty: 210, locationId: cell('A2') });
makeItem({ name: 'Конденсатор 10мк 25В', categoryName: 'Конденсаторы', attrs: { value: '10мк', voltage: '25В', type: 'электролит' }, qty: 24, locationId: cell('A2') });
makeItem({ name: 'Светодиод 3мм красный', categoryName: 'Светодиоды и индикация', attrs: { color: 'красный', size: '3мм' }, qty: 60, locationId: cell('B1') });
makeItem({ name: 'ATmega328P-AU', categoryName: 'Микросхемы', attrs: { part: 'ATmega328P', package: 'TQFP-32' }, qty: 5, locationId: cell('C1'), minQty: 3 });
makeItem({ name: 'Транзистор IRLZ44N', categoryName: 'Диоды и транзисторы', attrs: { part: 'IRLZ44N', type: 'N-MOSFET', package: 'TO-220' }, qty: 12, locationId: cell('C2') });
makeItem({ name: 'Винт M3x10 DIN912', categoryName: 'Крепёж', attrs: { type: 'винт', thread: 'M3', length: '10 мм', head: 'цилиндр' }, qty: 200, locationId: box.id, minQty: 100 });
makeItem({ name: 'Гайка M3', categoryName: 'Крепёж', attrs: { type: 'гайка', thread: 'M3' }, qty: 150, locationId: box.id });
makeItem({ name: 'Термоусадка 3мм чёрная', categoryName: 'Расходники', attrs: { type: 'термоусадка', size: '3 мм' }, qty: 2, locationId: shelf.id, minQty: 1 });
makeItem({ name: 'PLA пруток 1.75 серый', categoryName: '3D-печать и материалы', attrs: { material: 'PLA', color: 'серый', size: '1.75 мм' }, qty: 1, locationId: shelf.id });

console.log('Демо-данные созданы:');
for (const l of [zone, organizer, rack, shelf, box]) console.log(`  ${l.code} — ${l.name}`);
console.log('  позиций: ' + db.prepare('SELECT COUNT(*) n FROM items').get().n);
