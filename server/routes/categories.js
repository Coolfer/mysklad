'use strict';
const express = require('express');
const { db, now } = require('../db');

const router = express.Router();

function safeJson(s, fallback) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

const decorate = (r) =>
  r && {
    ...r,
    fields: safeJson(r.fields, []),
    item_count: db.prepare('SELECT COUNT(*) n FROM items WHERE category_id = ?').get(r.id).n
  };

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM categories ORDER BY sort_order, name COLLATE NOCASE').all();
  res.json(rows.map(decorate));
});

router.post('/', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Нужно название категории' });
  const info = db
    .prepare(`
      INSERT INTO categories (name, icon, color, sku_prefix, fields, sort_order, created_at)
      VALUES (@name, @icon, @color, @sku_prefix, @fields, @sort_order, @ts)`)
    .run({
      name,
      icon: String(b.icon || ''),
      color: String(b.color || '#f97316'),
      sku_prefix: String(b.sku_prefix || '').toUpperCase().slice(0, 6),
      fields: JSON.stringify(Array.isArray(b.fields) ? b.fields : []),
      sort_order: Number(b.sort_order) || 0,
      ts: now()
    });
  res.status(201).json(decorate(db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid)));
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Категория не найдена' });
  const b = req.body || {};
  db.prepare(`
    UPDATE categories SET name = @name, icon = @icon, color = @color, sku_prefix = @sku_prefix,
           fields = @fields, sort_order = @sort_order WHERE id = @id`)
    .run({
      id,
      name: 'name' in b ? String(b.name || '').trim() || cur.name : cur.name,
      icon: 'icon' in b ? String(b.icon || '') : cur.icon,
      color: 'color' in b ? String(b.color || cur.color) : cur.color,
      sku_prefix: 'sku_prefix' in b ? String(b.sku_prefix || '').toUpperCase().slice(0, 6) : cur.sku_prefix,
      fields: 'fields' in b ? JSON.stringify(Array.isArray(b.fields) ? b.fields : []) : cur.fields,
      sort_order: 'sort_order' in b ? Number(b.sort_order) || 0 : cur.sort_order
    });
  res.json(decorate(db.prepare('SELECT * FROM categories WHERE id = ?').get(id)));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const used = db.prepare('SELECT COUNT(*) n FROM items WHERE category_id = ?').get(id).n;
  if (used && req.query.force !== '1') {
    return res.status(409).json({ error: `В категории ${used} позиц. Удалить вместе с привязкой?`, item_count: used });
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

module.exports = router;
