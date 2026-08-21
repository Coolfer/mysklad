'use strict';
const express = require('express');
const { db } = require('../db');
const { applyStock, logMovement } = require('./items');

const router = express.Router();

const exists = (table, id) => !!db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id);

/** Изменить остаток в одном месте: delta (+/-) или set (точное значение). */
router.post('/adjust', (req, res) => {
  const b = req.body || {};
  const itemId = Number(b.item_id);
  const locationId = Number(b.location_id);
  if (!exists('items', itemId)) return res.status(404).json({ error: 'Позиция не найдена' });
  if (!exists('locations', locationId)) return res.status(404).json({ error: 'Место не найдено' });

  const hasSet = b.set != null && b.set !== '';
  const r = applyStock(itemId, locationId, hasSet ? { set: Number(b.set) } : { delta: Number(b.delta) || 0 });
  if (r.diff !== 0 || hasSet) {
    logMovement({
      item_id: itemId,
      from_location_id: r.diff < 0 ? locationId : null,
      to_location_id: r.diff > 0 ? locationId : null,
      qty: Math.abs(r.diff),
      kind: hasSet ? 'count' : r.diff >= 0 ? 'in' : 'out',
      note: b.note || ''
    });
  }
  res.json({ ok: true, ...r });
});

/** Перенести количество из одного места в другое. */
router.post('/move', (req, res) => {
  const b = req.body || {};
  const itemId = Number(b.item_id);
  const from = b.from_location_id ? Number(b.from_location_id) : null;
  const to = Number(b.to_location_id);
  const qty = Number(b.qty) || 0;

  if (!exists('items', itemId)) return res.status(404).json({ error: 'Позиция не найдена' });
  if (!exists('locations', to)) return res.status(404).json({ error: 'Место назначения не найдено' });
  if (qty <= 0) return res.status(400).json({ error: 'Количество должно быть больше нуля' });

  if (from) {
    const cur = db.prepare('SELECT qty FROM stock WHERE item_id = ? AND location_id = ?').get(itemId, from);
    if (!cur || cur.qty < qty) {
      return res.status(400).json({ error: `В исходном месте только ${cur ? cur.qty : 0}` });
    }
    applyStock(itemId, from, { delta: -qty });
  }
  applyStock(itemId, to, { delta: qty });
  logMovement({
    item_id: itemId,
    from_location_id: from,
    to_location_id: to,
    qty,
    kind: from ? 'move' : 'in',
    note: b.note || ''
  });
  res.json({ ok: true });
});

/** Инвентаризация места: выставить фактические количества разом. */
router.post('/count', (req, res) => {
  const b = req.body || {};
  const locationId = Number(b.location_id);
  if (!exists('locations', locationId)) return res.status(404).json({ error: 'Место не найдено' });
  const entries = Array.isArray(b.entries) ? b.entries : [];

  const run = db.transaction(() => {
    const changed = [];
    for (const e of entries) {
      const itemId = Number(e.item_id);
      if (!exists('items', itemId)) continue;
      const r = applyStock(itemId, locationId, { set: Number(e.qty) || 0 });
      if (r.diff !== 0) {
        logMovement({
          item_id: itemId,
          from_location_id: r.diff < 0 ? locationId : null,
          to_location_id: r.diff > 0 ? locationId : null,
          qty: Math.abs(r.diff),
          kind: 'count',
          note: b.note || 'Инвентаризация'
        });
        changed.push({ item_id: itemId, ...r });
      }
    }
    return changed;
  });

  res.json({ ok: true, changed: run() });
});

/** Журнал движений — общий или по позиции/месту. */
router.get('/movements', (req, res) => {
  const limit = Math.min(500, Number(req.query.limit) || 100);
  const where = [];
  const params = [];
  if (req.query.item_id) {
    where.push('m.item_id = ?');
    params.push(Number(req.query.item_id));
  }
  if (req.query.location_id) {
    where.push('(m.from_location_id = ? OR m.to_location_id = ?)');
    params.push(Number(req.query.location_id), Number(req.query.location_id));
  }
  const rows = db
    .prepare(`
      SELECT m.*, i.name AS item_name, i.sku AS item_sku, i.unit
        FROM movements m LEFT JOIN items i ON i.id = m.item_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY m.id DESC LIMIT ?`)
    .all(...params, limit);
  res.json(rows);
});

module.exports = router;
