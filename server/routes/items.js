'use strict';
const express = require('express');
const { db, now } = require('../db');
const { ftsIds } = require('../search');

const router = express.Router();

const ITEM_COLUMNS = `
  i.*,
  c.name  AS category_name,
  c.color AS category_color,
  c.icon  AS category_icon,
  (SELECT COALESCE(SUM(s.qty), 0) FROM stock s WHERE s.item_id = i.id) AS total_qty,
  (SELECT COUNT(*) FROM stock s WHERE s.item_id = i.id AND s.qty > 0)  AS place_count,
  (SELECT GROUP_CONCAT(l.code, ' · ') FROM stock s
     JOIN locations l ON l.id = s.location_id
    WHERE s.item_id = i.id AND s.qty > 0)                              AS location_codes
`;

function safeJson(s, fallback) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

function decorate(row) {
  if (!row) return row;
  return {
    ...row,
    attrs: safeJson(row.attrs, {}),
    tag_list: row.tags ? row.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    low: row.min_qty > 0 && row.total_qty < row.min_qty
  };
}

/** Подстроковый поиск — подстраховка, когда FTS ничего не нашёл. */
function likeIds(q, limit = 500) {
  const like = '%' + String(q).toLowerCase() + '%';
  return db
    .prepare(`
      SELECT id FROM items
       WHERE lower_u(name) LIKE ? OR lower_u(COALESCE(sku,'')) LIKE ? OR lower_u(tags) LIKE ?
          OR lower_u(attrs) LIKE ? OR lower_u(description) LIKE ?
       LIMIT ?`)
    .all(like, like, like, like, like, limit)
    .map((r) => r.id);
}

function searchIds(q) {
  const fts = ftsIds(q);
  if (fts && fts.length) return fts;
  return likeIds(q);
}

/** Следующий свободный артикул для категории: R-0042. */
function nextSku(categoryId) {
  const cat = categoryId ? db.prepare('SELECT sku_prefix, name FROM categories WHERE id = ?').get(categoryId) : null;
  let prefix = (cat && cat.sku_prefix) || '';
  if (!prefix) {
    const src = (cat && cat.name) || 'IT';
    prefix = src.replace(/[^A-Za-zА-Яа-я]/g, '').slice(0, 2).toUpperCase() || 'IT';
  }
  const rows = db.prepare("SELECT sku FROM items WHERE sku LIKE ? ").all(prefix + '-%');
  let max = 0;
  for (const r of rows) {
    const m = /-(\d+)$/.exec(r.sku || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

function logMovement(m) {
  const codeOf = (id) => (id ? (db.prepare('SELECT code FROM locations WHERE id = ?').get(id) || {}).code || '' : '');
  db.prepare(`
    INSERT INTO movements (item_id, from_location_id, to_location_id, from_code, to_code, qty, kind, note, created_at)
    VALUES (@item_id, @from_location_id, @to_location_id, @from_code, @to_code, @qty, @kind, @note, @ts)`)
    .run({
      item_id: m.item_id,
      from_location_id: m.from_location_id || null,
      to_location_id: m.to_location_id || null,
      from_code: codeOf(m.from_location_id),
      to_code: codeOf(m.to_location_id),
      qty: Number(m.qty) || 0,
      kind: m.kind,
      note: m.note || '',
      ts: now()
    });
}

/** Изменить остаток в конкретном месте. delta — приращение, set — точное значение. */
function applyStock(itemId, locationId, { delta, set }) {
  const cur = db.prepare('SELECT * FROM stock WHERE item_id = ? AND location_id = ?').get(itemId, locationId);
  const before = cur ? cur.qty : 0;
  const after = set != null ? Number(set) : before + Number(delta || 0);
  const qty = Math.max(0, Math.round(after * 1000) / 1000);

  if (cur) {
    db.prepare('UPDATE stock SET qty = ?, updated_at = ? WHERE id = ?').run(qty, now(), cur.id);
  } else if (qty > 0) {
    db.prepare('INSERT INTO stock (item_id, location_id, qty, updated_at) VALUES (?, ?, ?, ?)')
      .run(itemId, locationId, qty, now());
  }
  return { before, after: qty, diff: qty - before };
}

// ─── Список / поиск ──────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  const { q, category_id, location_id, tag, low, unplaced, sort } = req.query;
  const limit = Math.min(500, Number(req.query.limit) || 200);
  const offset = Number(req.query.offset) || 0;

  const where = ['i.archived = 0'];
  const params = [];

  let relevance = null;
  if (q && String(q).trim()) {
    relevance = searchIds(String(q).trim());
    if (!relevance.length) return res.json({ items: [], total: 0 });
    where.push(`i.id IN (${relevance.map(() => '?').join(',')})`);
    params.push(...relevance);
  }
  if (category_id) {
    where.push('i.category_id = ?');
    params.push(Number(category_id));
  }
  if (tag) {
    where.push("(',' || REPLACE(lower_u(i.tags), ', ', ',') || ',') LIKE ?");
    params.push('%,' + String(tag).toLowerCase() + ',%');
  }
  if (location_id) {
    const loc = db.prepare('SELECT path FROM locations WHERE id = ?').get(Number(location_id));
    if (loc) {
      where.push(`EXISTS (SELECT 1 FROM stock s JOIN locations l ON l.id = s.location_id
                          WHERE s.item_id = i.id AND s.qty > 0 AND l.path LIKE ?)`);
      params.push(loc.path + '%');
    }
  }
  if (low === '1') where.push('i.min_qty > 0 AND (SELECT COALESCE(SUM(s.qty),0) FROM stock s WHERE s.item_id = i.id) < i.min_qty');
  if (unplaced === '1') where.push('(SELECT COALESCE(SUM(s.qty),0) FROM stock s WHERE s.item_id = i.id) = 0');

  const orderBy = {
    name: 'i.name COLLATE NOCASE',
    qty: 'total_qty DESC',
    new: 'i.id DESC',
    updated: 'i.updated_at DESC'
  }[sort] || (relevance ? 'i.id' : 'i.updated_at DESC');

  const sql = `SELECT ${ITEM_COLUMNS} FROM items i
                 LEFT JOIN categories c ON c.id = i.category_id
                WHERE ${where.join(' AND ')}
                ORDER BY ${orderBy}`;

  let rows = db.prepare(sql).all(...params).map(decorate);

  if (relevance) {
    const rank = new Map(relevance.map((id, idx) => [id, idx]));
    rows.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  }
  const total = rows.length;
  res.json({ items: rows.slice(offset, offset + limit), total });
});

// ─── Автодополнение для быстрого ввода ───────────────────────────────────────
router.get('/suggest', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);
  const ids = searchIds(q).slice(0, 8);
  if (!ids.length) return res.json([]);
  const rows = db
    .prepare(`SELECT ${ITEM_COLUMNS} FROM items i LEFT JOIN categories c ON c.id = i.category_id
               WHERE i.id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids)
    .map(decorate);
  const rank = new Map(ids.map((id, idx) => [id, idx]));
  rows.sort((a, b) => rank.get(a.id) - rank.get(b.id));
  res.json(rows);
});

// ─── Опознание названий пачкой ───────────────────────────────────────────────
// Лист приёмки спрашивает разом про все свои строки: что из этого уже на складе.
router.post('/lookup', (req, res) => {
  const names = Array.isArray(req.body && req.body.names) ? req.body.names : [];
  if (!names.length) return res.json({ matches: {} });

  const clean = [...new Set(names.map((n) => String(n || '').trim()).filter(Boolean))].slice(0, 500);
  if (!clean.length) return res.json({ matches: {} });

  const rows = db
    .prepare(`
      SELECT i.id, i.name, i.sku, i.unit,
             (SELECT COALESCE(SUM(s.qty), 0) FROM stock s WHERE s.item_id = i.id) AS total_qty
        FROM items i
       WHERE lower_u(i.name) IN (${clean.map(() => '?').join(',')})`)
    .all(...clean.map((n) => n.toLowerCase()));

  const matches = {};
  for (const r of rows) matches[r.name.toLowerCase()] = r;
  res.json({ matches });
});

// ─── Приёмка листом: пачка строк одним запросом ──────────────────────────────
// Строка с известным названием пополняет существующую позицию, новая — создаёт.
// Всё внутри одной транзакции: либо лист лёг целиком, либо не лёг вовсе.
router.post('/batch', (req, res) => {
  const b = req.body || {};
  const sheetLocation = b.location_id ? Number(b.location_id) : null;
  const sheetCategory = b.category_id ? Number(b.category_id) : null;
  const rows = Array.isArray(b.rows) ? b.rows : [];
  if (!rows.length) return res.status(400).json({ error: 'Пустой лист' });

  const results = [];

  const run = db.transaction(() => {
    for (const r of rows) {
      const name = String(r.name || '').trim();
      if (!name) continue;

      const qty = Number(r.qty) || 0;
      const locationId = r.location_id ? Number(r.location_id) : sheetLocation;
      const categoryId = r.category_id ? Number(r.category_id) : sheetCategory;
      const attrs = r.attrs && typeof r.attrs === 'object' ? r.attrs : {};

      let item = r.item_id
        ? db.prepare('SELECT * FROM items WHERE id = ?').get(Number(r.item_id))
        : db.prepare('SELECT * FROM items WHERE lower_u(name) = ?').get(name.toLowerCase());
      let created = false;

      if (!item) {
        const ts = now();
        const info = db
          .prepare(`
            INSERT INTO items (sku, name, category_id, attrs, tags, unit, min_qty, created_at, updated_at)
            VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)`)
          .run(nextSku(categoryId), name, categoryId, JSON.stringify(attrs),
               String(r.unit || 'шт'), Number(r.min_qty) || 0, ts, ts);
        item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
        created = true;
      } else if (Object.keys(attrs).length) {
        // у существующей позиции параметры дополняем, а не затираем
        const merged = { ...safeJson(item.attrs, {}), ...attrs };
        db.prepare('UPDATE items SET attrs = ?, updated_at = ? WHERE id = ?')
          .run(JSON.stringify(merged), now(), item.id);
      }

      if (locationId && qty > 0) {
        applyStock(item.id, locationId, { delta: qty });
        logMovement({ item_id: item.id, to_location_id: locationId, qty, kind: 'in', note: 'Приёмка' });
      } else if (created) {
        logMovement({ item_id: item.id, qty: 0, kind: 'create', note: 'Приёмка' });
      }

      results.push({ id: item.id, sku: item.sku, name: item.name, qty, created });
    }
  });

  run();

  res.json({
    ok: true,
    created: results.filter((r) => r.created).length,
    topped_up: results.filter((r) => !r.created).length,
    total_qty: results.reduce((sum, r) => sum + r.qty, 0),
    rows: results
  });
});

// ─── Одна позиция: атрибуты, места, история ──────────────────────────────────
router.get('/:id', (req, res) => {
  const item = decorate(
    db.prepare(`SELECT ${ITEM_COLUMNS} FROM items i LEFT JOIN categories c ON c.id = i.category_id WHERE i.id = ?`)
      .get(Number(req.params.id))
  );
  if (!item) return res.status(404).json({ error: 'Позиция не найдена' });

  const places = db
    .prepare(`
      SELECT s.id AS stock_id, s.qty, s.updated_at, l.id AS location_id, l.code, l.name, l.kind
        FROM stock s JOIN locations l ON l.id = s.location_id
       WHERE s.item_id = ? AND s.qty > 0
       ORDER BY l.code`)
    .all(item.id);

  const history = db
    .prepare('SELECT * FROM movements WHERE item_id = ? ORDER BY id DESC LIMIT 50')
    .all(item.id);

  const category = item.category_id
    ? db.prepare('SELECT * FROM categories WHERE id = ?').get(item.category_id)
    : null;

  res.json({
    ...item,
    places,
    history,
    category: category ? { ...category, fields: safeJson(category.fields, []) } : null
  });
});

// ─── Создание ────────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Нужно название' });

  const categoryId = b.category_id ? Number(b.category_id) : null;
  const sku = String(b.sku || '').trim() || nextSku(categoryId);
  if (db.prepare('SELECT id FROM items WHERE sku = ?').get(sku)) {
    return res.status(409).json({ error: 'Артикул ' + sku + ' уже занят' });
  }
  const ts = now();
  const info = db
    .prepare(`
      INSERT INTO items (sku, name, category_id, description, attrs, tags, unit, min_qty, price, link, photo, created_at, updated_at)
      VALUES (@sku, @name, @category_id, @description, @attrs, @tags, @unit, @min_qty, @price, @link, @photo, @ts, @ts)`)
    .run({
      sku,
      name,
      category_id: categoryId,
      description: String(b.description || ''),
      attrs: JSON.stringify(b.attrs && typeof b.attrs === 'object' ? b.attrs : {}),
      tags: String(b.tags || ''),
      unit: String(b.unit || 'шт'),
      min_qty: Number(b.min_qty) || 0,
      price: b.price === '' || b.price == null ? null : Number(b.price),
      link: b.link || null,
      photo: b.photo || null,
      ts
    });

  const id = Number(info.lastInsertRowid);
  const qty = Number(b.qty) || 0;
  if (b.location_id && qty > 0) {
    applyStock(id, Number(b.location_id), { delta: qty });
    logMovement({ item_id: id, to_location_id: Number(b.location_id), qty, kind: 'in', note: 'Создание позиции' });
  } else {
    logMovement({ item_id: id, qty: 0, kind: 'create', note: 'Создание позиции' });
  }

  res.status(201).json(decorate(
    db.prepare(`SELECT ${ITEM_COLUMNS} FROM items i LEFT JOIN categories c ON c.id = i.category_id WHERE i.id = ?`).get(id)
  ));
});

// ─── Изменение ───────────────────────────────────────────────────────────────
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Позиция не найдена' });
  const b = req.body || {};

  if (b.sku && b.sku !== cur.sku && db.prepare('SELECT id FROM items WHERE sku = ?').get(b.sku)) {
    return res.status(409).json({ error: 'Артикул ' + b.sku + ' уже занят' });
  }

  db.prepare(`
    UPDATE items SET sku = @sku, name = @name, category_id = @category_id, description = @description,
           attrs = @attrs, tags = @tags, unit = @unit, min_qty = @min_qty, price = @price,
           link = @link, photo = @photo, archived = @archived, updated_at = @ts
     WHERE id = @id`)
    .run({
      id,
      sku: 'sku' in b ? String(b.sku || '').trim() || cur.sku : cur.sku,
      name: 'name' in b ? String(b.name || '').trim() || cur.name : cur.name,
      category_id: 'category_id' in b ? (b.category_id ? Number(b.category_id) : null) : cur.category_id,
      description: 'description' in b ? String(b.description || '') : cur.description,
      attrs: 'attrs' in b ? JSON.stringify(b.attrs && typeof b.attrs === 'object' ? b.attrs : {}) : cur.attrs,
      tags: 'tags' in b ? String(b.tags || '') : cur.tags,
      unit: 'unit' in b ? String(b.unit || 'шт') : cur.unit,
      min_qty: 'min_qty' in b ? Number(b.min_qty) || 0 : cur.min_qty,
      price: 'price' in b ? (b.price === '' || b.price == null ? null : Number(b.price)) : cur.price,
      link: 'link' in b ? b.link || null : cur.link,
      photo: 'photo' in b ? b.photo || null : cur.photo,
      archived: 'archived' in b ? (b.archived ? 1 : 0) : cur.archived,
      ts: now()
    });

  res.json(decorate(
    db.prepare(`SELECT ${ITEM_COLUMNS} FROM items i LEFT JOIN categories c ON c.id = i.category_id WHERE i.id = ?`).get(id)
  ));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT id FROM items WHERE id = ?').get(id)) {
    return res.status(404).json({ error: 'Позиция не найдена' });
  }
  db.prepare('DELETE FROM items WHERE id = ?').run(id);
  res.json({ ok: true });
});

module.exports = { router, applyStock, logMovement, decorateItem: decorate, ITEM_COLUMNS, nextSku };
